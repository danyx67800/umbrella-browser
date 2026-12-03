// Game launchers and desktop apps that a website can hand off to through a
// custom URL scheme (Roblox "Gioca", Steam, Epic, Discord, ...).
//
// Electron does not forward unknown schemes to Windows on its own: without this
// list a click on roblox.com's Play button is silently blocked, which is why the
// game only opened in other browsers.
const LAUNCH_SCHEMES = new Set([
  'roblox',
  'roblox-player',
  'steam',
  'epicgames',
  'com.epicgames.launcher',
  'discord',
  'battlenet',
  'minecraft',
  'uplay',
  'origin',
  'eadesktop'
]);

// Schemes that must never reach the operating system from page content.
const BLOCKED_SCHEMES = new Set([
  'file',
  'javascript',
  'data',
  'vbscript',
  'ms-msdt',
  'search-ms',
  'ms-officecmd',
  'shell',
  'about',
  'chrome',
  'devtools'
]);

export function externalLaunchScheme(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const scheme = url.protocol.replace(/:$/, '').toLowerCase();
  if (!scheme || BLOCKED_SCHEMES.has(scheme)) return null;
  return LAUNCH_SCHEMES.has(scheme) ? scheme : null;
}

export function isLaunchableExternalProtocol(raw: string) {
  return externalLaunchScheme(raw) !== null;
}
