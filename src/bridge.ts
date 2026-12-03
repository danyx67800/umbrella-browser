import type { DownloadSummary, TabSummary } from '../runtime/browser.ts';
import type { ImportBrowserInfo } from '../runtime/browser-import.ts';
import type { UpdateState } from '../runtime/releases.ts';
import type { AppSettings } from '../runtime/storage.ts';
import type { StartPageShortcut } from '../runtime/start-page-shortcuts.ts';
import type { VpnProfileInfo, VpnStatus } from '../runtime/vpn.ts';

export type { AppSettings, StartPageShortcut, TabSummary, DownloadSummary, ImportBrowserInfo, UpdateState, VpnStatus, VpnProfileInfo };

export type BridgeState = {
  version: string;
  engineVersion: string | null;
  tabs: TabSummary[];
  activeTabId: string;
  bookmarks: { id: string; title: string; url: string; createdAt: number }[];
  startPageShortcuts: StartPageShortcut[];
  history: { id: string; title: string; url: string; visitedAt: number }[];
  historyCount: number;
  downloads: DownloadSummary[];
  settings: AppSettings;
  wallpaperUrl: string | null;
  extensions: { id: string; name: string; version: string; path: string; enabled: boolean }[];
  adBlockReady: boolean;
  adBlockError: string | null;
  sitePrivacy: {
    origin: string | null;
    permissions: Partial<Record<string, boolean>>;
    adBlockEnabled: boolean;
    adBlockExcluded: boolean;
    blockedRequestCount: number;
    pageRequestCount: number;
    blockedTotal: number;
    requestTotal: number;
  };
};

export type Result<T = undefined> = { ok: boolean; message?: string } & (T extends undefined ? object : T);

type RuntimeConfig = { port: number; token: string; version: string; startedAt: number };

let cachedConfig: RuntimeConfig | null | undefined;

/**
 * The shell serves these pages, so the runtime configuration is a same-origin
 * JSON document. The token never appears in the URL or in the page markup.
 */
async function runtimeConfig(): Promise<RuntimeConfig | null> {
  if (cachedConfig !== undefined) return cachedConfig;
  try {
    const response = await fetch(new URL('config.json', window.location.href), { cache: 'no-store' });
    const config = await response.json() as RuntimeConfig;
    cachedConfig = config.port > 0 && config.token ? config : null;
  } catch {
    cachedConfig = null;
  }
  return cachedConfig;
}

export async function shellAvailable() {
  return (await runtimeConfig()) !== null;
}

export async function rpc<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
  const config = await runtimeConfig();
  if (!config) throw new Error('Umbrella non è avviato: apri il browser dall’app Umbrella.');
  const response = await fetch('/rpc', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-umbrella-token': config.token },
    body: JSON.stringify({ method, params }),
    signal: AbortSignal.timeout(120_000)
  });
  const payload = await response.json().catch(() => ({})) as { result?: unknown; error?: string };
  if (!response.ok) throw new Error(payload.error || `Umbrella: risposta ${response.status}`);
  return payload.result as T;
}

export const shell = {
  getState: () => rpc<BridgeState>('getState'),
  getWallpaper: () => rpc<string | null>('getWallpaper'),
  updateSettings: (patch: Partial<AppSettings>) => rpc<AppSettings>('updateSettings', { patch }),
  addBookmark: (title: string, url: string) => rpc<{ id: string; url: string } | null>('addBookmark', { title, url }),
  removeBookmark: (id: string) => rpc<boolean>('removeBookmark', { id }),
  updateBookmark: (id: string, title: string, url: string) => rpc<boolean>('updateBookmark', { id, title, url }),
  addStartPageShortcut: (title: string, url: string) => rpc<{ ok: boolean; reason?: string }>('addStartPageShortcut', { title, url }),
  updateStartPageShortcut: (id: string, title: string, url: string) => rpc<{ ok: boolean; reason?: string }>('updateStartPageShortcut', { id, title, url }),
  removeStartPageShortcut: (id: string) => rpc<boolean>('removeStartPageShortcut', { id }),
  searchHistory: (query: string) => rpc<BridgeState['history']>('searchHistory', { query }),
  removeHistory: (id: string) => rpc<boolean>('removeHistory', { id }),
  clearHistory: () => rpc<boolean>('clearHistory'),
  clearBrowsingData: () => rpc<{ ok: boolean; message: string }>('clearBrowsingData'),
  downloadAction: (id: string, action: 'pause' | 'resume' | 'cancel' | 'open' | 'show') => rpc<boolean>('downloadAction', { id, action }),
  pickFile: (options: { kind: 'open' | 'folder' | 'save'; title?: string; filters?: { name: string; extensions: string[] }[] }) =>
    rpc<{ path: string | null; error: string | null }>('pickFile', options as unknown as Record<string, unknown>),
  chooseWallpaper: () => rpc<{ ok: boolean; message?: string }>('chooseWallpaper'),
  resetWallpaper: () => rpc<{ ok: boolean; message?: string }>('resetWallpaper'),
  exportBookmarks: () => rpc<{ ok: boolean; message: string }>('exportBookmarks'),
  importBookmarks: () => rpc<{ ok: boolean; count: number; message: string }>('importBookmarks'),
  exportBackup: () => rpc<{ ok: boolean; message: string }>('exportBackup'),
  importBackup: () => rpc<{ ok: boolean; message: string }>('importBackup'),
  scanImportSources: () => rpc<ImportBrowserInfo[]>('scanImportSources'),
  chooseCustomImportSource: () => rpc<ImportBrowserInfo | null>('chooseCustomImportSource'),
  importBrowserProfile: (browserId: string, profileId: string, options: { bookmarks: boolean; history: boolean }) =>
    rpc<{ ok: boolean; bookmarksImported: number; historyImported: number; message: string; warnings: string[] }>('importBrowserProfile', { browserId, profileId, options }),
  setDefaultBrowser: () => rpc<{ registered: boolean; isDefault: boolean; settingsOpened: boolean; message?: string }>('setDefaultBrowser'),
  checkDefaultBrowser: () => rpc<{ registered: boolean; isDefault: boolean; settingsOpened: boolean }>('checkDefaultBrowser'),
  getVpnState: () => rpc<VpnStatus | null>('getVpnState'),
  importVpnProfile: () => rpc<{ ok: boolean; message: string; profile?: VpnProfileInfo }>('importVpnProfile'),
  connectVpn: (profileId: string) => rpc<{ ok: boolean; message: string }>('connectVpn', { profileId }),
  disconnectVpn: () => rpc<{ ok: boolean; message: string }>('disconnectVpn'),
  removeVpnProfile: (profileId: string) => rpc<{ ok: boolean; message: string }>('removeVpnProfile', { profileId }),
  openVpnProvider: (target: 'wireguard' | 'proton') => rpc<boolean>('openVpnProvider', { target }),
  openDiscordDeveloperPortal: () => rpc<boolean>('openDiscordDeveloperPortal'),
  getUpdateState: () => rpc<UpdateState>('getUpdateState'),
  checkForUpdates: () => rpc<UpdateState>('checkForUpdates'),
  installUpdate: () => rpc<boolean>('installUpdate'),
  addExtension: () => rpc<{ ok: boolean; message: string }>('addExtension'),
  installStoreExtension: (input: string) => rpc<{ ok: boolean; message: string }>('installStoreExtension', { input }),
  setExtensionEnabled: (id: string, enabled: boolean) => rpc<boolean>('setExtensionEnabled', { id, enabled }),
  removeExtension: (id: string) => rpc<boolean>('removeExtension', { id }),
  getTabMemory: () => rpc<{ totalMb: number; tabs: { id: string; title: string; incognito: boolean; suspended: boolean; memoryMb: number }[] }>('getTabMemory'),
  suspendInactiveTabs: () => rpc<{ suspended: number }>('suspendInactiveTabs').catch(() => ({ suspended: 0 })),
  openTab: (url: string) => rpc<boolean>('openTab', { url }),
  openPanel: (section?: string) => rpc<boolean>('openPanel', { section })
};

/** Settings the shell enforces in the browser process. */
export type AdBlockSettings = { enabled: boolean; excludedOrigins: string[] };

const DEFAULT_ADBLOCK: AdBlockSettings = { enabled: true, excludedOrigins: [] };

export async function getAdBlockSettings(): Promise<AdBlockSettings> {
  try {
    const state = await shell.getState();
    return {
      enabled: state.settings.adBlockEnabled !== false,
      excludedOrigins: state.settings.adBlockExcludedSites.filter((origin) => typeof origin === 'string')
    };
  } catch {
    return DEFAULT_ADBLOCK;
  }
}

export async function setAdBlockSettings(settings: AdBlockSettings) {
  await shell.updateSettings({
    adBlockEnabled: settings.enabled,
    adBlockExcludedSites: settings.excludedOrigins
  });
}

export type AdBlockStats = { blocked: number; topDomains: { domain: string; count: number }[] };

/** Counters are kept by the browser controller for every tab it owns. */
export async function adBlockStats(tabId: string): Promise<AdBlockStats> {
  try {
    return await rpc<AdBlockStats>('getAdBlockStats', { tabId });
  } catch {
    return { blocked: 0, topDomains: [] };
  }
}

export type ActiveTabInfo = { id: string; url: string; origin: string | null; incognito: boolean };

export async function activeTab(): Promise<ActiveTabInfo | null> {
  try {
    const state = await shell.getState();
    const tab = state.tabs.find((item) => item.id === state.activeTabId);
    if (!tab) return null;
    let origin: string | null = null;
    try {
      const parsed = new URL(tab.url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') origin = parsed.origin;
    } catch { /* internal page */ }
    return { id: tab.id, url: tab.url, origin, incognito: tab.incognito };
  } catch {
    return null;
  }
}

export type SitePermissionName = 'media' | 'geolocation' | 'notifications' | 'clipboard-read' | 'midiSysex';

/**
 * Chromium stores these per origin and the shell sets them through the
 * protocol, so camera, microphone, location, notifications, clipboard and
 * MIDI are all enforced by the browser itself.
 */
export async function applySitePermission(origin: string, permission: SitePermissionName, allowed: boolean | null) {
  try {
    return await rpc<boolean>('setSitePermission', { origin, permission, allowed });
  } catch {
    return false;
  }
}

export async function openPanel(section?: string) {
  try {
    return await rpc<boolean>('openPanel', { section });
  } catch {
    return false;
  }
}

/** VpnPanel still speaks the 0.4.11 API: expose it on the page. */
export function installLegacyBridge() {
  (window as unknown as { umbrella: unknown }).umbrella = {
    getVpnState: shell.getVpnState,
    importVpnProfile: shell.importVpnProfile,
    connectVpn: shell.connectVpn,
    disconnectVpn: shell.disconnectVpn,
    removeVpnProfile: shell.removeVpnProfile,
    openVpnProvider: async (target: 'wireguard' | 'proton') => {
      await shell.openVpnProvider(target);
      return true;
    }
  };
}
