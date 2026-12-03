import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { delimiter, extname, join } from 'node:path';

/**
 * Umbrella no longer embeds Chromium: it drives a real ungoogled-chromium
 * build. The binary is resolved from (in order) an explicit setting, the
 * UMBRELLA_CHROMIUM environment variable, the bundled `chromium` folder and
 * the per-user engine folder written by `npm run engine:install`.
 */
export const ENGINE_ENV_VAR = 'UMBRELLA_CHROMIUM';
export const ENGINE_BINARY_NAMES = ['chrome.exe', 'chromium.exe', 'ungoogled-chromium.exe'];

export type EngineSource = 'environment' | 'bundled' | 'installed' | 'configured';

export type EngineInfo = {
  binaryPath: string;
  source: EngineSource;
  /** Filled from `--version` when the platform supports it; CDP is authoritative. */
  version: string | null;
};

export type EngineSearch = {
  configuredPath?: string | null;
  bundledDirectories: string[];
  env?: NodeJS.ProcessEnv;
};

function expandPath(candidate: string, env: NodeJS.ProcessEnv) {
  const trimmed = candidate.trim().replace(/^"(.*)"$/, '$1');
  if (!trimmed) return [];
  const expanded = process.platform === 'win32'
    ? trimmed.replace(/%([^%]+)%/g, (match, name: string) => env[name] ?? match)
    : trimmed;
  if (extname(expanded).toLowerCase() === '.exe' || /[\\/](chrome|chromium|ungoogled-chromium)(\.exe)?$/i.test(expanded)) {
    if (extname(expanded)) return [expanded];
  }
  return ENGINE_BINARY_NAMES.map((name) => join(expanded, name));
}

function pathLookup(env: NodeJS.ProcessEnv) {
  const pathValue = env.PATH || env.Path || '';
  const directories = pathValue.split(delimiter).filter(Boolean);
  const found: string[] = [];
  for (const name of ENGINE_BINARY_NAMES) {
    for (const directory of directories) found.push(join(directory, name));
  }
  return found;
}

/** Candidate executables, de-duplicated, in resolution order. */
export function engineCandidates(search: EngineSearch): string[] {
  const env = search.env ?? process.env;
  const ordered: string[] = [];
  if (search.configuredPath) ordered.push(...expandPath(search.configuredPath, env));
  if (env[ENGINE_ENV_VAR]) ordered.push(...expandPath(env[ENGINE_ENV_VAR], env));
  for (const directory of search.bundledDirectories) {
    ordered.push(...expandPath(directory, env));
    ordered.push(...nestedEngineCandidates(directory));
  }
  ordered.push(...pathLookup(env));
  return [...new Set(ordered)];
}

/** Portable archives extract into a versioned folder: look one level down. */
export function nestedEngineCandidates(directory: string): string[] {
  try {
    const entries = readdirSync(directory, { withFileTypes: true }).sort((left, right) => left.name.localeCompare(right.name));
    return entries
      .filter((entry) => entry.isDirectory())
      .flatMap((entry) => [join(directory, entry.name, 'chrome.exe'), join(directory, entry.name, 'chrome-win', 'chrome.exe')]);
  } catch {
    return [];
  }
}

export function findEngine(search: EngineSearch): string | null {
  for (const candidate of engineCandidates(search)) {
    try {
      if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
    } catch { /* unreadable candidate: keep looking */ }
  }
  return null;
}

/** Chromium on Windows ignores `--version`, so this is best effort only. */
export async function readEngineVersion(binaryPath: string, timeoutMs = 8000): Promise<string | null> {
  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(value);
    };
    const child = spawn(binaryPath, ['--version'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const timer = setTimeout(() => { child.kill(); finish(null); }, timeoutMs);
    child.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.stderr?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
    child.on('error', () => finish(null));
    child.on('close', () => {
      const match = /(\d+\.\d+\.\d+\.\d+)/.exec(output);
      finish(match ? match[1] : null);
    });
  });
}

export type EngineLaunchOptions = {
  binaryPath: string;
  profileDirectory: string;
  extensionDirectories?: string[];
  remoteDebuggingPort?: number | null;
  urls?: string[];
  /** A .htm/.html file Windows handed to Umbrella, already normalized. */
  localHtmlUrl?: string | null;
  incognito?: boolean;
  performanceMode?: boolean;
  theme?: 'dark' | 'light' | 'system';
  extraArgs?: string[];
};

/** Privacy switches applied on top of ungoogled-chromium's own defaults. */
export const BASE_SWITCHES = [
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-sync',
  '--disable-breakpad',
  '--no-pings',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-domain-reliability',
  '--disable-client-side-phishing-detection',
  // Chromium 137+ turns --load-extension off behind a feature flag; the
  // companion extension is loaded from a folder, so the switch is re-enabled.
  '--disable-features=Translate,MediaRouter,OptimizationHints,InterestFeedContentSuggestions,CalculateNativeWinOcclusion,DisableLoadExtensionCommandLineSwitch'
];

const UNSUPPORTED_URL_SCHEMES = /^(javascript|data|file|blob|vbscript|about):/i;

export function buildEngineArguments(options: EngineLaunchOptions): string[] {
  const args = [
    `--user-data-dir=${options.profileDirectory}`,
    '--profile-directory=Default',
    ...BASE_SWITCHES
  ];

  if (options.remoteDebuggingPort !== null) {
    args.push(`--remote-debugging-port=${options.remoteDebuggingPort ?? 0}`);
    // The shell connects over a loopback WebSocket; Chromium rejects unknown
    // origins unless they are explicitly allowed.
    args.push('--remote-allow-origins=*');
  }

  const extensions = (options.extensionDirectories ?? []).filter(Boolean);
  if (extensions.length) {
    args.push(`--load-extension=${extensions.join(',')}`);
    args.push(`--disable-extensions-except=${extensions.join(',')}`);
  }

  if (options.performanceMode) args.push('--disable-smooth-scrolling', '--renderer-process-limit=4');
  if (options.theme === 'dark') args.push('--force-dark-mode');
  args.push(...(options.extraArgs ?? []));

  if (options.incognito) args.push('--incognito');
  const urls = (options.urls ?? []).map((url) => url.trim()).filter((url) => url && !UNSUPPORTED_URL_SCHEMES.test(url));
  // The single allowed local document is appended after the scheme filter.
  if (options.localHtmlUrl) urls.push(options.localHtmlUrl);
  if (urls.length) args.push(...urls);
  return args;
}

export type DevToolsActivePort = { port: number; webSocketPath: string };

export function parseDevToolsActivePort(contents: string): DevToolsActivePort | null {
  const [first, second] = contents.split(/\r?\n/);
  const port = Number.parseInt((first ?? '').trim(), 10);
  const webSocketPath = (second ?? '').trim();
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return null;
  if (!webSocketPath.startsWith('/devtools/')) return null;
  return { port, webSocketPath };
}

export function readDevToolsActivePort(filePath: string): DevToolsActivePort | null {
  try {
    return parseDevToolsActivePort(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}
