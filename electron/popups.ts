// Sign-in popups ("Accedi con Google", Apple, Microsoft, Facebook).
//
// The last page of such a flow runs `window.opener.postMessage(token)` and
// `window.close()`. A tab has no window.opener, so the opener site waits forever
// and the click looks like it did nothing. These flows therefore need a real
// child window.
const GOOGLE_ACCOUNT_HOSTS = new Set([
  'accounts.google.com',
  'gsi.google.com',
  'accounts.youtube.com',
  'myaccount.google.com'
]);

export function isKnownAuthPopupUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  const host = url.hostname.toLowerCase();
  if (GOOGLE_ACCOUNT_HOSTS.has(host)) return true;
  // accounts.google.it, accounts.google.co.uk, ...
  if (/^accounts\.google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(host)) return true;
  if (host === 'appleid.apple.com' || host === 'login.microsoftonline.com' || host === 'login.live.com') return true;
  if ((host === 'www.facebook.com' || host === 'web.facebook.com') && /^\/(?:v\d+\.\d+\/)?dialog\/oauth/.test(url.pathname)) {
    return true;
  }
  return false;
}

export function isBlankPopupUrl(raw: string) {
  // '' is what window.open() sends when the page passes no URL at all.
  return raw === '' || raw === 'about:blank';
}

function isLikelyOAuthPopupUrl(raw: string) {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:') return false;

  const path = url.pathname;
  const socialProviderPath = /(?:^|\/)(?:auth|oauth2?|login|signin|sign-in)\/(?:google|apple|microsoft|facebook)(?:\/|$)/i.test(path);
  const authPath = /(?:^|\/)(?:oauth2?|authorize|authorization|login|signin|sign-in)(?:\/|$)/i.test(path);
  const oauthParameters = ['client_id', 'redirect_uri', 'response_type', 'code_challenge'];
  const hasOAuthParameters = oauthParameters.some((parameter) => url.searchParams.has(parameter));
  const provider = url.searchParams.get('provider') ?? '';

  return socialProviderPath || (authPath && hasOAuthParameters) || /^(google|apple|microsoft|facebook)$/i.test(provider);
}

// `disposition` comes from Electron's setWindowOpenHandler: 'new-window' means the
// page asked for a window with features, while link clicks and plain window.open()
// calls report 'foreground-tab'/'background-tab' (verified on Electron 45).
export function shouldOpenInPopup(url: string, disposition: string) {
  if (disposition === 'new-window') return true;
  // A blank popup is the "open, then post a form / navigate to the provider"
  // pattern used by sign-in buttons: it must keep its window.opener, so it can
  // never become a tab.
  if (isBlankPopupUrl(url)) return true;
  return isKnownAuthPopupUrl(url) || isLikelyOAuthPopupUrl(url);
}
