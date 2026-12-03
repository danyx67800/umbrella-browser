import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { APP_VERSION, migrateLegacyData } from './paths.ts';

const readPackageVersion = () => (JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8')) as { version: string }).version;

test('the shell, package and extension share one version', () => {
  assert.equal(APP_VERSION, readPackageVersion());
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'extension', 'manifest.json'), 'utf8')) as { version: string };
  assert.equal(manifest.version, APP_VERSION);
});

test('legacy Electron data is adopted only once', () => {
  const previous = process.env.APPDATA;
  const roaming = mkdtempSync(join(tmpdir(), 'umbrella-roaming-'));
  const legacy = join(roaming, 'umbrella-browser', 'Umbrella');
  mkdirSync(legacy, { recursive: true });
  writeFileSync(join(legacy, 'browser-data.json'), JSON.stringify({ version: 6, bookmarks: [] }), 'utf8');
  process.env.APPDATA = roaming;
  try {
    const target = mkdtempSync(join(tmpdir(), 'umbrella-target-'));
    const adopted = migrateLegacyData({ targetDirectory: target });
    assert.equal(adopted, legacy);
    assert.ok(readFileSync(join(target, 'browser-data.json'), 'utf8').includes('bookmarks'));
    // A second run keeps the existing database untouched.
    assert.equal(migrateLegacyData({ targetDirectory: target }), null);
  } finally {
    if (previous === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previous;
  }
});

test('migration does nothing when no legacy profile exists', () => {
  const previous = process.env.APPDATA;
  process.env.APPDATA = mkdtempSync(join(tmpdir(), 'umbrella-empty-'));
  try {
    const target = mkdtempSync(join(tmpdir(), 'umbrella-target-'));
    assert.equal(migrateLegacyData({ targetDirectory: target }), null);
  } finally {
    if (previous === undefined) delete process.env.APPDATA;
    else process.env.APPDATA = previous;
  }
});
