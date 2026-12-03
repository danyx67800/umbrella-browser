/**
 * Ad-block filter compilation.
 *
 * Ghostery's engine used to filter requests inside Electron. ungoogled-chromium
 * exposes declarativeNetRequest instead, so Umbrella translates the filter
 * lists it already relied on (EasyList, EasyPrivacy) into DNR rules at build
 * time. The supported subset covers network filters; cosmetic (element hiding)
 * rules need a content script and are reported as skipped.
 */
export const RESOURCE_TYPE_OPTIONS: Record<string, string> = {
  script: 'script',
  image: 'image',
  stylesheet: 'stylesheet',
  object: 'object',
  xmlhttprequest: 'xmlhttprequest',
  subdocument: 'sub_frame',
  document: 'main_frame',
  main_frame: 'main_frame',
  font: 'font',
  media: 'media',
  websocket: 'websocket',
  ping: 'ping',
  other: 'other'
};

const SKIPPED_OPTIONS = new Set([
  'csp', 'redirect', 'redirect-rule', 'removeparam', 'removeheader', 'header', 'replace',
  'generichide', 'elemhide', 'specifichide', 'genericblock', 'popup', 'popunder',
  'badfilter', 'rewrite', 'empty', 'mp4', 'inline-script', 'inline-font'
]);

export type DnrCondition = {
  urlFilter: string;
  resourceTypes?: string[];
  excludedResourceTypes?: string[];
  domainType?: 'firstParty' | 'thirdParty';
  initiatorDomains?: string[];
  excludedInitiatorDomains?: string[];
  isUrlFilterCaseSensitive?: boolean;
};

export type DnrRule = {
  id: number;
  priority: number;
  action: { type: 'block' | 'allow' };
  condition: DnrCondition;
};

export type FilterListOptions = {
  startId?: number;
  /** Cosmetic and unsupported filters, for reporting. */
  onSkip?: (reason: 'cosmetic' | 'regex' | 'unsupported-option' | 'invalid') => void;
};

export type ParsedFilters = {
  rules: DnrRule[];
  skipped: number;
  nextId: number;
};

function splitOptions(line: string): { filter: string; options: string[] } | null {
  const index = line.lastIndexOf('$');
  if (index < 0) return { filter: line, options: [] };
  const optionsPart = line.slice(index + 1);
  if (!/^[\w~=.,|*:-]+$/.test(optionsPart)) return { filter: line, options: [] };
  return { filter: line.slice(0, index), options: optionsPart.split(',').filter(Boolean) };
}

function parseOptions(options: string[], filter: string): DnrCondition | null {
  const condition: DnrCondition = { urlFilter: filter };
  const resourceTypes: string[] = [];
  const excludedResourceTypes: string[] = [];

  for (const raw of options) {
    const negated = raw.startsWith('~');
    const name = (negated ? raw.slice(1) : raw).toLowerCase();

    if (name === 'third-party' || name === '3p') {
      condition.domainType = negated ? 'firstParty' : 'thirdParty';
      continue;
    }
    if (name === 'match-case') { condition.isUrlFilterCaseSensitive = true; continue; }
    if (name === 'important') continue;
    if (name.startsWith('domain=')) {
      const domains = name.slice('domain='.length).split('|').filter(Boolean);
      const include = domains.filter((domain) => !domain.startsWith('~'));
      const exclude = domains.filter((domain) => domain.startsWith('~')).map((domain) => domain.slice(1));
      if (include.length) condition.initiatorDomains = include;
      if (exclude.length) condition.excludedInitiatorDomains = exclude;
      continue;
    }
    if (name in RESOURCE_TYPE_OPTIONS) {
      const type = RESOURCE_TYPE_OPTIONS[name];
      if (negated) excludedResourceTypes.push(type);
      else resourceTypes.push(type);
      continue;
    }
    if (name === 'all') continue;
    if (SKIPPED_OPTIONS.has(name)) return null;
    // Unknown option: dropping the filter is safer than over-blocking.
    if (name !== 'all') return null;
  }

  if (resourceTypes.length) condition.resourceTypes = [...new Set(resourceTypes)];
  if (excludedResourceTypes.length) condition.excludedResourceTypes = [...new Set(excludedResourceTypes)];
  return condition;
}

export function parseFilterList(text: string, options: FilterListOptions = {}): ParsedFilters {
  let nextId = options.startId ?? 1;
  const startId = nextId;
  let skipped = 0;
  const rules: DnrRule[] = [];
  const seen = new Set<string>();

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('!') || line.startsWith('[')) continue;
    if (line.includes('##') || line.includes('#@#') || line.includes('#?#') || line.includes('#$#')) {
      skipped += 1;
      options.onSkip?.('cosmetic');
      continue;
    }
    if (line.startsWith('/') && line.lastIndexOf('/') > 0) {
      skipped += 1;
      options.onSkip?.('regex');
      continue;
    }

    const isException = line.startsWith('@@');
    const body = isException ? line.slice(2) : line;
    const split = splitOptions(body);
    if (!split || !split.filter) {
      skipped += 1;
      options.onSkip?.('invalid');
      continue;
    }
    const condition = parseOptions(split.options, split.filter);
    if (!condition) {
      skipped += 1;
      options.onSkip?.('unsupported-option');
      continue;
    }
    if (condition.urlFilter.length > 2000 || /^[*^|]*$/.test(condition.urlFilter)) {
      skipped += 1;
      options.onSkip?.('invalid');
      continue;
    }

    const signature = JSON.stringify([isException, condition]);
    if (seen.has(signature)) continue;
    seen.add(signature);

    rules.push({
      id: nextId++,
      priority: isException ? 1000 : 1,
      action: { type: isException ? 'allow' : 'block' },
      condition
    });
  }

  return { rules, skipped, nextId: nextId || startId };
}

export type RulesetSource = { name: string; url: string; filters: ParsedFilters };

export type Ruleset = {
  version: 1;
  generatedAt: string;
  sources: { name: string; url: string }[];
  rules: DnrRule[];
  stats: { rules: number; skipped: number; capped: boolean };
};

/**
 * Chromium allows a bounded number of static rules, so the compiler keeps every
 * exception and then the first blocking rules in list order.
 */
export function buildRuleset(
  sources: { name: string; url: string; text: string }[],
  options: { maxRules?: number; now?: number } = {}
): Ruleset {
  const maxRules = options.maxRules ?? 15_000;
  const parsed: RulesetSource[] = [];
  let nextId = 1;
  let skipped = 0;

  for (const source of sources) {
    const filters = parseFilterList(source.text, { startId: nextId });
    nextId = filters.nextId;
    skipped += filters.skipped;
    parsed.push({ name: source.name, url: source.url, filters });
  }

  const exceptions = parsed.flatMap((source) => source.filters.rules.filter((rule) => rule.action.type === 'allow'));
  const blocks = parsed.flatMap((source) => source.filters.rules.filter((rule) => rule.action.type === 'block'));
  const selected = [...exceptions, ...blocks].slice(0, maxRules);
  const rules = selected.map((rule, index) => ({ ...rule, id: index + 1 }));

  return {
    version: 1,
    generatedAt: new Date(options.now ?? Date.now()).toISOString(),
    sources: parsed.map((source) => ({ name: source.name, url: source.url })),
    rules,
    stats: {
      rules: rules.length,
      skipped,
      capped: exceptions.length + blocks.length > rules.length
    }
  };
}
