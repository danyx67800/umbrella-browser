// Encrypted local backup.
//
// The payload is JSON encrypted by the caller (Electron's safeStorage, i.e. the
// Windows DPAPI key of the current user). Everything here stays pure so the
// format can be tested without Electron.
export const BACKUP_FORMAT = 'umbrella-backup';
export const BACKUP_VERSION = 1;

export type BackupVpnProfile = {
  name: string;
  config: string;
  meta: Record<string, unknown>;
};

export type BackupContents = {
  settings: Record<string, unknown>;
  bookmarks: unknown[];
  history: unknown[];
  startPageShortcuts: unknown[];
  vpnProfiles: BackupVpnProfile[];
};

export type UmbrellaBackup = BackupContents & {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  createdAt: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const asArray = (value: unknown) => (Array.isArray(value) ? value : []);

export function createBackup(contents: BackupContents, now = Date.now()): UmbrellaBackup {
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: now,
    settings: isRecord(contents.settings) ? { ...contents.settings } : {},
    bookmarks: asArray(contents.bookmarks),
    history: asArray(contents.history),
    startPageShortcuts: asArray(contents.startPageShortcuts),
    vpnProfiles: asArray(contents.vpnProfiles).filter((profile): profile is BackupVpnProfile =>
      isRecord(profile) && typeof profile.name === 'string' && typeof profile.config === 'string'
    )
  };
}

export function serializeBackup(backup: UmbrellaBackup, encrypt: (plain: string) => string) {
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: backup.createdAt,
    encrypted: encrypt(JSON.stringify(backup))
  });
}

export function parseBackup(raw: string, decrypt: (payload: string) => string): UmbrellaBackup {
  const envelope = JSON.parse(raw) as unknown;
  if (!isRecord(envelope) || envelope.format !== BACKUP_FORMAT) {
    throw new Error('Il file non è un backup di Umbrella.');
  }
  if (envelope.version !== BACKUP_VERSION) {
    throw new Error('Questo backup è stato creato da una versione non supportata.');
  }
  if (typeof envelope.encrypted !== 'string' || !envelope.encrypted) {
    throw new Error('Il backup non contiene dati cifrati.');
  }
  const payload = JSON.parse(decrypt(envelope.encrypted)) as unknown;
  if (!isRecord(payload) || payload.format !== BACKUP_FORMAT) {
    throw new Error('Il contenuto del backup non è valido.');
  }
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: typeof payload.createdAt === 'number' ? payload.createdAt : Date.now(),
    settings: isRecord(payload.settings) ? payload.settings : {},
    bookmarks: asArray(payload.bookmarks),
    history: asArray(payload.history),
    startPageShortcuts: asArray(payload.startPageShortcuts),
    vpnProfiles: asArray(payload.vpnProfiles).filter((profile): profile is BackupVpnProfile =>
      isRecord(profile) && typeof profile.name === 'string' && typeof profile.config === 'string'
    )
  };
}

// Only flat, same-typed values are imported: nested structures (permissions,
// toolbar visibility, ...) keep the local configuration instead of being
// overwritten by a file of unknown provenance.
export function mergeImportedSettings<T extends Record<string, unknown>>(current: T, imported: Record<string, unknown>): T {
  const merged: Record<string, unknown> = { ...current };
  for (const [key, value] of Object.entries(imported)) {
    if (!(key in merged)) continue;
    const existing = merged[key];
    if (typeof existing !== typeof value) continue;
    if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      merged[key] = value;
    }
  }
  return merged as T;
}
