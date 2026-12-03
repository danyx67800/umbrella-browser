import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { installationRoot } from '../paths.ts';

/**
 * Builds `dist/Umbrella`, the portable folder users download: the shell, the
 * built interface, the filter engine and the launcher. The ungoogled-chromium
 * binary is installed by `npm run engine:install` (or copied next to the
 * launcher).
 */
const root = installationRoot();
const distribution = join(root, 'dist', 'Umbrella');

if (!existsSync(join(root, 'ui', 'newtab.html'))) {
  console.error('[umbrella] Compila prima l’interfaccia con `npm run build`.');
  process.exit(1);
}
if (!existsSync(join(root, 'data', 'adblock-engine.bin'))) {
  console.error('[umbrella] Compila prima i filtri con `npm run adblock:build`.');
  process.exit(1);
}

rmSync(distribution, { recursive: true, force: true });
mkdirSync(distribution, { recursive: true });

for (const entry of ['runtime', 'ui', 'data']) {
  cpSync(join(root, entry), join(distribution, entry), { recursive: true });
}
for (const file of ['package.json', 'README.md', 'MIGRATION.md', 'SECURITY.md', 'VPN_SETUP.md']) {
  if (existsSync(join(root, file))) cpSync(join(root, file), join(distribution, file));
}
if (existsSync(join(root, 'resources'))) cpSync(join(root, 'resources'), join(distribution, 'resources'), { recursive: true });

writeFileSync(
  join(distribution, 'Umbrella.cmd'),
  [
    '@echo off',
    'setlocal',
    'cd /d "%~dp0"',
    'node "runtime\\cli.ts" %*',
    ''
  ].join('\r\n'),
  'utf8'
);

const pkg = JSON.parse(readFileSync(join(distribution, 'package.json'), 'utf8')) as { version: string };
writeFileSync(
  join(distribution, 'INSTALL.txt'),
  [
    `Umbrella ${pkg.version} — distribuzione portable`,
    '',
    '1. Installa Node.js 24 o successivo.',
    '2. Esegui `npm install --omit=dev` in questa cartella (serve per Discord Activity e per il motore di filtri).',
    '3. Installa il motore: `npm run engine:install` oppure copia un build',
    '   ungoogled-chromium Windows x64 in `engine\\chrome.exe` e imposta UMBRELLA_CHROMIUM.',
    '4. Avvia `Umbrella.cmd` (o `Umbrella.cmd https://esempio.com`).',
    '',
    'I dati restano in %LOCALAPPDATA%\\Umbrella: profilo Chromium, preferiti,',
    'cronologia e impostazioni non vengono toccati dagli aggiornamenti.',
    ''
  ].join('\r\n'),
  'utf8'
);

console.log(`[umbrella] Distribuzione pronta in ${distribution}`);
