import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectVpnCountry,
  parseLatestHandshake,
  parseWireGuardConfig,
  parseWireGuardServiceRunning
} from './vpn.ts';

const validConfig = `# Generated WireGuard profile
[Interface]
PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
Address = 10.2.0.2/32
DNS = 10.2.0.1

[Peer]
PublicKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = nl-free-123.protonvpn.net:51820
PersistentKeepalive = 25
`;

test('parses a standard full-tunnel WireGuard profile', () => {
  const parsed = parseWireGuardConfig(validConfig);
  assert.equal(parsed.endpoint, 'nl-free-123.protonvpn.net:51820');
  assert.deepEqual(parsed.interfaceAddress, ['10.2.0.2/32']);
  assert.deepEqual(parsed.dns, ['10.2.0.1']);
  assert.equal(parsed.routesIPv4, true);
  assert.equal(parsed.routesIPv6, true);
});

test('flags an IPv4-only profile so UI can warn about IPv6 routing', () => {
  const parsed = parseWireGuardConfig(validConfig.replace(', ::/0', ''));
  assert.equal(parsed.routesIPv4, true);
  assert.equal(parsed.routesIPv6, false);
});

test('rejects custom command directives', () => {
  assert.throws(() => parseWireGuardConfig(validConfig.replace('PersistentKeepalive = 25', 'PostUp = powershell.exe')),
    /non è supportata/);
});

test('rejects incomplete or invalid WireGuard keys', () => {
  assert.throws(() => parseWireGuardConfig(validConfig.replace('PrivateKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', 'PrivateKey = invalid')),
    /Chiave privata/);
});

test('detects a country from an imported configuration name or endpoint', () => {
  assert.equal(detectVpnCountry('nl-free-123.conf', 'nl-free-123.protonvpn.net:51820')?.name, 'Paesi Bassi');
  assert.equal(detectVpnCountry('random-profile.conf', 'unknown.example:51820'), null);
});

test('parses WireGuard Windows service state and peer handshake timestamps', () => {
  assert.equal(parseWireGuardServiceRunning('SERVICE_NAME: WireGuardTunnel$UmbrellaVPN\r\n        STATE              : 4  RUNNING'), true);
  assert.equal(parseWireGuardServiceRunning('NOME_SERVIZIO : WireGuardTunnel$UmbrellaVPN\r\n        STATO                  : 4  RUNNING \r\n                                (STOPPABLE, NOT_PAUSABLE, ACCEPTS_SHUTDOWN)'), true);
  assert.equal(parseWireGuardServiceRunning('STATO : 1  STOPPED'), false);
  assert.equal(parseWireGuardServiceRunning('STATE : 1 STOPPED'), false);
  assert.equal(parseLatestHandshake('peer-key\t1760000000\r\n'), 1760000000);
  assert.equal(parseLatestHandshake('peer-key\t0\r\n'), 0);
});


test('rejects configuration command hooks and unknown options rather than executing them', () => {
  assert.throws(() => parseWireGuardConfig(validConfig.replace('PersistentKeepalive = 25', 'PostDown = cmd.exe')), /non è supportata/);
  assert.throws(() => parseWireGuardConfig(validConfig.replace('PersistentKeepalive = 25', 'UnknownOption = value')), /non è supportata/);
});

test('rejects a malformed pre-shared key and duplicate peer sections', () => {
  assert.throws(() => parseWireGuardConfig(validConfig.replace('PersistentKeepalive = 25', 'PresharedKey = invalid')), /precondivisa/);
  assert.throws(() => parseWireGuardConfig(`${validConfig}\n[Peer]\nPublicKey = AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=\nAllowedIPs = 10.0.0.0/8\nEndpoint = second.example:51820\n`), /un solo server peer/);
});
