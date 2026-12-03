import {
  app, BrowserWindow, WebContentsView, ipcMain, session, dialog, shell, nativeTheme, Notification, Menu, screen, clipboard, safeStorage,
  type BrowserWindowConstructorOptions, type DownloadItem, type Session, type WebContents, type MessageBoxOptions,
  type MenuItemConstructorOptions, type IpcMainEvent, type IpcMainInvokeEvent
} from 'electron';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { performance } from 'node:perf_hooks';
import { pathToFileURL } from 'node:url';
import type { ElectronBlocker } from '@ghostery/adblocker-electron';
import { blockedPercentage, pruneAdBlockCache } from './adblock-engine';
import { registerAdBlockInSession } from './adblock-session';
import { chromeWebStoreInstallRequestId, chromeWebStorePageExtensionId, parseChromeWebStoreExtensionId } from './chrome-web-store-urls';
import { parseBookmarkHtml } from './bookmarks';
import { effectiveTabSuspendMinutes, shouldSuspendTab, tabsToSuspendForMemory } from './tab-suspension';
import { nextWorkspaceTabId, preferredWorkspaceTabId, tabsForWorkspace } from './tab-workspaces';
import { isValidDiscordClientId } from './discord-presence-settings';
import { flushDatabaseSaveSync, getDatabase, getDatabaseLoadWarning, getDataDirectory, loadDatabase, saveDatabase, type Bookmark, type PersistedTab, type SitePermissionName, type StartPageShortcut, type Visit } from './storage';
import { isSafeWebUrl, resolveNavigation } from './navigation';
import { externalLaunchScheme, isLaunchableExternalProtocol } from './external-protocols';
import { isBlankPopupUrl, shouldOpenInPopup } from './popups';
import { calculateExtensionPopupBounds } from './extension-popup-bounds';
import { browserUserAgent } from './user-agent';
import { getHttpOrigin, requestOriginFor } from './request-origin';
import { pruneCompletedDownloads } from './download-retention';
import { isTrustedIpcSender } from './ipc-security';

const startupStartedAt = performance.now();
const startupDiagnosticsEnabled = process.env.UMBRELLA_STARTUP_DIAGNOSTICS === '1';
let firstPageLoadReported = false;

function logStartupTiming(stage: string) {
  if (!startupDiagnosticsEnabled) return;
  console.info(`[Umbrella startup] ${stage}: ${Math.round(performance.now() - startupStartedAt)} ms`);
}

logStartupTiming('main process initialized');

// A page can try to launch a desktop app several times in a burst (main frame,
// hidden iframe, redirect). Only the first attempt per scheme is forwarded.
const recentLaunchSchemes = new Map<string, number>();

function forwardExternalLaunch(url: string) {
  const scheme = externalLaunchScheme(url);
  if (!scheme) return;
  const now = Date.now();
  for (const [key, at] of recentLaunchSchemes) if (now - at > 10000) recentLaunchSchemes.delete(key);
  if (now - (recentLaunchSchemes.get(scheme) ?? 0) < 2500) return;
  recentLaunchSchemes.set(scheme, now);
  void shell.openExternal(url).catch((error) => {
    console.warn('[Umbrella] Lancio esterno non riuscito:', error);
  });
}
import { validateStartPageShortcutUrl } from './start-page-shortcuts';
import { searchHistory } from './history-search';
import type { AppSettings } from './storage';
import { PendingPermissionRegistry } from './pending-permissions';
import { resolveBrowserShortcut, type BrowserShortcutInput } from './keyboard-shortcuts';
import { findAssociatedHtmlFileUrl, isAllowedAssociatedHtmlNavigation } from './html-file-associations';
import { buildBrowserContextMenu, type BrowserContextMenuAction } from './context-menu';
import {
  sanitizeHexColor,
  sanitizeSidebarItemVisibility,
  sanitizeStartPageClockPosition,
  sanitizeStartPageSearchIcon,
  sanitizeStartPageFooterText,
  sanitizeToolbarItemVisibility
} from './customization-settings';
import { getTabNavigationState } from './tab-navigation-state';
import { isLanguageCode } from './languages';
import type { AutoUpdaterLike, UpdateController } from './updates';
import { WireGuardVpnManager } from './vpn';
import type { ToolbarPopupKind } from './preload';

app.setAppUserModelId('com.umbrella.browser');
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();

const DEFAULT_PARTITION = 'persist:umbrella';
const execFileAsync = promisify(execFile);
const pendingContextSavePaths = new Map<number, { url: string; filePath: string }>();
// Releases may publish installer assets with different separators or spacing.
async function fetchReleaseAssetNames(version: string): Promise<string[]> {
  const [{ default: fetch }, { buildReleaseApiUrls }] = await Promise.all([
    import('cross-fetch'),
    import('./update-assets')
  ]);
  for (const url of buildReleaseApiUrls(version)) {
    const response = await fetch(url, {
      headers: { 'User-Agent': 'Umbrella-Updater', Accept: 'application/vnd.github+json' }
    });
    if (response.status === 404) continue;
    if (!response.ok) throw new Error(`GitHub ha risposto ${response.status}.`);
    const release = await response.json() as { assets?: Array<{ name?: unknown }> };
    return (release.assets ?? [])
      .map((asset) => (typeof asset?.name === 'string' ? asset.name : ''))
      .filter(Boolean);
  }
  return [];
}

let updateController: UpdateController | null = null;
let updateControllerLoading: Promise<UpdateController> | null = null;
let appRequire: ReturnType<typeof createRequire> | null = null;

function getAppRequire() {
  appRequire ??= createRequire(join(app.getAppPath(), 'package.json'));
  return appRequire;
}

function getUpdateController(): Promise<UpdateController> {
  if (updateController) return Promise.resolve(updateController);
  if (!updateControllerLoading) {
    updateControllerLoading = Promise.all([
      import('./updates')
    ]).then(([{ UpdateController: Controller }]) => {
      const { autoUpdater } = getAppRequire()('electron-updater') as { autoUpdater: AutoUpdaterLike };
      updateController = new Controller({
        updater: autoUpdater,
        environment: {
          isPackaged: app.isPackaged,
          platform: process.platform,
          portable: !!process.env.PORTABLE_EXECUTABLE_DIR
        },
        currentVersion: app.getVersion(),
        resolveAssetNames: fetchReleaseAssetNames,
        onChange: (state) => {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('updates:state', state);
        }
      });
      logStartupTiming('updater modules loaded');
      return updateController;
    }).finally(() => {
      updateControllerLoading = null;
    });
  }
  return updateControllerLoading;
}

type DiscordPresenceController = import('./discord-presence').DiscordPresenceController;
let discordPresence: DiscordPresenceController | null = null;
let discordPresenceLoading: Promise<DiscordPresenceController> | null = null;
let discordPresenceGeneration = 0;

function getDiscordPresenceController(): Promise<DiscordPresenceController> {
  if (discordPresence) return Promise.resolve(discordPresence);
  if (!discordPresenceLoading) {
    discordPresenceLoading = import('./discord-presence').then(({ DiscordPresenceController: Controller }) => {
      discordPresence = new Controller();
      logStartupTiming('Discord RPC module loaded');
      return discordPresence;
    }).finally(() => {
      discordPresenceLoading = null;
    });
  }
  return discordPresenceLoading;
}

function syncDiscordPresence(settings: Pick<AppSettings, 'discordActivityEnabled' | 'discordClientId'>) {
  const generation = ++discordPresenceGeneration;
  if (!settings.discordActivityEnabled || !isValidDiscordClientId(settings.discordClientId.trim())) {
    discordPresence?.sync(settings);
    return;
  }
  void getDiscordPresenceController().then((controller) => {
    if (generation === discordPresenceGeneration) controller.sync(settings);
  }).catch((error: unknown) => {
    console.warn('[Umbrella] Could not load Discord RPC:', error);
  });
}
type Tab = {
  id: string;
  title: string;
  url: string;
  loading: boolean;
  audible: boolean;
  incognito: boolean;
  faviconUrl: string | null;
  suspended: boolean;
  inactiveSince: number | null;
  associatedHtmlFile: string | null;
  view: WebContentsView | null;
};
type DownloadRecord = {
  id: string;
  privateTabId?: string;
  filename: string;
  url: string;
  receivedBytes: number;
  totalBytes: number;
  remainingSeconds: number | null;
  state: string;
  paused: boolean;
  savePath: string;
};
type ContentBounds = { x: number; y: number; width: number; height: number; visible: boolean; rounded: boolean };

let mainWindow: BrowserWindow | null = null;
let isAppQuitting = false;
let isMainWindowClosing = false;
let extensionPopupWindow: BrowserWindow | null = null;
let extensionPopupId = '';
let extensionPopupBlurTimer: NodeJS.Timeout | null = null;
let toolbarPopupWindow: BrowserWindow | null = null;
let toolbarPopupKind: ToolbarPopupKind | null = null;
let keepVpnPopupOpenDuringNativeDialog = false;
let vpnManager: WireGuardVpnManager | null = null;
const getVpnManager = () => vpnManager ??= new WireGuardVpnManager(
  getDataDirectory(),
  process.platform,
  process.env,
  {
    isAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (plainText) => safeStorage.encryptString(plainText),
    decrypt: (encrypted) => safeStorage.decryptString(encrypted)
  }
);
let database = getDatabase();
let tabs: Tab[] = [];
let activeTabId = '';
let lastNormalTabId = '';
let lastIncognitoTabId = '';
let contentBounds: ContentBounds = { x: 58, y: 48, width: 800, height: 600, visible: false, rounded: false };
const MAX_RECENTLY_CLOSED_TABS = 25;
const recentlyClosed: PersistedTab[] = [];
const downloads = new Map<string, { record: DownloadRecord; item: DownloadItem | null }>();
const wiredPartitions = new Set<string>();
const activeSessions = new Map<string, Session>();
const privateDownloads = new Map<Session, Set<DownloadItem>>();
const privateSessionsPendingCleanup = new Set<Session>();
const blockedRequestsByOrigin = new Map<string, Map<string, number>>();
const blockedRequestCountsByOrigin = new Map<string, number>();
let blockedRequestUpdateTimer: NodeJS.Timeout | null = null;
let tabSuspensionTimer: NodeJS.Timeout | null = null;
let adBlocker: ElectronBlocker | null = null;
let adBlockerLoading: Promise<ElectronBlocker> | null = null;
let trackedAdBlocker: ElectronBlocker | null = null;
let adBlockReady = false;
let adBlockError: string | null = null;
let adBlockStatsSaveTimer: NodeJS.Timeout | null = null;
const adBlockSessionCleanups = new Map<Session, () => void>();
type PageRequestStats = { requests: number; domains: Set<string>; connectedDomains: Set<string> };
const pageRequestStatsByOrigin = new Map<string, PageRequestStats>();
type PendingPermissionRequest = { callback: (allowed: boolean) => void; origin: string; permission: SitePermissionName };
// Chromium keeps the page blocked until this callback runs, so a request must never
// stay pending forever: it is answered, cancelled with its tab, or expired.
const PERMISSION_REQUEST_MAX_AGE_MS = 60_000;
const pendingPermissionRequests = new PendingPermissionRegistry<PendingPermissionRequest>(PERMISSION_REQUEST_MAX_AGE_MS);
let permissionRequestSweepTimer: NodeJS.Timeout | null = null;
let adBlockerStartupTimer: NodeJS.Timeout | null = null;
let adBlockerStarted = false;
let lastMemorySuspensionAt = 0;
// webContents id -> tab, so the blocking hooks stop scanning every tab on every
// single network request.
const contentsTabIndex = new Map<number, Tab>();
const sitePermissionNames: SitePermissionName[] = ['media', 'geolocation', 'notifications', 'clipboard-read', 'midiSysex'];

// The toolbar popup shares the preload, but it does not need the main window's
// full API. Keep its explicit IPC surface deliberately small.
const popupIpcChannels = new Set([
  'browser:get-state',
  'vpn:get-state',
  'vpn:import-profile',
  'vpn:connect',
  'vpn:disconnect',
  'vpn:remove-profile',
  'vpn:open-provider',
  'toolbar-popup:close',
  'toolbar-popup:resize',
  'toolbar-popup:action',
  'downloads:open-history',
  'settings:update',
  'privacy:set-site-adblock-excluded',
  'browser:reload',
  'downloads:action'
]);

function expectedRendererDocumentUrl() {
  return process.env.ELECTRON_RENDERER_URL
    ?? pathToFileURL(join(__dirname, '../renderer/index.html')).href;
}

function isTrustedRendererUrlForMain(candidate: string) {
  try {
    const actual = new URL(candidate);
    const expected = new URL(expectedRendererDocumentUrl());
    return actual.protocol === expected.protocol
      && actual.host === expected.host
      && actual.pathname === expected.pathname
      && (actual.protocol === 'file:' || actual.origin === expected.origin);
  } catch {
    return false;
  }
}

function isTrustedAppIpcEvent(event: { sender: WebContents; senderFrame: { url: string } | null }, channel: string) {
  const sender = event.sender;
  return isTrustedIpcSender({
    sender,
    senderFrame: event.senderFrame,
    mainFrame: sender.mainFrame,
    mainWindowSender: mainWindow?.webContents,
    popupWindowSender: toolbarPopupWindow?.webContents,
    allowPopup: popupIpcChannels.has(channel),
    frameUrl: event.senderFrame?.url ?? '',
    expectedRendererUrl: expectedRendererDocumentUrl()
  });
}

type AppIpcInvokeHandler = (event: IpcMainInvokeEvent, ...args: any[]) => any;
type AppIpcListener = (event: IpcMainEvent, ...args: any[]) => void;

function registerAppIpcHandler(channel: string, handler: AppIpcInvokeHandler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!isTrustedAppIpcEvent(event, channel)) return false;
    if (channel === 'settings:update' && event.sender === toolbarPopupWindow?.webContents) {
      const patch = args[0];
      if (!patch || typeof patch !== 'object'
        || Object.keys(patch).some((key) => key !== 'adBlockEnabled')
        || typeof patch.adBlockEnabled !== 'boolean') return false;
    }
    return handler(event, ...args);
  });
}

function registerAppIpcListener(channel: string, listener: AppIpcListener) {
  ipcMain.on(channel, (event, ...args) => {
    if (!isTrustedAppIpcEvent(event, channel)) return;
    listener(event, ...args);
  });
}

const activeTab = () => tabs.find((tab) => tab.id === activeTabId) ?? null;
const tabWebContents = (tab: Tab) => {
  const contents = tab.view?.webContents;
  return contents && !contents.isDestroyed() ? contents : null;
};

function finishPrivateSessionCleanup(ses: Session) {
  const pendingDownloads = privateDownloads.get(ses);
  if (pendingDownloads?.size) return;
  const partition = [...activeSessions].find(([, activeSession]) => activeSession === ses)?.[0];
  if (!partition) return;
  privateSessionsPendingCleanup.delete(ses);
  disableAdBlockingInSession(ses);
  activeSessions.delete(partition);
  wiredPartitions.delete(partition);
  privateDownloads.delete(ses);
  void ses.clearStorageData()
    .then(() => ses.clearCache())
    .catch((error) => console.warn('[Umbrella] Could not clear a closed private session:', error));
}

function requestPrivateSessionCleanup(partition: string) {
  const ses = activeSessions.get(partition);
  if (!ses) return;
  privateSessionsPendingCleanup.add(ses);
  finishPrivateSessionCleanup(ses);
}
const toTabInfo = (tab: Tab) => ({
  id: tab.id, title: tab.title || 'Nuova scheda', url: tab.url,
  isNewTab: !tab.url, loading: tab.loading,
  ...getTabNavigationState(tabWebContents(tab)),
  audible: tab.audible, incognito: tab.incognito, faviconUrl: tab.faviconUrl, suspended: tab.suspended
});

const currentDownloads = () => {
  const privateMode = !!activeTab()?.incognito;
  return [...downloads.values()]
    .filter(({ record }) => !record.privateTabId || privateMode)
    .map(({ record }) => {
      const { privateTabId: _privateTabId, ...visibleRecord } = record;
      return { ...visibleRecord };
    });
};

function getSitePrivacyState() {
  const tab = activeTab();
  const origin = tab?.incognito ? null : getHttpOrigin(tab?.url);
  const trackers = origin ? blockedRequestsByOrigin.get(origin) : undefined;
  const pageStats = origin ? pageRequestStatsByOrigin.get(origin) : undefined;
  const blockedRequestCount = origin ? blockedRequestCountsByOrigin.get(origin) ?? 0 : 0;
  const knownDomainCount = pageStats?.domains.size ?? 0;
  return {
    origin,
    permissions: origin ? { ...database.settings.sitePermissions[origin] } : {},
    adBlockEnabled: database.settings.adBlockEnabled,
    adBlockExcluded: origin ? database.settings.adBlockExcludedSites.includes(origin) : false,
    blockedRequestCount,
    pageRequestCount: pageStats?.requests ?? 0,
    connectedDomainCount: pageStats?.connectedDomains.size ?? 0,
    knownDomainCount,
    blockedTotal: database.adBlockStats.blockedRequests,
    requestTotal: database.adBlockStats.totalRequests,
    blockedPagePercent: blockedPercentage(blockedRequestCount, pageStats?.requests ?? 0),
    blockedTotalPercent: blockedPercentage(database.adBlockStats.blockedRequests, database.adBlockStats.totalRequests),
    blockedTrackers: trackers
      ? [...trackers.entries()].map(([hostname, count]) => ({ hostname, count })).sort((left, right) => right.count - left.count).slice(0, 20)
      : []
  };
}

function denyPendingPermissions(entries: Array<{ id: string; value: PendingPermissionRequest }>) {
  if (!entries.length) return;
  for (const { value } of entries) value.callback(false);
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('permissions:cancelled', entries.map(({ id }) => id));
  }
}

function isSiteAdBlockExcluded(origin: string | null) {
  return !!origin && database.settings.adBlockExcludedSites.includes(origin);
}

const hostnameOf = (value: string) => {
  try { return new URL(value).hostname; } catch { return ''; }
};

function scheduleAdBlockStatsSave() {
  if (adBlockStatsSaveTimer) return;
  adBlockStatsSaveTimer = setTimeout(() => {
    adBlockStatsSaveTimer = null;
    saveDatabase();
  }, 30_000);
}

function pageStatsFor(origin: string) {
  let stats = pageRequestStatsByOrigin.get(origin);
  if (!stats) {
    stats = { requests: 0, domains: new Set(), connectedDomains: new Set() };
    pageRequestStatsByOrigin.set(origin, stats);
  }
  if (pageRequestStatsByOrigin.size > 80) {
    const oldest = pageRequestStatsByOrigin.keys().next().value;
    if (oldest && oldest !== origin) pageRequestStatsByOrigin.delete(oldest);
  }
  return stats;
}

function resetPageRequestStats(origin: string | null) {
  if (!origin) return;
  pageRequestStatsByOrigin.delete(origin);
  blockedRequestCountsByOrigin.delete(origin);
  blockedRequestsByOrigin.delete(origin);
}

function recordBlockedRequest(origin: string, requestUrl: string, countsTowardsPage: boolean) {
  database.adBlockStats.blockedRequests += 1;
  scheduleAdBlockStatsSave();
  if (!countsTowardsPage) return;

  let hostname = '';
  try { hostname = new URL(requestUrl).hostname; } catch { return; }
  if (!hostname) return;
  blockedRequestCountsByOrigin.set(origin, (blockedRequestCountsByOrigin.get(origin) ?? 0) + 1);
  let trackers = blockedRequestsByOrigin.get(origin);
  if (!trackers) {
    trackers = new Map();
    blockedRequestsByOrigin.set(origin, trackers);
  }
  trackers.set(hostname, (trackers.get(hostname) ?? 0) + 1);
  if (trackers.size > 100) {
    const leastRecent = trackers.keys().next().value;
    if (leastRecent) trackers.delete(leastRecent);
  }
  if (blockedRequestsByOrigin.size > 100) {
    const leastRecentOrigin = blockedRequestsByOrigin.keys().next().value;
    if (leastRecentOrigin && leastRecentOrigin !== origin) {
      blockedRequestsByOrigin.delete(leastRecentOrigin);
      blockedRequestCountsByOrigin.delete(leastRecentOrigin);
    }
  }
  if (blockedRequestUpdateTimer) return;
  blockedRequestUpdateTimer = setTimeout(() => {
    blockedRequestUpdateTimer = null;
    emitState();
  }, 500);
}

function installAdBlockerTracking(blocker: ElectronBlocker) {
  const originalBeforeRequest = blocker.onBeforeRequest.bind(blocker);
  const originalHeadersReceived = blocker.onHeadersReceived.bind(blocker);
  const originalInjectCosmetics = blocker.onInjectCosmeticFilters.bind(blocker);

  blocker.onBeforeRequest = (details, callback) => {
    const tab = contentsTabIndex.get(details.webContentsId ?? -1);
    const origin = requestOriginFor(details, tab?.url, !!tab?.incognito);
    if (isSiteAdBlockExcluded(origin)) {
      callback({});
      return;
    }
    const countsTowardsPage = !!origin && details.resourceType !== 'mainFrame';
    const pageStats = countsTowardsPage ? pageStatsFor(origin!) : null;
    const hostname = countsTowardsPage ? hostnameOf(details.url) : '';
    if (pageStats) {
      pageStats.requests += 1;
      if (hostname) pageStats.domains.add(hostname);
    }
    if (origin) {
      database.adBlockStats.totalRequests += 1;
      scheduleAdBlockStatsSave();
    }
    originalBeforeRequest(details, (response) => {
      const blocked = !!response.cancel || !!response.redirectURL;
      if (blocked && origin) {
        recordBlockedRequest(origin, details.url, countsTowardsPage);
      } else if (pageStats && hostname) {
        pageStats.connectedDomains.add(hostname);
      }
      callback(response);
    });
  };
  blocker.onHeadersReceived = (details, callback) => {
    const tab = contentsTabIndex.get(details.webContentsId ?? -1);
    const origin = requestOriginFor(details, tab?.url, !!tab?.incognito);
    if (isSiteAdBlockExcluded(origin)) {
      callback({});
      return;
    }
    originalHeadersReceived(details, callback);
  };
  blocker.onInjectCosmeticFilters = (event, url, message) => {
    if (isSiteAdBlockExcluded(getHttpOrigin(url))) return Promise.resolve();
    return originalInjectCosmetics(event, url, message);
  };
}

function getAdBlockPreloadPath(): string {
  try {
    return getAppRequire().resolve('@ghostery/adblocker-electron-preload');
  } catch (error) {
    console.warn('[Umbrella] Could not locate the ad blocker preload script:', error);
    return '';
  }
}

function enableAdBlockingInSession(ses: Session) {
  const blocker = adBlocker;
  if (!blocker || adBlockSessionCleanups.has(ses)) return;
  try {
    adBlockSessionCleanups.set(ses, registerAdBlockInSession(ses, blocker, getAdBlockPreloadPath(), {
      onBeforeRequest: (details, callback) => blocker.onBeforeRequest(details, callback),
      onHeadersReceived: (details, callback) => blocker.onHeadersReceived(details, callback)
    }));
  } catch (error) {
    console.warn('[Umbrella] Could not enable ad blocking in a session:', error);
  }
}

function disableAdBlockingInSession(ses: Session) {
  const cleanup = adBlockSessionCleanups.get(ses);
  if (!cleanup) return;
  adBlockSessionCleanups.delete(ses);
  try { cleanup(); } catch (error) { console.warn('[Umbrella] Could not disable ad blocking in a session:', error); }
}

function getExtensionsInfo() {
  return database.extensions.map(({ id, name, version, enabled, path }) => ({
    id, name, version, enabled, iconDataUrl: getExtensionIconDataUrl(path)
  }));
}

function getExtensionIconDataUrl(extensionDirectory: string): string | undefined {
  try {
    const manifestPath = join(extensionDirectory, 'manifest.json');
    if (!existsSync(manifestPath)) return undefined;
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
      icons?: Record<string, string>;
      action?: { default_icon?: string | Record<string, string> };
      browser_action?: { default_icon?: string | Record<string, string> };
    };
    const iconDefinitions = [manifest.action?.default_icon, manifest.browser_action?.default_icon, manifest.icons];
    const candidates = iconDefinitions.flatMap((definition) => {
      if (typeof definition === 'string') return [definition];
      if (!definition || typeof definition !== 'object') return [];
      return Object.entries(definition)
        .sort(([left], [right]) => Number(right) - Number(left))
        .map(([, iconPath]) => iconPath);
    });
    const root = realpathSync(extensionDirectory);
    for (const candidate of candidates) {
      if (typeof candidate !== 'string' || isAbsolute(candidate)) continue;
      const requestedPath = resolve(root, candidate);
      if (!existsSync(requestedPath) || !statSync(requestedPath).isFile()) continue;
      const iconPath = realpathSync(requestedPath);
      const relativePath = relative(root, iconPath);
      if (!relativePath || relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) continue;
      const mimeType = ({ '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' } as Record<string, string>)[extname(iconPath).toLowerCase()];
      if (!mimeType || statSync(iconPath).size > 512 * 1024) continue;
      return `data:${mimeType};base64,${readFileSync(iconPath).toString('base64')}`;
    }
  } catch (error) {
    console.warn('[Umbrella] Could not load an extension icon:', error);
  }
  return undefined;
}

function getWallpaperUrl() {
  const wallpaperPath = database.settings.wallpaperPath;
  return wallpaperPath && existsSync(wallpaperPath) ? pathToFileURL(wallpaperPath).href : null;
}

function startAdBlocker() {
  if (adBlockerStarted) return;
  adBlockerStarted = true;
  if (adBlockerStartupTimer) { clearTimeout(adBlockerStartupTimer); adBlockerStartupTimer = null; }
  void syncAdBlocker();
}

async function syncAdBlocker() {
  adBlockerStarted = true;
  if (!database.settings.adBlockEnabled) {
    for (const ses of activeSessions.values()) disableAdBlockingInSession(ses);
    adBlockReady = false;
    adBlockError = null;
    emitState();
    return;
  }

  try {
    if (!adBlocker) {
      if (!adBlockerLoading) {
        const filterDirectory = join(getDataDirectory(), 'filters');
        mkdirSync(filterDirectory, { recursive: true });
        const cachePath = join(filterDirectory, 'adblock-engine.bin');
        // Filter lists change daily; a cached engine older than a few days is dropped.
        pruneAdBlockCache(cachePath);
        adBlockerLoading = Promise.all([
          import('@ghostery/adblocker-electron'),
          import('cross-fetch')
        ]).then(([{ ElectronBlocker }, { default: fetch }]) => {
          logStartupTiming('Ghostery blocker module loaded');
          return ElectronBlocker.fromPrebuiltFull(fetch, {
            path: cachePath,
            read: (filePath: string) => readFile(filePath),
            write: (filePath: string, data: Uint8Array) => writeFile(filePath, data)
          });
        }).finally(() => { adBlockerLoading = null; });
      }
      adBlocker = await adBlockerLoading;
    }
    if (trackedAdBlocker !== adBlocker) {
      installAdBlockerTracking(adBlocker);
      trackedAdBlocker = adBlocker;
    }
    // Respect a toggle changed while the filter engine was being loaded.
    if (!database.settings.adBlockEnabled) {
      for (const ses of activeSessions.values()) disableAdBlockingInSession(ses);
      adBlockReady = false;
      adBlockError = null;
      emitState();
      return;
    }
    for (const ses of activeSessions.values()) enableAdBlockingInSession(ses);
    adBlockReady = true;
    adBlockError = null;
  } catch (error) {
    adBlockReady = false;
    adBlockError = error instanceof Error ? error.message : 'Impossibile caricare i filtri.';
    console.warn('[Umbrella] Ad blocker could not be initialized:', error);
  }
  emitState();
}

function readExtensionManifest(extensionDirectory: string) {
  const manifestPath = join(extensionDirectory, 'manifest.json');
  if (!existsSync(manifestPath) || !statSync(manifestPath).isFile()) throw new Error('Nella cartella selezionata non è presente manifest.json.');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { name?: unknown; version?: unknown; manifest_version?: unknown };
  if (manifest.manifest_version !== 3) throw new Error('Per questa versione sono accettate estensioni Manifest V3.');
  if (typeof manifest.name !== 'string' || !manifest.name.trim() || typeof manifest.version !== 'string') throw new Error('Il manifest dell’estensione non contiene nome e versione validi.');
  return { name: manifest.name.trim(), version: manifest.version };
}

async function restoreInstalledExtensions() {
  const ses = session.fromPartition(DEFAULT_PARTITION, { cache: true });
  let changed = false;
  await Promise.all(database.extensions.filter((item) => item.enabled).map(async (item) => {
    try {
      if (!existsSync(item.path)) throw new Error('Cartella estensione non trovata.');
      const loaded = await ses.extensions.loadExtension(item.path);
      item.id = loaded.id;
      item.name = loaded.name || item.name;
      item.version = loaded.version || item.version;
    } catch (error) {
      item.enabled = false;
      changed = true;
      console.warn(`[Umbrella] Extension ${item.name} was not restored:`, error);
    }
  }));
  if (changed) saveDatabase();
}

// The history list is by far the heaviest field of the state payload (500
// entries, up to ~190 KB). It is only sent when it actually changed: every tab
// event (loading, title, favicon, navigation) used to serialise it again.
let historyRevision = 0;
let sentHistoryRevision = -1;

function touchHistory() { historyRevision += 1; }

function getBrowserState(includeHistory = historyRevision !== sentHistoryRevision) {
  if (includeHistory) sentHistoryRevision = historyRevision;
  return {
    version: app.getVersion(),
    tabs: tabs.map(toTabInfo), activeTabId,
    bookmarks: database.bookmarks,
    startPageShortcuts: database.startPageShortcuts,
    ...(includeHistory ? { history: database.history.slice(0, 500) } : {}),
    historyCount: database.history.length,
    downloads: currentDownloads(),
    settings: database.settings,
    wallpaperUrl: getWallpaperUrl(),
    extensions: getExtensionsInfo(),
    adBlockReady,
    adBlockError,
    sitePrivacy: getSitePrivacyState()
  };
}

// A single navigation fires did-start-loading, title, favicon, did-navigate and
// did-stop-loading: each one used to build and send a full state payload.
let pendingStatePush: NodeJS.Timeout | null = null;
let startupStateReady = true;
let startupStatePromise: Promise<void> = Promise.resolve();
let startupStatePushPending = false;

function emitState() {
  if (!startupStateReady) {
    startupStatePushPending = true;
    return;
  }
  if (pendingStatePush) return;
  pendingStatePush = setTimeout(() => {
    pendingStatePush = null;
    const state = getBrowserState();
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('browser:state', state);
    if (toolbarPopupWindow && !toolbarPopupWindow.isDestroyed()) toolbarPopupWindow.webContents.send('browser:state', state);
  }, 16);
  pendingStatePush.unref?.();
}

function persistSession() {
  database.lastSession = tabs
    .filter((tab) => !tab.incognito && tab.url && isSafeWebUrl(tab.url))
    .map((tab) => ({ url: tab.url, title: tab.title }))
    .slice(-30);
  saveDatabase();
}

function updateTab(tab: Tab, patch: Partial<Pick<Tab, 'title' | 'url' | 'loading' | 'audible' | 'faviconUrl' | 'suspended'>>) {
  Object.assign(tab, patch);
  emitState();
}

// Pages that go fullscreen (every video player does) raise
// enter-html-full-screen on their own WebContents. Electron only resizes a
// BrowserWindow's built-in page for that, so a tab view would stay in its small
// rectangle: the window is put in fullscreen and the view is stretched over the
// whole client area, hiding the browser chrome until the page leaves it again.
let htmlFullscreenTabId: string | null = null;
let htmlFullscreenExpandedWindow = false;

function setHtmlFullscreen(tabId: string | null) {
  const hadFullscreenTab = !!htmlFullscreenTabId;
  const windowWasExpanded = htmlFullscreenExpandedWindow;
  htmlFullscreenTabId = tabId;
  if (!tabId) htmlFullscreenExpandedWindow = false;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (tabId && !mainWindow.isFullScreen()) {
      htmlFullscreenExpandedWindow = true;
      mainWindow.setFullScreen(true);
    } else if (!tabId && hadFullscreenTab && windowWasExpanded) {
      mainWindow.setFullScreen(false);
    }
  }
  applyContentViewVisibility();
}

function applyContentViewVisibility() {
  for (const tab of tabs) {
    if (tab.view && tabWebContents(tab)) tab.view.setVisible(false);
  }
  if (htmlFullscreenTabId) {
    const fullscreenTab = tabs.find((tab) => tab.id === htmlFullscreenTabId);
    if (fullscreenTab?.view && tabWebContents(fullscreenTab) && mainWindow && !mainWindow.isDestroyed()) {
      const [width, height] = mainWindow.getContentSize();
      fullscreenTab.view.setBorderRadius(0);
      fullscreenTab.view.setBounds({
        x: 0,
        y: 0,
        width: Math.max(1, Math.round(width)),
        height: Math.max(1, Math.round(height))
      });
      fullscreenTab.view.setVisible(true);
      return;
    }
    htmlFullscreenTabId = null;
  }
  const current = activeTab();
  if (current?.view && tabWebContents(current) && contentBounds.visible && mainWindow && !mainWindow.isMinimized()) {
    current.view.setBorderRadius(contentBounds.rounded ? 10 : 0);
    current.view.setBounds({
      x: Math.max(0, Math.round(contentBounds.x)),
      y: Math.max(0, Math.round(contentBounds.y)),
      width: Math.max(1, Math.round(contentBounds.width)),
      height: Math.max(1, Math.round(contentBounds.height))
    });
    current.view.setVisible(true);
  }
}

function addHistory(tab: Tab) {
  if (tab.incognito || !isSafeWebUrl(tab.url)) return;
  database.history.unshift({ id: randomUUID(), title: tab.title || tab.url, url: tab.url, visitedAt: Date.now() });
  database.history = database.history.slice(0, 5000);
  touchHistory();
  saveDatabase();
}

function handleDownload(partitionSession: Session, item: DownloadItem, isPrivate: boolean, savePathOverride?: string, privateTabId?: string) {
  if (savePathOverride) item.setSavePath(savePathOverride);
  const id = randomUUID();
  const record: DownloadRecord = {
    id,
    ...(isPrivate && privateTabId ? { privateTabId } : {}),
    filename: item.getFilename(),
    url: item.getURL(),
    receivedBytes: item.getReceivedBytes(),
    totalBytes: item.getTotalBytes(),
    remainingSeconds: null,
    state: 'progressing',
    paused: false,
    savePath: item.getSavePath()
  };
  if (isPrivate) {
    const items = privateDownloads.get(partitionSession) ?? new Set<DownloadItem>();
    items.add(item);
    privateDownloads.set(partitionSession, items);
    item.once('done', () => {
      items.delete(item);
      if (!items.size) privateDownloads.delete(partitionSession);
      if (privateSessionsPendingCleanup.has(partitionSession)) finishPrivateSessionCleanup(partitionSession);
    });
  }
  downloads.set(id, { record, item });
  if (!isPrivate || activeTab()?.incognito) emitState();

  const settings = database.settings;
  if (savePathOverride) {
    record.savePath = savePathOverride;
  } else if (settings.askDownloadLocation && !isPrivate) {
    const saveChoice = mainWindow && !mainWindow.isDestroyed()
      ? dialog.showSaveDialog(mainWindow, { defaultPath: record.filename })
      : dialog.showSaveDialog({ defaultPath: record.filename });
    void saveChoice.then((choice) => {
      if (choice.canceled || !choice.filePath) item.cancel();
      else item.setSavePath(choice.filePath);
      record.savePath = choice.filePath ?? '';
      if (!isPrivate || activeTab()?.incognito) emitState();
    }).catch(() => item.cancel());
  }

  let lastSampleAt = Date.now();
  let lastSampleBytes = record.receivedBytes;
  let smoothedBytesPerSecond = 0;
  item.on('updated', (_event, state) => {
    const now = Date.now();
    record.receivedBytes = item.getReceivedBytes();
    record.totalBytes = item.getTotalBytes();
    record.paused = item.isPaused();
    record.savePath = item.getSavePath();
    record.state = state;
    const elapsedSeconds = (now - lastSampleAt) / 1000;
    const bytesSinceSample = record.receivedBytes - lastSampleBytes;
    if (elapsedSeconds > 0 && bytesSinceSample > 0) {
      const sampleSpeed = bytesSinceSample / elapsedSeconds;
      smoothedBytesPerSecond = smoothedBytesPerSecond
        ? smoothedBytesPerSecond * 0.7 + sampleSpeed * 0.3
        : sampleSpeed;
    }
    lastSampleAt = now;
    lastSampleBytes = record.receivedBytes;
    record.remainingSeconds = state === 'progressing'
      && !record.paused
      && record.totalBytes > record.receivedBytes
      && smoothedBytesPerSecond > 0
      ? Math.ceil((record.totalBytes - record.receivedBytes) / smoothedBytesPerSecond)
      : null;
    if (!isPrivate || activeTab()?.incognito) emitState();
  });
  item.once('done', (_event, state) => {
    record.receivedBytes = item.getReceivedBytes();
    record.totalBytes = item.getTotalBytes();
    record.paused = false;
    record.savePath = item.getSavePath();
    record.state = state;
    record.remainingSeconds = null;
    const download = downloads.get(id);
    if (download) download.item = null;
    pruneCompletedDownloads(downloads, (download) => download.record.state);
    if (!isPrivate || activeTab()?.incognito) emitState();
    if (state === 'completed' && !isPrivate && database.settings.downloadNotifications && Notification.isSupported()) {
      new Notification({ title: 'Download completato', body: record.filename }).show();
    }
  });
}

function configureSession(partition: string, isPrivate: boolean, privateTabId?: string) {
  const ses = session.fromPartition(partition, { cache: true });
  // Google refuses its sign-in flow when the user agent advertises Electron as
  // an embedded webview; pages get the plain Chrome identity of this engine.
  ses.setUserAgent(browserUserAgent(ses.getUserAgent(), 'umbrella'));
  activeSessions.set(partition, ses);
  if (wiredPartitions.has(partition)) return ses;
  wiredPartitions.add(partition);
  if (adBlocker && database.settings.adBlockEnabled) enableAdBlockingInSession(ses);

  ses.on('will-download', (_event, item, webContents) => {
    const pending = webContents ? pendingContextSavePaths.get(webContents.id) : undefined;
    const savePath = pending?.url === item.getURL() ? pending.filePath : undefined;
    if (savePath && webContents) pendingContextSavePaths.delete(webContents.id);
    handleDownload(ses, item, isPrivate, savePath, privateTabId);
  });
  ses.setPermissionRequestHandler((webContents, permission, callback, details) => {
    // Video players (YouTube, Twitch, Vimeo, ...) need the fullscreen
    // permission before they can fill the screen. Browsers grant it without a
    // prompt, so Umbrella does the same instead of silently refusing to enter
    // fullscreen when the user clicks the player button.
    if (permission === 'fullscreen') return callback(true);
    const supportedPermission = sitePermissionNames.find((item) => item === permission);
    if (!supportedPermission || isPrivate) return callback(false);
    if (!mainWindow || mainWindow.isDestroyed()) return callback(false);
    const origin = getHttpOrigin(details.requestingUrl);
    if (!origin) return callback(false);
    const savedDecision = database.settings.sitePermissions[origin]?.[supportedPermission];
    if (typeof savedDecision === 'boolean') return callback(savedDecision);
    const id = randomUUID();
    const tabId = tabs.find((tab) => tabWebContents(tab)?.id === webContents.id)?.id ?? '';
    pendingPermissionRequests.add(id, tabId, { callback, origin, permission: supportedPermission });
    let hostname = origin;
    try { hostname = new URL(origin).hostname || origin; } catch {}
    mainWindow.webContents.send('permissions:request', {
      id,
      tabId,
      permission: supportedPermission,
      origin,
      hostname
    });
  });
  return ses;
}

// The sign-in popup allowlist can be switched off in settings; a page that asks
// for a window explicitly (window.open with features) keeps working anyway.
function canOpenPopup(url: string, disposition: string) {
  if (!shouldOpenInPopup(url, disposition)) return false;
  if (!isBlankPopupUrl(url) && !isSafeWebUrl(url)) return false;
  return database.settings.authPopupsEnabled || disposition === 'new-window';
}

function popupWindowOptions(ses: Session, owner: BrowserWindow): BrowserWindowConstructorOptions {
  return {
    parent: owner,
    width: 900,
    height: 720,
    minWidth: 460,
    minHeight: 520,
    autoHideMenuBar: true,
    title: 'Accesso',
    webPreferences: { session: ses, nodeIntegration: false, contextIsolation: true, sandbox: true }
  };
}

// Popups are ordinary browser windows, but they still must not navigate to
// file: or other local schemes, and launcher URLs have to reach Windows.
function guardPopupWindow(popup: BrowserWindow, ses: Session, incognito: boolean) {
  const childContents = popup.webContents;
  childContents.setWindowOpenHandler(({ url, disposition }) => {
    if (isLaunchableExternalProtocol(url)) { forwardExternalLaunch(url); return { action: 'deny' }; }
    if (url.startsWith('mailto:')) { void shell.openExternal(url); return { action: 'deny' }; }
    if (canOpenPopup(url, disposition)) {
      return { action: 'allow', overrideBrowserWindowOptions: popupWindowOptions(ses, popup) };
    }
    if (isSafeWebUrl(url)) createTab(url, incognito);
    return { action: 'deny' };
  });
  childContents.on('did-create-window', (child) => guardPopupWindow(child, ses, incognito));
  childContents.on('will-navigate', (event, url) => {
    if (isLaunchableExternalProtocol(url)) { event.preventDefault(); forwardExternalLaunch(url); return; }
    if (!isSafeWebUrl(url) && url !== 'about:blank') event.preventDefault();
  });
  childContents.on('will-frame-navigate', (details) => {
    if (!isLaunchableExternalProtocol(details.url)) return;
    details.preventDefault();
    forwardExternalLaunch(details.url);
  });
  childContents.on('did-start-navigation', (details) => {
    if (isLaunchableExternalProtocol(details.url)) forwardExternalLaunch(details.url);
  });
}

function isAllowedTabNavigation(tab: Tab, value: string) {
  return isSafeWebUrl(value)
    || value === 'about:blank'
    || isAllowedAssociatedHtmlNavigation(tab.associatedHtmlFile, value);
}

function printCurrentPage() {
  const contents = currentTabView();
  if (!contents || contents.isDestroyed()) return false;
  contents.print({}, (success, failureReason) => {
    if (!success) console.warn('[Umbrella] Could not print the page:', failureReason);
  });
  return true;
}

function handleBrowserShortcut(event: { preventDefault: () => void }, input: BrowserShortcutInput) {
  const action = resolveBrowserShortcut(input);
  if (!action) return;
  event.preventDefault();
  const current = activeTab();
  if (action === 'focus-address') {
    mainWindow?.webContents.send('ui:focus-address');
  } else if (action === 'new-private-tab') {
    toggleIncognitoMode();
  } else if (action === 'restore-tab') {
    const previous = recentlyClosed.shift();
    if (previous) createTab(previous.url, false, true, null, previous.title);
  } else if (action === 'new-tab') {
    createTab();
  } else if (action === 'close-tab') {
    if (current) closeTab(current.id);
  } else if (action === 'reload') {
    currentTabView()?.reload();
  } else if (action === 'find') {
    mainWindow?.webContents.send('ui:find');
  } else if (action === 'history' || action === 'downloads') {
    mainWindow?.webContents.send('ui:open-panel', action);
  } else if (action === 'print') {
    printCurrentPage();
  } else if (action === 'previous-tab' || action === 'next-tab') {
    const offset = action === 'previous-tab' ? -1 : 1;
    const currentWorkspace = current?.incognito ?? false;
    switchTab(nextWorkspaceTabId(tabs, activeTabId, currentWorkspace, offset));
  }
}

function createPageView(tab: Tab): WebContentsView | null {
  if (!mainWindow || mainWindow.isDestroyed()) return null;
  const ownerWindow = mainWindow;
  if (tabWebContents(tab)) return tab.view;
  if (tab.view) {
    try { mainWindow.contentView.removeChildView(tab.view); } catch { /* already detached */ }
    tab.view = null;
  }
  const partition = tab.incognito ? `umbrella-private-${tab.id}` : DEFAULT_PARTITION;
  const ses = configureSession(partition, tab.incognito, tab.incognito ? tab.id : undefined);
  const view = new WebContentsView({
    webPreferences: {
      partition,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      // Every renderer used to start its own spellchecker and dictionary set.
      spellcheck: false
    }
  });
  tab.view = view;
  mainWindow.contentView.addChildView(view);
  view.setVisible(false);

  const contents = view.webContents;
  contents.once('did-finish-load', () => {
    if (firstPageLoadReported) return;
    firstPageLoadReported = true;
    logStartupTiming('first web page loaded');
  });
  contentsTabIndex.set(contents.id, tab);
  contents.setBackgroundThrottling(true);
  contents.on('enter-html-full-screen', () => setHtmlFullscreen(tab.id));
  contents.on('leave-html-full-screen', () => {
    if (htmlFullscreenTabId === tab.id) setHtmlFullscreen(null);
  });
  // Esc has to leave the page's fullscreen even when the page itself does not
  // listen for it, or the browser chrome would stay hidden.
  contents.on('before-input-event', (event, input) => {
    if (htmlFullscreenTabId !== tab.id || input.type !== 'keyDown' || input.key !== 'Escape') return;
    event.preventDefault();
    contents.executeJavaScript('document.exitFullscreen().catch(() => {})').catch(() => {});
    // The page normally reports leave-html-full-screen right away; if it does
    // not, the browser chrome must not stay hidden behind the stretched view.
    const fallback = setTimeout(() => {
      if (htmlFullscreenTabId === tab.id) setHtmlFullscreen(null);
    }, 600);
    fallback.unref?.();
  });
  contents.setWindowOpenHandler(({ url, disposition }) => {
    if (isLaunchableExternalProtocol(url)) { forwardExternalLaunch(url); return { action: 'deny' }; }
    if (url.startsWith('mailto:')) { void shell.openExternal(url); return { action: 'deny' }; }
    // Sign-in flows end with window.opener.postMessage() inside the popup, so
    // they need a real child window: a tab has no opener and the flow dies.
    if (canOpenPopup(url, disposition)) {
      return { action: 'allow', overrideBrowserWindowOptions: popupWindowOptions(ses, ownerWindow) };
    }
    if (isSafeWebUrl(url)) createTab(url, tab.incognito);
    return { action: 'deny' };
  });
  contents.on('did-create-window', (child) => guardPopupWindow(child, ses, tab.incognito));
  contents.on('context-menu', (event, params) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    event.preventDefault();

    const linkURL = typeof params.linkURL === 'string' && isSafeWebUrl(params.linkURL) ? params.linkURL : null;
    const imageURL = typeof params.srcURL === 'string' && isSafeWebUrl(params.srcURL) ? params.srcURL : null;
    const menuItems = buildBrowserContextMenu({
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      hasImageContents: params.hasImageContents || params.mediaType === 'image',
      imageURL,
      isEditable: params.isEditable,
      linkURL,
      selectionText: params.selectionText
    });
    const actions: Record<BrowserContextMenuAction, () => void> = {
      back: () => { if (contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack(); },
      'copy-image': () => contents.copyImageAt(params.x, params.y),
      'copy-image-address': () => { if (imageURL) clipboard.writeText(imageURL); },
      'copy-link': () => { if (linkURL) clipboard.writeText(linkURL); },
      'copy-selection': () => {
        if (params.isEditable) contents.copy();
        else if (params.selectionText) clipboard.writeText(params.selectionText);
      },
      forward: () => { if (contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward(); },
      inspect: () => contents.inspectElement(params.x, params.y),
      'open-image': () => { if (imageURL) createTab(imageURL, tab.incognito); },
      'open-link': () => { if (linkURL) createTab(linkURL, tab.incognito); },
      'open-link-incognito': () => { if (linkURL) createTab(linkURL, true); },
      paste: () => contents.paste(),
      print: () => contents.print({}, (success, failureReason) => {
        if (!success) console.warn('[Umbrella] Could not print the page:', failureReason);
      }),
      reload: () => contents.reload(),
      'save-image': () => { if (imageURL) saveContextUrlAs(contents, imageURL, 'Salva immagine con nome...'); },
      'save-link': () => { if (linkURL) saveContextUrlAs(contents, linkURL, 'Salva link con nome...'); },
      'save-page': () => savePageAs(contents),
      'select-all': () => contents.selectAll(),
      cut: () => contents.cut()
    };
    const template: MenuItemConstructorOptions[] = menuItems.map((item) => {
      if ('type' in item) return item;
      const { action, ...menuItem } = item;
      return { ...menuItem, click: actions[action] };
    });
    Menu.buildFromTemplate(template).popup({ window: mainWindow });
  });
  contents.once('destroyed', () => {
    contentsTabIndex.delete(contents.id);
    pendingContextSavePaths.delete(contents.id);
    if (tab.view !== view) return;
    try { view.setVisible(false); } catch { /* view is already destroyed */ }
    try { mainWindow?.contentView.removeChildView(view); } catch { /* already detached */ }
    tab.view = null;
    tab.loading = false;
    tab.audible = false;
    tab.suspended = !!tab.url;
    if (isAppQuitting || isMainWindowClosing || !tabs.some((item) => item.id === tab.id)) return;
    closeTab(tab.id);
  });
  contents.on('will-navigate', (event, url) => {
    const storeInstallId = chromeWebStoreInstallRequestId(url);
    if (storeInstallId && chromeWebStorePageExtensionId(contents.getURL()) === storeInstallId) {
      event.preventDefault();
      mainWindow?.webContents.send('extensions:store-install-request', storeInstallId);
      return;
    }
    if (url.startsWith('mailto:')) { event.preventDefault(); void shell.openExternal(url); return; }
    // Game launchers (Roblox, Steam, Epic, ...) are handed to Windows instead of
    // being loaded as a page: Electron would otherwise drop the navigation.
    if (isLaunchableExternalProtocol(url)) { event.preventDefault(); forwardExternalLaunch(url); return; }
    if (!isAllowedTabNavigation(tab, url)) event.preventDefault();
  });
  // Roblox and other launchers can start the handoff from a hidden iframe, which
  // never emits will-navigate.
  contents.on('will-frame-navigate', (details) => {
    if (!isLaunchableExternalProtocol(details.url)) return;
    details.preventDefault();
    forwardExternalLaunch(details.url);
  });
  contents.on('will-redirect', (event, url) => {
    if (isLaunchableExternalProtocol(url)) { event.preventDefault(); forwardExternalLaunch(url); return; }
    if (!isAllowedTabNavigation(tab, url)) event.preventDefault();
  });
  // Safety net: did-start-navigation fires for every frame, even when a
  // prevented navigation reports through no other handler.
  contents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) resetPageRequestStats(getHttpOrigin(details.url));
    if (isLaunchableExternalProtocol(details.url)) forwardExternalLaunch(details.url);
  });
  // Chromium can also report a launch scheme as an unknown URL instead of
  // emitting the navigation events; ERR_UNKNOWN_URL_SCHEME is -302.
  contents.on('did-fail-load', (_event, errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode !== -302) return;
    if (isLaunchableExternalProtocol(validatedURL)) forwardExternalLaunch(validatedURL);
  });
  contents.on('did-start-loading', () => updateTab(tab, { loading: true }));
  contents.on('did-stop-loading', () => updateTab(tab, { loading: false }));
  contents.on('page-title-updated', (_event, title) => updateTab(tab, { title: title || tab.url }));
  contents.on('page-favicon-updated', (_event, favicons) => updateTab(tab, { faviconUrl: favicons?.[0] ?? null }));
  contents.on('media-started-playing', () => updateTab(tab, { audible: true }));
  contents.on('media-paused', () => updateTab(tab, { audible: false }));
  contents.on('did-navigate', (_event, url) => {
    denyPendingPermissions(pendingPermissionRequests.cancelForTab(tab.id));
    // Per-page counters restart with every new document.
    updateTab(tab, { url, title: contents.getTitle() || url, loading: false });
    addHistory(tab);
    persistSession();
    if (database.settings.adBlockEnabled) startAdBlocker();
  });
  const injectStoreInstallButton = () => {
    const extensionId = chromeWebStorePageExtensionId(contents.getURL());
    if (!extensionId || contents.isDestroyed()) return;
    void import('./crx-store-bridge').then(({ buildChromeWebStoreInstallBridge }) =>
      contents.executeJavaScript(buildChromeWebStoreInstallBridge(extensionId))
    ).catch((error: unknown) => {
      console.warn('[Umbrella] Could not enable Chrome Web Store installation from this page:', error);
    });
  };
  contents.on('did-finish-load', injectStoreInstallButton);
  contents.on('did-navigate-in-page', injectStoreInstallButton);
  contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (isMainFrame) {
      updateTab(tab, { url });
      persistSession();
    }

  });
  contents.on('render-process-gone', () => updateTab(tab, { loading: false }));
  contents.on('before-input-event', handleBrowserShortcut);
  void ses;
  return view;
}

function saveContextUrlAs(contents: Electron.WebContents, url: string, title: string) {
  const encodedFilename = new URL(url).pathname.split('/').pop() || 'download';
  let filename = encodedFilename;
  try {
    filename = decodeURIComponent(encodedFilename);
  } catch {
    // Keep the encoded name when the URL contains malformed escapes.
  }
  filename = filename.replace(/[<>:"/\\|?*]/g, '_') || 'download';
  const options = { title, defaultPath: filename };
  const saveChoice = mainWindow && !mainWindow.isDestroyed()
    ? dialog.showSaveDialog(mainWindow, options)
    : dialog.showSaveDialog(options);
  void saveChoice.then((choice) => {
    if (choice.canceled || !choice.filePath || contents.isDestroyed()) return;
    pendingContextSavePaths.set(contents.id, { url, filePath: choice.filePath });
    try {
      contents.downloadURL(url);
    } catch (error) {
      pendingContextSavePaths.delete(contents.id);
      console.warn('[Umbrella] Could not start the context-menu download:', error);
    }
  }).catch((error) => console.warn('[Umbrella] Could not select a download location:', error));
}

function savePageAs(contents: Electron.WebContents) {
  const options = {
    title: 'Salva pagina con nome...',
    defaultPath: 'pagina.html',
    filters: [{ name: 'Pagina web', extensions: ['html'] }]
  };
  const saveChoice = mainWindow && !mainWindow.isDestroyed()
    ? dialog.showSaveDialog(mainWindow, options)
    : dialog.showSaveDialog(options);
  void saveChoice.then(async (choice) => {
    if (choice.canceled || !choice.filePath || contents.isDestroyed()) return;
    try {
      await contents.savePage(choice.filePath, 'HTMLComplete');
    } catch (error) {
      console.warn('[Umbrella] Could not save the page:', error);
    }
  }).catch((error) => console.warn('[Umbrella] Could not select a page save location:', error));
}

function loadTab(tab: Tab) {
  if (!tab.url || tabWebContents(tab)) return;
  const view = createPageView(tab);
  if (!view) return;
  tab.loading = true;
  tab.suspended = false;
  void view.webContents.loadURL(tab.url).catch((error: unknown) => {
    console.warn('[Umbrella] Navigation failed:', error);
    updateTab(tab, { loading: false });
  });
}

function createTab(
  url?: string,
  incognito?: boolean,
  loadImmediately = true,
  associatedHtmlFile: string | null = null,
  title = url ?? 'Nuova scheda'
) {
  const previous = activeTab();
  const isIncognito = incognito ?? previous?.incognito ?? false;
  if (previous) previous.inactiveSince = Date.now();
  const tab: Tab = {
    id: randomUUID(), title, url: url ?? '',
    loading: false, audible: false, incognito: isIncognito, faviconUrl: null, suspended: false, inactiveSince: null,
    associatedHtmlFile, view: null
  };
  tabs.push(tab);
  activeTabId = tab.id;
  if (tab.incognito) lastIncognitoTabId = tab.id;
  else lastNormalTabId = tab.id;
  if (url && loadImmediately) loadTab(tab);
  applyContentViewVisibility();
  emitState();
  persistSession();
  return tab.id;
}

function switchTab(id: string) {
  const tab = tabs.find((item) => item.id === id);
  if (!tab) return;
  if (htmlFullscreenTabId && htmlFullscreenTabId !== id) setHtmlFullscreen(null);
  const previous = activeTab();
  if (previous && previous.id !== id) previous.inactiveSince = Date.now();
  activeTabId = id;
  if (tab.incognito) lastIncognitoTabId = id;
  else lastNormalTabId = id;
  tab.inactiveSince = null;
  loadTab(tab);
  applyContentViewVisibility();
  emitState();
}

function toggleIncognitoMode() {
  const current = activeTab();
  const targetMode = !current?.incognito;
  const preferredId = targetMode ? lastIncognitoTabId : lastNormalTabId;
  const targetId = preferredWorkspaceTabId(tabs, targetMode, preferredId);
  if (targetId) {
    switchTab(targetId);
    return targetId;
  }
  return createTab(undefined, targetMode);
}

function closeTab(id: string) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return;
  const [tab] = tabs.splice(index, 1);
  if (htmlFullscreenTabId === id) setHtmlFullscreen(null);
  denyPendingPermissions(pendingPermissionRequests.cancelForTab(id));
  const wasActive = activeTabId === id;
  if (!tab.incognito && tab.url) {
    recentlyClosed.unshift({ url: tab.url, title: tab.title });
    recentlyClosed.length = Math.min(recentlyClosed.length, MAX_RECENTLY_CLOSED_TABS);
  }
  if (tab.view) {
    // Detach and hide the native view before destroying its WebContents. This avoids
    // stale native surfaces covering the renderer after a tab is removed.
    const closingView = tab.view;
    try { closingView.setVisible(false); } catch { /* view is already destroyed */ }
    try { mainWindow?.contentView.removeChildView(closingView); } catch { /* already detached */ }
    const closingContents = closingView.webContents;
    tab.view = null;
    if (closingContents && !closingContents.isDestroyed()) closingContents.close({ waitForBeforeUnload: false });
  }
  if (tab.incognito) {
    for (const [downloadId, entry] of downloads) {
      if (entry.record.privateTabId === tab.id) downloads.delete(downloadId);
    }
    requestPrivateSessionCleanup(`umbrella-private-${tab.id}`);
  }
  if (wasActive) {
    const sameWorkspaceId = preferredWorkspaceTabId(tabs, tab.incognito, tab.incognito ? lastIncognitoTabId : lastNormalTabId);
    const fallbackWorkspaceId = preferredWorkspaceTabId(tabs, !tab.incognito, !tab.incognito ? lastIncognitoTabId : lastNormalTabId);
    const nextId = sameWorkspaceId || fallbackWorkspaceId;
    activeTabId = nextId;
    if (nextId) switchTab(nextId);
  }
  if (!tabs.length) {
    createTab();
    return;
  }
  applyContentViewVisibility();
  emitState();
  persistSession();
}

function suspendTab(tab: Tab) {
  const view = tab.view;
  if (!view) return;
  if (htmlFullscreenTabId === tab.id) setHtmlFullscreen(null);
  const contents = tabWebContents(tab);
  denyPendingPermissions(pendingPermissionRequests.cancelForTab(tab.id));
  try { view.setVisible(false); } catch { /* view is already destroyed */ }
  try { mainWindow?.contentView.removeChildView(view); } catch { /* already detached */ }
  tab.view = null;
  tab.loading = false;
  tab.audible = false;
  tab.suspended = true;
  if (contents) contents.close({ waitForBeforeUnload: false });
  emitState();
}

function suspendInactiveTabs() {
  const minutes = effectiveTabSuspendMinutes(
    database.settings.tabSuspendAfterMinutes,
    database.settings.performanceModeEnabled
  );
  if (!minutes) return;
  const now = Date.now();
  for (const tab of tabs) {
    if (!shouldSuspendTab(tab, activeTabId, minutes, now)) continue;
    const contents = tabWebContents(tab);
    if (!contents || contents.isCurrentlyAudible()) continue;
    suspendTab(tab);
  }
}

function suspendTabsUnderMemoryPressure() {
  const now = Date.now();
  if (now - lastMemorySuspensionAt < 120_000) return;
  let memory: Electron.SystemMemoryInfo;
  try { memory = process.getSystemMemoryInfo(); } catch { return; }
  if (!memory.total || memory.free / memory.total > 0.08) return;
  const candidates = tabsToSuspendForMemory(tabs.filter((tab) => !!tab.view), activeTabId, 2);
  if (!candidates.length) return;
  lastMemorySuspensionAt = now;
  for (const tab of candidates) suspendTab(tab);
}

function navigate(input: string, tabId?: string) {
  let tab = tabs.find((candidate) => candidate.id === tabId) ?? activeTab();
  if (!tab) {
    createTab();
    tab = activeTab();
  }
  if (!tab) return;
  const url = resolveNavigation(input, database.settings.theme);
  if (!isSafeWebUrl(url)) return;
  if (tab.id !== activeTabId) {
    const previous = activeTab();
    if (previous) previous.inactiveSince = Date.now();
    activeTabId = tab.id;
    tab.inactiveSince = null;
  }
  if (!tabWebContents(tab)) createPageView(tab);
  tab.url = url;
  tab.title = url;
  tab.loading = true;
  tab.audible = false;
  tab.suspended = false;
  tab.faviconUrl = null;
  if (tab.id !== activeTabId) activeTabId = tab.id;
  applyContentViewVisibility();
  emitState();
  void tabWebContents(tab)?.loadURL(url).catch((error) => {
    console.warn('[Umbrella] Navigation failed:', error);
    updateTab(tab!, { loading: false });
  });
  persistSession();
}

function openExternalWebUrl(url: string) {
  if (!isSafeWebUrl(url)) return;
  const current = activeTab();
  if (current && !current.incognito && !current.url) {
    navigate(url, current.id);
    return;
  }
  createTab(url, false);
}

function openAssociatedHtmlFile(url: string) {
  const current = activeTab();
  if (current && !current.incognito && !current.url) {
    current.associatedHtmlFile = url;
    current.url = url;
    current.title = url;
    current.loading = true;
    loadTab(current);
    applyContentViewVisibility();
    emitState();
    persistSession();
    return;
  }
  createTab(url, false, true, url);
}

function createWindow() {
  isMainWindowClosing = false;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 600,
    frame: false,
    backgroundColor: '#11131b',
    show: false,
    title: 'Umbrella',
    icon: app.isPackaged ? join(process.resourcesPath, 'umbrella.ico') : join(__dirname, '../../resources/umbrella.ico'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });

  const window = mainWindow;
  window.setMenuBarVisibility(false);
  window.removeMenu();
  window.webContents.on('before-input-event', handleBrowserShortcut);
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedRendererUrlForMain(url)) event.preventDefault();
  });
  window.webContents.once('did-finish-load', () => logStartupTiming('renderer loaded'));
  window.once('ready-to-show', () => {
    logStartupTiming('window ready to show');
    window.show();
    const deferredStartupTimer = setTimeout(() => {
      void getUpdateController().then((controller) => controller.check()).catch((error: unknown) => {
        console.error('[Umbrella] Could not initialize the updater:', error);
      });
      syncDiscordPresence(database.settings);
    }, 250);
    deferredStartupTimer.unref?.();
    window.once('closed', () => clearTimeout(deferredStartupTimer));
    if (database.settings.adBlockEnabled && !adBlockerStarted) {
      adBlockerStartupTimer = setTimeout(startAdBlocker, 6000);
      adBlockerStartupTimer.unref?.();
    }
    const warning = getDatabaseLoadWarning();
    if (warning) {
      void dialog.showMessageBox(window, {
        type: 'warning',
        title: 'Problema con i dati locali',
        message: warning,
        buttons: ['OK']
      });
    }
  });
  mainWindow.on('resize', applyContentViewVisibility);
  mainWindow.on('maximize', applyContentViewVisibility);
  mainWindow.on('unmaximize', applyContentViewVisibility);
  mainWindow.on('enter-full-screen', applyContentViewVisibility);
  mainWindow.on('leave-full-screen', applyContentViewVisibility);
  mainWindow.on('close', () => {
    isMainWindowClosing = true;
    persistSession();
  });
  mainWindow.on('closed', () => {
    if (toolbarPopupWindow && !toolbarPopupWindow.isDestroyed()) toolbarPopupWindow.close();
    denyPendingPermissions(pendingPermissionRequests.drain());
    mainWindow = null;
  });

  if (process.env.ELECTRON_RENDERER_URL) void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  else void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  logStartupTiming('browser window created');

  if (!tabs.length) {
    const saved = database.settings.restoreSession ? database.lastSession.filter((tab) => isSafeWebUrl(tab.url)) : [];
    const launchUrl = process.argv.find(isSafeWebUrl);
    const launchHtml = findAssociatedHtmlFileUrl(process.argv);
    if (saved.length) {
      saved.forEach((tab, index) => createTab(tab.url, false, index === saved.length - 1, null, tab.title));
      if (launchUrl) openExternalWebUrl(launchUrl);
      else if (launchHtml) openAssociatedHtmlFile(launchHtml);
    } else {
      if (launchUrl) createTab(launchUrl, false);
      else if (launchHtml) openAssociatedHtmlFile(launchHtml);
      else createTab();
    }
  } else {
    const current = activeTab();
    if (current) loadTab(current);
    applyContentViewVisibility();
  }
}

function currentTabView() {
  const tab = activeTab();
  return tab ? tabWebContents(tab) : null;
}

registerAppIpcHandler('browser:get-state', async () => {
  await startupStatePromise;
  return getBrowserState(true);
});

function isVpnPopupSender(sender: WebContents) {
  return toolbarPopupKind === 'vpn' && toolbarPopupWindow && !toolbarPopupWindow.isDestroyed()
    && sender === toolbarPopupWindow.webContents;
}

registerAppIpcHandler('vpn:get-state', (event) => {
  if (!isVpnPopupSender(event.sender)) return null;
  return getVpnManager().getStatus();
});

registerAppIpcHandler('vpn:import-profile', async (event) => {
  if (!isVpnPopupSender(event.sender) || !mainWindow || mainWindow.isDestroyed()) {
    return { ok: false, message: 'Azione non autorizzata.' };
  }
  const popup = toolbarPopupWindow;
  keepVpnPopupOpenDuringNativeDialog = true;
  try {
    const selected = await dialog.showOpenDialog(mainWindow, {
      title: 'Importa configurazione WireGuard',
      properties: ['openFile'],
      filters: [{ name: 'Configurazione WireGuard', extensions: ['conf'] }]
    });
    if (selected.canceled || !selected.filePaths[0]) return { ok: false, message: 'Importazione annullata.' };
    const profile = await getVpnManager().importProfile(selected.filePaths[0]);
    return { ok: true, message: `Profilo "${profile.name}" importato.`, profile };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Impossibile importare il profilo.';
    return { ok: false, message };
  } finally {
    keepVpnPopupOpenDuringNativeDialog = false;
    if (popup && !popup.isDestroyed() && toolbarPopupWindow === popup) { popup.show(); popup.focus(); }
  }
});

registerAppIpcHandler('vpn:connect', async (event, profileId: string) => {
  if (!isVpnPopupSender(event.sender) || typeof profileId !== 'string' || !mainWindow || mainWindow.isDestroyed()) {
    return { ok: false, message: 'Azione non autorizzata.' };
  }
  const popup = toolbarPopupWindow;
  keepVpnPopupOpenDuringNativeDialog = true;
  try {
    const confirmation = await dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'Connessione VPN di sistema',
      message: 'Umbrella userà WireGuard per instradare il traffico di rete di Windows.',
      detail: 'La connessione protegge il traffico instradato dal profilo, non soltanto Umbrella. Windows potrebbe chiedere l’autorizzazione amministratore. Il file WireGuard contiene una chiave privata e resta salvato localmente sul dispositivo. Umbrella non offre un Kill Switch dedicato.',
      buttons: ['Continua', 'Annulla'],
      defaultId: 1,
      cancelId: 1,
      noLink: true
    });
    if (confirmation.response !== 0) return { ok: false, message: 'Connessione annullata.' };
    return await getVpnManager().connect(profileId);
  } finally {
    keepVpnPopupOpenDuringNativeDialog = false;
    if (popup && !popup.isDestroyed() && toolbarPopupWindow === popup) { popup.show(); popup.focus(); }
  }
});

registerAppIpcHandler('vpn:disconnect', async (event) => {
  if (!isVpnPopupSender(event.sender)) return { ok: false, message: 'Azione non autorizzata.' };
  const popup = toolbarPopupWindow;
  keepVpnPopupOpenDuringNativeDialog = true;
  try { return await getVpnManager().disconnect(); }
  finally {
    keepVpnPopupOpenDuringNativeDialog = false;
    if (popup && !popup.isDestroyed() && toolbarPopupWindow === popup) { popup.show(); popup.focus(); }
  }
});

registerAppIpcHandler('vpn:remove-profile', (event, profileId: string) => {
  if (!isVpnPopupSender(event.sender) || typeof profileId !== 'string') {
    return { ok: false, message: 'Azione non autorizzata.' };
  }
  return getVpnManager().removeProfile(profileId);
});

registerAppIpcHandler('vpn:open-provider', async (event, target: 'wireguard' | 'proton') => {
  if (!isVpnPopupSender(event.sender)) return false;
  const targetUrl = target === 'wireguard'
    ? 'https://www.wireguard.com/install/'
    : target === 'proton' ? 'https://protonvpn.com/free-vpn' : null;
  if (!targetUrl) return false;
  try { await shell.openExternal(targetUrl); return true; }
  catch { return false; }
});
registerAppIpcHandler('toolbar-popup:open', async (
  event,
  payload: { kind?: ToolbarPopupKind; bounds?: { right?: number; bottom?: number } }
) => {
  const kind = payload?.kind;
  const { right, bottom } = payload?.bounds ?? {};
  if (
    event.sender !== mainWindow?.webContents ||
    (kind !== 'downloads' && kind !== 'adblock' && kind !== 'vpn' && kind !== 'menu') ||
    typeof right !== 'number' || !Number.isFinite(right) ||
    typeof bottom !== 'number' || !Number.isFinite(bottom) ||
    !mainWindow || mainWindow.isDestroyed()
  ) return false;

  if (toolbarPopupWindow && !toolbarPopupWindow.isDestroyed()) {
    if (toolbarPopupKind === kind) {
      toolbarPopupWindow.close();
      return true;
    }
    toolbarPopupWindow.close();
  }

  const parentBounds = mainWindow.getBounds();
  const workArea = screen.getDisplayMatching(mainWindow.getBounds()).workArea;
  const width = Math.min(kind === 'downloads' ? 384 : kind === 'vpn' ? 376 : kind === 'menu' ? 340 : 324, workArea.width);
  const height = Math.min(kind === 'downloads' ? 408 : kind === 'vpn' ? 650 : kind === 'menu' ? 520 : 432, workArea.height);
  const requestedX = parentBounds.x + right - width;
  const requestedY = parentBounds.y + bottom + 8;
  const x = Math.round(Math.max(workArea.x, Math.min(requestedX, workArea.x + workArea.width - width)));
  const y = Math.round(Math.max(workArea.y, Math.min(requestedY, workArea.y + workArea.height - height)));
  const popup = new BrowserWindow({
    parent: mainWindow,
    x, y, width, height,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#171c29',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  popup.setMenu(null);
  popup.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedRendererUrlForMain(url)) event.preventDefault();
  });
  toolbarPopupWindow = popup;
  toolbarPopupKind = kind;
  popup.on('closed', () => {
    if (toolbarPopupWindow === popup) {
      toolbarPopupWindow = null;
      toolbarPopupKind = null;
    }
  });
  popup.on('blur', () => {
    if (!(kind === 'vpn' && keepVpnPopupOpenDuringNativeDialog)) popup.close();
  });

  try {
    if (process.env.ELECTRON_RENDERER_URL) {
      const popupUrl = new URL(process.env.ELECTRON_RENDERER_URL);
      popupUrl.searchParams.set('popup', 'toolbar');
      popupUrl.searchParams.set('type', kind);
      await popup.loadURL(popupUrl.href);
    } else {
      await popup.loadFile(join(__dirname, '../renderer/index.html'), {
        query: { popup: 'toolbar', type: kind }
      });
    }
    if (!popup.isDestroyed()) {
      popup.setPosition(x, y);
      if (kind !== 'menu') {
        // The renderer measures its own content and asks for the matching height,
        // so the panel only takes the space it needs. This fallback keeps it
        // visible even if that message never arrives.
        const showFallback = setTimeout(() => {
          if (!popup.isDestroyed() && !popup.isVisible()) popup.show();
        }, 500);
        popup.once('closed', () => clearTimeout(showFallback));
      }
    }
    return true;
  } catch (error) {
    console.error('[Umbrella] Could not load toolbar popup:', error);
    if (!popup.isDestroyed()) popup.close();
    return false;
  }
});
registerAppIpcHandler('toolbar-popup:close', (event) => {
  if (event.sender !== toolbarPopupWindow?.webContents || !toolbarPopupWindow || toolbarPopupWindow.isDestroyed()) return false;
  toolbarPopupWindow.close();
  return true;
});
registerAppIpcHandler('toolbar-popup:resize', (event, height: number) => {
  if (event.sender !== toolbarPopupWindow?.webContents || !toolbarPopupWindow || toolbarPopupWindow.isDestroyed()) return false;
  if (typeof height !== 'number' || !Number.isFinite(height)) return false;
  const maxHeight = toolbarPopupKind === 'vpn' ? 650 : toolbarPopupKind === 'downloads' || toolbarPopupKind === 'menu' ? 520 : 470;
  const bounds = toolbarPopupWindow.getBounds();
  const workArea = screen.getDisplayMatching(bounds).workArea;
  const nextHeight = Math.round(Math.min(Math.max(height, 140), Math.min(maxHeight, workArea.height - 24)));
  const y = Math.round(Math.max(workArea.y, Math.min(bounds.y, workArea.y + workArea.height - nextHeight)));
  if (nextHeight !== bounds.height || y !== bounds.y) {
    toolbarPopupWindow.setBounds({ x: bounds.x, y, width: bounds.width, height: nextHeight });
  }
  if (!toolbarPopupWindow.isVisible()) toolbarPopupWindow.show();
  return true;
});
registerAppIpcHandler('toolbar-popup:action', (event, action: unknown) => {
  const popup = toolbarPopupWindow;
  if (
    !popup ||
    popup.isDestroyed() ||
    event.sender !== popup.webContents ||
    toolbarPopupKind !== 'menu' ||
    typeof action !== 'string' ||
    !mainWindow || mainWindow.isDestroyed()
  ) return false;

  switch (action) {
    case 'new-tab':
      createTab();
      mainWindow.webContents.send('ui:open-panel', 'home');
      break;
    case 'new-private-tab':
      createTab(undefined, true);
      mainWindow.webContents.send('ui:open-panel', 'home');
      break;
    case 'restore-tab': {
      const previous = recentlyClosed.shift();
      if (!previous) return false;
      createTab(previous.url, false, true, null, previous.title);
      mainWindow.webContents.send('ui:open-panel', 'home');
      break;
    }
    case 'find':
      mainWindow.webContents.send('ui:open-panel', 'home');
      mainWindow.webContents.send('ui:find');
      break;
    case 'print':
      if (!printCurrentPage()) return false;
      break;
    case 'history':
    case 'downloads':
    case 'bookmarks':
    case 'extensions':
    case 'appearance':
    case 'settings':
      mainWindow.webContents.send('ui:open-panel', action);
      break;
    default:
      return false;
  }

  if (!popup.isDestroyed()) popup.close();
  mainWindow.show();
  mainWindow.focus();
  return true;
});
registerAppIpcHandler('downloads:open-history', (event) => {
  if (event.sender !== toolbarPopupWindow?.webContents || !mainWindow || mainWindow.isDestroyed()) return false;
  if (toolbarPopupWindow && !toolbarPopupWindow.isDestroyed()) toolbarPopupWindow.close();
  mainWindow.webContents.send('ui:open-downloads');
  mainWindow.show();
  mainWindow.focus();
  return true;
});
registerAppIpcListener('browser:set-content-bounds', (_event, bounds: ContentBounds) => {
  if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return;
  contentBounds = { ...bounds, visible: !!bounds.visible, rounded: !!bounds.rounded };
  applyContentViewVisibility();
});
registerAppIpcHandler('permissions:respond', (_event, payload: { id?: string; allowed?: boolean }) => {
  if (!payload?.id || typeof payload.allowed !== 'boolean') return false;
  const request = pendingPermissionRequests.take(payload.id);
  if (!request) return false;
  database.settings.sitePermissions[request.origin] = {
    ...database.settings.sitePermissions[request.origin],
    [request.permission]: payload.allowed
  };
  saveDatabase();
  request.callback(payload.allowed);
  emitState();
  return true;
});
registerAppIpcHandler('privacy:set-site-permission', (_event, payload: { origin?: string; permission?: SitePermissionName; allowed?: boolean | null }) => {
  const origin = payload?.origin;
  const permission = sitePermissionNames.find((item) => item === payload?.permission);
  if (!origin || getHttpOrigin(origin) !== origin || activeTab()?.incognito || getHttpOrigin(activeTab()?.url) !== origin || !permission) return false;
  if (payload.allowed !== null && typeof payload.allowed !== 'boolean') return false;
  const overrides = { ...database.settings.sitePermissions[origin] };
  if (payload.allowed === null) delete overrides[permission];
  else overrides[permission] = payload.allowed;
  if (Object.keys(overrides).length) database.settings.sitePermissions[origin] = overrides;
  else delete database.settings.sitePermissions[origin];
  saveDatabase();
  emitState();
  return true;
});
registerAppIpcHandler('privacy:set-site-adblock-excluded', (_event, payload: { origin?: string; excluded?: boolean }) => {
  const origin = payload?.origin;
  if (!origin || getHttpOrigin(origin) !== origin || activeTab()?.incognito || getHttpOrigin(activeTab()?.url) !== origin || typeof payload.excluded !== 'boolean') return false;
  const exclusions = new Set(database.settings.adBlockExcludedSites);
  if (payload.excluded) exclusions.add(origin);
  else exclusions.delete(origin);
  database.settings.adBlockExcludedSites = [...exclusions];
  saveDatabase();
  emitState();
  return true;
});
registerAppIpcHandler('browser:navigate', (_event, payload: { input: string; tabId?: string }) => {
  if (typeof payload?.input !== 'string' || payload.input.length > 4096) return false;
  navigate(payload.input, payload.tabId);
  return true;
});
registerAppIpcHandler('tabs:new', (_event, payload?: { url?: string; incognito?: boolean }) => {
  if (payload?.url && !isSafeWebUrl(payload.url)) return null;
  return createTab(payload?.url, payload?.incognito);
});
registerAppIpcHandler('tabs:toggle-incognito', () => toggleIncognitoMode());
registerAppIpcHandler('tabs:switch', (_event, id: string) => switchTab(id));
registerAppIpcHandler('tabs:close', (_event, id: string) => closeTab(id));
registerAppIpcHandler('tabs:context-menu', (_event, payload: { id: string; x: number; y: number }) => {
  if (!mainWindow || !payload || typeof payload.id !== 'string' || !tabs.some((tab) => tab.id === payload.id)) return false;
  const id = payload.id;
  const tab = tabs.find((item) => item.id === id);
  if (!tab) return false;
  const workspaceTabs = tabsForWorkspace(tabs, tab.incognito);
  const isActiveTab = activeTabId === id;
  const menu = Menu.buildFromTemplate([
    { label: 'Nuova scheda', click: () => createTab(undefined, tab.incognito) },
    { label: 'Nuova scheda in incognito', click: () => createTab(undefined, true) },
    { type: 'separator' },
    { label: 'Duplica scheda', click: () => tab.url ? createTab(tab.url, tab.incognito) : createTab(undefined, tab.incognito) },
    { label: 'Chiudi scheda', enabled: isActiveTab, click: () => { if (isActiveTab) closeTab(id); } },
    { label: 'Chiudi le altre schede', enabled: isActiveTab && workspaceTabs.length > 1, click: () => { if (!isActiveTab) return; for (const otherId of workspaceTabs.filter((item) => item.id !== id).map((item) => item.id)) closeTab(otherId); switchTab(id); } },
    { type: 'separator' },
    { label: 'Ripristina scheda chiusa', enabled: recentlyClosed.length > 0, click: () => { const previous = recentlyClosed.shift(); if (previous) createTab(previous.url, false); } }
  ]);
  menu.popup({ window: mainWindow, x: Math.max(0, Math.floor(payload.x)), y: Math.max(0, Math.floor(payload.y)) });
  return true;
});
registerAppIpcHandler('tabs:duplicate', (_event, id: string) => {
  const tab = tabs.find((candidate) => candidate.id === id);
  if (tab?.url && isSafeWebUrl(tab.url)) return createTab(tab.url, tab.incognito);
  return createTab(undefined, !!tab?.incognito);
});
registerAppIpcHandler('tabs:restore', () => {
  const previous = recentlyClosed.shift();
  return previous ? createTab(previous.url, false) : null;
});
registerAppIpcHandler('tabs:move', (_event, payload: { id: string; targetIndex: number }) => {
  const from = tabs.findIndex((tab) => tab.id === payload?.id);
  if (from < 0 || !Number.isInteger(payload.targetIndex)) return;
  const [tab] = tabs.splice(from, 1);
  const workspaceTabs = tabsForWorkspace(tabs, tab.incognito);
  const targetIndex = Math.max(0, Math.min(payload.targetIndex, workspaceTabs.length));
  const targetTab = workspaceTabs[targetIndex];
  const insertionIndex = targetTab
    ? tabs.findIndex((item) => item.id === targetTab.id)
    : tabs.reduce((lastIndex, item, index) => item.incognito === tab.incognito ? index + 1 : lastIndex, 0);
  tabs.splice(insertionIndex, 0, tab);
  emitState();
});
registerAppIpcHandler('browser:back', () => { const history = currentTabView()?.navigationHistory; if (history?.canGoBack()) history.goBack(); });
registerAppIpcHandler('browser:forward', () => { const history = currentTabView()?.navigationHistory; if (history?.canGoForward()) history.goForward(); });
registerAppIpcHandler('browser:reload', () => currentTabView()?.reload());
registerAppIpcHandler('browser:stop', () => currentTabView()?.stop());
registerAppIpcHandler('browser:find', (_event, query: string) => {
  if (typeof query === 'string' && query.length < 500) currentTabView()?.findInPage(query);
});
registerAppIpcHandler('browser:stop-find', () => currentTabView()?.stopFindInPage('clearSelection'));

registerAppIpcHandler('bookmarks:toggle-current', () => {
  const tab = activeTab();
  if (!tab || !isSafeWebUrl(tab.url) || tab.incognito) return false;
  const existing = database.bookmarks.find((bookmark) => bookmark.url === tab.url);
  if (existing) database.bookmarks = database.bookmarks.filter((bookmark) => bookmark.id !== existing.id);
  else database.bookmarks.unshift({ id: randomUUID(), title: tab.title || tab.url, url: tab.url, createdAt: Date.now() });
  saveDatabase(); emitState(); return true;
});
registerAppIpcHandler('bookmarks:add', (_event, payload: { title: string; url: string }) => {
  if (!payload || typeof payload.url !== 'string' || !isSafeWebUrl(payload.url)) return false;
  if (!database.bookmarks.some((bookmark) => bookmark.url === payload.url)) {
    database.bookmarks.unshift({ id: randomUUID(), title: String(payload.title || payload.url).slice(0, 160), url: payload.url, createdAt: Date.now() });
    saveDatabase(); emitState();
  }
  return true;
});
registerAppIpcHandler('bookmarks:remove', (_event, id: string) => {
  database.bookmarks = database.bookmarks.filter((bookmark) => bookmark.id !== id); saveDatabase(); emitState();
});
registerAppIpcHandler('bookmarks:update', (_event, payload: { id: string; title: string; url: string }) => {
  if (!payload || !isSafeWebUrl(payload.url)) return false;
  const bookmark = database.bookmarks.find((item) => item.id === payload.id);
  if (bookmark) { bookmark.title = String(payload.title).slice(0, 160); bookmark.url = payload.url; saveDatabase(); emitState(); }
  return !!bookmark;
});
registerAppIpcHandler('start-page-shortcuts:add', (_event, payload: { title: string; url: string }) => {
  if (!payload || typeof payload.title !== 'string' || typeof payload.url !== 'string') {
    return { ok: false, reason: 'invalid' as const };
  }
  const validation = validateStartPageShortcutUrl(database.startPageShortcuts, payload.url);
  if (!validation.ok) return validation;
  database.startPageShortcuts.push({
    id: randomUUID(),
    title: payload.title.trim().slice(0, 160) || validation.url,
    url: validation.url
  });
  saveDatabase();
  emitState();
  return { ok: true as const };
});
registerAppIpcHandler('start-page-shortcuts:update', (_event, payload: { id: string; title: string; url: string }) => {
  if (!payload || typeof payload.id !== 'string' || typeof payload.title !== 'string' || typeof payload.url !== 'string') {
    return { ok: false, reason: 'invalid' as const };
  }
  const shortcut = database.startPageShortcuts.find((item) => item.id === payload.id);
  if (!shortcut) return { ok: false, reason: 'missing' as const };
  const validation = validateStartPageShortcutUrl(database.startPageShortcuts, payload.url, shortcut.id);
  if (!validation.ok) return validation;
  shortcut.title = payload.title.trim().slice(0, 160) || validation.url;
  shortcut.url = validation.url;
  saveDatabase();
  emitState();
  return { ok: true as const };
});
registerAppIpcHandler('start-page-shortcuts:remove', (_event, id: string) => {
  if (typeof id !== 'string') return false;
  const updated = database.startPageShortcuts.filter((shortcut) => shortcut.id !== id);
  if (updated.length === database.startPageShortcuts.length) return false;
  database.startPageShortcuts = updated;
  saveDatabase();
  emitState();
  return true;
});
registerAppIpcHandler('history:remove', (_event, id: string) => {
  database.history = database.history.filter((visit) => visit.id !== id); touchHistory(); saveDatabase(); emitState();
});
registerAppIpcHandler('history:search', (_event, query: string) =>
  searchHistory(database.history, typeof query === 'string' ? query.slice(0, 300) : ''));
registerAppIpcHandler('history:clear', () => { database.history = []; touchHistory(); saveDatabase(); emitState(); });

registerAppIpcHandler('downloads:action', (_event, payload: { id: string; action: string }) => {
  const entry = downloads.get(payload?.id);
  if (!entry) return false;
  const { item, record } = entry;
  switch (payload.action) {
    case 'pause': if (!item) return false; if (!item.isPaused()) item.pause(); break;
    case 'resume': if (!item) return false; if (item.isPaused() && item.canResume()) item.resume(); break;
    case 'cancel': if (!item) return false; item.cancel(); break;
    case 'open': if (record.savePath) void shell.openPath(record.savePath); break;
    case 'show': if (record.savePath) shell.showItemInFolder(record.savePath); break;
    default: return false;
  }
  return true;
});

registerAppIpcHandler('settings:update', async (_event, patch: Partial<AppSettings>) => {
  const allowed: Partial<AppSettings> = {};
  if (isLanguageCode(patch.language)) allowed.language = patch.language;
  if (patch.theme === 'dark' || patch.theme === 'light' || patch.theme === 'system') allowed.theme = patch.theme;
  if (typeof patch.accent === 'string' && /^#[0-9a-f]{6}$/i.test(patch.accent)) allowed.accent = patch.accent;
  if (typeof patch.restoreSession === 'boolean') allowed.restoreSession = patch.restoreSession;
  if (typeof patch.askDownloadLocation === 'boolean') allowed.askDownloadLocation = patch.askDownloadLocation;
  if (typeof patch.downloadNotifications === 'boolean') allowed.downloadNotifications = patch.downloadNotifications;
  if (typeof patch.adBlockEnabled === 'boolean') allowed.adBlockEnabled = patch.adBlockEnabled;
  if (typeof patch.authPopupsEnabled === 'boolean') allowed.authPopupsEnabled = patch.authPopupsEnabled;
  if (typeof patch.onboardingCompleted === 'boolean') allowed.onboardingCompleted = patch.onboardingCompleted;
  if (typeof patch.discordClientId === 'string') {
    const clientId = patch.discordClientId.trim();
    if (!clientId || isValidDiscordClientId(clientId)) allowed.discordClientId = clientId;
  }
  if (typeof patch.discordActivityEnabled === 'boolean') {
    const clientId = allowed.discordClientId ?? database.settings.discordClientId;
    if (!patch.discordActivityEnabled || isValidDiscordClientId(clientId)) {
      allowed.discordActivityEnabled = patch.discordActivityEnabled;
    }
  }
  if (typeof patch.performanceModeEnabled === 'boolean') allowed.performanceModeEnabled = patch.performanceModeEnabled;
  if (typeof patch.startPageClockVisible === 'boolean') allowed.startPageClockVisible = patch.startPageClockVisible;
  if (typeof patch.startPageClockPosition === 'string') {
    allowed.startPageClockPosition = sanitizeStartPageClockPosition(patch.startPageClockPosition, database.settings.startPageClockPosition);
  }
  if (typeof patch.startPageSearchIcon === 'string') {
    allowed.startPageSearchIcon = sanitizeStartPageSearchIcon(patch.startPageSearchIcon, database.settings.startPageSearchIcon);
  }
  if (typeof patch.startPageClockColor === 'string') {
    allowed.startPageClockColor = sanitizeHexColor(patch.startPageClockColor, database.settings.startPageClockColor);
  }
  if (typeof patch.startPageShortcutsVisible === 'boolean') allowed.startPageShortcutsVisible = patch.startPageShortcutsVisible;
  if (typeof patch.startPageFooterVisible === 'boolean') allowed.startPageFooterVisible = patch.startPageFooterVisible;
  if (typeof patch.startPageFooterText === 'string') {
    allowed.startPageFooterText = sanitizeStartPageFooterText(patch.startPageFooterText, database.settings.startPageFooterText);
  }
  if (typeof patch.sidebarCompact === 'boolean') allowed.sidebarCompact = patch.sidebarCompact;
  if (typeof patch.pageCornersRounded === 'boolean') allowed.pageCornersRounded = patch.pageCornersRounded;
  if (patch.sidebarItems !== undefined) {
    allowed.sidebarItems = sanitizeSidebarItemVisibility(patch.sidebarItems, database.settings.sidebarItems);
  }
  if (patch.toolbarItems !== undefined) {
    allowed.toolbarItems = sanitizeToolbarItemVisibility(patch.toolbarItems, database.settings.toolbarItems);
  }
  if (typeof patch.tabSuspendAfterMinutes === 'number' && [0, 5, 15, 30, 60].includes(patch.tabSuspendAfterMinutes)) {
    allowed.tabSuspendAfterMinutes = patch.tabSuspendAfterMinutes;
  }
  database.settings = { ...database.settings, ...allowed };
  if (typeof patch.theme === 'string') nativeTheme.themeSource = database.settings.theme;
  saveDatabase();
  if (typeof patch.adBlockEnabled === 'boolean') await syncAdBlocker();
  if (typeof patch.performanceModeEnabled === 'boolean') suspendInactiveTabs();
  syncDiscordPresence(database.settings);
  emitState();
  return database.settings;
});
registerAppIpcHandler('tabs:memory', () => {
  const metrics = app.getAppMetrics();
  const rows = tabs.map((tab) => {
    const contents = tabWebContents(tab);
    const pid = contents && !contents.isDestroyed() ? contents.getOSProcessId() : 0;
    const metric = pid ? metrics.find((entry) => entry.pid === pid) : undefined;
    return {
      id: tab.id,
      title: tab.title || tab.url || 'Nuova scheda',
      incognito: tab.incognito,
      suspended: tab.suspended,
      memoryMb: metric ? Math.round((metric.memory?.workingSetSize ?? 0) / 1024) : 0
    };
  }).sort((a, b) => b.memoryMb - a.memoryMb);
  return { totalMb: rows.reduce((sum, row) => sum + row.memoryMb, 0), tabs: rows };
});

const vpnProfilesDirectory = () => join(getDataDirectory(), 'vpn', 'profiles');

registerAppIpcHandler('backup:export', async (event) => {
  if (event.sender !== mainWindow?.webContents || !mainWindow || mainWindow.isDestroyed()) {
    return { ok: false, message: 'Operazione non autorizzata.' };
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return { ok: false, message: 'La crittografia di Windows non è disponibile: impossibile creare un backup cifrato.' };
  }
  const vpnProfiles: { name: string; config: string; meta: Record<string, unknown> }[] = [];
  try {
    const directory = vpnProfilesDirectory();
    for (const entry of readdirSync(directory)) {
      if (!entry.toLowerCase().endsWith('.conf')) continue;
      try {
        const config = readFileSync(join(directory, entry), 'utf8');
        const metaPath = join(directory, `${entry.slice(0, -'.conf'.length)}.json`);
        const meta = existsSync(metaPath)
          ? JSON.parse(readFileSync(metaPath, 'utf8')) as Record<string, unknown>
          : {};
        const name = typeof meta.name === 'string' && meta.name ? meta.name : entry.slice(0, -'.conf'.length);
        vpnProfiles.push({ name, config, meta });
      } catch { /* una .conf illeggibile non invalida il resto del backup */ }
    }
  } catch { /* VPN was never configured: nothing to export */ }
  const { createBackup, serializeBackup } = await import('./backup');
  logStartupTiming('backup module loaded');
  const backup = createBackup({
    settings: database.settings as unknown as Record<string, unknown>,
    bookmarks: database.bookmarks,
    history: database.history,
    startPageShortcuts: database.startPageShortcuts,
    vpnProfiles
  });
  const target = await dialog.showSaveDialog(mainWindow, {
    title: 'Esporta backup cifrato',
    defaultPath: `umbrella-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'Backup Umbrella', extensions: ['json'] }]
  });
  if (target.canceled || !target.filePath) return { ok: false, message: 'Esportazione annullata.' };
  try {
    writeFileSync(target.filePath, serializeBackup(backup, (plain) => safeStorage.encryptString(plain).toString('base64')));
    return {
      ok: true,
      message: `Backup cifrato salvato: ${backup.bookmarks.length} preferiti, ${backup.history.length} voci di cronologia, ${backup.vpnProfiles.length} profili VPN.`
    };
  } catch (error) {
    console.error('[Umbrella] Could not write the backup:', error);
    return { ok: false, message: 'Non è stato possibile scrivere il backup.' };
  }
});

registerAppIpcHandler('backup:import', async (event) => {
  if (event.sender !== mainWindow?.webContents || !mainWindow || mainWindow.isDestroyed()) {
    return { ok: false, message: 'Operazione non autorizzata.' };
  }
  if (!safeStorage.isEncryptionAvailable()) {
    return { ok: false, message: 'La crittografia di Windows non è disponibile: impossibile leggere il backup.' };
  }
  const selected = await dialog.showOpenDialog(mainWindow, {
    title: 'Importa backup cifrato',
    properties: ['openFile'],
    filters: [{ name: 'Backup Umbrella', extensions: ['json'] }]
  });
  const source = selected.filePaths[0];
  if (selected.canceled || !source) return { ok: false, message: 'Importazione annullata.' };

  const { mergeImportedSettings, parseBackup } = await import('./backup');
  logStartupTiming('backup module loaded');
  let backup: import('./backup').UmbrellaBackup;
  try {
    backup = parseBackup(readFileSync(source, 'utf8'), (payload) => safeStorage.decryptString(Buffer.from(payload, 'base64')));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Il backup non è leggibile.';
    return { ok: false, message };
  }

  const bookmarkIds = new Set(database.bookmarks.map((item) => item.id));
  for (const item of backup.bookmarks) {
    const bookmark = item as Bookmark;
    if (typeof bookmark?.id === 'string' && typeof bookmark.url === 'string' && !bookmarkIds.has(bookmark.id)) {
      database.bookmarks.push(bookmark);
      bookmarkIds.add(bookmark.id);
    }
  }
  const historyIds = new Set(database.history.map((item) => item.id));
  for (const item of backup.history) {
    const visit = item as Visit;
    if (typeof visit?.id === 'string' && typeof visit.url === 'string' && !historyIds.has(visit.id)) {
      database.history.push(visit);
      historyIds.add(visit.id);
    }
  }
  touchHistory();
  const shortcutIds = new Set(database.startPageShortcuts.map((item) => item.id));
  for (const item of backup.startPageShortcuts) {
    const shortcut = item as StartPageShortcut;
    if (typeof shortcut?.id === 'string' && typeof shortcut.url === 'string' && !shortcutIds.has(shortcut.id)) {
      database.startPageShortcuts.push(shortcut);
      shortcutIds.add(shortcut.id);
    }
  }
  database.settings = mergeImportedSettings(
    database.settings as unknown as Record<string, unknown>,
    backup.settings
  ) as unknown as AppSettings;

  let importedProfiles = 0;
  if (backup.vpnProfiles.length) {
    try {
      mkdirSync(vpnProfilesDirectory(), { recursive: true });
      for (const profile of backup.vpnProfiles) {
        const id = randomUUID();
        writeFileSync(join(vpnProfilesDirectory(), `${id}.conf`), profile.config, { mode: 0o600 });
        writeFileSync(join(vpnProfilesDirectory(), `${id}.json`), JSON.stringify({ ...profile.meta, id, name: profile.name, createdAt: Date.now() }, null, 2));
        importedProfiles += 1;
      }
    } catch (error) {
      console.error('[Umbrella] Could not import VPN profiles from the backup:', error);
    }
  }

  saveDatabase();
  emitState();
  return {
    ok: true,
    message: `Backup importato: ${backup.bookmarks.length} preferiti, ${backup.history.length} voci di cronologia, ${importedProfiles} profili VPN.`
  };
});

function getProtocolRegistrationTarget() {
  // `electron .` in development needs the app entry path; packaged builds use
  // their own executable directly. The same tuple is used for register/check.
  if (process.defaultApp && process.argv[1]) {
    return { executable: process.execPath, args: [resolve(process.argv[1])] };
  }
  return { executable: process.execPath, args: [] as string[] };
}

async function writeRegistryString(key: string, valueName: string | null, value: string) {
  const args = ['add', key, ...(valueName ? ['/v', valueName] : ['/ve']), '/t', 'REG_SZ', '/d', value, '/f'];
  await execFileAsync('reg.exe', args, { windowsHide: true });
}

async function registerWindowsBrowserCapabilities(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  const { executable, args } = getProtocolRegistrationTarget();
  const launchCommand = `"${executable}"${args.length ? ` "${args[0]}"` : ''} -- "%1"`;
  const icon = `"${executable}",0`;
  const capabilities = 'HKCU\\Software\\Umbrella\\Capabilities';
  const urlAssociations = `${capabilities}\\URLAssociations`;
  const fileAssociations = `${capabilities}\\FileAssociations`;
  const startMenu = 'HKCU\\Software\\Clients\\StartMenuInternet\\Umbrella';

  try {
    // Register the browser as a candidate. Windows still requires the user to
    // confirm HTTP/HTTPS in Settings; Umbrella never changes this silently.
    const registryEntries: Array<[string, string | null, string]> = [
      ['HKCU\\Software\\Classes\\UmbrellaURL', null, 'Umbrella URL'],
      ['HKCU\\Software\\Classes\\UmbrellaURL', 'URL Protocol', ''],
      ['HKCU\\Software\\Classes\\UmbrellaURL\\DefaultIcon', null, icon],
      ['HKCU\\Software\\Classes\\UmbrellaURL\\shell\\open\\command', null, launchCommand],
      ['HKCU\\Software\\Classes\\UmbrellaHTML', null, 'Umbrella HTML Document'],
      ['HKCU\\Software\\Classes\\UmbrellaHTML\\DefaultIcon', null, icon],
      ['HKCU\\Software\\Classes\\UmbrellaHTML\\shell\\open\\command', null, launchCommand],
      [capabilities, 'ApplicationName', 'Umbrella'],
      [capabilities, 'ApplicationDescription', 'Umbrella è un browser desktop basato su Chromium.'],
      [capabilities, 'ApplicationIcon', icon],
      [urlAssociations, 'http', 'UmbrellaURL'],
      [urlAssociations, 'https', 'UmbrellaURL'],
      [fileAssociations, '.htm', 'UmbrellaHTML'],
      [fileAssociations, '.html', 'UmbrellaHTML'],
      [startMenu, null, 'Umbrella'],
      [`${startMenu}\\DefaultIcon`, null, icon],
      [`${startMenu}\\shell\\open\\command`, null, launchCommand],
      [`${startMenu}\\Capabilities`, 'ApplicationName', 'Umbrella'],
      [`${startMenu}\\Capabilities`, 'ApplicationDescription', 'Umbrella è un browser desktop basato su Chromium.'],
      [`${startMenu}\\Capabilities`, 'ApplicationIcon', icon],
      [`${startMenu}\\Capabilities\\URLAssociations`, 'http', 'UmbrellaURL'],
      [`${startMenu}\\Capabilities\\URLAssociations`, 'https', 'UmbrellaURL'],
      [`${startMenu}\\Capabilities\\FileAssociations`, '.htm', 'UmbrellaHTML'],
      [`${startMenu}\\Capabilities\\FileAssociations`, '.html', 'UmbrellaHTML'],
      ['HKCU\\Software\\RegisteredApplications', 'Umbrella', 'Software\\Umbrella\\Capabilities']
    ];
    for (const [key, name, value] of registryEntries) await writeRegistryString(key, name, value);

    // Register HTTP and HTTPS handlers for Windows' chooser, not as a forced
    // default. The OS owns the final default-app selection.
    app.setAsDefaultProtocolClient('http', executable, args);
    app.setAsDefaultProtocolClient('https', executable, args);
    // Ask Windows to refresh its list of handlers so Umbrella appears in Settings.
    try {
      const notify = `Add-Type -Namespace UmbrellaNative -Name Shell -MemberDefinition '[System.Runtime.InteropServices.DllImport("shell32.dll")] public static extern void SHChangeNotify(int eventId, uint flags, System.IntPtr item1, System.IntPtr item2);'; [UmbrellaNative.Shell]::SHChangeNotify(0x08000000, 0x00001000, [IntPtr]::Zero, [IntPtr]::Zero)`;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', notify], { windowsHide: true, timeout: 4000 });
    } catch (notifyError) {
      console.warn('[Umbrella] Windows association refresh notification failed:', notifyError);
    }
    return true;
  } catch (error) {
    console.error('[Umbrella] Windows browser registration failed:', error);
    return false;
  }
}

async function isUmbrellaRegistered(): Promise<boolean> {
  if (process.platform !== 'win32') return false;
  try {
    const { stdout } = await execFileAsync('reg.exe', [
      'query', 'HKCU\\Software\\RegisteredApplications', '/v', 'Umbrella'
    ], { windowsHide: true });
    return /Umbrella\s+REG_SZ\s+Software\\Umbrella\\Capabilities/i.test(stdout);
  } catch {
    return false;
  }
}

async function isUmbrellaDefaultBrowser(): Promise<boolean> {
  if (process.platform === 'win32') {
    // Windows 10/11 stores the user's chosen handler in UserChoice. Checking
    // these ProgIDs avoids mistaking mere protocol registration for a real
    // default-browser selection.
    try {
      const readProgId = async (protocol: 'http' | 'https') => {
        const key = `HKCU\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\${protocol}\\UserChoice`;
        const { stdout } = await execFileAsync('reg.exe', ['query', key, '/v', 'ProgId'], { windowsHide: true });
        return stdout.match(/ProgId\s+REG_SZ\s+([^\r\n]+)/i)?.[1]?.trim() ?? '';
      };
      const [httpProgId, httpsProgId] = await Promise.all([readProgId('http'), readProgId('https')]);
      return httpProgId === 'UmbrellaURL' && httpsProgId === 'UmbrellaURL';
    } catch {
      return false;
    }
  }
  const { executable, args } = getProtocolRegistrationTarget();
  return app.isDefaultProtocolClient('http', executable, args)
    && app.isDefaultProtocolClient('https', executable, args);
}

registerAppIpcHandler('browser:set-default', async () => {
  if (process.platform !== 'win32') {
    return { registered: false, isDefault: await isUmbrellaDefaultBrowser(), settingsOpened: false, message: 'La selezione del browser predefinito è gestita dal sistema operativo.' };
  }
  const registered = await registerWindowsBrowserCapabilities();
  let settingsOpened = false;
  try {
    await shell.openExternal('ms-settings:defaultapps?registeredAppUser=Umbrella');
    settingsOpened = true;
  } catch (error) {
    console.error('[Umbrella] Could not open Umbrella default-app settings:', error);
    try {
      await shell.openExternal('ms-settings:defaultapps');
      settingsOpened = true;
    } catch (fallbackError) {
      console.error('[Umbrella] Could not open the general default-app settings:', fallbackError);
    }
  }
  return {
    registered,
    isDefault: await isUmbrellaDefaultBrowser(),
    settingsOpened,
    message: registered
      ? 'Umbrella è registrato in Windows. Selezionalo nella pagina che si è aperta e assegna HTTP e HTTPS.'
      : 'La registrazione automatica non è riuscita. Puoi comunque cercare Umbrella nelle app predefinite di Windows.'
  };
});

registerAppIpcHandler('browser:check-default', async () => {
  const isDefault = await isUmbrellaDefaultBrowser();
  return {
    registered: await isUmbrellaRegistered(),
    isDefault,
    settingsOpened: false,
    message: isDefault
      ? 'Umbrella è il browser predefinito per HTTP e HTTPS.'
      : 'Umbrella non risulta ancora il browser predefinito.'
  };
});

registerAppIpcHandler('discord:open-developer-portal', async () => {
  try {
    await shell.openExternal('https://discord.com/developers/applications');
    return true;
  } catch (error) {
    console.error('[Umbrella] Could not open the Discord Developer Portal:', error);
    return false;
  }
});

registerAppIpcHandler('browser:scan-import-sources', async () => {
  const { discoverBrowserProfiles } = await import('./browser-import');
  logStartupTiming('browser import module loaded');
  return discoverBrowserProfiles();
});

registerAppIpcHandler('browser:choose-custom-import-source', async () => {
  const options = {
    title: 'Seleziona la cartella del profilo browser',
    buttonLabel: 'Usa questa cartella',
    properties: ['openDirectory'] as Array<'openDirectory'>,
    message: 'Scegli la cartella User Data, Profiles o quella del singolo profilo. Umbrella legge solo i dati compatibili.'
  };
  const selection = mainWindow && !mainWindow.isDestroyed()
    ? await dialog.showOpenDialog(mainWindow, options)
    : await dialog.showOpenDialog(options);
  if (selection.canceled || !selection.filePaths[0]) return null;
  const { registerCustomBrowserProfile } = await import('./browser-import');
  logStartupTiming('browser import module loaded');
  return registerCustomBrowserProfile(selection.filePaths[0]);
});

registerAppIpcHandler('browser:import-profile', async (_event, payload: {
  browserId: string;
  profileId: string;
  options: { bookmarks: boolean; history: boolean };
}) => {
  if (!payload || typeof payload.browserId !== 'string' || typeof payload.profileId !== 'string'
    || typeof payload.options?.bookmarks !== 'boolean' || typeof payload.options?.history !== 'boolean'
    || (!payload.options.bookmarks && !payload.options.history)) {
    return { ok: false, bookmarksImported: 0, historyImported: 0, message: 'Seleziona almeno un tipo di dato da importare.', warnings: [] };
  }
  try {
    const { importBrowserProfile } = await import('./browser-import');
    logStartupTiming('browser import module loaded');
    const extracted = importBrowserProfile(payload.browserId, payload.profileId, payload.options);
    const existingBookmarks = new Set(database.bookmarks.map((bookmark) => bookmark.url));
    let bookmarksImported = 0;
    for (const item of extracted.bookmarks) {
      if (!isSafeWebUrl(item.url) || existingBookmarks.has(item.url)) continue;
      database.bookmarks.push({
        id: randomUUID(),
        title: String(item.title || item.url).slice(0, 160),
        url: item.url,
        createdAt: Date.now()
      });
      existingBookmarks.add(item.url);
      bookmarksImported += 1;
    }

    const existingVisits = new Set(database.history.map((visit) => `${visit.url}|${visit.visitedAt}`));
    let historyImported = 0;
    for (const item of extracted.history) {
      if (!isSafeWebUrl(item.url) || !Number.isFinite(item.visitedAt) || item.visitedAt <= 0 || item.visitedAt > Date.now() + 60_000) continue;
      const key = `${item.url}|${item.visitedAt}`;
      if (existingVisits.has(key)) continue;
      database.history.push({
        id: randomUUID(),
        title: String(item.title || item.url).slice(0, 160),
        url: item.url,
        visitedAt: item.visitedAt
      });
      existingVisits.add(key);
      historyImported += 1;
    }
    if (bookmarksImported || historyImported) {
      database.history.sort((a, b) => b.visitedAt - a.visitedAt);
      database.history = database.history.slice(0, 5000);
      touchHistory();
      saveDatabase();
      emitState();
    }
    const importedSomething = bookmarksImported > 0 || historyImported > 0;
    const summary = [
      bookmarksImported ? `${bookmarksImported} preferiti` : '',
      historyImported ? `${historyImported} voci di cronologia` : ''
    ].filter(Boolean).join(' e ');
    return {
      ok: importedSomething,
      bookmarksImported,
      historyImported,
      browserName: extracted.browserName,
      profileName: extracted.profileName,
      warnings: extracted.warnings,
      message: importedSomething
        ? `Importati ${summary} da ${extracted.browserName} · ${extracted.profileName}.`
        : extracted.warnings.length
          ? 'Non è stato possibile importare i dati selezionati. Controlla i dettagli.'
          : 'Non sono stati trovati nuovi dati da importare. I duplicati vengono ignorati.'
    };
  } catch (error) {
    console.error('[Umbrella] Browser data import failed:', error);
    return {
      ok: false, bookmarksImported: 0, historyImported: 0,
      message: error instanceof Error ? error.message : 'Importazione non riuscita.',
      warnings: []
    };
  }
});

registerAppIpcHandler('wallpaper:choose', async () => {
  const openChoice = mainWindow && !mainWindow.isDestroyed()
    ? dialog.showOpenDialog(mainWindow, {
    title: 'Scegli lo sfondo di Umbrella',
    properties: ['openFile'],
    filters: [{ name: 'Immagini', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }]
  })
    : dialog.showOpenDialog({
      title: 'Scegli lo sfondo di Umbrella',
      properties: ['openFile'],
      filters: [{ name: 'Immagini', extensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'] }]
    });
  const choice = await openChoice;
  const sourcePath = choice.filePaths[0];
  if (choice.canceled || !sourcePath) return false;
  try {
    const extension = extname(sourcePath).toLowerCase();
    if (!['.jpg', '.jpeg', '.png', '.webp', '.gif'].includes(extension)) return false;
    const stats = statSync(sourcePath);
    if (!stats.isFile() || stats.size > 30 * 1024 * 1024) {
      const invalidImage = mainWindow && !mainWindow.isDestroyed()
        ? dialog.showMessageBox(mainWindow, { type: 'warning', title: 'Immagine non valida', message: 'Scegli un file immagine inferiore a 30 MB.' })
        : dialog.showMessageBox({ type: 'warning', title: 'Immagine non valida', message: 'Scegli un file immagine inferiore a 30 MB.' });
      await invalidImage;
      return false;
    }
    const wallpaperDirectory = join(getDataDirectory(), 'wallpapers');
    mkdirSync(wallpaperDirectory, { recursive: true });
    const destination = join(wallpaperDirectory, `wallpaper-${randomUUID()}${extension}`);
    copyFileSync(sourcePath, destination);
    database.settings.wallpaperPath = destination;
    saveDatabase();
    emitState();
    return true;
  } catch (error) {
    console.error('[Umbrella] Could not set wallpaper:', error);
    return false;
  }
});
registerAppIpcHandler('wallpaper:reset', () => {
  database.settings.wallpaperPath = null;
  saveDatabase(); emitState(); return true;
});

registerAppIpcHandler('extensions:add', async () => {
  const openChoice = mainWindow && !mainWindow.isDestroyed()
    ? dialog.showOpenDialog(mainWindow, {
    title: 'Seleziona la cartella di un’estensione Chrome estratta',
    properties: ['openDirectory']
  })
    : dialog.showOpenDialog({
      title: 'Seleziona la cartella di un’estensione Chrome estratta',
      properties: ['openDirectory']
    });
  const choice = await openChoice;
  if (choice.canceled || !choice.filePaths[0]) return { ok: false, message: 'Installazione annullata.' };
  try {
    const extensionPath = realpathSync(choice.filePaths[0]);
    const manifest = readExtensionManifest(extensionPath);
    const ses = session.fromPartition(DEFAULT_PARTITION, { cache: true });
    const duplicate = database.extensions.find((item) => item.path === extensionPath);
    if (duplicate?.enabled) return { ok: true, message: `${duplicate.name} è già installata.` };
    const confirmOptions: MessageBoxOptions = {
      type: 'warning', title: 'Installa estensione',
      message: `Vuoi installare ${manifest.name}?`,
      detail: 'Le estensioni possono leggere e modificare i dati dei siti in base ai permessi richiesti. Installa solo estensioni di cui ti fidi.',
      buttons: ['Installa', 'Annulla'], defaultId: 1, cancelId: 1, noLink: true
    };
    const confirm = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showMessageBox(mainWindow, confirmOptions)
      : await dialog.showMessageBox(confirmOptions);
    if (confirm.response !== 0) return { ok: false, message: 'Installazione annullata.' };
    const loaded = await ses.extensions.loadExtension(extensionPath);
    database.extensions = database.extensions.filter((item) => item.path !== extensionPath && item.id !== loaded.id);
    database.extensions.push({ id: loaded.id, name: loaded.name || manifest.name, version: loaded.version || manifest.version, path: extensionPath, enabled: true });
    saveDatabase(); emitState();
    return { ok: true, message: `${loaded.name || manifest.name} è stata aggiunta.` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'Installazione non riuscita.' };
  }
});
registerAppIpcHandler('extensions:install-store', async (_event, payload: { input?: string }) => {
  const extensionId = parseChromeWebStoreExtensionId(typeof payload?.input === 'string' ? payload.input : '');
  if (!extensionId) {
    return { ok: false, message: 'Incolla il link di un’estensione del Chrome Web Store oppure il suo ID.' };
  }
  const extensionRoot = join(getDataDirectory(), 'extensions');
  const extensionPath = join(extensionRoot, extensionId);
  const installed = database.extensions.find((item) => item.enabled && (item.id === extensionId || item.path === extensionPath));
  if (installed) {
    return { ok: true, message: `${installed.name} è già installata.` };
  }
  const ses = session.fromPartition(DEFAULT_PARTITION, { cache: true });
  try {
    const [{ default: fetch }, crxModule] = await Promise.all([
      import('cross-fetch'),
      import('./crx')
    ]);
    const {
      MAX_EXTENSION_BYTES,
      buildCrxDownloadUrl,
      extractZipFromCrx,
      readZipEntries,
      resolveExtensionDisplayName
    } = crxModule;
    logStartupTiming('CRX modules loaded');
    const response = await fetch(buildCrxDownloadUrl(extensionId), {
      headers: { 'User-Agent': `Umbrella/${app.getVersion()} Chrome/130.0.0.0` }
    });
    if (!response.ok) {
      return { ok: false, message: `Il Chrome Web Store ha risposto ${response.status}. Controlla il link e riprova.` };
    }
    const declaredSize = Number(response.headers.get('content-length') ?? 0);
    if (declaredSize > MAX_EXTENSION_BYTES) {
      return { ok: false, message: 'L’estensione supera la dimensione massima consentita.' };
    }
    const crxBytes = Buffer.from(await response.arrayBuffer());
    if (crxBytes.length > MAX_EXTENSION_BYTES) {
      return { ok: false, message: 'L’estensione supera la dimensione massima consentita.' };
    }
    const entries = readZipEntries(extractZipFromCrx(crxBytes));
    const manifestEntry = entries.find((entry) => entry.path === 'manifest.json');
    if (!manifestEntry) return { ok: false, message: 'Il pacchetto scaricato non contiene manifest.json.' };
    const manifest = JSON.parse(manifestEntry.data.toString('utf8')) as {
      name?: unknown;
      version?: unknown;
      manifest_version?: unknown;
    };
    if (manifest.manifest_version !== 3) {
      return { ok: false, message: 'Questa estensione usa Manifest V2, che Electron non supporta più.' };
    }
    if (typeof manifest.name !== 'string' || !manifest.name.trim() || typeof manifest.version !== 'string') {
      return { ok: false, message: 'Il manifest dell’estensione non contiene nome e versione validi.' };
    }
    const displayName = resolveExtensionDisplayName(manifest, entries) || manifest.name;
    const confirmOptions: MessageBoxOptions = {
      type: 'warning', title: 'Installa estensione dal Chrome Web Store',
      message: `Vuoi installare ${displayName}?`,
      detail: 'L’estensione viene scaricata dal Chrome Web Store e può leggere o modificare i dati dei siti in base ai permessi richiesti. Installa solo estensioni di cui ti fidi.',
      buttons: ['Installa', 'Annulla'], defaultId: 1, cancelId: 1, noLink: true
    };
    const confirm = mainWindow && !mainWindow.isDestroyed()
      ? await dialog.showMessageBox(mainWindow, confirmOptions)
      : await dialog.showMessageBox(confirmOptions);
    if (confirm.response !== 0) return { ok: false, message: 'Installazione annullata.' };

    mkdirSync(extensionRoot, { recursive: true });
    rmSync(extensionPath, { recursive: true, force: true });
    for (const entry of entries) {
      const target = resolve(extensionPath, entry.path);
      const relativePath = relative(extensionPath, target);
      if (!relativePath || relativePath.startsWith(`..${sep}`) || relativePath === '..' || isAbsolute(relativePath)) {
        throw new Error('Il pacchetto contiene un percorso non sicuro.');
      }
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, entry.data);
    }

    const loaded = await ses.extensions.loadExtension(extensionPath);
    if (loaded.id !== extensionId) {
      // Without a usable key Electron derives the id from the folder; the install
      // still works, so keep the extension and just report the difference.
      console.warn(`[Umbrella] Store extension ${extensionId} loaded as ${loaded.id}.`);
    }
    database.extensions = database.extensions.filter((item) => item.id !== loaded.id && item.id !== extensionId && item.path !== extensionPath);
    database.extensions.push({ id: loaded.id, name: loaded.name || displayName, version: loaded.version || manifest.version, path: extensionPath, enabled: true });
    saveDatabase(); emitState();
    return { ok: true, message: `${loaded.name || displayName} è stata installata dal Chrome Web Store.` };
  } catch (error) {
    console.warn('[Umbrella] Chrome Web Store install failed:', error);
    return { ok: false, message: error instanceof Error ? error.message : 'Installazione non riuscita.' };
  }
});
registerAppIpcHandler('extensions:set-enabled', async (_event, payload: { id: string; enabled: boolean }) => {
  const item = database.extensions.find((entry) => entry.id === payload?.id);
  if (!item || typeof payload.enabled !== 'boolean') return false;
  const ses = session.fromPartition(DEFAULT_PARTITION, { cache: true });
  try {
    if (payload.enabled && !item.enabled) {
      if (!existsSync(item.path)) throw new Error('La cartella dell’estensione non è più disponibile.');
      const loaded = await ses.extensions.loadExtension(item.path);
      item.id = loaded.id; item.name = loaded.name || item.name; item.version = loaded.version || item.version;
    } else if (!payload.enabled && item.enabled) {
      ses.extensions.removeExtension(item.id);
    }
    item.enabled = payload.enabled;
    saveDatabase(); emitState(); return true;
  } catch (error) {
    console.warn('[Umbrella] Could not change extension state:', error);
    return false;
  }
});
registerAppIpcHandler('extensions:remove', (_event, id: string) => {
  const item = database.extensions.find((entry) => entry.id === id);
  if (!item) return false;
  if (item.enabled) session.fromPartition(DEFAULT_PARTITION, { cache: true }).extensions.removeExtension(item.id);
  database.extensions = database.extensions.filter((entry) => entry.id !== id);
  saveDatabase(); emitState(); return true;
});
registerAppIpcHandler('extensions:open-popup', async (_event, payload: { id?: string; position?: { right?: number; bottom?: number } }) => {
  const item = database.extensions.find((entry) => entry.id === payload?.id && entry.enabled);
  if (!item || !mainWindow || mainWindow.isDestroyed()) return { ok: false, message: 'Estensione non disponibile.' };

  const ses = session.fromPartition(DEFAULT_PARTITION, { cache: true });
  const extension = ses.extensions.getExtension(item.id);
  if (!extension) return { ok: false, message: 'Estensione non caricata.' };

  const manifest = extension.manifest as {
    action?: { default_popup?: unknown };
    browser_action?: { default_popup?: unknown };
  };
  const popupPath = manifest.action?.default_popup ?? manifest.browser_action?.default_popup;
  if (typeof popupPath !== 'string' || !popupPath.trim()) {
    return { ok: false, message: 'Questa estensione non definisce una finestra popup.' };
  }

  let popupUrl: URL;
  try {
    popupUrl = new URL(popupPath, extension.url);
    const extensionUrl = new URL(extension.url);
    if (popupUrl.protocol !== 'chrome-extension:' || popupUrl.host !== extensionUrl.host) {
      throw new Error('Percorso popup non valido.');
    }
    const root = realpathSync(extension.path);
    const decodedPath = decodeURIComponent(popupUrl.pathname).replace(/^[/\\]+/, '');
    const requestedPath = resolve(root, decodedPath);
    const resolvedPath = realpathSync(requestedPath);
    const relativePath = relative(root, resolvedPath);
    if (!statSync(resolvedPath).isFile() || !relativePath || relativePath === '..' || relativePath.startsWith(`..${sep}`) || isAbsolute(relativePath)) {
      throw new Error('File popup non valido.');
    }
  } catch (error) {
    console.warn(`[Umbrella] Could not open popup for ${item.name}:`, error);
    return { ok: false, message: 'Impossibile aprire il popup dell’estensione.' };
  }

  if (extensionPopupWindow && !extensionPopupWindow.isDestroyed()) {
    if (extensionPopupId === item.id) {
      extensionPopupWindow.close();
      return { ok: true };
    }
    extensionPopupWindow.close();
  }

  const windowBounds = mainWindow.getContentBounds();
  const workArea = screen.getDisplayMatching(mainWindow.getBounds()).workArea;
  const width = Math.max(1, Math.min(360, workArea.width - 24));
  const height = Math.max(1, Math.min(480, workArea.height - 24));
  const { right, bottom } = payload.position ?? {};
  if (typeof right !== 'number' || !Number.isFinite(right) || typeof bottom !== 'number' || !Number.isFinite(bottom)) {
    return { ok: false, message: 'Posizione popup non valida.' };
  }
  const requestedX = windowBounds.x + right - width;
  const requestedY = windowBounds.y + bottom;
  const x = Math.max(workArea.x, Math.min(requestedX, workArea.x + workArea.width - width));
  const y = Math.max(workArea.y, Math.min(requestedY, workArea.y + workArea.height - height));
  const popup = new BrowserWindow({
    parent: mainWindow,
    x, y, width, height,
    frame: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    backgroundColor: '#ffffff',
    webPreferences: {
      session: ses,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  });
  popup.setMenu(null);
  extensionPopupWindow = popup;
  extensionPopupId = item.id;
  popup.on('closed', () => {
    if (extensionPopupBlurTimer) {
      clearTimeout(extensionPopupBlurTimer);
      extensionPopupBlurTimer = null;
    }
    if (extensionPopupWindow === popup) {
      extensionPopupWindow = null;
      extensionPopupId = '';
    }
  });
  popup.on('focus', () => {
    if (extensionPopupBlurTimer) {
      clearTimeout(extensionPopupBlurTimer);
      extensionPopupBlurTimer = null;
    }
  });
  popup.on('blur', () => {
    if (extensionPopupBlurTimer) clearTimeout(extensionPopupBlurTimer);
    extensionPopupBlurTimer = setTimeout(() => {
      extensionPopupBlurTimer = null;
      if (!popup.isDestroyed() && BrowserWindow.getFocusedWindow() === mainWindow) popup.close();
    }, 350);
  });

  try {
    await popup.loadURL(popupUrl.href);
    if (!popup.isDestroyed()) {
      let dimensions = { width: 360, height: 480 };
      try {
        dimensions = await popup.webContents.executeJavaScript(`(() => {
          const body = document.body;
          const root = document.documentElement;
          return {
            width: Math.max(root?.scrollWidth ?? 0, body?.scrollWidth ?? 0),
            height: Math.max(root?.scrollHeight ?? 0, body?.scrollHeight ?? 0)
          };
        })()`);
      } catch (error) {
        console.warn(`[Umbrella] Could not measure popup dimensions for ${item.name}:`, error);
      }
      popup.setBounds(calculateExtensionPopupBounds({
        content: dimensions,
        windowOrigin: { x: windowBounds.x, y: windowBounds.y },
        anchor: { right, bottom },
        workArea
      }));
      popup.show();
    }
    return { ok: true };
  } catch (error) {
    console.warn(`[Umbrella] Could not load popup for ${item.name}:`, error);
    if (!popup.isDestroyed()) popup.close();
    return { ok: false, message: 'Caricamento del popup non riuscito.' };
  }
});
registerAppIpcHandler('settings:clear-data', async () => {
  const clearOptions: MessageBoxOptions = {
    type: 'warning', title: 'Elimina dati di navigazione',
    message: 'Vuoi eliminare cookie, cache e dati dei siti?',
    detail: 'Questa operazione elimina anche i permessi salvati per i siti, ma non i preferiti. Potrebbe disconnetterti dai siti.',
    buttons: ['Elimina dati', 'Annulla'], defaultId: 1, cancelId: 1
  };
  const answer = mainWindow && !mainWindow.isDestroyed()
    ? await dialog.showMessageBox(mainWindow, clearOptions)
    : await dialog.showMessageBox(clearOptions);
  if (answer.response !== 0) return false;
  await session.fromPartition(DEFAULT_PARTITION).clearStorageData();
  await session.fromPartition(DEFAULT_PARTITION).clearCache();
  database.settings.sitePermissions = {};
  saveDatabase();
  emitState();
  return true;
});
registerAppIpcHandler('app:uninstall', async () => {
  if (process.platform !== 'win32' || !app.isPackaged) {
    return { ok: false, message: 'La disinstallazione è disponibile solo nella versione installata per Windows.' };
  }
  const uninstallerPath = join(dirname(app.getPath('exe')), 'Uninstall Umbrella.exe');
  if (!existsSync(uninstallerPath)) {
    return { ok: false, message: 'Programma di disinstallazione non trovato. Se usi la versione portable, elimina il file Umbrella portable.' };
  }
  const options: MessageBoxOptions = {
    type: 'warning',
    title: 'Disinstalla Umbrella',
    message: 'Vuoi avviare la disinstallazione di Umbrella?',
    detail: 'Preferiti e dati di navigazione resteranno sul dispositivo. Se installerai di nuovo Umbrella, la configurazione iniziale verrà mostrata nuovamente.',
    buttons: ['Avvia disinstallazione', 'Annulla'],
    defaultId: 1,
    cancelId: 1,
    noLink: true
  };
  const answer = mainWindow && !mainWindow.isDestroyed()
    ? await dialog.showMessageBox(mainWindow, options)
    : await dialog.showMessageBox(options);
  if (answer.response !== 0) return { ok: false, message: 'Disinstallazione annullata.' };

  database.settings.onboardingCompleted = false;
  saveDatabase();
  flushDatabaseSaveSync();
  const error = await shell.openPath(uninstallerPath);
  if (error) {
    console.error('[Umbrella] Could not launch the uninstaller:', error);
    return { ok: false, message: `Impossibile avviare la disinstallazione: ${error}` };
  }
  const quitTimer = setTimeout(() => app.quit(), 1000);
  quitTimer.unref?.();
  return { ok: true, message: 'Programma di disinstallazione avviato.' };
});
registerAppIpcHandler('bookmarks:export', async () => {
  const saveChoice = mainWindow && !mainWindow.isDestroyed()
    ? dialog.showSaveDialog(mainWindow, {
    title: 'Esporta preferiti', defaultPath: 'umbrella-bookmarks.json',
    filters: [{ name: 'JSON', extensions: ['json'] }]
  })
    : dialog.showSaveDialog({
      title: 'Esporta preferiti', defaultPath: 'umbrella-bookmarks.json',
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
  const choice = await saveChoice;
  if (choice.canceled || !choice.filePath) return false;
  writeFileSync(choice.filePath, JSON.stringify(database.bookmarks, null, 2), 'utf8');
  return true;
});
registerAppIpcHandler('bookmarks:import', async () => {
  const openChoice = mainWindow && !mainWindow.isDestroyed()
    ? dialog.showOpenDialog(mainWindow, {
    title: 'Importa preferiti da un browser',
    properties: ['openFile'],
    filters: [{ name: 'Preferiti HTML o JSON', extensions: ['html', 'htm', 'json'] }]
  })
    : dialog.showOpenDialog({
      title: 'Importa preferiti da un browser',
      properties: ['openFile'],
      filters: [{ name: 'Preferiti HTML o JSON', extensions: ['html', 'htm', 'json'] }]
    });
  const choice = await openChoice;
  if (choice.canceled || !choice.filePaths[0]) {
    return { ok: false, count: 0, message: 'Importazione annullata.' };
  }
  try {
    const filePath = choice.filePaths[0];
    if (statSync(filePath).size > 25 * 1024 * 1024) {
      return { ok: false, count: 0, message: 'Il file dei preferiti supera il limite di 25 MB.' };
    }
    const fileContents = readFileSync(filePath, 'utf8');
    const extension = extname(filePath).toLowerCase();
    const imported = extension === '.json'
      ? (JSON.parse(fileContents) as Partial<Bookmark[]>)
      : parseBookmarkHtml(fileContents);
    if (!Array.isArray(imported)) {
      return { ok: false, count: 0, message: 'Il file non contiene un elenco di preferiti valido.' };
    }
    const existing = new Set(database.bookmarks.map((item) => item.url));
    let count = 0;
    for (const item of imported) {
      if (!item || typeof item.url !== 'string' || !isSafeWebUrl(item.url) || existing.has(item.url)) continue;
      database.bookmarks.push({
        id: randomUUID(),
        title: String(item.title || item.url).slice(0, 160),
        url: item.url,
        createdAt: Date.now()
      });
      existing.add(item.url);
      count += 1;
    }
    if (count === 0) {
      return { ok: false, count: 0, message: 'Nel file non sono stati trovati nuovi preferiti web da importare.' };
    }
    saveDatabase();
    emitState();
    return { ok: true, count, message: `${count} preferiti importati.` };
  } catch (error) {
    console.error('[Umbrella] Could not import bookmarks:', error);
    return { ok: false, count: 0, message: 'Impossibile leggere il file dei preferiti. Controlla che sia un HTML o JSON valido.' };
  }
});

registerAppIpcHandler('updates:get-state', async () => (await getUpdateController()).getState());
registerAppIpcHandler('updates:check', async () => (await getUpdateController()).check());
registerAppIpcHandler('updates:install', async () => (await getUpdateController()).install());

registerAppIpcHandler('window:action', (_event, action: string) => {
  if (!mainWindow) return;
  if (action === 'minimize') mainWindow.minimize();
  else if (action === 'maximize') mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize();
  else if (action === 'close') mainWindow.close();
});

app.on('second-instance', (_event, commandLine) => {
  const externalUrl = commandLine.find((argument) => isSafeWebUrl(argument));
  const externalHtml = findAssociatedHtmlFileUrl(commandLine);
  // Launching Umbrella while it is already running must bring the existing window
  // forward even when the second launch carries no URL.
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
  }
  if (externalUrl) openExternalWebUrl(externalUrl);
  else if (externalHtml) openAssociatedHtmlFile(externalHtml);
});

async function rearmOnboardingAfterUninstall() {
  if (process.platform !== 'win32') return;
  const key = 'HKCU\\Software\\Umbrella';
  let stdout: string;
  try {
    ({ stdout } = await execFileAsync('reg.exe', ['query', key, '/v', 'PendingOnboarding'], {
      windowsHide: true,
      timeout: 3000
    }));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 1) return;
    console.warn('[Umbrella] Could not check the reinstall setup marker:', error);
    return;
  }
  if (!/PendingOnboarding\s+REG_SZ\s+1/i.test(stdout)) return;

  database.settings.onboardingCompleted = false;
  saveDatabase();
  flushDatabaseSaveSync();
  try {
    await execFileAsync('reg.exe', ['delete', key, '/v', 'PendingOnboarding', '/f'], {
      windowsHide: true,
      timeout: 3000
    });
  } catch (error) {
    console.warn('[Umbrella] Could not clear the reinstall setup marker:', error);
  }
}

app.whenReady().then(async () => {
  if (!hasSingleInstanceLock) return;
  logStartupTiming('Electron ready');
  database = loadDatabase();
  logStartupTiming('local database loaded');
  startupStateReady = false;
  startupStatePromise = rearmOnboardingAfterUninstall().then(() => {
    logStartupTiming('onboarding marker checked');
    startupStateReady = true;
    if (startupStatePushPending) {
      startupStatePushPending = false;
      emitState();
    }
  });
  tabSuspensionTimer = setInterval(() => {
    suspendInactiveTabs();
    suspendTabsUnderMemoryPressure();
  }, 30_000);
  permissionRequestSweepTimer = setInterval(() => {
    denyPendingPermissions(pendingPermissionRequests.expire(Date.now()));
  }, 15_000);
  nativeTheme.themeSource = database.settings.theme;
  configureSession(DEFAULT_PARTITION, false);
  logStartupTiming('browser session configured');
  createWindow();
  logStartupTiming('window creation started');
  void restoreInstalledExtensions()
    .then(() => {
      logStartupTiming('extensions restored');
      emitState();
    })
    .catch((error: unknown) => {
      console.error('[Umbrella] Could not restore installed extensions:', error);
    });
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  nativeTheme.on('updated', emitState);
});
app.on('before-quit', () => {
  isAppQuitting = true;
  if (tabSuspensionTimer) clearInterval(tabSuspensionTimer);
  if (blockedRequestUpdateTimer) clearTimeout(blockedRequestUpdateTimer);
  if (adBlockerStartupTimer) { clearTimeout(adBlockerStartupTimer); adBlockerStartupTimer = null; }
  if (adBlockStatsSaveTimer) { clearTimeout(adBlockStatsSaveTimer); adBlockStatsSaveTimer = null; }
  if (permissionRequestSweepTimer) clearInterval(permissionRequestSweepTimer);
  denyPendingPermissions(pendingPermissionRequests.drain());
  persistSession();
  flushDatabaseSaveSync();
  discordPresenceGeneration += 1;
  if (discordPresence) void discordPresence.dispose();
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
