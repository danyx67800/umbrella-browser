import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CdpConnection } from '../cdp.ts';
import { findEngine, readDevToolsActivePort } from '../engine.ts';
import { COMPANION_EXTENSION_ID, COMPANION_EXTENSION_ORIGIN } from '../extension-identity.ts';
import { bundledEngineCandidates, installationRoot } from '../paths.ts';

/**
 * End-to-end check of the new architecture against a real engine:
 * shell -> ungoogled-chromium -> DevTools -> companion extension -> pages.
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
};

async function main() {
  const engine = findEngine({ bundledDirectories: bundledEngineCandidates(), env: process.env });
  if (!engine) {
    console.error('Nessun motore trovato: esegui `npm run engine:install`.');
    process.exitCode = 1;
    return;
  }
  record('motore individuato', true, engine);

  if (!existsSync(join(installationRoot(), 'extension', 'pages', 'newtab.html'))) {
    console.error('Pagine dell’estensione mancanti: esegui `npm run build`.');
    process.exitCode = 1;
    return;
  }

  const dataDirectory = mkdtempSync(join(tmpdir(), 'umbrella-verify-'));
  const child = spawn(process.execPath, [join(installationRoot(), 'runtime', 'cli.ts'), '--headless'], {
    env: { ...process.env, UMBRELLA_DATA_DIR: dataDirectory, UMBRELLA_CHROMIUM: engine },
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
  record('shell in ascolto su loopback', true, `porta ${ipc.port}`);

  const rpc = async <T>(method: string, params: Record<string, unknown> = {}): Promise<T> => {
    const response = await fetch(`http://127.0.0.1:${ipc.port}/rpc`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-umbrella-token': ipc.token, origin: COMPANION_EXTENSION_ORIGIN },
      body: JSON.stringify({ method, params }),
      signal: AbortSignal.timeout(30_000)
    });
    const payload = await response.json() as { result?: T; error?: string };
    if (!response.ok) throw new Error(payload.error ?? `RPC ${method} ha risposto ${response.status}`);
    return payload.result as T;
  };

  const rejected = await fetch(`http://127.0.0.1:${ipc.port}/rpc`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-umbrella-token': 'wrong', origin: COMPANION_EXTENSION_ORIGIN },
    body: JSON.stringify({ method: 'getState' })
  }).catch(() => null);
  record('RPC rifiuta un token errato', rejected?.status === 401, `HTTP ${rejected?.status}`);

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

  const devtools = await waitFor('DevToolsActivePort', () => readDevToolsActivePort(join(dataDirectory, 'profile', 'DevToolsActivePort')), 60_000);
  const cdp = await CdpConnection.connect(`ws://127.0.0.1:${devtools.port}${devtools.webSocketPath}`, { connectTimeoutMs: 20_000 });
  const targets = await cdp.send<{ targetInfos: { type: string; url: string; targetId: string }[] }>('Target.getTargets');
  const worker = targets.targetInfos.find((target) => target.type === 'service_worker' && target.url.includes(COMPANION_EXTENSION_ID));
  record('estensione companion caricata', Boolean(worker), worker?.url ?? 'service worker non trovato');

  const page = await cdp.send<{ targetId: string }>('Target.createTarget', { url: `${COMPANION_EXTENSION_ORIGIN}/pages/newtab.html` });
  const attached = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId: page.targetId, flatten: true });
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

  const panel = await cdp.send<{ targetId: string }>('Target.createTarget', { url: `${COMPANION_EXTENSION_ORIGIN}/pages/panel.html` });
  const panelSession = await cdp.send<{ sessionId: string }>('Target.attachToTarget', { targetId: panel.targetId, flatten: true });
  await cdp.send('Runtime.enable', {}, panelSession.sessionId);
  let panelReady = false;
  for (let attempt = 0; attempt < 40 && !panelReady; attempt += 1) {
    await sleep(250);
    const evaluated = await cdp.send<{ result?: { value?: boolean } }>('Runtime.evaluate', {
      expression: "Boolean(document.querySelector('.panel-shell'))",
      returnByValue: true
    }, panelSession.sessionId).catch(() => ({ result: {} as { value?: boolean } }));
    panelReady = evaluated.result?.value === true;
  }
  let panelText = '';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const evaluated = await cdp.send<{ result?: { value?: string } }>('Runtime.evaluate', {
      expression: "document.body.innerText.slice(0, 240)",
      returnByValue: true
    }, panelSession.sessionId).catch(() => ({ result: {} as { value?: string } }));
    panelText = evaluated.result?.value ?? '';
    if (panelText.includes('Preferiti') && !panelText.includes('non è avviato')) break;
    await sleep(250);
  }
  const api = await cdp.send<{ result?: { value?: string } }>('Runtime.evaluate', {
    expression: "JSON.stringify({ nav: document.querySelectorAll('.panel-nav button').length, sidePanel: typeof chrome.sidePanel })",
    returnByValue: true
  }, panelSession.sessionId).catch(() => ({ result: {} as { value?: string } }));
  record('pannello Umbrella renderizzato con i dati della shell', panelReady && !panelText.includes('non è avviato'), api.result?.value ?? 'non montato');

  const opened = await rpc<string>('openTab', { url: 'https://example.com' });
  record('apertura scheda via shell', Boolean(opened), String(opened));
  let exampleTab: RpcState['tabs'][number] | undefined;
  for (let attempt = 0; attempt < 60 && !exampleTab; attempt += 1) {
    await sleep(500);
    const current = await rpc<RpcState>('getState');
    exampleTab = current.tabs.find((tab) => tab.url.includes('example.com'));
  }
  record('navigazione tracciata dal controller', Boolean(exampleTab), exampleTab?.url ?? 'scheda non presente');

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
