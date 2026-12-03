import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildRuleset } from '../adblock.ts';
import { installationRoot } from '../paths.ts';

/**
 * `npm run adblock:build` refreshes the ruleset shipped with the extension.
 * Lists are fetched at build time only: the installed browser never downloads
 * filter lists by itself.
 */
const LISTS = [
  { name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt' },
  { name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' }
];

const MAX_RULES = 15_000;

async function fetchList(url: string) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'Umbrella/0.4.11 filter build' },
    signal: AbortSignal.timeout(45_000)
  });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return response.text();
}

async function main() {
  const sources = [];
  for (const list of LISTS) {
    try {
      const text = await fetchList(list.url);
      sources.push({ ...list, text });
      console.log(`[umbrella] ${list.name}: ${(text.length / 1024).toFixed(0)} KB scaricati`);
    } catch (error) {
      console.warn(`[umbrella] ${list.name} non disponibile: ${error instanceof Error ? error.message : error}`);
    }
  }

  if (sources.length === 0) {
    console.error('[umbrella] Nessuna lista disponibile: la ruleset esistente resta invariata.');
    process.exitCode = 1;
    return;
  }

  const ruleset = buildRuleset(sources, { maxRules: MAX_RULES });
  const targetDirectory = join(installationRoot(), 'extension', 'rules');
  mkdirSync(targetDirectory, { recursive: true });
  // Chromium requires a static ruleset file to be a top-level list of rules.
  writeFileSync(join(targetDirectory, 'adblock.json'), JSON.stringify(ruleset.rules), 'utf8');
  writeFileSync(
    join(targetDirectory, 'NOTICE.md'),
    [
      '# Filter lists',
      '',
      'The ruleset in `adblock.json` is generated from EasyList and EasyPrivacy,',
      'published under CC BY-SA 3.0: https://easylist.to/',
      '',
      `Generated: ${ruleset.generatedAt}`,
      `Rules: ${ruleset.stats.rules} (skipped ${ruleset.stats.skipped} cosmetic/regex/unsupported filters)`
    ].join('\n'),
    'utf8'
  );
  console.log(`[umbrella] ${ruleset.stats.rules} regole DNR scritte in extension/rules/adblock.json`);
  if (ruleset.stats.capped) console.log(`[umbrella] limite di ${MAX_RULES} regole raggiunto: le regole oltre il limite sono state omesse.`);
}

void main();
