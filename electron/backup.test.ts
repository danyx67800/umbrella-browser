import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackup, mergeImportedSettings, parseBackup, serializeBackup } from './backup.ts';

// In the app these come from Electron safeStorage; here they only prove the
// format round-trips, so base64 is enough.
const encrypt = (plain: string) => Buffer.from(plain, 'utf8').toString('base64');
const decrypt = (payload: string) => Buffer.from(payload, 'base64').toString('utf8');

const contents = {
  settings: { theme: 'light', tabSuspendAfterMinutes: 15 },
  bookmarks: [{ id: 'b1', title: 'Esempio', url: 'https://example.com' }],
  history: [{ id: 'h1', url: 'https://example.com', visitedAt: 1 }],
  startPageShortcuts: [{ id: 's1', title: 'Esempio', url: 'https://example.com' }],
  vpnProfiles: [{ name: 'Proton NL', config: '[Interface]\nPrivateKey = test', meta: { country: 'NL' } }]
};

test('esporta e reimporta lo stesso contenuto', () => {
  const backup = createBackup(contents, 1234);
  const restored = parseBackup(serializeBackup(backup, encrypt), decrypt);
  assert.equal(restored.createdAt, 1234);
  assert.deepEqual(restored.bookmarks, contents.bookmarks);
  assert.deepEqual(restored.history, contents.history);
  assert.deepEqual(restored.vpnProfiles, contents.vpnProfiles);
  assert.deepEqual(restored.settings, contents.settings);
});

test('il file esportato non contiene i dati in chiaro', () => {
  const raw = serializeBackup(createBackup(contents), encrypt);
  assert.equal(raw.includes('example.com'), false);
  assert.equal(raw.includes('PrivateKey'), false);
});

test('rifiuta file che non sono backup Umbrella', () => {
  assert.throws(() => parseBackup('{"hello":true}', decrypt), /non è un backup/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'umbrella-backup', version: 99, encrypted: 'x' }), decrypt), /versione/);
  assert.throws(() => parseBackup(JSON.stringify({ format: 'umbrella-backup', version: 1 }), decrypt), /cifrati/);
});

test('scarta i profili VPN malformati', () => {
  const backup = createBackup({ ...contents, vpnProfiles: [{ name: 'ok', config: 'x', meta: {} }, { name: 'no' }] as never });
  const restored = parseBackup(serializeBackup(backup, encrypt), decrypt);
  assert.equal(restored.vpnProfiles.length, 1);
});

test('importa solo valori semplici già presenti nelle impostazioni', () => {
  const current = { theme: 'dark', tabSuspendAfterMinutes: 30, sitePermissions: {} as Record<string, boolean> };
  const merged = mergeImportedSettings(current, {
    theme: 'light',
    tabSuspendAfterMinutes: '60',
    sitePermissions: { 'https://evil.test': true },
    unknownKey: true
  });
  assert.equal(merged.theme, 'light');
  assert.equal(merged.tabSuspendAfterMinutes, 30);
  assert.deepEqual(merged.sitePermissions, {});
  assert.equal('unknownKey' in merged, false);
});
