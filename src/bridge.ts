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
 * The shell writes port and token into the extension folder on every launch.
 * Reading it from the package keeps the secret out of URLs and message logs.
 */
async function runtimeConfig(): Promise<RuntimeConfig | null> {
  if (cachedConfig !== undefined) return cachedConfig;
  try {
    const response = await fetch(chrome.runtime.getURL('pages/runtime-config.json'), { cache: 'no-store' });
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
  const response = await fetch(`http://127.0.0.1:${config.port}/rpc`, {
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
  openTab: (url: string) => rpc<boolean>('openTab', { url })
};

/** Settings the extension enforces itself through Chrome's own APIs. */
export type AdBlockSettings = { enabled: boolean; excludedOrigins: string[] };

const DEFAULT_ADBLOCK: AdBlockSettings = { enabled: true, excludedOrigins: [] };

export async function getAdBlockSettings(): Promise<AdBlockSettings> {
  try {
    const stored = await chrome.storage.local.get('adBlock');
    const value = stored.adBlock as Partial<AdBlockSettings> | undefined;
    if (!value) return DEFAULT_ADBLOCK;
    return {
      enabled: value.enabled !== false,
      excludedOrigins: Array.isArray(value.excludedOrigins) ? value.excludedOrigins.filter((origin) => typeof origin === 'string') : []
    };
  } catch {
    return DEFAULT_ADBLOCK;
  }
}

export async function setAdBlockSettings(settings: AdBlockSettings) {
  await chrome.storage.local.set({ adBlock: settings });
  await chrome.runtime.sendMessage({ type: 'adblock:sync' }).catch(() => null);
}

export type AdBlockStats = { blocked: number; topDomains: { domain: string; count: number }[] };

/**
 * Counts matched rules for the active tab and resolves their domains from the
 * bundled ruleset, so the panel can show what was blocked.
 */
export async function adBlockStats(tabId: number): Promise<AdBlockStats> {
  try {
    const [rules, matches] = await Promise.all([
      // Static rulesets are a top-level list, as Chromium requires.
      fetch(chrome.runtime.getURL('rules/adblock.json')).then((response) => response.json()) as Promise<{ id: number; condition?: { urlFilter?: string } }[]>,
      chrome.declarativeNetRequest.getMatchedRules({ tabId })
    ]);
    const byRuleId = new Map<number, string>(rules.map((rule) => [rule.id, rule.condition?.urlFilter ?? '']));
    const counts = new Map<string, number>();
    let blocked = 0;
    for (const match of matches.rulesMatchedInfo ?? []) {
      blocked += 1;
      const filter = byRuleId.get(match.rule.ruleId) ?? '';
      const domain = /^\|\|([^/^|*]+)/.exec(filter)?.[1] ?? '';
      if (domain) counts.set(domain, (counts.get(domain) ?? 0) + 1);
    }
    return {
      blocked,
      topDomains: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([domain, count]) => ({ domain, count }))
    };
  } catch {
    return { blocked: 0, topDomains: [] };
  }
}

export type ActiveTabInfo = { id: number; url: string; origin: string | null; incognito: boolean };

export async function activeTab(): Promise<ActiveTabInfo | null> {
  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab || typeof tab.id !== 'number') return null;
    const url = tab.url ?? '';
    let origin: string | null = null;
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') origin = parsed.origin;
    } catch { /* internal page */ }
    return { id: tab.id, url, origin, incognito: Boolean(tab.incognito) };
  } catch {
    return null;
  }
}

export type SitePermissionName = 'media' | 'geolocation' | 'notifications' | 'clipboard-read' | 'midiSysex';

/**
 * Chrome exposes camera, microphone, location and notifications as content
 * settings. Clipboard and MIDI have no content setting, so they stay with the
 * browser's own permission prompt and the panel explains it.
 */
export async function applySitePermission(origin: string, permission: SitePermissionName, allowed: boolean | null) {
  const setting = allowed === null ? 'ask' : allowed ? 'allow' : 'block';
  const primaryPattern = `${origin}/*`;
  try {
    if (permission === 'media') {
      await Promise.all([
        chrome.contentSettings.camera.set({ primaryPattern, setting }),
        chrome.contentSettings.microphone.set({ primaryPattern, setting })
      ]);
      return true;
    }
    if (permission === 'geolocation') {
      await chrome.contentSettings.location.set({ primaryPattern, setting });
      return true;
    }
    if (permission === 'notifications') {
      await chrome.contentSettings.notifications.set({ primaryPattern, setting });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function openPanel(section?: string) {
  const url = chrome.runtime.getURL(`pages/panel.html${section ? `#${section}` : ''}`);
  try {
    const current = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (current[0]?.id) {
      await chrome.tabs.create({ url, index: (current[0].index ?? 0) + 1 });
      return;
    }
  } catch { /* fall through */ }
  await chrome.tabs.create({ url });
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
