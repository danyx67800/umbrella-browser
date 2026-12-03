import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_SIDEBAR_ITEM_VISIBILITY,
  DEFAULT_START_PAGE_CLOCK_COLOR,
  DEFAULT_START_PAGE_FOOTER_TEXT,
  DEFAULT_START_PAGE_SEARCH_ICON,
  DEFAULT_TOOLBAR_ITEM_VISIBILITY,
  sanitizeHexColor,
  sanitizeSidebarItemVisibility,
  sanitizeStartPageClockPosition,
  sanitizeStartPageSearchIcon,
  sanitizeStartPageFooterText,
  sanitizeToolbarItemVisibility
} from './customization-settings.ts';
import type { SidebarItemVisibility, StartPageClockPosition, StartPageSearchIcon, ToolbarItemVisibility } from './customization-settings.ts';
import { migrateStartPageShortcuts, type StartPageShortcut } from './start-page-shortcuts.ts';
import { preserveCorruptDatabase } from './database-recovery.ts';
import { isLanguageCode, type LanguageCode } from './languages.ts';
import { migrateLegacyData, umbrellaDataDir } from './paths.ts';

export type { SidebarItemVisibility, StartPageClockPosition, StartPageSearchIcon, ToolbarItemVisibility } from './customization-settings.ts';
export type { StartPageShortcut } from './start-page-shortcuts.ts';

export type Bookmark = { id: string; title: string; url: string; createdAt: number };
export type Visit = { id: string; title: string; url: string; visitedAt: number };
export type InstalledExtension = {
  id: string;
  name: string;
  version: string;
  path: string;
  enabled: boolean;
};
export type SitePermissionName = 'media' | 'geolocation' | 'notifications' | 'clipboard-read' | 'midiSysex';
export type SitePermissionOverrides = Record<string, Partial<Record<SitePermissionName, boolean>>>;
export type AppSettings = {
  language: LanguageCode;
  theme: 'dark' | 'light' | 'system';
  accent: string;
  restoreSession: boolean;
  askDownloadLocation: boolean;
  downloadNotifications: boolean;
  wallpaperPath: string | null;
  adBlockEnabled: boolean;
  authPopupsEnabled: boolean;
  onboardingCompleted: boolean;
  discordActivityEnabled: boolean;
  discordClientId: string;
  performanceModeEnabled: boolean;
  sitePermissions: SitePermissionOverrides;
  adBlockExcludedSites: string[];
  tabSuspendAfterMinutes: number;
  startPageClockVisible: boolean;
  startPageClockPosition: StartPageClockPosition;
  startPageSearchIcon: StartPageSearchIcon;
  startPageClockColor: string;
  startPageShortcutsVisible: boolean;
  startPageFooterVisible: boolean;
  startPageFooterText: string;
  sidebarCompact: boolean;
  pageCornersRounded: boolean;
  sidebarItems: SidebarItemVisibility;
  toolbarItems: ToolbarItemVisibility;
};
export type PersistedTab = { url: string; title: string };
export type AdBlockStats = { blockedRequests: number; totalRequests: number };
export type Database = {
  version: 6;
  onboardingRevision: number;
  bookmarks: Bookmark[];
  startPageShortcuts: StartPageShortcut[];
  history: Visit[];
  settings: AppSettings;
  lastSession: PersistedTab[];
  extensions: InstalledExtension[];
  adBlockStats: AdBlockStats;
};

const ONBOARDING_REVISION = 1;
const DATABASE_VERSION = 6;

const defaultDb = (): Database => ({
  version: DATABASE_VERSION,
  onboardingRevision: ONBOARDING_REVISION,
  bookmarks: [],
  startPageShortcuts: [],
  history: [],
  settings: {
    language: 'it',
    theme: 'dark',
    accent: DEFAULT_ACCENT_COLOR,
    restoreSession: true,
    askDownloadLocation: false,
    downloadNotifications: true,
    wallpaperPath: null,
    adBlockEnabled: true,
    authPopupsEnabled: true,
    onboardingCompleted: false,
    discordActivityEnabled: false,
    discordClientId: '',
    performanceModeEnabled: false,
    sitePermissions: {},
    adBlockExcludedSites: [],
    tabSuspendAfterMinutes: 30,
    startPageClockVisible: false,
    startPageClockPosition: 'center',
    startPageSearchIcon: DEFAULT_START_PAGE_SEARCH_ICON,
    startPageClockColor: DEFAULT_START_PAGE_CLOCK_COLOR,
    startPageShortcutsVisible: false,
    startPageFooterVisible: false,
    startPageFooterText: DEFAULT_START_PAGE_FOOTER_TEXT,
    sidebarCompact: true,
    pageCornersRounded: false,
    sidebarItems: { ...DEFAULT_SIDEBAR_ITEM_VISIBILITY },
    toolbarItems: { ...DEFAULT_TOOLBAR_ITEM_VISIBILITY }
  },
  lastSession: [],
  extensions: [],
  adBlockStats: { blockedRequests: 0, totalRequests: 0 }
});

const dataDirectory = () => umbrellaDataDir();
const databasePath = () => join(dataDirectory(), 'browser-data.json');
let database: Database = defaultDb();
let databaseLoadWarning: string | null = null;
let databasePersistenceBlocked = false;

export function loadDatabase() {
  // Umbrella 0.4.11 stored its database under Electron's roaming profile.
  migrateLegacyData({ targetDirectory: dataDirectory() });
  const path = databasePath();
  databaseLoadWarning = null;
  databasePersistenceBlocked = false;
  try {
    if (existsSync(path)) {
      const parsed = JSON.parse(readFileSync(path, 'utf8')) as Partial<Database>;
      const savedSettings = parsed.settings;
      const roundPageCornersByDefault = (parsed.version ?? 0) < DATABASE_VERSION;
      const settings = { ...defaultDb().settings, ...parsed.settings };
      settings.language = isLanguageCode(savedSettings?.language) ? savedSettings.language : 'it';
      const startPageShortcuts = migrateStartPageShortcuts(parsed.startPageShortcuts, parsed.bookmarks);
      settings.discordActivityEnabled = typeof savedSettings?.discordActivityEnabled === 'boolean'
        ? savedSettings.discordActivityEnabled
        : false;
      settings.discordClientId = typeof savedSettings?.discordClientId === 'string'
        ? savedSettings.discordClientId
        : '';
      settings.performanceModeEnabled = typeof savedSettings?.performanceModeEnabled === 'boolean'
        ? savedSettings.performanceModeEnabled
        : false;
      settings.authPopupsEnabled = typeof savedSettings?.authPopupsEnabled === 'boolean'
        ? savedSettings.authPopupsEnabled
        : true;
      settings.sitePermissions = sanitizeSitePermissions(savedSettings?.sitePermissions);
      settings.adBlockExcludedSites = sanitizeSiteOrigins(savedSettings?.adBlockExcludedSites);
      settings.tabSuspendAfterMinutes = [0, 5, 15, 30, 60].includes(savedSettings?.tabSuspendAfterMinutes ?? 30)
        ? savedSettings?.tabSuspendAfterMinutes ?? 30
        : 30;
      settings.startPageClockVisible = typeof savedSettings?.startPageClockVisible === 'boolean'
        ? savedSettings.startPageClockVisible
        : false;
      settings.startPageClockPosition = sanitizeStartPageClockPosition(savedSettings?.startPageClockPosition);
      settings.startPageSearchIcon = sanitizeStartPageSearchIcon(savedSettings?.startPageSearchIcon);
      settings.startPageClockColor = sanitizeHexColor(savedSettings?.startPageClockColor, DEFAULT_START_PAGE_CLOCK_COLOR);
      settings.startPageShortcutsVisible = typeof savedSettings?.startPageShortcutsVisible === 'boolean'
        ? savedSettings.startPageShortcutsVisible
        : false;
      settings.startPageFooterVisible = typeof savedSettings?.startPageFooterVisible === 'boolean'
        ? savedSettings.startPageFooterVisible
        : false;
      settings.startPageFooterText = sanitizeStartPageFooterText(savedSettings?.startPageFooterText);
      settings.sidebarCompact = typeof savedSettings?.sidebarCompact === 'boolean'
        ? savedSettings.sidebarCompact
        : true;
      const savedPageCornersRounded = (savedSettings as (Partial<AppSettings> & { sidebarRounded?: unknown }) | undefined)?.sidebarRounded;
      settings.pageCornersRounded = roundPageCornersByDefault
        ? true
        : typeof savedSettings?.pageCornersRounded === 'boolean'
          ? savedSettings.pageCornersRounded
          : typeof savedPageCornersRounded === 'boolean' ? savedPageCornersRounded : false;
      settings.sidebarItems = sanitizeSidebarItemVisibility(savedSettings?.sidebarItems);
      settings.toolbarItems = sanitizeToolbarItemVisibility(savedSettings?.toolbarItems);
      if ((parsed.onboardingRevision ?? 0) < ONBOARDING_REVISION) {
        settings.onboardingCompleted = false;
      }
      database = {
        ...defaultDb(),
        ...parsed,
        version: DATABASE_VERSION,
        onboardingRevision: ONBOARDING_REVISION,
        startPageShortcuts,
        extensions: Array.isArray(parsed.extensions) ? parsed.extensions : [],
        adBlockStats: sanitizeAdBlockStats(parsed.adBlockStats),
        settings
      };
      // Older database versions and onboarding flows are upgraded in place.
      saveDatabase();
    } else {
      database = defaultDb();
      saveDatabase();
    }
  } catch (error) {
    console.error('[Umbrella] Could not read local database; starting with safe defaults.', error);
    let recoveryPath: string | null = null;
    if (existsSync(path)) {
      try {
        recoveryPath = preserveCorruptDatabase(path);
      } catch (backupError) {
        databasePersistenceBlocked = true;
        console.error('[Umbrella] Could not preserve the unreadable local database; writes are disabled to protect it.', backupError);
      }
    } else {
      databasePersistenceBlocked = true;
    }
    database = defaultDb();
    databaseLoadWarning = recoveryPath
      ? `Il database locale non è leggibile. Una copia è stata conservata in "${recoveryPath}". Umbrella userà dati predefiniti; puoi chiudere l’app e recuperare la copia.`
      : 'Il database locale non è leggibile e non è stato possibile conservarne una copia. I salvataggi locali sono disattivati per proteggere il file originale.';
  }
  return database;
}

export function getDatabaseLoadWarning() {
  return databaseLoadWarning;
}

export function getDatabase() { return database; }

// Writes are debounced and asynchronous: every visited page used to block the
// main process on a synchronous, indented JSON.stringify of the whole database.
const SAVE_DEBOUNCE_MS = 400;
let saveTimer: NodeJS.Timeout | null = null;
let pendingSave = false;
let writeChain: Promise<void> = Promise.resolve();

function databasePayload() { return JSON.stringify(database); }

function writeDatabaseSync() {
  try {
    mkdirSync(dataDirectory(), { recursive: true });
    const target = databasePath();
    const temporary = `${target}.tmp`;
    writeFileSync(temporary, databasePayload(), 'utf8');
    renameSync(temporary, target);
  } catch (error) {
    console.error('[Umbrella] Could not persist local data.', error);
  }
}

export function saveDatabase() {
  if (databasePersistenceBlocked) return;
  pendingSave = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; void flushDatabaseSave(); }, SAVE_DEBOUNCE_MS);
  saveTimer.unref?.();
}

export function flushDatabaseSave() {
  if (databasePersistenceBlocked) return writeChain;
  if (!pendingSave) return writeChain;
  pendingSave = false;
  const payload = databasePayload();
  writeChain = writeChain.then(async () => {
    try {
      await mkdir(dataDirectory(), { recursive: true });
      const target = databasePath();
      const temporary = `${target}.tmp`;
      await writeFile(temporary, payload, 'utf8');
      await rename(temporary, target);
    } catch (error) {
      console.error('[Umbrella] Could not persist local data.', error);
    }
  });
  return writeChain;
}

// Scheduled saves may still be pending when the app quits: one last synchronous
// write keeps the session, bookmarks and settings on disk.
export function flushDatabaseSaveSync() {
  if (databasePersistenceBlocked) return;
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!pendingSave) return;
  pendingSave = false;
  writeDatabaseSync();
}

export function getDataDirectory() { return dataDirectory(); }

function sanitizeAdBlockStats(value: unknown): AdBlockStats {
  const saved = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  const readCount = (count: unknown) => typeof count === 'number' && Number.isFinite(count) && count > 0
    ? Math.floor(count)
    : 0;
  return { blockedRequests: readCount(saved.blockedRequests), totalRequests: readCount(saved.totalRequests) };
}

function sanitizeSitePermissions(value: unknown): SitePermissionOverrides {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const permissions: SitePermissionOverrides = {};
  const supported: SitePermissionName[] = ['media', 'geolocation', 'notifications', 'clipboard-read', 'midiSysex'];
  for (const [origin, valueForOrigin] of Object.entries(value)) {
    if (!isHttpOrigin(origin) || !valueForOrigin || typeof valueForOrigin !== 'object' || Array.isArray(valueForOrigin)) continue;
    const saved: Partial<Record<SitePermissionName, boolean>> = {};
    for (const permission of supported) {
      const decision = (valueForOrigin as Record<string, unknown>)[permission];
      if (typeof decision === 'boolean') saved[permission] = decision;
    }
    if (Object.keys(saved).length) permissions[origin] = saved;
  }
  return permissions;
}

function sanitizeSiteOrigins(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((origin): origin is string => typeof origin === 'string' && isHttpOrigin(origin)))];
}

function isHttpOrigin(value: string) {
  try {
    const parsed = new URL(value);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.origin === value;
  } catch {
    return false;
  }
}
