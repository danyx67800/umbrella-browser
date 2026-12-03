import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import {
  MAX_EXTENSION_BYTES,
  buildCrxDownloadUrl,
  extractZipFromCrx,
  parseChromeWebStoreExtensionId,
  readZipEntries,
  resolveExtensionDisplayName
} from './crx.ts';

type TestEntry = { name: string; data: Buffer; deflate?: boolean };

function buildZip(entries: TestEntry[]) {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    const raw = entry.deflate ? deflateRawSync(entry.data) : entry.data;
    const method = entry.deflate ? 8 : 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(raw.length, 18);
    local.writeUInt32LE(entry.data.length, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, raw);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(raw.length, 20);
    central.writeUInt32LE(entry.data.length, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);

    offset += local.length + name.length + raw.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function buildCrx3(zip: Buffer) {
  const header = Buffer.alloc(12 + 4);
  header.write('Cr24', 0, 'latin1');
  header.writeUInt32LE(3, 4);
  header.writeUInt32LE(4, 8);
  header.write('test', 12, 'latin1');
  return Buffer.concat([header, zip]);
}


test('parses extension ids from store links', () => {
  const id = 'cjpalhdlnbpafiamejdnhcphjbkeiagm';
  assert.equal(parseChromeWebStoreExtensionId(id), id);
  assert.equal(parseChromeWebStoreExtensionId(`https://chromewebstore.google.com/detail/ublock-origin/${id}`), id);
  assert.equal(parseChromeWebStoreExtensionId(`https://chrome.google.com/webstore/detail/name/${id}?hl=it`), id);
  assert.equal(parseChromeWebStoreExtensionId(`https://chromewebstore.google.com/detail/x?hl=it&id=${id}`), id);
  assert.equal(parseChromeWebStoreExtensionId('https://example.com/detail/cjpalhdlnbpafiamejdnhcphjbkeiagm'), null);
  assert.equal(parseChromeWebStoreExtensionId('https://chromewebstore.google.com/detail/%E0%A4%A'), null);
  assert.equal(parseChromeWebStoreExtensionId('not an id'), null);
  assert.equal(parseChromeWebStoreExtensionId(''), null);
});

test('builds the official CRX download url', () => {
  const url = new URL(buildCrxDownloadUrl('cjpalhdlnbpafiamejdnhcphjbkeiagm'));
  assert.equal(url.origin, 'https://clients2.google.com');
  assert.equal(url.searchParams.get('x'), 'id=cjpalhdlnbpafiamejdnhcphjbkeiagm&uc');
  assert.throws(() => buildCrxDownloadUrl('../../etc'));
});

test('reads CRX3 packages and inflates deflated entries', () => {
  const manifest = Buffer.from(JSON.stringify({ manifest_version: 3, name: 'Test' }), 'utf8');
  const icon = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  const zip = buildZip([
    { name: 'manifest.json', data: manifest },
    { name: 'icons/icon.png', data: icon, deflate: true },
    { name: 'assets/', data: Buffer.alloc(0) }
  ]);
  const entries = readZipEntries(extractZipFromCrx(buildCrx3(zip)));
  assert.deepEqual(entries.map((entry) => entry.path), ['manifest.json', 'icons/icon.png']);
  assert.equal(entries[0].data.toString('utf8'), manifest.toString('utf8'));
  assert.deepEqual([...entries[1].data], [...icon]);
});

test('rejects path traversal and invalid archives', () => {
  const zip = buildZip([{ name: '../evil.txt', data: Buffer.from('x') }]);
  assert.throws(() => readZipEntries(zip), /percorso non sicuro/);
  assert.throws(() => readZipEntries(buildZip([{ name: '/etc/passwd', data: Buffer.from('x') }])), /percorso non sicuro/);
  assert.throws(() => extractZipFromCrx(Buffer.from('not a crx')), /CRX/);
  assert.throws(() => readZipEntries(Buffer.from('broken zip file content')), /ZIP/);
});

test('resolves localized extension names', () => {
  const files = [
    { path: 'manifest.json', data: Buffer.from('{}') },
    { path: '_locales/it/messages.json', data: Buffer.from(JSON.stringify({ extName: { message: 'Nome italiano' } })) }
  ];
  assert.equal(
    resolveExtensionDisplayName({ name: '__MSG_extName__', default_locale: 'it' }, files),
    'Nome italiano'
  );
  assert.equal(resolveExtensionDisplayName({ name: 'Plain name' }, files), 'Plain name');
  assert.equal(resolveExtensionDisplayName({ name: '__MSG_missing__', default_locale: 'it' }, files), '__MSG_missing__');
});

test('enforces the total size limit', () => {
  const zip = buildZip([{ name: 'big.bin', data: Buffer.alloc(2048) }]);
  assert.throws(() => readZipEntries(zip, { maxTotalBytes: 1024 }), /dimensione massima/);
  assert.ok(MAX_EXTENSION_BYTES > 1024 * 1024);
});
