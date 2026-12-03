import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join } from 'node:path';
import { loadFilterEngine, type LoadedFilterEngine } from './adblock.ts';
import { BrowserController, type DownloadSummary, type TabSummary } from './browser.ts';
import { createBackup, mergeImportedSettings, parseBackup, serializeBackup } from './backup.ts';
import { parseBookmarkHtml } from './bookmarks.ts';
import { discoverBrowserProfiles, importBrowserProfile, registerCustomBrowserProfile } from './browser-import.ts';
import type { ImportBrowserInfo } from './browser-import.ts';
import { parseChromeWebStoreExtensionId } from './chrome-web-store-urls.ts';
import { MAX_EXTENSION_BYTES, buildCrxDownloadUrl, extractZipFromCrx, readZipEntries, resolveExtensionDisplayName } from './crx.ts';
import { findAssociatedHtmlFileUrl } from './html-file-associations.ts';
import { searchHistory as searchHistoryEntries } from './history-search.ts';
import { applyDefaultBrowserRegistration, checkDefaultBrowser } from './default-browser.ts';
import { openWithSystem, pickPath } from './dialogs.ts';
import { DiscordPresenceController } from './discord-presence.ts';
import type { EngineInfo } from './engine.ts';
import { adBlockEnginePath, APP_VERSION, downloadsDirectory, extensionsDirectory, profileDirectory, umbrellaDataDir } from './paths.ts';
import { checkForUpdates, type UpdateState } from './releases.ts';
import { MAX_START_PAGE_SHORTCUTS, validateStartPageShortcutUrl, type StartPageShortcut } from './start-page-shortcuts.ts';
import {
  effectiveTabSuspendMinutes,
  shouldSuspendTab
} from './tab-suspension.ts';
import {
  getDatabase,
  loadDatabase,
  saveDatabase,
  flushDatabaseSave,
  flushDatabaseSaveSync,
  type AppSettings,
  type Bookmark,
  type InstalledExtension,
  type Visit
} from './storage.ts';
import { WireGuardVpnManager, type VpnProfileInfo, type VpnStatus } from './vpn.ts';

/**
 * The shell's single source of truth. Every extension page talks to this class
 * through the loopback RPC endpoint: the same state, bookmarks, history,
 * downloads and services the Electron main process used to own.
 */
export type BridgeState = {
  version: string;
  engineVersion: string | null;
  tabs: TabSummary[];
  activeTabId: string;
  bookmarks: Bookmark[];
  startPageShortcuts: StartPageShortcut[];
  history: Visit[];
  historyCount: number;
  downloads: DownloadSummary[];
  settings: AppSettings;
  wallpaperUrl: string | null;
  extensions: (InstalledExtension & { restartRequired?: boolean })[];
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

export type ServiceActionResult = { ok: boolean; message: string };

export type ServiceOptions = {
  engine: EngineInfo;
  urls?: string[];
  incognito?: boolean;
};

const LEGACY_COMPANION_ORIGIN = 'chrome-extension://ofgfjpdnapmjnabiecnnhiplgfljcljp';
const MAX_HISTORY = 5000;
const MAX_IMPORTED_HISTORY = 3000;
const HISTORY_MIRROR_PAGE_SIZE = 500;
const SUSPENSION_INTERVAL_MS = 60_000;

export class UmbrellaService {
  private readonly engine: EngineInfo;
  private readonly vpn: WireGuardVpnManager;
  private uiOrigin = '';
  private filterEngine: LoadedFilterEngine | null | undefined;
  private adBlockError: string | null = null;
  private readonly discord = new DiscordPresenceController();
  private controller: BrowserController | null = null;
  private updateState: UpdateState;
  private suspensionTimer: ReturnType<typeof setInterval> | null = null;
  private readonly initialUrls: string[];
  private shuttingDown = false;

  constructor(options: ServiceOptions) {
    this.engine = options.engine;
    this.initialUrls = options.urls ?? [];
    this.vpn = new WireGuardVpnManager(umbrellaDataDir());
    this.updateState = {
      status: 'idle',
      currentVersion: APP_VERSION,
      availableVersion: null,
      releaseName: null,
      releaseNotes: null,
      releaseUrl: 'https://github.com/danyx67800/umbrella-browser/releases/latest',
      error: null,
      unsupportedReason: null
    };
    loadDatabase();
  }

  /** Where the built interface is served from; set once the IPC port is known. */
  setUiOrigin(origin: string) {
    this.uiOrigin = origin.replace(/\/$/, '');
  }

  /** Only user-installed extensions: Umbrella itself is not an extension. */
  private userExtensionDirectories(): string[] {
    const db = getDatabase();
    return db.extensions.filter((extension) => extension.enabled && existsSync(extension.path)).map((extension) => extension.path);
  }

  async startBrowser(options: { incognito?: boolean; urls?: string[]; localHtmlUrl?: string | null; extraArgs?: string[] } = {}) {
    const db = getDatabase();
    this.controller = await BrowserController.launch({
      engine: this.engine,
      profileDirectory: profileDirectory(),
      extensionDirectories: this.userExtensionDirectories(),
      downloadsDirectory: downloadsDirectory(),
      incognito: options.incognito ?? false,
      urls: options.urls ?? this.initialUrls,
      newTabUrl: this.uiOrigin ? `${this.uiOrigin}/ui/newtab.html` : undefined,
      ownOrigin: this.uiOrigin || undefined,
      legacyOrigins: [LEGACY_COMPANION_ORIGIN],
      adBlock: {
        enabled: db.settings.adBlockEnabled,
        shouldBlock: (input) => this.shouldBlockRequest(input)
      },
      localHtmlUrl: options.localHtmlUrl ?? null,
      performanceMode: db.settings.performanceModeEnabled,
      theme: db.settings.theme,
      restoreSession: db.settings.restoreSession,
      extraArgs: options.extraArgs,
      onTabClosed: (tab) => this.rememberClosedTab(tab)
    });

    this.controller.onNavigation((tab) => {
      this.recordVisit(tab);
      void this.applyStoredPermissions(tab.url);
    });
    for (const tab of this.controller.listTabs()) void this.applyStoredPermissions(tab.url);
    this.controller.onStateChange(() => { /* pages poll getState */ });
    this.startSuspensionTimer();
    this.discord.sync({
      discordActivityEnabled: db.settings.discordActivityEnabled,
      discordClientId: db.settings.discordClientId
    });
  }

  get browser() {
    return this.controller;
  }

  async restartBrowser() {
    const controller = this.controller;
    if (!controller) return;
    this.commitAdBlockTotals();
    await controller.shutdown();
    this.controller = null;
    await this.startBrowser({ urls: [] });
  }

  isRunning() {
    return Boolean(this.controller);
  }

  private rememberClosedTab(tab: TabSummary) {
    if (tab.incognito || !tab.url || !/^https?:/i.test(tab.url)) return;
    if (this.uiOrigin && tab.url.startsWith(this.uiOrigin)) return;
    const db = getDatabase();
    db.lastSession = [{ url: tab.url, title: tab.title }, ...db.lastSession].slice(0, 20);
    saveDatabase();
  }

  private recordVisit(tab: TabSummary) {
    if (tab.incognito) return;
    if (!/^https?:/i.test(tab.url)) return;
    // Umbrella's own pages are not browsing history.
    if (this.uiOrigin && tab.url.startsWith(this.uiOrigin)) return;
    const db = getDatabase();
    const previous = db.history[0];
    if (previous && previous.url === tab.url && Date.now() - previous.visitedAt < 5_000) return;
    db.history.unshift({
      id: randomUUID(),
      title: (tab.title || tab.url).slice(0, 300),
      url: tab.url,
      visitedAt: Date.now()
    });
    if (db.history.length > MAX_HISTORY) db.history.length = MAX_HISTORY;
    saveDatabase();
  }

  private startSuspensionTimer() {
    if (this.suspensionTimer) clearInterval(this.suspensionTimer);
    this.suspensionTimer = setInterval(() => void this.suspendInactiveTabs(), SUSPENSION_INTERVAL_MS);
    this.suspensionTimer.unref?.();
  }

  /** Reuses the 0.4.11 policy module: same rules, same defaults. */
  async suspendInactiveTabs() {
    const controller = this.controller;
    if (!controller) return 0;
    const settings = getDatabase().settings;
    const minutes = effectiveTabSuspendMinutes(settings.tabSuspendAfterMinutes, settings.performanceModeEnabled);
    if (minutes <= 0) return 0;
    controller.markInactiveTabs();
    const activeTabId = controller.getActiveTabId();
    let suspended = 0;
    for (const tab of controller.listTabs()) {
      if (!shouldSuspendTab(tab, activeTabId, minutes, Date.now())) continue;
      if (await controller.freezeTab(tab.id)) suspended += 1;
    }
    return suspended;
  }

  getState(): BridgeState {
    const db = getDatabase();
    const controller = this.controller;
    const activeTab = controller?.getActiveTab() ?? null;
    const origin = activeTab?.url && /^https?:/i.test(activeTab.url) && !(this.uiOrigin && activeTab.url.startsWith(this.uiOrigin))
      ? new URL(activeTab.url).origin
      : null;
    const excluded = Boolean(origin && db.settings.adBlockExcludedSites.includes(origin));
    const permissions = origin ? db.settings.sitePermissions[origin] ?? {} : {};
    const stats = controller && activeTab ? controller.adBlockStats(activeTab.id) : { blocked: 0, requests: 0, topDomains: [] };
    const totals = controller?.adBlockTotals() ?? { blocked: 0, requests: 0 };
    const engine = this.ensureAdBlockEngine();
    return {
      version: APP_VERSION,
      engineVersion: controller?.browserVersion ?? null,
      tabs: controller?.listTabs() ?? [],
      activeTabId: controller?.getActiveTabId() ?? '',
      bookmarks: db.bookmarks,
      startPageShortcuts: db.startPageShortcuts,
      history: db.history.slice(0, HISTORY_MIRROR_PAGE_SIZE),
      historyCount: db.history.length,
      downloads: controller?.listDownloads() ?? [],
      settings: db.settings,
      wallpaperUrl: null,
      extensions: db.extensions,
      adBlockReady: Boolean(engine),
      adBlockError: this.adBlockError,
      sitePrivacy: {
        origin,
        permissions,
        adBlockEnabled: db.settings.adBlockEnabled,
        adBlockExcluded: excluded,
        blockedRequestCount: stats.blocked,
        pageRequestCount: stats.requests,
        blockedTotal: db.adBlockStats.blockedRequests + totals.blocked,
        requestTotal: db.adBlockStats.totalRequests + totals.requests
      }
    };
  }

  private ensureAdBlockEngine(): LoadedFilterEngine | null {
    if (this.filterEngine !== undefined) return this.filterEngine;
    try {
      const path = adBlockEnginePath();
      if (!existsSync(path)) {
        this.filterEngine = null;
        this.adBlockError = 'Liste di filtri non compilate: esegui `npm run adblock:build`.';
        return null;
      }
      this.filterEngine = loadFilterEngine(readFileSync(path));
      this.adBlockError = null;
    } catch (error) {
      this.filterEngine = null;
      this.adBlockError = error instanceof Error ? error.message : 'Motore di filtri non leggibile.';
    }
    return this.filterEngine;
  }

  /** Called by the controller for every HTTP(S) request the page makes. */
  private shouldBlockRequest(input: { url: string; sourceUrl: string; resourceType: string }): boolean {
    const db = getDatabase();
    if (!db.settings.adBlockEnabled) return false;
    let pageOrigin: string | null = null;
    try {
      if (input.sourceUrl) {
        const parsed = new URL(input.sourceUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') pageOrigin = parsed.origin;
      }
    } catch { /* no page origin */ }
    if (pageOrigin && db.settings.adBlockExcludedSites.includes(pageOrigin)) return false;
    const engine = this.ensureAdBlockEngine();
    if (!engine) return false;
    return engine.match({ url: input.url, sourceUrl: input.sourceUrl, resourceType: input.resourceType }).blocked;
  }

  private async applyStoredPermissions(url: string) {
    if (!this.controller || !url) return;
    let origin: string;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return;
      origin = parsed.origin;
    } catch { return; }
    const permissions = getDatabase().settings.sitePermissions[origin];
    if (!permissions) return;
    for (const [permission, allowed] of Object.entries(permissions)) {
      if (typeof allowed !== 'boolean') continue;
      await this.controller.setPermission(origin, permission, allowed).catch(() => false);
    }
  }

  private setSitePermission(origin: string, permission: string, allowed: boolean | null) {
    let normalized: string;
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
      normalized = parsed.origin;
    } catch { return false; }
    const db = getDatabase();
    const current = (db.settings.sitePermissions[normalized] ?? {}) as Record<string, boolean | undefined>;
    if (allowed === null) delete current[permission];
    else current[permission] = allowed;
    if (Object.keys(current).length === 0) delete db.settings.sitePermissions[normalized];
    else db.settings.sitePermissions[normalized] = current as (typeof db.settings.sitePermissions)[string];
    saveDatabase();
    void this.controller?.setPermission(normalized, permission, allowed);
    return true;
  }

  private getAdBlockStats(tabId: string) {
    const id = tabId || this.controller?.getActiveTabId() || '';
    return this.controller?.adBlockStats(id) ?? { blocked: 0, requests: 0, topDomains: [] };
  }

  private async openPanel(section?: string) {
    if (!this.uiOrigin) return false;
    const suffix = section ? `#${encodeURIComponent(section)}` : '';
    return this.openTab(`${this.uiOrigin}/ui/panel.html${suffix}`);
  }

  private commitAdBlockTotals() {
    const totals = this.controller?.adBlockTotals();
    if (!totals) return;
    const db = getDatabase();
    db.adBlockStats.blockedRequests += totals.blocked;
    db.adBlockStats.totalRequests += totals.requests;
    saveDatabase();
  }

  private readWallpaper(): string | null {
    const path = getDatabase().settings.wallpaperPath;
    if (!path || !existsSync(path)) return null;
    try {
      if (statSync(path).size > 12 * 1024 * 1024) return null;
      const extension = extname(path).toLowerCase();
      const mime = extension === '.png' ? 'image/png' : extension === '.webp' ? 'image/webp' : extension === '.gif' ? 'image/gif' : 'image/jpeg';
      return `data:${mime};base64,${readFileSync(path).toString('base64')}`;
    } catch {
      return null;
    }
  }

  private async chooseWallpaper() {
    const currentPath = getDatabase().settings.wallpaperPath;
    const picked = await pickPath({
      kind: 'open',
      title: 'Scegli lo sfondo di Umbrella',
      filters: [{ name: 'Immagini', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
      defaultPath: currentPath ? join(currentPath, '..') : undefined
    });
    if (!picked.path) return { ok: false, message: picked.error ?? 'Nessuno sfondo scelto.' };
    const extension = extname(picked.path).toLowerCase() || '.png';
    const target = join(umbrellaDataDir(), `wallpaper${extension}`);
    mkdirSync(umbrellaDataDir(), { recursive: true });
    writeFileSync(target, readFileSync(picked.path));
    const db = getDatabase();
    db.settings.wallpaperPath = target;
    saveDatabase();
    return { ok: true, message: 'Sfondo aggiornato.' };
  }

  private resetWallpaper() {
    const db = getDatabase();
    db.settings.wallpaperPath = null;
    saveDatabase();
    return { ok: true, message: 'Sfondo ripristinato.' };
  }

  private updateSettings(patch: Record<string, unknown>): AppSettings {
    const db = getDatabase();
    const allowed: (keyof AppSettings)[] = [
      'language', 'theme', 'accent', 'restoreSession', 'askDownloadLocation', 'downloadNotifications',
      'adBlockEnabled', 'authPopupsEnabled', 'onboardingCompleted', 'discordActivityEnabled', 'discordClientId',
      'performanceModeEnabled', 'sitePermissions', 'adBlockExcludedSites', 'tabSuspendAfterMinutes',
      'startPageClockVisible', 'startPageClockPosition', 'startPageSearchIcon', 'startPageClockColor',
      'startPageShortcutsVisible', 'startPageFooterVisible', 'startPageFooterText', 'sidebarCompact',
      'pageCornersRounded', 'sidebarItems', 'toolbarItems'
    ];
    for (const key of allowed) {
      if (!(key in patch)) continue;
      const value = patch[key];
      if (value === undefined) continue;
      (db.settings as Record<string, unknown>)[key] = value;
    }
    saveDatabase();
    if ('adBlockEnabled' in patch) void this.controller?.setAdBlockEnabled(db.settings.adBlockEnabled);
    if ('sitePermissions' in patch) void this.applyStoredPermissions(this.controller?.getActiveTab()?.url ?? '');
    this.discord.sync({
      discordActivityEnabled: db.settings.discordActivityEnabled,
      discordClientId: db.settings.discordClientId
    });
    return db.settings;
  }

  private addBookmark(title: string, url: string): Bookmark | null {
    const parsed = parseHttpUrl(url);
    if (!parsed) return null;
    const db = getDatabase();
    const existing = db.bookmarks.find((bookmark) => bookmark.url === parsed);
    if (existing) return existing;
    const bookmark: Bookmark = { id: randomUUID(), title: title.trim().slice(0, 200) || parsed, url: parsed, createdAt: Date.now() };
    db.bookmarks.unshift(bookmark);
    saveDatabase();
    return bookmark;
  }

  private updateBookmark(id: string, title: string, url: string) {
    const parsed = parseHttpUrl(url);
    if (!parsed) return false;
    const bookmark = getDatabase().bookmarks.find((item) => item.id === id);
    if (!bookmark) return false;
    bookmark.title = title.trim().slice(0, 200) || parsed;
    bookmark.url = parsed;
    saveDatabase();
    return true;
  }

  private removeBookmark(id: string) {
    const db = getDatabase();
    db.bookmarks = db.bookmarks.filter((bookmark) => bookmark.id !== id);
    saveDatabase();
    return true;
  }

  private addStartPageShortcut(title: string, url: string) {
    const db = getDatabase();
    const validation = validateStartPageShortcutUrl(db.startPageShortcuts, url);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    db.startPageShortcuts.push({ id: randomUUID(), title: title.trim().slice(0, 160) || validation.url, url: validation.url });
    db.startPageShortcuts = db.startPageShortcuts.slice(0, MAX_START_PAGE_SHORTCUTS);
    saveDatabase();
    return { ok: true };
  }

  private updateStartPageShortcut(id: string, title: string, url: string) {
    const db = getDatabase();
    const shortcut = db.startPageShortcuts.find((item) => item.id === id);
    if (!shortcut) return { ok: false, reason: 'missing' as const };
    const validation = validateStartPageShortcutUrl(db.startPageShortcuts, url, id);
    if (!validation.ok) return { ok: false, reason: validation.reason };
    shortcut.title = title.trim().slice(0, 160) || validation.url;
    shortcut.url = validation.url;
    saveDatabase();
    return { ok: true };
  }

  private removeStartPageShortcut(id: string) {
    const db = getDatabase();
    const before = db.startPageShortcuts.length;
    db.startPageShortcuts = db.startPageShortcuts.filter((shortcut) => shortcut.id !== id);
    saveDatabase();
    return db.startPageShortcuts.length < before;
  }

  private searchHistory(query: string) {
    return searchHistoryEntries(getDatabase().history, query, HISTORY_MIRROR_PAGE_SIZE);
  }

  private removeHistory(id: string) {
    const db = getDatabase();
    db.history = db.history.filter((visit) => visit.id !== id);
    saveDatabase();
    return true;
  }

  private clearHistory() {
    const db = getDatabase();
    db.history = [];
    saveDatabase();
    return true;
  }

  private async clearBrowsingData() {
    const cleared = (await this.controller?.clearBrowsingData()) ?? false;
    const db = getDatabase();
    db.history = [];
    db.lastSession = [];
    db.adBlockStats = { blockedRequests: 0, totalRequests: 0 };
    saveDatabase();
    return {
      ok: true,
      message: cleared
        ? 'Cronologia, cache e cookie sono stati eliminati.'
        : 'Cronologia locale eliminata. Cache e cookie verranno rimossi dal browser al prossimo avvio.'
    };
  }

  private async exportBookmarks() {
    const picked = await pickPath({
      kind: 'save',
      title: 'Esporta i preferiti',
      defaultName: 'umbrella-preferiti.html',
      filters: [{ name: 'Preferiti HTML', extensions: ['html'] }]
    });
    if (!picked.path) return { ok: false, message: picked.error ?? 'Esportazione annullata.' };
    const bookmarkBar = getDatabase().bookmarks
      .map((bookmark) => `    <DT><A HREF="${escapeHtml(bookmark.url)}" ADD_DATE="${Math.floor(bookmark.createdAt / 1000)}">${escapeHtml(bookmark.title)}</A>`)
      .join('\n');
    const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>\n<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">\n<TITLE>Preferiti</TITLE>\n<H1>Preferiti</H1>\n<DL><p>\n  <DT><H3>Umbrella</H3>\n  <DL><p>\n${bookmarkBar}\n  </DL><p>\n</DL><p>\n`;
    writeFileSync(picked.path, html, 'utf8');
    return { ok: true, message: 'Preferiti esportati.' };
  }

  private async importBookmarks() {
    const picked = await pickPath({
      kind: 'open',
      title: 'Importa i preferiti',
      filters: [{ name: 'Preferiti HTML', extensions: ['html', 'htm'] }]
    });
    if (!picked.path) return { ok: false, count: 0, message: picked.error ?? 'Importazione annullata.' };
    try {
      const imported = parseBookmarkHtml(readFileSync(picked.path, 'utf8'));
      let count = 0;
      for (const bookmark of imported) if (this.addBookmark(bookmark.title, bookmark.url)) count += 1;
      return { ok: true, count, message: `${count} preferiti importati.` };
    } catch (error) {
      return { ok: false, count: 0, message: error instanceof Error ? error.message : 'File non leggibile.' };
    }
  }

  private async exportBackup() {
    const picked = await pickPath({ kind: 'save', title: 'Esporta backup', defaultName: 'umbrella-backup.json', filters: [{ name: 'Backup Umbrella', extensions: ['json'] }] });
    if (!picked.path) return { ok: false, message: picked.error ?? 'Backup annullato.' };
    const db = getDatabase();
    const backup = createBackup({
      settings: db.settings as unknown as Record<string, unknown>,
      bookmarks: db.bookmarks,
      history: db.history,
      startPageShortcuts: db.startPageShortcuts,
      vpnProfiles: []
    });
    const encoded = serializeBackup(backup, (plain) => Buffer.from(plain, 'utf8').toString('base64'));
    writeFileSync(picked.path, encoded, 'utf8');
    return { ok: true, message: 'Backup esportato.' };
  }

  private async importBackup() {
    const picked = await pickPath({ kind: 'open', title: 'Importa backup', filters: [{ name: 'Backup Umbrella', extensions: ['json'] }] });
    if (!picked.path) return { ok: false, message: picked.error ?? 'Importazione annullata.' };
    try {
      const backup = parseBackup(readFileSync(picked.path, 'utf8'), (payload) => Buffer.from(payload, 'base64').toString('utf8'));
      const db = getDatabase();
      db.settings = mergeImportedSettings(db.settings as unknown as Record<string, unknown>, backup.settings) as unknown as AppSettings;
      const urls = new Set(db.bookmarks.map((bookmark) => bookmark.url));
      for (const item of backup.bookmarks) {
        const bookmark = item as Partial<Bookmark>;
        if (typeof bookmark.url !== 'string' || urls.has(bookmark.url)) continue;
        const parsed = parseHttpUrl(bookmark.url);
        if (!parsed) continue;
        db.bookmarks.push({ id: randomUUID(), title: String(bookmark.title ?? parsed).slice(0, 200), url: parsed, createdAt: Number(bookmark.createdAt) || Date.now() });
        urls.add(parsed);
      }
      saveDatabase();
      return { ok: true, message: 'Backup importato.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Backup non valido.' };
    }
  }

  private async importFromBrowser(browserId: string, profileId: string, options: { bookmarks: boolean; history: boolean }) {
    try {
      const payload = importBrowserProfile(browserId, profileId, options);
      const db = getDatabase();
      let bookmarksImported = 0;
      let historyImported = 0;
      for (const bookmark of payload.bookmarks) {
        const parsed = parseHttpUrl(bookmark.url);
        if (!parsed || db.bookmarks.some((item) => item.url === parsed)) continue;
        db.bookmarks.push({ id: randomUUID(), title: bookmark.title.slice(0, 200), url: parsed, createdAt: Date.now() });
        bookmarksImported += 1;
      }
      const knownHistory = new Set(db.history.map((visit) => visit.url));
      const visits: Visit[] = [];
      for (const visit of payload.history.slice(0, MAX_IMPORTED_HISTORY)) {
        const parsed = parseHttpUrl(visit.url);
        if (!parsed || knownHistory.has(parsed)) continue;
        knownHistory.add(parsed);
        visits.push({ id: randomUUID(), title: visit.title.slice(0, 300), url: parsed, visitedAt: visit.visitedAt });
      }
      historyImported = visits.length;
      db.history = [...visits, ...db.history].slice(0, MAX_HISTORY);
      saveDatabase();
      return {
        ok: true,
        bookmarksImported,
        historyImported,
        browserName: payload.browserName,
        profileName: payload.profileName,
        message: `${bookmarksImported} preferiti e ${historyImported} voci di cronologia importati.`,
        warnings: payload.warnings
      };
    } catch (error) {
      return {
        ok: false,
        bookmarksImported: 0,
        historyImported: 0,
        message: error instanceof Error ? error.message : 'Importazione non riuscita.',
        warnings: []
      };
    }
  }

  private async addExtension() {
    const picked = await pickPath({ kind: 'folder', title: 'Scegli la cartella dell’estensione' });
    if (!picked.path) return { ok: false, message: picked.error ?? 'Nessuna cartella scelta.' };
    return this.installExtensionFromDirectory(picked.path);
  }

  private installExtensionFromDirectory(sourceDirectory: string) {
    try {
      const manifestPath = join(sourceDirectory, 'manifest.json');
      if (!existsSync(manifestPath)) return { ok: false, message: 'La cartella non contiene un manifest.json.' };
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { manifest_version?: number; name?: string; version?: string };
      if (manifest.manifest_version !== 3) return { ok: false, message: 'Sono supportate solo estensioni Manifest V3.' };
      if (!manifest.name || !manifest.version) return { ok: false, message: 'Il manifest non contiene nome e versione validi.' };
      const target = join(extensionsDirectory(), `${slug(manifest.name)}-${randomUUID().slice(0, 8)}`);
      mkdirSync(target, { recursive: true });
      copyDirectory(sourceDirectory, target);
      const db = getDatabase();
      db.extensions.push({ id: randomUUID(), name: manifest.name, version: manifest.version, path: target, enabled: true });
      saveDatabase();
      return { ok: true, message: 'Estensione installata. Umbrella si riavvia per caricarla.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Installazione non riuscita.' };
    }
  }

  private async installStoreExtension(input: string) {
    const id = parseChromeWebStoreExtensionId(input);
    if (!id) return { ok: false, message: 'Incolla il link di un’estensione del Chrome Web Store oppure il suo ID.' };
    try {
      const response = await fetch(buildCrxDownloadUrl(id), { signal: AbortSignal.timeout(30_000) });
      if (!response.ok) return { ok: false, message: `Il Chrome Web Store ha risposto ${response.status}.` };
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.byteLength > MAX_EXTENSION_BYTES) return { ok: false, message: 'L’estensione supera il limite di 80 MB.' };
      const entries = readZipEntries(extractZipFromCrx(buffer));
      const target = join(extensionsDirectory(), id);
      rmSync(target, { recursive: true, force: true });
      mkdirSync(target, { recursive: true });
      for (const entry of entries) {
        const destination = join(target, entry.path);
        if (!destination.startsWith(target)) continue;
        mkdirSync(join(destination, '..'), { recursive: true });
        writeFileSync(destination, entry.data);
      }
      const manifest = JSON.parse(readFileSync(join(target, 'manifest.json'), 'utf8')) as { manifest_version?: number; name?: string; version?: string };
      if (manifest.manifest_version !== 3) return { ok: false, message: 'Questa estensione non usa Manifest V3.' };
      const db = getDatabase();
      db.extensions.push({
        id: randomUUID(),
        name: resolveExtensionDisplayName(manifest, entries) || id,
        version: manifest.version ?? '0.0.0',
        path: target,
        enabled: true
      });
      saveDatabase();
      return { ok: true, message: 'Estensione installata dal Chrome Web Store.' };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Installazione dal Chrome Web Store non riuscita.' };
    }
  }

  private removeExtension(id: string) {
    const db = getDatabase();
    const extension = db.extensions.find((item) => item.id === id);
    if (!extension) return false;
    db.extensions = db.extensions.filter((item) => item.id !== id);
    saveDatabase();
    try { rmSync(extension.path, { recursive: true, force: true }); } catch { /* the folder may be in use */ }
    return true;
  }

  private setExtensionEnabled(id: string, enabled: boolean) {
    const extension = getDatabase().extensions.find((item) => item.id === id);
    if (!extension) return false;
    extension.enabled = enabled;
    saveDatabase();
    return true;
  }

  private async openVpnProvider(target: 'wireguard' | 'proton') {
    const url = target === 'proton' ? 'https://protonvpn.com/free-vpn' : 'https://www.wireguard.com/install/';
    return this.openTab(url);
  }

  private async importVpnProfile() {
    const picked = await pickPath({ kind: 'open', title: 'Importa una configurazione WireGuard', filters: [{ name: 'WireGuard', extensions: ['conf'] }] });
    if (!picked.path) return { ok: false, message: picked.error ?? 'Importazione annullata.' };
    try {
      const profile: VpnProfileInfo = await this.vpn.importProfile(picked.path);
      return { ok: true, message: 'Configurazione WireGuard importata.', profile };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Non è stato possibile importare il profilo.' };
    }
  }

  private async vpnStatus(): Promise<VpnStatus | null> {
    try { return await this.vpn.getStatus(); } catch { return null; }
  }

  private async openTab(url: string) {
    // A local .html file is only accepted when Windows itself passed it to
    // Umbrella; anything else gets an https scheme.
    const localHtml = findAssociatedHtmlFileUrl([url]);
    const target = localHtml ?? (/^https?:/i.test(url) ? url : `https://${url}`);
    if (!localHtml && !/^https?:/i.test(target)) return false;
    if (this.controller) await this.controller.openTab(target, {});
    return true;
  }

  private async downloadAction(id: string, action: string) {
    const controller = this.controller;
    if (!controller) return false;
    const download = controller.listDownloads().find((item) => item.id === id);
    if (!download) return false;
    if (action === 'cancel') return controller.cancelDownload(id);
    if (action === 'open') { openWithSystem(download.savePath); return true; }
    if (action === 'show') { openWithSystem(download.savePath, true); return true; }
    // Chromium's DevTools protocol has no pause/resume for downloads: the
    // download keeps running and the UI reports it.
    return false;
  }

  async handle(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
    switch (method) {
      case 'getState': return this.getState();
      case 'getWallpaper': return this.readWallpaper();
      case 'getVersion': return { version: APP_VERSION, engine: this.engine };
      case 'updateSettings': return this.updateSettings((params.patch ?? {}) as Record<string, unknown>);
      case 'addBookmark': return this.addBookmark(String(params.title ?? ''), String(params.url ?? ''));
      case 'removeBookmark': return this.removeBookmark(String(params.id ?? ''));
      case 'updateBookmark': return this.updateBookmark(String(params.id ?? ''), String(params.title ?? ''), String(params.url ?? ''));
      case 'addStartPageShortcut': return this.addStartPageShortcut(String(params.title ?? ''), String(params.url ?? ''));
      case 'updateStartPageShortcut': return this.updateStartPageShortcut(String(params.id ?? ''), String(params.title ?? ''), String(params.url ?? ''));
      case 'removeStartPageShortcut': return this.removeStartPageShortcut(String(params.id ?? ''));
      case 'searchHistory': return this.searchHistory(String(params.query ?? ''));
      case 'removeHistory': return this.removeHistory(String(params.id ?? ''));
      case 'clearHistory': return this.clearHistory();
      case 'clearBrowsingData': return this.clearBrowsingData();
      case 'downloadAction': return this.downloadAction(String(params.id ?? ''), String(params.action ?? ''));
      case 'pickFile': return pickPath({
        kind: (params.kind as 'open' | 'folder' | 'save') ?? 'open',
        title: typeof params.title === 'string' ? params.title : undefined,
        filters: Array.isArray(params.filters) ? params.filters as { name: string; extensions: string[] }[] : undefined
      });
      case 'chooseWallpaper': return this.chooseWallpaper();
      case 'resetWallpaper': return this.resetWallpaper();
      case 'exportBookmarks': return this.exportBookmarks();
      case 'importBookmarks': return this.importBookmarks();
      case 'exportBackup': return this.exportBackup();
      case 'importBackup': return this.importBackup();
      case 'scanImportSources': return discoverBrowserProfiles();
      case 'chooseCustomImportSource': {
        const picked = await pickPath({ kind: 'folder', title: 'Scegli una cartella profilo' });
        if (!picked.path) return null;
        try { return registerCustomBrowserProfile(picked.path) as ImportBrowserInfo; } catch { return null; }
      }
      case 'importBrowserProfile': return this.importFromBrowser(
        String(params.browserId ?? ''),
        String(params.profileId ?? ''),
        (params.options ?? {}) as { bookmarks: boolean; history: boolean }
      );
      case 'setDefaultBrowser': return applyDefaultBrowserRegistration(process.execPath);
      case 'checkDefaultBrowser': return { registered: true, isDefault: await checkDefaultBrowser(), settingsOpened: false };
      case 'getVpnState': return this.vpnStatus();
      case 'importVpnProfile': return this.importVpnProfile();
      case 'connectVpn': {
        try { await this.vpn.connect(String(params.profileId ?? '')); return { ok: true, message: 'Connessione WireGuard avviata.' }; }
        catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'Non è stato possibile avviare WireGuard.' }; }
      }
      case 'disconnectVpn': {
        try { await this.vpn.disconnect(); return { ok: true, message: 'WireGuard disconnesso.' }; }
        catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'Non è stato possibile disconnettere WireGuard.' }; }
      }
      case 'removeVpnProfile': {
        try { await this.vpn.removeProfile(String(params.profileId ?? '')); return { ok: true, message: 'Profilo rimosso.' }; }
        catch (error) { return { ok: false, message: error instanceof Error ? error.message : 'Non è stato possibile rimuovere il profilo.' }; }
      }
      case 'openVpnProvider': return this.openVpnProvider(params.target === 'proton' ? 'proton' : 'wireguard');
      case 'openDiscordDeveloperPortal': return this.openTab('https://discord.com/developers/applications');
      case 'getUpdateState': return this.updateState;
      case 'checkForUpdates': this.updateState = await checkForUpdates(APP_VERSION); return this.updateState;
      case 'installUpdate': {
        if (!this.updateState.releaseUrl) return false;
        return this.openTab(this.updateState.releaseUrl);
      }
      case 'addExtension': {
        const result = await this.addExtension();
        if (result.ok) await this.restartBrowser();
        return result;
      }
      case 'installStoreExtension': {
        const result = await this.installStoreExtension(String(params.input ?? ''));
        if (result.ok) await this.restartBrowser();
        return result;
      }
      case 'removeExtension': {
        const removed = this.removeExtension(String(params.id ?? ''));
        if (removed) await this.restartBrowser();
        return removed;
      }
      case 'setExtensionEnabled': {
        const changed = this.setExtensionEnabled(String(params.id ?? ''), Boolean(params.enabled));
        if (changed) await this.restartBrowser();
        return changed;
      }
      case 'setSitePermission': return this.setSitePermission(
        String(params.origin ?? ''),
        String(params.permission ?? ''),
        params.allowed === null || params.allowed === undefined ? null : params.allowed === true
      );
      case 'getAdBlockStats': return this.getAdBlockStats(String(params.tabId ?? ''));
      case 'openPanel': return this.openPanel(typeof params.section === 'string' ? params.section : undefined);
      case 'openTab': return this.openTab(String(params.url ?? ''));
      case 'activateTab': return this.controller?.activateTab(String(params.id ?? '')) ?? false;
      case 'closeTab': return this.controller?.closeTab(String(params.id ?? '')) ?? false;
      case 'suspendTab': return this.controller?.freezeTab(String(params.id ?? '')) ?? false;
      case 'getTabMemory': return this.controller?.tabMemory() ?? { totalMb: 0, tabs: [] };
      case 'shutdown': await this.shutdown(); return true;
      default: throw new Error(`Metodo sconosciuto: ${method}`);
    }
  }

  async shutdown() {
    if (this.shuttingDown) return;
    this.shuttingDown = true;
    if (this.suspensionTimer) clearInterval(this.suspensionTimer);
    const db = getDatabase();
    const tabs = this.controller?.listTabs() ?? [];
    const restorable = tabs
      .filter((tab) => !tab.incognito && /^https?:/i.test(tab.url))
      .filter((tab) => !(this.uiOrigin && tab.url.startsWith(this.uiOrigin)))
      .map((tab) => ({ url: tab.url, title: tab.title }));
    if (restorable.length) db.lastSession = restorable;
    this.commitAdBlockTotals();
    saveDatabase();
    flushDatabaseSaveSync();
    await this.discord.dispose();
    await this.controller?.shutdown();
    // The CLI waits for this flag to fall; the browser really is gone.
    this.controller = null;
    flushDatabaseSave();
  }

  get dataDirectory() {
    return umbrellaDataDir();
  }
}

function parseHttpUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function slug(value: string) {
  return basename(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'extension';
}

function copyDirectory(source: string, target: string) {
  mkdirSync(target, { recursive: true });
  for (const entry of readdirSync(source, { withFileTypes: true })) {
    const from = join(source, entry.name);
    const to = join(target, entry.name);
    if (entry.isDirectory()) copyDirectory(from, to);
    else if (entry.isFile()) writeFileSync(to, readFileSync(from));
  }
}
