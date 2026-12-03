import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildFilterEngine } from '../adblock.ts';
import { installationRoot } from '../paths.ts';

/**
 * `npm run adblock:build` compiles the filter lists into the serialized engine
 * the shell loads at startup. Lists are fetched at build time only: the
 * installed browser never downloads filter lists by itself.
 */
const LISTS = [
  { name: 'EasyList', url: 'https://easylist.to/easylist/easylist.txt' },
  { name: 'EasyPrivacy', url: 'https://easylist.to/easylist/easyprivacy.txt' }
];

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

  const startedAt = Date.now();
  const engine = buildFilterEngine(sources.map((source) => source.text));
  const serialized = engine.serialize();
  const targetDirectory = join(installationRoot(), 'data');
  mkdirSync(targetDirectory, { recursive: true });
  writeFileSync(join(targetDirectory, 'adblock-engine.bin'), serialized);
  const filterCount = sources.reduce((total, source) => total
    + source.text.split(/\r?\n/).filter((line) => {
      const trimmed = line.trim();
      return trimmed && !trimmed.startsWith('!') && !trimmed.startsWith('[');
    }).length, 0);
  writeFileSync(
    join(targetDirectory, 'NOTICE.md'),
    [
      '# Filter lists',
      '',
      'The engine in `adblock-engine.bin` is generated from EasyList and EasyPrivacy,',
      'published under CC BY-SA 3.0: https://easylist.to/',
      '',
      `Generated: ${new Date().toISOString()}`,
      `Lists: ${sources.map((source) => source.name).join(', ')}`,
      `Filter lines: ${filterCount}`,
      `Serialized size: ${(serialized.length / 1024).toFixed(0)} KB`
    ].join('\n'),
    'utf8'
  );
  console.log(`[umbrella] motore di filtri compilato: ${filterCount} righe, ${(serialized.length / 1024).toFixed(0)} KB, ${Date.now() - startedAt} ms`);
  console.log('[umbrella] scritto in data/adblock-engine.bin');
}

void main();
