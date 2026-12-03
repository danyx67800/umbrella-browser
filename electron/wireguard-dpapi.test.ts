import assert from 'node:assert/strict';
import test from 'node:test';
import { protectWireGuardConfig, unprotectWireGuardConfig } from './wireguard-dpapi.ts';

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
