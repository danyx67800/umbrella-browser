export const CHROME_WEB_STORE_EXTENSION_ID_PATTERN = /^[a-p]{32}$/;

const WEB_STORE_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com']);

export function parseChromeWebStoreExtensionId(input: string): string | null {
  const value = input.trim();
  if (!value) return null;
  if (CHROME_WEB_STORE_EXTENSION_ID_PATTERN.test(value)) return value;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!WEB_STORE_HOSTS.has(url.hostname.toLowerCase())) return null;

  const fromQuery = url.searchParams.get('id');
  if (fromQuery && CHROME_WEB_STORE_EXTENSION_ID_PATTERN.test(fromQuery)) return fromQuery;

  const segments = url.pathname.split('/').filter(Boolean);
  for (let index = segments.length - 1; index >= 0; index -= 1) {
    let segment: string;
    try {
      segment = decodeURIComponent(segments[index]);
    } catch {
      continue;
    }
    if (CHROME_WEB_STORE_EXTENSION_ID_PATTERN.test(segment)) return segment;
  }
  return null;
}

export function chromeWebStorePageExtensionId(input: string) {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || !WEB_STORE_HOSTS.has(url.hostname.toLowerCase())) return null;
  if (!/^\/(?:webstore\/)?detail\//i.test(url.pathname)) return null;
  return parseChromeWebStoreExtensionId(url.href);
}

export function chromeWebStoreInstallRequestId(input: string) {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return null;
  }
  if (url.protocol !== 'umbrella-install:' || url.username || url.password || url.port || url.search || url.hash) return null;
  return parseChromeWebStoreExtensionId(url.hostname);
}
