import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { ENGINE_ENV_VAR } from '../engine.ts';
import { engineDirectory } from '../paths.ts';

/**
 * Installs the browser engine. Umbrella does not embed Chromium: it downloads
 * a portable ungoogled-chromium build into its own folder and launches it.
 */
const RELEASE_API = 'https://api.github.com/repos/ungoogled-software/ungoogled-chromium-windows/releases/latest';

type Asset = { name: string; browser_download_url: string; size: number };

async function findPortableAsset(): Promise<Asset> {
  const response = await fetch(RELEASE_API, {
    headers: { accept: 'application/vnd.github+json', 'user-agent': 'Umbrella/0.4.11 engine install' },
    signal: AbortSignal.timeout(30_000)
  });
  if (!response.ok) throw new Error(`GitHub ha risposto ${response.status}.`);
  const release = await response.json() as { assets?: Asset[] };
  const assets = release.assets ?? [];
  const portable = assets.find((asset) => /_windows_x64\.zip$/i.test(asset.name))
    ?? assets.find((asset) => /windows.*x64.*\.zip$/i.test(asset.name));
  if (!portable) throw new Error('La release non pubblica un archivio portable x64.');
  return portable;
}

async function download(asset: Asset, destination: string) {
  const response = await fetch(asset.browser_download_url, {
    headers: { 'user-agent': 'Umbrella/0.4.11 engine install' },
    signal: AbortSignal.timeout(15 * 60_000)
  });
  if (!response.ok || !response.body) throw new Error(`Download non riuscito (${response.status}).`);
  await pipeline(Readable.fromWeb(response.body as never), createWriteStream(destination));
  const size = statSync(destination).size;
  if (asset.size && size !== asset.size) throw new Error(`Archivio incompleto: ${size} byte su ${asset.size}.`);
}

function expand(archive: string, destination: string) {
  const script = `Expand-Archive -LiteralPath '${archive.replace(/'/g, "''")}' -DestinationPath '${destination.replace(/'/g, "''")}' -Force`;
  return new Promise<void>((resolve, reject) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], { windowsHide: true });
    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on('error', reject);
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(stderr.trim() || `Espansione terminata con codice ${code}.`)));
  });
}

function findChromeExecutable(root: string, depth = 0): string | null {
  if (depth > 3) return null;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    if (entry.isFile() && /^chrome\.exe$/i.test(entry.name)) return path;
    if (entry.isDirectory()) {
      const found = findChromeExecutable(path, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

async function main() {
  if (process.platform !== 'win32') {
    console.error('[umbrella] Il download automatico del motore è previsto per Windows x64.');
    process.exitCode = 1;
    return;
  }
  console.log('[umbrella] Ricerca dell’ultima release di ungoogled-chromium…');
  const asset = await findPortableAsset();
  const archive = join(tmpdir(), `umbrella-${Date.now()}-${asset.name}`);
  console.log(`[umbrella] Scarico ${asset.name} (${(asset.size / 1024 / 1024).toFixed(0)} MB)…`);
  await download(asset, archive);

  const target = engineDirectory();
  rmSync(target, { recursive: true, force: true });
  mkdirSync(target, { recursive: true });
  console.log('[umbrella] Estrazione…');
  await expand(archive, target);
  rmSync(archive, { force: true });

  const executable = findChromeExecutable(target);
  if (!executable) throw new Error('Archivio estratto senza chrome.exe: verifica la release.');
  console.log(`[umbrella] Motore installato: ${executable}`);
  console.log(`[umbrella] Puoi anche indicarlo con ${ENGINE_ENV_VAR}=<percorso>\\chrome.exe`);
  if (!existsSync(executable)) process.exitCode = 1;
}

void main().catch((error) => {
  console.error('[umbrella]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
