import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { engineVersionLabel, BrowserController } from './browser.ts';
import { applyDefaultBrowserRegistration } from './default-browser.ts';
import { findEngine, type EngineInfo } from './engine.ts';
import { COMPANION_EXTENSION_ORIGIN } from './extension-identity.ts';
import { findAssociatedHtmlFileUrl } from './html-file-associations.ts';
import { writeExtensionRuntimeConfig } from './extension-config.ts';
import { isProcessAlive, readIpcState, startIpcServer, type IpcServer } from './ipc.ts';
import { APP_VERSION, bundledEngineCandidates, extensionsDirectory, installationRoot, ipcStatePath, profileDirectory, umbrellaDataDir } from './paths.ts';
import { UmbrellaService } from './service.ts';

type CliOptions = {
  urls: string[];
  incognito: boolean;
  diagnose: boolean;
  version: boolean;
  registerDefault: boolean;
  headless: boolean;
  help: boolean;
};

export function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { urls: [], incognito: false, diagnose: false, version: false, registerDefault: false, headless: false, help: false };
  for (const arg of argv) {
    if (arg === '--incognito' || arg === '--private') options.incognito = true;
    else if (arg === '--headless') options.headless = true;
    else if (arg === '--diagnose') options.diagnose = true;
    else if (arg === '--version' || arg === '-v') options.version = true;
    else if (arg === '--register-default') options.registerDefault = true;
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (!arg.startsWith('-')) options.urls.push(arg);
  }
  return options;
}

const HELP = `Umbrella ${APP_VERSION} — browser basato su ungoogled-chromium

Uso:
  umbrella [opzioni] [url…]

Opzioni:
  --incognito            avvia una finestra privata
  --headless             avvia il motore senza finestra (diagnostica)
  --register-default     registra Umbrella nelle app predefinite di Windows
  --diagnose             mostra motore, profilo, estensione e stato IPC
  --version              stampa la versione
  --help                 mostra questo testo

Variabili:
  UMBRELLA_CHROMIUM      percorso di chrome.exe di un build ungoogled-chromium
`;

function bundledExtensionDirectory() {
  return join(installationRoot(), 'extension');
}

function resolveEngine(): EngineInfo | null {
  const binaryPath = findEngine({
    bundledDirectories: bundledEngineCandidates(),
    env: process.env
  });
  if (!binaryPath) return null;
  const bundled = bundledEngineCandidates().some((directory) => binaryPath.startsWith(directory));
  return { binaryPath, source: process.env.UMBRELLA_CHROMIUM ? 'environment' : bundled ? 'bundled' : 'installed', version: null };
}

async function forwardToRunningInstance(ipcPort: number, token: string, urls: string[]) {
  for (const url of urls) {
    await fetch(`http://127.0.0.1:${ipcPort}/rpc`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-umbrella-token': token, origin: COMPANION_EXTENSION_ORIGIN },
      body: JSON.stringify({ method: 'openTab', params: { url } })
    }).catch(() => null);
  }
}

async function diagnose(engine: EngineInfo | null) {
  const extension = bundledExtensionDirectory();
  const state = readIpcState(ipcStatePath());
  console.log(`Umbrella ${APP_VERSION}`);
  console.log(`Motore: ${engine ? engine.binaryPath : 'non trovato'}`);
  if (engine) console.log(`Versione motore: ${await engineVersionLabel(engine)}`);
  console.log(`Profilo Chromium: ${profileDirectory()}`);
  console.log(`Dati Umbrella: ${umbrellaDataDir()}`);
  console.log(`Estensione companion: ${existsSync(join(extension, 'manifest.json')) ? extension : 'non compilata (npm run build)'}`);
  console.log(`Estensioni aggiuntive: ${extensionsDirectory()}`);
  console.log(`Avvio automatico del motore: ${engine ? 'pronto' : 'configura UMBRELLA_CHROMIUM o esegui npm run engine:install'}`);
  console.log(`Istanza in esecuzione: ${state && isProcessAlive(state.pid) ? `pid ${state.pid} su 127.0.0.1:${state.port}` : 'no'}`);
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  if (options.help) { console.log(HELP); return 0; }
  if (options.version) { console.log(APP_VERSION); return 0; }

  const engine = resolveEngine();

  if (options.diagnose) {
    await diagnose(engine);
    return engine ? 0 : 1;
  }

  if (options.registerDefault) {
    const result = await applyDefaultBrowserRegistration(process.execPath);
    console.log(result.message ?? (result.isDefault ? 'Umbrella è il browser predefinito.' : 'Registrazione completata.'));
    return result.registered ? 0 : 1;
  }

  if (!engine) {
    console.error('Motore ungoogled-chromium non trovato.');
    console.error('Installa un build di ungoogled-chromium e indicalo con UMBRELLA_CHROMIUM,');
    console.error('oppure esegui `npm run engine:install` per scaricarlo nella cartella dati di Umbrella.');
    return 1;
  }

  const localHtmlUrl = findAssociatedHtmlFileUrl(options.urls);
  const urls = localHtmlUrl
    ? options.urls.filter((url) => findAssociatedHtmlFileUrl([url]) !== localHtmlUrl)
    : options.urls;

  const running = readIpcState();
  if (running && isProcessAlive(running.pid) && running.pid !== process.pid) {
    await forwardToRunningInstance(running.port, running.token, localHtmlUrl ? [localHtmlUrl] : urls);
    return 0;
  }

  const extension = bundledExtensionDirectory();
  if (!existsSync(join(extension, 'manifest.json'))) {
    console.error('Estensione companion non compilata: esegui `npm run build` prima di avviare Umbrella.');
    return 1;
  }

  const service = new UmbrellaService({
    engine,
    bundledExtensionDirectory: extension,
    urls,
    incognito: options.incognito
  });

  const extraArgs = options.headless ? ['--headless=new', '--disable-gpu'] : [];

  let ipc: IpcServer | null = null;
  let closing = false;
  const shutdown = async (code = 0) => {
    if (closing) return;
    closing = true;
    try { await service.shutdown(); } finally {
      await ipc?.close();
      process.exit(code);
    }
  };

  process.on('SIGINT', () => void shutdown(0));
  process.on('SIGTERM', () => void shutdown(0));

  try {
    ipc = await startIpcServer({
      allowedOrigin: COMPANION_EXTENSION_ORIGIN,
      handler: (method, params) => service.handle(method, params)
    });
    writeExtensionRuntimeConfig(extension, { port: ipc.port, token: ipc.token, version: APP_VERSION, startedAt: Date.now() });
    console.log(`[Umbrella] shell ${APP_VERSION} in ascolto su 127.0.0.1:${ipc.port}`);
    await service.startBrowser({ incognito: options.incognito, urls, localHtmlUrl, extraArgs });
    const controller: BrowserController | null = service.browser;
    if (!controller) throw new Error('Il browser non si è avviato.');
    console.log(`[Umbrella] ungoogled-chromium ${controller.browserVersion} avviato (profilo ${profileDirectory()})`);
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        if (!service.isRunning()) { clearInterval(timer); resolve(); }
      }, 1000);
      timer.unref?.();
    });
    await shutdown(0);
  } catch (error) {
    console.error('[Umbrella]', error instanceof Error ? error.message : error);
    await shutdown(1);
  }
  return 0;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop() ?? '')) {
  void main();
}
