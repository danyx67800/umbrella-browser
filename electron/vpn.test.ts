import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  WireGuardVpnManager,
  assessWireGuardTunnel,
  detectVpnCountry,
  hasRecentWireGuardHandshake,
  parseLatestHandshake,
  parseWireGuardConfig,
  parseWireGuardServiceRunning,
  parseWireGuardServiceState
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

const testProtector = {
  isAvailable: () => true,
  encrypt: (plain: string) => Buffer.from(Buffer.from(plain, 'utf8').toString('base64'), 'utf8'),
  decrypt: (encrypted: Buffer) => Buffer.from(encrypted.toString('utf8'), 'base64').toString('utf8')
};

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
  assert.equal(parseWireGuardServiceState('STATO : 1  STOPPED'), false);
  assert.equal(parseWireGuardServiceState('STATO : 2  START_PENDING'), true);
  assert.equal(parseWireGuardServiceState('STATO : 3  STOP_PENDING'), true);
  assert.equal(parseWireGuardServiceState('STATE : 1  RUNNING'), null);
  assert.equal(parseWireGuardServiceState('STATE : 4  STOPPED'), null);
  assert.equal(parseWireGuardServiceState('STATE : 2  START_PENDING'), true);
  assert.equal(parseWireGuardServiceState('STATE : 3  STOP_PENDING'), true);
  assert.equal(parseWireGuardServiceState('STATE : 4  RUNNING'), true);
  assert.equal(parseWireGuardServiceState('STATE : 5  CONTINUE_PENDING'), true);
  assert.equal(parseWireGuardServiceState('STATE : 6  PAUSE_PENDING'), true);
  assert.equal(parseWireGuardServiceState('STATE : 7  PAUSED'), true);
  assert.equal(parseWireGuardServiceState('output incompleto'), null);
  assert.equal(parseWireGuardServiceState('errore generico'), null);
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

test('accepts only recent, non-future WireGuard handshakes', () => {
  const now = 1_800_000_000_000;
  const nowSeconds = Math.floor(now / 1000);
  assert.equal(hasRecentWireGuardHandshake(nowSeconds - 30, now), true);
  assert.equal(hasRecentWireGuardHandshake(nowSeconds - 300, now), true);
  assert.equal(hasRecentWireGuardHandshake(nowSeconds - 301, now), false);
  assert.equal(hasRecentWireGuardHandshake(nowSeconds + 1, now), false);
  assert.equal(hasRecentWireGuardHandshake(0, now), false);
  assert.equal(hasRecentWireGuardHandshake(Number.NaN, now), false);
});

test('distinguishes an active adapter from a verified peer handshake', () => {
  const now = 1_800_000_000_000;
  const activeAdapter = assessWireGuardTunnel({
    serviceRunning: true, adapterUp: true, handshakeTimestamp: 0,
    startedAt: now - 5_000, now
  });
  assert.deepEqual(activeAdapter, { connected: true, handshakeVerified: false, connectionStalled: false });

  const verifiedPeer = assessWireGuardTunnel({
    serviceRunning: true, adapterUp: false, handshakeTimestamp: Math.floor(now / 1000) - 5,
    startedAt: now - 5_000, now
  });
  assert.deepEqual(verifiedPeer, { connected: true, handshakeVerified: true, connectionStalled: false });

  const stalled = assessWireGuardTunnel({
    serviceRunning: true, adapterUp: false, handshakeTimestamp: 0,
    startedAt: now - 46_000, now
  });
  assert.deepEqual(stalled, { connected: false, handshakeVerified: false, connectionStalled: true });

  const serviceStopped = assessWireGuardTunnel({
    serviceRunning: false, adapterUp: true, handshakeTimestamp: Math.floor(now / 1000),
    startedAt: now - 60_000, now
  });
  assert.deepEqual(serviceStopped, { connected: false, handshakeVerified: false, connectionStalled: false });
});

test('stores new VPN profiles encrypted and exports their configuration only through the manager', async () => {
  const root = await mkdtemp(join(tmpdir(), 'umbrella-vpn-encrypted-'));
  try {
    const sourcePath = join(root, 'proton-nl.conf');
    await writeFile(sourcePath, validConfig, 'utf8');
    const manager = new WireGuardVpnManager(root, 'win32', {}, testProtector);
    const profile = await manager.importProfile(sourcePath);
    const directory = join(root, 'vpn', 'profiles');
    const entries = await readdir(directory);
    assert.ok(entries.includes(`${profile.id}.conf.enc`));
    assert.ok(!entries.includes(`${profile.id}.conf`));
    const encrypted = await readFile(join(directory, `${profile.id}.conf.enc`));
    assert.notEqual(encrypted.toString('utf8'), validConfig);
    assert.equal(encrypted.toString('utf8').includes('PrivateKey'), false);

    const profiles = await manager.listProfiles();
    assert.equal(profiles.length, 1);
    assert.equal(profiles[0]?.id, profile.id);
    assert.equal('configPath' in (profiles[0] ?? {}), false);

    const backupProfiles = await manager.exportProfilesForBackup();
    assert.equal(backupProfiles.length, 1);
    assert.equal(backupProfiles[0]?.config, validConfig);

    const importedRoot = await mkdtemp(join(tmpdir(), 'umbrella-vpn-restore-'));
    try {
      const restored = new WireGuardVpnManager(importedRoot, 'win32', {}, testProtector);
      assert.equal(await restored.importProfilesFromBackup(backupProfiles), 1);
      const restoredProfiles = await restored.exportProfilesForBackup();
      assert.equal(restoredProfiles[0]?.config, validConfig);
    } finally {
      await rm(importedRoot, { recursive: true, force: true });
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('migrates a legacy plaintext profile only after verifying its encrypted replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'umbrella-vpn-migrate-'));
  try {
    const directory = join(root, 'vpn', 'profiles');
    await mkdir(directory, { recursive: true });
    const id = '12345678-1234-1234-1234-123456789abc';
    await writeFile(join(directory, `${id}.conf`), validConfig, 'utf8');
    await writeFile(join(directory, `${id}.json`), JSON.stringify({
      id, name: 'Legacy NL', endpoint: 'nl-free-123.protonvpn.net:51820',
      country: null, createdAt: 123, routesIPv4: true, routesIPv6: true
    }), 'utf8');

    const manager = new WireGuardVpnManager(root, 'win32', {}, testProtector);
    const profiles = await manager.listProfiles();
    assert.equal(profiles.length, 1);
    assert.ok(profiles[0]?.id === id);
    assert.equal((await readFile(join(directory, `${id}.conf.enc`))).toString('utf8').includes('PrivateKey'), false);
    await assert.rejects(readFile(join(directory, `${id}.conf`)));
    assert.equal((await manager.exportProfilesForBackup())[0]?.config, validConfig);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('refuses to import a new VPN profile if OS-backed encryption is unavailable', async () => {
  const root = await mkdtemp(join(tmpdir(), 'umbrella-vpn-no-crypto-'));
  try {
    const sourcePath = join(root, 'profile.conf');
    await writeFile(sourcePath, validConfig, 'utf8');
    const manager = new WireGuardVpnManager(root, 'win32', {}, null);
    await assert.rejects(manager.importProfile(sourcePath), /crittografia del sistema non è disponibile/);
    const directory = join(root, 'vpn', 'profiles');
    await assert.rejects(readdir(directory));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('removes stale plaintext tunnel files only after Windows confirms the service is stopped', async () => {
  for (const serviceState of [false, true, null] as const) {
    const root = await mkdtemp(join(tmpdir(), 'umbrella-vpn-stale-'));
    try {
      const activeDirectory = join(root, 'vpn', 'active');
      await mkdir(activeDirectory, { recursive: true });
      const configPath = join(activeDirectory, 'UmbrellaVPN.conf');
      const metadataPath = join(root, 'vpn', 'active-profile.json');
      await writeFile(configPath, validConfig, 'utf8');
      await writeFile(metadataPath, JSON.stringify({ id: 'legacy-id', startedAt: 123 }), 'utf8');

      const manager = new WireGuardVpnManager(root, 'win32', {}, testProtector, () => serviceState);
      await manager.getStatus();

      if (serviceState === false) {
        await assert.rejects(readFile(configPath));
        await assert.rejects(readFile(metadataPath));
      } else {
        assert.equal(await readFile(configPath, 'utf8'), validConfig);
        assert.equal(JSON.parse(await readFile(metadataPath, 'utf8')).id, 'legacy-id');
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
});

test('does not start a second tunnel when Windows cannot determine service state', async () => {
  const root = await mkdtemp(join(tmpdir(), 'umbrella-vpn-unknown-service-'));
  try {
    const wireGuardDirectory = join(root, 'WireGuard');
    await mkdir(wireGuardDirectory, { recursive: true });
    await writeFile(join(wireGuardDirectory, 'wireguard.exe'), '', 'utf8');
    const sourcePath = join(root, 'profile.conf');
    await writeFile(sourcePath, validConfig, 'utf8');
    const manager = new WireGuardVpnManager(root, 'win32', { ProgramFiles: root }, testProtector, () => null);
    const profile = await manager.importProfile(sourcePath);
    const result = await manager.connect(profile.id);
    assert.equal(result.ok, false);
    assert.match(result.message, /Non avvio un secondo tunnel/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
