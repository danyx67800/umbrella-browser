import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { protectWireGuardConfig, unprotectWireGuardConfig, writeWireGuardDpapiConfig } from './wireguard-dpapi.ts';

test('creates a WireGuard-compatible machine-scoped .conf.dpapi blob', { skip: process.platform !== 'win32' }, async () => {
  const config = [
    '[Interface]',
    'PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    'Address = 10.2.0.2/32',
    '',
    '[Peer]',
    'PublicKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=',
    'AllowedIPs = 0.0.0.0/0, ::/0',
    'Endpoint = vpn.example.test:51820',
    '# Unicode comment: configurazione protetta'
  ].join('\n');

  const encrypted = await protectWireGuardConfig(config, 'UmbrellaVPN');
  assert.ok(encrypted.length > 16);
  assert.equal(encrypted.toString('utf8').includes('PrivateKey'), false);
  assert.equal(await unprotectWireGuardConfig(encrypted, 'UmbrellaVPN'), config);
});

test('rejects a DPAPI blob when the requested tunnel description differs', { skip: process.platform !== 'win32' }, async () => {
  const encrypted = await protectWireGuardConfig('[Interface]\nPrivateKey = test', 'UmbrellaVPN');
  await assert.rejects(unprotectWireGuardConfig(encrypted, 'AnotherTunnel'), /description does not match|DPAPI|WireGuard/i);
});

test('rejects invalid data and invalid tunnel names before launching PowerShell', async () => {
  await assert.rejects(protectWireGuardConfig('', 'UmbrellaVPN'), /vuota|limite/);
  await assert.rejects(protectWireGuardConfig('[Interface]', '../UmbrellaVPN'), /Nome del tunnel/);
  await assert.rejects(unprotectWireGuardConfig(Buffer.alloc(2), 'UmbrellaVPN'), /non è valido/);
});

test('writes only a round-trip-verified protected tunnel config', async () => {
  const root = await mkdtemp(join(tmpdir(), 'umbrella-wireguard-dpapi-'));
  const config = '[Interface]\\nPrivateKey = never-write-this-in-plaintext';
  const file = join(root, 'UmbrellaVPN.conf.dpapi');
  const protector = {
    protect: async (plain: string, name: string) => Buffer.from(`${name}: ${Buffer.from(plain, 'utf8').toString('base64')}`, 'utf8'),
    unprotect: async (encrypted: Buffer, name: string) => {
      const prefix = `${name}: `;
      const value = encrypted.toString('utf8');
      if (!value.startsWith(prefix)) throw new Error('description mismatch');
      return Buffer.from(value.slice(prefix.length), 'base64').toString('utf8');
    }
  };

  try {
    await writeWireGuardDpapiConfig(file, config, 'UmbrellaVPN', protector);
    const saved = await readFile(file);
    assert.equal(saved.toString('utf8').includes('PrivateKey'), false);
    assert.equal(await protector.unprotect(saved, 'UmbrellaVPN'), config);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('does not write a tunnel config when protected round-trip verification fails', async () => {
  const root = await mkdtemp(join(tmpdir(), 'umbrella-wireguard-dpapi-invalid-'));
  const file = join(root, 'UmbrellaVPN.conf.dpapi');
  const protector = {
    protect: async () => Buffer.from('not-a-valid-config'),
    unprotect: async () => '[Interface]\\nPrivateKey = different'
  };

  try {
    await assert.rejects(
      writeWireGuardDpapiConfig(file, '[Interface]\\nPrivateKey = original', 'UmbrellaVPN', protector),
      /Verifica del file DPAPI/
    );
    await assert.rejects(readFile(file));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
