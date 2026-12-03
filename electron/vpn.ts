import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const TUNNEL_NAME = 'UmbrellaVPN';
const SERVICE_NAME = `WireGuardTunnel$${TUNNEL_NAME}`;
const CONFIG_LIMIT_BYTES = 128 * 1024;

export type VpnCountry = { code: string; name: string; flag: string };
export type VpnProfileInfo = {
  id: string;
  name: string;
  endpoint: string;
  country: VpnCountry | null;
  createdAt: number;
  routesIPv4: boolean;
  routesIPv6: boolean;
};
export type VpnStatus = {
  supported: boolean;
  installed: boolean;
  state: 'unsupported' | 'needs-wireguard' | 'needs-profile' | 'disconnected' | 'connecting' | 'connected';
  connected: boolean;
  connectionStalled: boolean;
  profiles: VpnProfileInfo[];
  activeProfileId: string | null;
  externalIp: string | null;
  warning: string | null;
  error: string | null;
};

type ParsedConfig = {
  endpoint: string;
  interfaceAddress: string[];
  dns: string[];
  routesIPv4: boolean;
  routesIPv6: boolean;
};

type StoredProfile = VpnProfileInfo & { configPath: string };

const COUNTRIES: VpnCountry[] = [
  { code: 'it', name: 'Italia', flag: '🇮🇹' },
  { code: 'de', name: 'Germania', flag: '🇩🇪' },
  { code: 'nl', name: 'Paesi Bassi', flag: '🇳🇱' },
  { code: 'us', name: 'Stati Uniti', flag: '🇺🇸' },
  { code: 'jp', name: 'Giappone', flag: '🇯🇵' },
  { code: 'ro', name: 'Romania', flag: '🇷🇴' },
  { code: 'pl', name: 'Polonia', flag: '🇵🇱' },
  { code: 'no', name: 'Norvegia', flag: '🇳🇴' },
  { code: 'ch', name: 'Svizzera', flag: '🇨🇭' },
  { code: 'sg', name: 'Singapore', flag: '🇸🇬' },
  { code: 'mx', name: 'Messico', flag: '🇲🇽' },
  { code: 'ca', name: 'Canada', flag: '🇨🇦' },
  { code: 'gb', name: 'Regno Unito', flag: '🇬🇧' }
];

function decodeWireGuardKey(value: string) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(value)) return false;
  try { return Buffer.from(value, 'base64').length === 32; } catch { return false; }
}

function validateEndpoint(value: string) {
  const match = value.match(/^(?:\[[0-9a-fA-F:]+\]|[a-zA-Z0-9.-]+):(\d{1,5})$/);
  if (!match) return false;
  const port = Number(match[1]);
  return port >= 1 && port <= 65535;
}

/** Parse only the standard, declarative WireGuard fields. Script hooks and unknown options are rejected. */
export function parseWireGuardConfig(raw: string): ParsedConfig {
  if (typeof raw !== 'string' || Buffer.byteLength(raw, 'utf8') > CONFIG_LIMIT_BYTES) {
    throw new Error('Il file di configurazione è vuoto o supera il limite di 128 KB.');
  }

  const interfaceValues = new Map<string, string[]>();
  const peerValues = new Map<string, string[]>();
  let section: 'interface' | 'peer' | null = null;
  let peerCount = 0;

  for (const [index, rawLine] of raw.replace(/^\uFEFF/, '').split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (/^\[interface\]$/i.test(line)) {
      if (section !== null || interfaceValues.size > 0) throw new Error('Il file deve contenere una sola sezione [Interface], prima dei peer.');
      section = 'interface';
      continue;
    }
    if (/^\[peer\]$/i.test(line)) {
      if (section === null) throw new Error(`Sezione [Peer] senza [Interface] (riga ${index + 1}).`);
      section = 'peer';
      peerCount += 1;
      if (peerCount > 1) throw new Error('Umbrella accetta un solo server peer per profilo WireGuard.');
      continue;
    }
    const separator = line.indexOf('=');
    if (separator <= 0 || !section) throw new Error(`Riga di configurazione non valida (${index + 1}).`);
    const key = line.slice(0, separator).trim();
    const value = line.slice(separator + 1).trim();
    if (!value || /[\r\n\0]/.test(value)) throw new Error(`Valore non valido per ${key} (riga ${index + 1}).`);

    const allowed = section === 'interface'
      ? new Set(['PrivateKey', 'Address', 'DNS', 'ListenPort', 'MTU'])
      : new Set(['PublicKey', 'PresharedKey', 'AllowedIPs', 'Endpoint', 'PersistentKeepalive']);
    if (!allowed.has(key)) {
      throw new Error(`L'opzione "${key}" non è supportata. Le direttive personalizzate non vengono eseguite da Umbrella.`);
    }
    const target = section === 'interface' ? interfaceValues : peerValues;
    const values = target.get(key) ?? [];
    values.push(value);
    target.set(key, values);
  }

  const privateKeys = interfaceValues.get('PrivateKey') ?? [];
  const peerKeys = peerValues.get('PublicKey') ?? [];
  const endpoints = peerValues.get('Endpoint') ?? [];
  const privateKey = privateKeys[0];
  const peerKey = peerKeys[0];
  const endpoint = endpoints[0];
  const presharedKey = peerValues.get('PresharedKey')?.[0];
  const allowedIps = peerValues.get('AllowedIPs')?.flatMap((value) => value.split(',').map((item) => item.trim())) ?? [];
  if (privateKeys.length !== 1 || !privateKey || !decodeWireGuardKey(privateKey)) throw new Error('Chiave privata WireGuard mancante, duplicata o non valida.');
  if (peerKeys.length !== 1 || !peerKey || !decodeWireGuardKey(peerKey)) throw new Error('Chiave pubblica del server mancante, duplicata o non valida.');
  if (presharedKey && !decodeWireGuardKey(presharedKey)) throw new Error('Chiave precondivisa WireGuard non valida.');
  if (endpoints.length !== 1 || !endpoint || !validateEndpoint(endpoint)) throw new Error('Endpoint del server mancante, duplicato o non valido.');
  if (peerCount < 1 || !allowedIps.length) throw new Error('Il file non contiene una sezione [Peer] completa.');

  const addresses = interfaceValues.get('Address')?.flatMap((value) => value.split(',').map((item) => item.trim())) ?? [];
  const dns = interfaceValues.get('DNS')?.flatMap((value) => value.split(',').map((item) => item.trim())) ?? [];
  return {
    endpoint,
    interfaceAddress: addresses,
    dns,
    routesIPv4: allowedIps.includes('0.0.0.0/0'),
    routesIPv6: allowedIps.includes('::/0')
  };
}

export function detectVpnCountry(fileName: string, endpoint: string): VpnCountry | null {
  const sample = `${fileName} ${endpoint}`.toLowerCase();
  return COUNTRIES.find(({ code }) => new RegExp(`(?:^|[^a-z])${code}(?:[^a-z]|$)`, 'i').test(sample)) ?? null;
}

export function parseWireGuardServiceRunning(output: string) {
  // `sc query` is localized: an Italian Windows prints "STATO : 4  RUNNING" instead of "STATE : 4  RUNNING",
  // so match the numeric state value rather than the label.
  return /:\s*4\s+RUNNING\b/i.test(output);
}

export function parseLatestHandshake(output: string) {
  const values = output.split(/\r?\n/).map((line) => Number(line.trim().split(/\s+/).at(-1))).filter((value) => Number.isFinite(value) && value > 0);
  return values.length ? Math.max(...values) : 0;
}

function escapePowerShellString(value: string) {
  return `'${value.replace(/'/g, "''")}'`;
}

function safeProfileName(value: string) {
  const name = basename(value).replace(/\.conf$/i, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').trim();
  return (name || 'Profilo WireGuard').slice(0, 60);
}

export class WireGuardVpnManager {
  private readonly root: string;
  private readonly profilesDirectory: string;
  private readonly activeDirectory: string;
  private readonly activeMetadataPath: string;
  private readonly platform: string;
  private readonly environment: NodeJS.ProcessEnv;
  private cachedExternalIp: string | null = null;
  private lastIpCheck = 0;
  private lastError: string | null = null;

  constructor(root: string, platform = process.platform, environment: NodeJS.ProcessEnv = process.env) {
    this.root = join(root, 'vpn');
    this.profilesDirectory = join(this.root, 'profiles');
    this.activeDirectory = join(this.root, 'active');
    this.activeMetadataPath = join(this.root, 'active-profile.json');
    this.platform = platform;
    this.environment = environment;
  }

  private async ensureDirectories() {
    await fs.mkdir(this.profilesDirectory, { recursive: true });
    await fs.mkdir(this.activeDirectory, { recursive: true });
  }

  private async findWireGuard() {
    const candidates = [
      this.environment.ProgramFiles && join(this.environment.ProgramFiles, 'WireGuard', 'wireguard.exe'),
      this.environment['ProgramFiles(x86)'] && join(this.environment['ProgramFiles(x86)'], 'WireGuard', 'wireguard.exe'),
      this.environment.LOCALAPPDATA && join(this.environment.LOCALAPPDATA, 'Programs', 'WireGuard', 'wireguard.exe')
    ].filter((value): value is string => !!value);
    for (const candidate of candidates) {
      try { await fs.access(candidate); return candidate; } catch { /* try next known location */ }
    }
    if (this.platform === 'win32') {
      try {
        const { stdout } = await execFileAsync('where.exe', ['wireguard.exe'], { windowsHide: true, timeout: 5000 });
        const found = stdout.split(/\r?\n/).map((line) => line.trim()).find(Boolean);
        if (found) return found;
      } catch { /* not on PATH */ }
    }
    return null;
  }

  private async listProfilesInternal(): Promise<StoredProfile[]> {
    await this.ensureDirectories();
    const entries = await fs.readdir(this.profilesDirectory, { withFileTypes: true });
    const profiles: StoredProfile[] = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      try {
        const id = entry.name.slice(0, -5);
        if (!/^[a-f0-9-]{36}$/i.test(id)) continue;
        const stored = JSON.parse(await fs.readFile(join(this.profilesDirectory, entry.name), 'utf8')) as VpnProfileInfo;
        const configPath = join(this.profilesDirectory, `${id}.conf`);
        await fs.access(configPath);
        if (stored.id !== id || typeof stored.name !== 'string' || typeof stored.endpoint !== 'string') continue;
        profiles.push({ ...stored, configPath });
      } catch { /* ignore incomplete/corrupt profile metadata */ }
    }
    return profiles.sort((a, b) => b.createdAt - a.createdAt);
  }

  private async activeMetadata() {
    try {
      const saved = JSON.parse(await fs.readFile(this.activeMetadataPath, 'utf8')) as { id?: unknown; startedAt?: unknown };
      return {
        id: typeof saved.id === 'string' ? saved.id : null,
        startedAt: typeof saved.startedAt === 'number' && Number.isFinite(saved.startedAt) ? saved.startedAt : 0
      };
    } catch { return { id: null, startedAt: 0 }; }
  }

  private async activeProfileId() {
    return (await this.activeMetadata()).id;
  }

  private async serviceRunning() {
    if (this.platform !== 'win32') return false;
    try {
      const { stdout } = await execFileAsync('sc.exe', ['query', SERVICE_NAME], { windowsHide: true, timeout: 5000 });
      return parseWireGuardServiceRunning(stdout);
    } catch { return false; }
  }

  private async tunnelAdapterUp() {
    if (this.platform !== 'win32') return false;
    // Reading the peer handshake requires administrator rights, so a non-elevated app verifies the tunnel
    // through the virtual adapter WireGuard brings up: `Up` only happens once the interface is configured.
    try {
      const { stdout } = await execFileAsync('powershell.exe', [
        '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command',
        `(Get-NetAdapter -Name '${TUNNEL_NAME}' -ErrorAction Stop).Status`
      ], { windowsHide: true, timeout: 8000 });
      return /^\s*up\s*$/i.test(stdout);
    } catch { return false; }
  }

  private async readPublicIp(force = false) {
    if (!force && Date.now() - this.lastIpCheck < 60_000) return this.cachedExternalIp;
    this.lastIpCheck = Date.now();
    try {
      const response = await fetch('https://api.ipify.org?format=json', { signal: AbortSignal.timeout(6500) });
      if (!response.ok) return this.cachedExternalIp;
      const payload = await response.json() as { ip?: unknown };
      if (typeof payload.ip === 'string' && /^[0-9a-fA-F:.]+$/.test(payload.ip)) this.cachedExternalIp = payload.ip;
    } catch { /* the tunnel may be connected while the IP-check service is unavailable */ }
    return this.cachedExternalIp;
  }

  async listProfiles(): Promise<VpnProfileInfo[]> {
    return (await this.listProfilesInternal()).map(({ configPath: _configPath, ...profile }) => profile);
  }

  async importProfile(sourcePath: string): Promise<VpnProfileInfo> {
    if (this.platform !== 'win32') throw new Error('La gestione integrata di WireGuard è attualmente disponibile su Windows.');
    const fileInfo = await fs.stat(sourcePath);
    if (!fileInfo.isFile() || fileInfo.size < 1 || fileInfo.size > CONFIG_LIMIT_BYTES) {
      throw new Error('Il file di configurazione è vuoto o supera il limite di 128 KB.');
    }
    const raw = await fs.readFile(sourcePath, 'utf8');
    const parsed = parseWireGuardConfig(raw);
    await this.ensureDirectories();
    const id = randomUUID();
    const name = safeProfileName(sourcePath);
    const profile: VpnProfileInfo = {
      id,
      name,
      endpoint: parsed.endpoint,
      country: detectVpnCountry(name, parsed.endpoint),
      createdAt: Date.now(),
      routesIPv4: parsed.routesIPv4,
      routesIPv6: parsed.routesIPv6
    };
    const configPath = join(this.profilesDirectory, `${id}.conf`);
    const metadataPath = join(this.profilesDirectory, `${id}.json`);
    await fs.writeFile(configPath, raw, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    try {
      await fs.writeFile(metadataPath, JSON.stringify(profile, null, 2), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    } catch (error) {
      await fs.rm(configPath, { force: true });
      throw error;
    }
    return profile;
  }

  async getStatus(): Promise<VpnStatus> {
    const supported = this.platform === 'win32';
    if (!supported) {
      return { supported, installed: false, state: 'unsupported', connected: false, connectionStalled: false, profiles: [], activeProfileId: null, externalIp: null, warning: null, error: 'VPN integrata disponibile solo nella versione Windows di Umbrella.' };
    }
    const profiles = await this.listProfilesInternal();
    const wireGuardExe = await this.findWireGuard();
    const activeProfileId = await this.activeProfileId();
    if (!wireGuardExe) {
      return { supported, installed: false, state: 'needs-wireguard', connected: false, connectionStalled: false, profiles: profiles.map(({ configPath: _path, ...profile }) => profile), activeProfileId, externalIp: null, warning: null, error: this.lastError };
    }
    const running = await this.serviceRunning();
    if (!running) {
      return { supported, installed: true, state: profiles.length ? 'disconnected' : 'needs-profile', connected: false, connectionStalled: false, profiles: profiles.map(({ configPath: _path, ...profile }) => profile), activeProfileId, externalIp: null, warning: null, error: this.lastError };
    }

    let handshake = 0;
    try {
      const wgExe = join(dirname(wireGuardExe), 'wg.exe');
      const { stdout } = await execFileAsync(wgExe, ['show', TUNNEL_NAME, 'latest-handshakes'], { windowsHide: true, timeout: 5000 });
      handshake = parseLatestHandshake(stdout);
    } catch { /* the Windows service can be running even when wg.exe is unavailable */ }
    const now = Date.now();
    const recentHandshake = handshake > 0 && Math.floor(now / 1000) - handshake <= 300;
    const connected = recentHandshake || (!handshake && (await this.tunnelAdapterUp()));
    const selected = profiles.find((profile) => profile.id === activeProfileId) ?? null;
    const metadata = await this.activeMetadata();
    const connectionStalled = !connected && metadata.startedAt > 0 && now - metadata.startedAt >= 45_000;
    const warnings: string[] = [];
    if (selected && !selected.routesIPv4) warnings.push('Il profilo non instrada tutto il traffico IPv4.');
    if (selected && !selected.routesIPv6) warnings.push('Il profilo non include una route IPv6 predefinita: il traffico IPv6 potrebbe non passare nel tunnel.');
    if (connectionStalled) warnings.push('Il servizio è avviato ma il server non ha risposto entro 45 secondi. Controlla il profilo o scegli un altro server, poi interrompi il tentativo.');
    // Only check the public IP after WireGuard reports a recent peer handshake.
    const externalIp = connected ? await this.readPublicIp() : null;
    return {
      supported, installed: true, state: connected ? 'connected' : 'connecting', connected, connectionStalled,
      profiles: profiles.map(({ configPath: _path, ...profile }) => profile), activeProfileId,
      externalIp, warning: warnings.length ? warnings.join(' ') : null, error: this.lastError
    };
  }

  private async runElevated(executable: string, args: string[]) {
    const argumentLine = args.map((value) => `"${value.replace(/"/g, '""')}"`).join(' ');
    const script = `$ErrorActionPreference = 'Stop'; $process = Start-Process -FilePath ${escapePowerShellString(executable)} -ArgumentList ${escapePowerShellString(argumentLine)} -Verb RunAs -Wait -PassThru; exit $process.ExitCode`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', script], {
      windowsHide: true, timeout: 120_000, maxBuffer: 1024 * 1024
    });
  }

  async connect(profileId: string): Promise<{ ok: boolean; message: string }> {
    this.lastError = null;
    if (this.platform !== 'win32') return { ok: false, message: 'La gestione integrata di WireGuard è disponibile solo su Windows.' };
    const executable = await this.findWireGuard();
    if (!executable) return { ok: false, message: 'WireGuard non è installato. Installa il client ufficiale e riprova.' };
    const profile = (await this.listProfilesInternal()).find((item) => item.id === profileId);
    if (!profile) return { ok: false, message: 'Il profilo selezionato non esiste più. Importalo nuovamente.' };
    if (await this.serviceRunning()) {
      const currentId = await this.activeProfileId();
      return currentId === profileId
        ? { ok: true, message: 'Il tunnel è già avviato.' }
        : { ok: false, message: 'Disconnetti il profilo attivo prima di cambiare server.' };
    }

    await this.ensureDirectories();
    const activeConfigPath = join(this.activeDirectory, `${TUNNEL_NAME}.conf`);
    await fs.copyFile(profile.configPath, activeConfigPath);
    try {
      await this.runElevated(executable, ['/installtunnelservice', activeConfigPath]);
      await fs.writeFile(this.activeMetadataPath, JSON.stringify({ id: profileId, startedAt: Date.now() }), { encoding: 'utf8', mode: 0o600 });
      for (let attempt = 0; attempt < 8 && !(await this.serviceRunning()); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 400));
      }
      const state = await this.getStatus();
      if (state.state === 'connected') {
        this.lastError = null;
        return { ok: true, message: 'Connessione WireGuard attiva e handshake verificato.' };
      }
      if (state.state === 'connecting') {
        return { ok: true, message: 'Il tunnel è stato avviato. Attendo la risposta del server WireGuard.' };
      }
      this.lastError = state.error ?? 'Il servizio WireGuard non risulta attivo.';
      return { ok: false, message: this.lastError };
    } catch (error) {
      await fs.rm(activeConfigPath, { force: true }).catch(() => undefined);
      const detail = error instanceof Error ? error.message : 'Errore sconosciuto.';
      this.lastError = /cancel|canceled|annull|operation was canceled/i.test(detail)
        ? 'Richiesta amministratore annullata. Per attivare il tunnel è necessario autorizzare WireGuard.'
        : `WireGuard non è riuscito ad avviare il tunnel: ${detail.slice(0, 220)}`;
      return { ok: false, message: this.lastError };
    }
  }

  async disconnect(): Promise<{ ok: boolean; message: string }> {
    this.lastError = null;
    if (this.platform !== 'win32') return { ok: false, message: 'La gestione integrata è disponibile solo su Windows.' };
    const executable = await this.findWireGuard();
    if (!executable) return { ok: false, message: 'Non trovo wireguard.exe. Verifica l’installazione di WireGuard.' };
    if (!(await this.serviceRunning())) {
      await fs.rm(this.activeMetadataPath, { force: true });
      await fs.rm(join(this.activeDirectory, `${TUNNEL_NAME}.conf`), { force: true });
      return { ok: true, message: 'Il tunnel è già disconnesso.' };
    }
    try {
      await this.runElevated(executable, ['/uninstalltunnelservice', TUNNEL_NAME]);
      await fs.rm(this.activeMetadataPath, { force: true });
      await fs.rm(join(this.activeDirectory, `${TUNNEL_NAME}.conf`), { force: true });
      this.cachedExternalIp = null;
      this.lastIpCheck = 0;
      return { ok: true, message: 'VPN disconnessa.' };
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Errore sconosciuto.';
      this.lastError = `Impossibile disconnettere WireGuard: ${detail.slice(0, 220)}`;
      return { ok: false, message: this.lastError };
    }
  }

  async removeProfile(profileId: string): Promise<{ ok: boolean; message: string }> {
    if ((await this.activeProfileId()) === profileId && await this.serviceRunning()) {
      return { ok: false, message: 'Disconnetti il profilo prima di rimuoverlo.' };
    }
    if (!/^[a-f0-9-]{36}$/i.test(profileId)) return { ok: false, message: 'Profilo non valido.' };
    await fs.rm(join(this.profilesDirectory, `${profileId}.conf`), { force: true });
    await fs.rm(join(this.profilesDirectory, `${profileId}.json`), { force: true });
    if ((await this.activeProfileId()) === profileId) await fs.rm(this.activeMetadataPath, { force: true });
    return { ok: true, message: 'Profilo rimosso dal dispositivo.' };
  }
}
