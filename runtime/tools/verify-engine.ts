import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CdpConnection } from '../cdp.ts';
import { findEngine, readDevToolsActivePort } from '../engine.ts';
import { adBlockEnginePath, bundledEngineCandidates, installationRoot } from '../paths.ts';

/**
 * End-to-end check of the extension-free architecture against a real engine:
 * shell -> ungoogled-chromium -> DevTools -> loopback UI -> in-process filters.
 * Runs headless in a temporary data directory, so it never touches the user's
 * profile and does not open a window.
 */
type Check = { name: string; ok: boolean; detail: string };

const checks: Check[] = [];
const record = (name: string, ok: boolean, detail = '') => {
  checks.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor<T>(label: string, read: () => T | null, timeoutMs: number): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = read();
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`Timeout in attesa di ${label}`);
}

type RpcState = {
  version: string;
  engineVersion: string | null;
  tabs: { id: string; title: string; url: string; suspended: boolean; incognito: boolean }[];
  activeTabId: string;
  settings: { sitePermissions: Record<string, Record<string, boolean>> };
};

type UiConfig = { port: number; token: string; version: string };

async function main() {
  const engine = findEngine({ bundledDirectories: bundledEngineCandidates(), env: process.env });
  if (!engine) {
    console.error('Nessun motore trovato: esegui `npm run engine:install`.');
    process.exitCode = 1;
    return;
  }
  record('motore individuato', true, engine);

  if (!existsSync(join(installationRoot(), 'ui', 'newtab.html'))) {
    console.error('Interfaccia mancante: esegui `npm run build`.');
    process.exitCode = 1;
    return;
  }
  record('interfaccia compilata', true, join(installationRoot(), 'ui'));

  const filtersReady = existsSync(adBlockEnginePath());
  record('filtri compilati', filtersReady, filtersReady ? adBlockEnginePath() : 'esegui `npm run adblock:build`');

  const dataDirectory = mkdtempSync(join(tmpdir(), 'umbrella-verify-'));
  // Regression: Chromium leaves DevToolsActivePort behind. The shell must not
  // trust it on the next launch (a dead port looked like a browser crash).
  mkdirSync(join(dataDirectory, 'profile'), { recursive: true });
  writeFileSync(join(dataDirectory, 'profile', 'DevToolsActivePort'), '1\n/devtools/browser/stale\n', 'utf8');
  const child = spawn(process.execPath, [join(installationRoot(), 'runtime', 'cli.ts'), '--headless'], {
    env: { ...process.env, UMBRELLA_DATA_DIR: dataDirectory, UMBRELLA_CHROMIUM: engine, UMBRELLA_UI_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });

  const logs: string[] = [];
  child.stdout.on('data', (chunk: Buffer) => logs.push(chunk.toString()));
  child.stderr.on('data', (chunk: Buffer) => logs.push(chunk.toString()));
  const exited = new Promise<number>((resolve) => child.once('exit', (code) => resolve(code ?? -1)));

  const statePath = join(dataDirectory, 'runtime', 'ipc.json');
  const ipc = await waitFor('ipc.json', () => {
    if (!existsSync(statePath)) return null;
    try {
      const parsed = JSON.parse(readFileSync(statePath, 'utf8')) as { port: number; token: string };
      return parsed.port && parsed.token ? parsed : null;
    } catch { return null; }
  }, 90_000);
  const uiOrigin = `http://127.0.0.1:${ipc.port}`;
  record('shell in ascolto su loopback', true, `porta ${ipc.port}`);

  const rpc = async <T>(method: string, params: Record<string, unknown> = {}): Promise<T> => {
    const response = await fetch(`${uiOrigin}/rpc`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-umbrella-token': ipc.token },
      body: JSON.stringify({ method, params }),
      signal: AbortSignal.timeout(30_000)
    });
    const payload = await response.json() as { result?: T; error?: string };
    if (!response.ok) throw new Error(payload.error ?? `RPC ${method} ha risposto ${response.status}`);
    return payload.result as T;
  };

  const rejected = await fetch(`${uiOrigin}/rpc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-umbrella-token': 'wrong' },
    body: JSON.stringify({ method: 'getState' })
  }).catch(() => null);
  record('RPC rifiuta un token errato', rejected?.status === 401, `HTTP ${rejected?.status}`);

  const config = await fetch(`${uiOrigin}/ui/config.json`).then((response) => response.json() as Promise<UiConfig>).catch(() => null);
  record('configurazione UI servita in same-origin', Boolean(config?.token), config ? `versione ${config.version}` : 'non leggibile');
  const foreignConfig = await fetch(`${uiOrigin}/ui/config.json`, { headers: { origin: 'https://evil.example' } }).catch(() => null);
  record('configurazione UI negata a un altro sito', foreignConfig?.status === 403, `HTTP ${foreignConfig?.status}`);

  // ipc.json is written before the engine starts: wait for the controller.
  const ready = await (async () => {
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      const current = await rpc<RpcState>('getState');
      if (current.engineVersion) return current;
      await sleep(300);
    }
    return rpc<RpcState>('getState');
  })();
  record('versione shell 0.4.11', ready.version === '0.4.11', ready.version);
  record('motore avviato dal controller', Boolean(ready.engineVersion), ready.engineVersion ?? 'sconosciuta');
  const activePort = readDevToolsActivePort(join(dataDirectory, 'profile', 'DevToolsActivePort'))?.port ?? 0;
  record('porta DevTools stantia ignorata', activePort > 1, `nuova porta ${activePort || 'assente'}`);

  const devtools = await waitFor('DevToolsActivePort', () => readDevToolsActivePort(join(dataDirectory, 'profile', 'DevToolsActivePort')), 60_000);
  const cdp = await CdpConnection.connect(`ws://127.0.0.1:${devtools.port}${devtools.webSocketPath}`, { connectTimeoutMs: 20_000 });

  const targets = await cdp.send<{ targetInfos: { type: string; url: string; targetId: string }[] }>('Target.getTargets');
  // Chromium ships component extensions of its own; what matters is that the
  // Umbrella interface is not one of them anymore.
  const extensionTarget = targets.targetInfos.find((target) =>
    target.url.startsWith('chrome-extension://')
    && (target.url.includes('ofgfjpdnapmjnabiecnnhiplgfljcljp') || target.url.includes('/pages/newtab.html'))
  );
  record('nessuna estensione Umbrella caricata', !extensionTarget, extensionTarget?.url ?? 'nessun target Umbrella chrome-extension');

  const created = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'chrome://newtab/' });
  let rewritten = '';
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(250);
    const current = await cdp.send<{ targetInfos: { targetId: string; url: string }[] }>('Target.getTargets');
    rewritten = current.targetInfos.find((target) => target.targetId === created.targetId)?.url ?? '';
    if (rewritten.startsWith(`${uiOrigin}/ui/newtab.html`)) break;
  }
  record('nuova scheda nativa reindirizzata alla UI di Umbrella', rewritten.startsWith(`${uiOrigin}/ui/newtab.html`), rewritten || 'nessun URL');

  const attached = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId: created.targetId, flatten: true });
  await cdp.send('Runtime.enable', {}, attached.sessionId);
  let title = '';
  for (let attempt = 0; attempt < 40 && !title.includes('Umbrella'); attempt += 1) {
    await sleep(250);
    const evaluated = await cdp.send<{ result?: { value?: string } }>('Runtime.evaluate', {
      expression: 'document.title',
      returnByValue: true
    }, attached.sessionId).catch(() => ({ result: {} as { value?: string } }));
    title = evaluated.result?.value ?? '';
  }
  record('nuova scheda Umbrella renderizzata', title.includes('Umbrella'), title || 'titolo vuoto');

  const panelOpened = await rpc<boolean>('openPanel', { section: 'settings' });
  const panelTab = await (async () => {
    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      const current = await rpc<RpcState>('getState');
      const tab = current.tabs.find((item) => item.url.startsWith(`${uiOrigin}/ui/panel.html`));
      if (tab) return tab;
      await sleep(300);
    }
    return null;
  })();
  const panelSession = panelTab
    ? (await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId: panelTab.id, flatten: true })).sessionId
    : '';
  if (panelSession) await cdp.send('Runtime.enable', {}, panelSession);
  let panelText = '';
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (!panelSession) break;
    const evaluated = await cdp.send<{ result?: { value?: string } }>('Runtime.evaluate', {
      expression: 'document.body.innerText.slice(0, 200)',
      returnByValue: true
    }, panelSession).catch(() => ({ result: {} as { value?: string } }));
    panelText = evaluated.result?.value ?? '';
    if (panelText.includes('Preferiti')) break;
    await sleep(250);
  }
  record('pannello Umbrella aperto dal browser', panelOpened && Boolean(panelTab), panelTab?.url ?? 'scheda non trovata');
  record('pannello Umbrella renderizzato con i dati della shell', panelText.includes('Preferiti'), panelText.slice(0, 60) || 'testo vuoto');

  const opened = await rpc<boolean>('openTab', { url: 'https://example.com' });
  let exampleTab: RpcState['tabs'][number] | undefined;
  for (let attempt = 0; attempt < 60 && !exampleTab; attempt += 1) {
    await sleep(500);
    const current = await rpc<RpcState>('getState');
    exampleTab = current.tabs.find((tab) => tab.url.includes('example.com'));
  }
  record('apertura scheda via shell', opened && Boolean(exampleTab), exampleTab?.url ?? 'scheda non presente');

  // A blank tab first, so the controller has enabled request interception
  // before the ad request starts.
  const adPage = await cdp.send<{ targetId: string }>('Target.createTarget', { url: 'about:blank' });
  const adSession = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId: adPage.targetId, flatten: true });
  await sleep(1_500);
  await cdp.send('Page.navigate', { url: 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js' }, adSession.sessionId).catch(() => ({}));
  let adStats = { blocked: 0, requests: 0, topDomains: [] as { domain: string; count: number }[] };
  for (let attempt = 0; attempt < 30; attempt += 1) {
    await sleep(500);
    adStats = await rpc<typeof adStats>('getAdBlockStats', { tabId: adPage.targetId });
    if (adStats.blocked > 0) break;
  }
  record('blocco annunci nel processo del browser', adStats.blocked > 0, `${adStats.blocked} bloccate su ${adStats.requests} richieste`);

  const embedResponse = await fetch(`${uiOrigin}/ui/panel.html?embed=privacy`, {
    headers: { origin: 'chrome://settings' }
  }).catch(() => null);
  const embedCsp = embedResponse?.headers.get('content-security-policy') ?? '';
  record('pagina privacy incorporabile solo da chrome://settings',
    Boolean(embedResponse?.ok) && embedCsp.includes("frame-ancestors 'self' chrome:") && !embedResponse?.headers.get('x-frame-options'),
    `HTTP ${embedResponse?.status ?? 0}`);

  const embedOpened = await rpc<boolean>('openTab', { url: `${uiOrigin}/ui/panel.html?embed=privacy` });
  let embedTab: RpcState['tabs'][number] | undefined;
  for (let attempt = 0; attempt < 40 && !embedTab; attempt += 1) {
    await sleep(250);
    const current = await rpc<RpcState>('getState');
    embedTab = current.tabs.find((tab) => tab.url.includes('embed=privacy'));
  }
  const embedSession = embedTab
    ? (await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId: embedTab.id, flatten: true })).sessionId
    : '';
  if (embedSession) await cdp.send('Runtime.enable', {}, embedSession);
  let embedText = '';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    if (!embedSession) break;
    const evaluated = await cdp.send<{ result?: { value?: string } }>('Runtime.evaluate', {
      expression: 'document.body.innerText.slice(0, 200)',
      returnByValue: true
    }, embedSession).catch(() => ({ result: {} as { value?: string } }));
    embedText = evaluated.result?.value ?? '';
    if (embedText.toLowerCase().includes('blocco annunci')) break;
    await sleep(250);
  }
  record('sezione privacy incorporata nella pagina di Chromium',
    embedOpened && Boolean(embedTab) && embedText.toLowerCase().includes('blocco annunci'),
    embedText.slice(0, 60) || 'testo vuoto');

  if (exampleTab) {
    const frozen = await rpc<boolean>('suspendTab', { id: exampleTab.id });
    await sleep(500);
    const after = await rpc<RpcState>('getState');
    const suspended = after.tabs.find((tab) => tab.id === exampleTab?.id)?.suspended ?? false;
    record('sospensione scheda (Page.setWebLifecycleState)', frozen && suspended, `frozen=${suspended}`);
  }

  await cdp.send('Browser.close').catch(() => ({}));
  cdp.close();
  await rpc('shutdown').catch(() => null);

  const code = await Promise.race([exited, sleep(15_000).then(() => -1)]);
  record('chiusura pulita del motore e della shell', code === 0, `exit ${code}`);

  const failed = checks.filter((check) => !check.ok);
  console.log(`\n${checks.length - failed.length}/${checks.length} verifiche superate.`);
  if (failed.length) {
    console.log('Log della shell:');
    console.log(logs.join('').split('\n').slice(-25).join('\n'));
  }
  // A live child process would keep this script's event loop alive.
  try { child.kill(); } catch { /* already gone */ }
  process.exit(failed.length ? 1 : 0);
}

void main().catch((error) => {
  console.error('[verify]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
