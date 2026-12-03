import { existsSync, cpSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/** Version of the browser shell, the extension and the packaging (single source). */
export const APP_VERSION = '0.4.11';
export const APP_NAME = 'Umbrella';

function platformDataRoot() {
  if (process.platform === 'win32') {
    return process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support');
  }
  return process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share');
}

/** Roaming directory used by the 0.4.x Electron build, only read for migration. */
function platformRoamingRoot() {
  if (process.platform === 'win32') {
    return process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  }
  return platformDataRoot();
}

export function appDataRoot() {
  // Portable and test installs can keep everything in one folder.
  const override = process.env.UMBRELLA_DATA_DIR;
  if (override && override.trim()) return override.trim();
  return join(platformDataRoot(), APP_NAME);
}

/** Bookmarks, history mirror, settings and node state. */
export function umbrellaDataDir() {
  return join(appDataRoot(), 'data');
}

/** Chromium user-data-dir. Kept apart from Umbrella's own JSON database. */
export function profileDirectory() {
  return join(appDataRoot(), 'profile');
}

export function engineDirectory() {
  return join(appDataRoot(), 'engine');
}

export function runtimeDirectory() {
  return join(appDataRoot(), 'runtime');
}

export function ipcStatePath() {
  return join(runtimeDirectory(), 'ipc.json');
}

export function downloadsDirectory() {
  return join(profileDirectory(), 'Downloads');
}

export function extensionsDirectory() {
  return join(appDataRoot(), 'extensions');
}

/** Directory that ships next to the executable: portable engine and UI. */
export function installationRoot() {
  return join(import.meta.dirname, '..');
}

/** Built browser interface (new tab, panel, settings). */
export function uiDirectory() {
  return join(installationRoot(), 'ui');
}

/** Serialized EasyList/EasyPrivacy engine compiled by `npm run adblock:build`. */
export function adBlockEnginePath() {
  return join(installationRoot(), 'data', 'adblock-engine.bin');
}

export function bundledEngineCandidates() {
  return [
    join(installationRoot(), 'chromium'),
    engineDirectory()
  ];
}

/** Data directories of the Electron 0.4.x release, read once for migration. */
export function legacyDataDirectories() {
  return [
    join(platformRoamingRoot(), 'umbrella-browser', APP_NAME),
    join(platformRoamingRoot(), APP_NAME, APP_NAME),
    join(platformRoamingRoot(), APP_NAME)
  ];
}

export const DATABASE_FILE = 'browser-data.json';

/**
 * Adoption of the 0.4.x profile: the Electron build stored everything under
 * `%APPDATA%`. Copy the folder once so bookmarks, settings and the wallpaper
 * survive the move to ungoogled-chromium. Files are never modified in place.
 */
export function migrateLegacyData(options: { targetDirectory: string; databaseFile?: string } = {
  targetDirectory: umbrellaDataDir()
}) {
  const databaseFile = options.databaseFile ?? DATABASE_FILE;
  if (existsSync(join(options.targetDirectory, databaseFile))) return null;
  for (const legacy of legacyDataDirectories()) {
    if (!existsSync(join(legacy, databaseFile))) continue;
    try {
      cpSync(legacy, options.targetDirectory, { recursive: true, errorOnExist: false, force: false });
      return legacy;
    } catch {
      return null;
    }
  }
  return null;
}
