// Google treats a user agent containing "Electron/<version>" (or the host app
// token) as an embedded webview and refuses the sign-in flow. The browser is a
// real Chromium build, so pages get its plain Chrome identity instead.
export function browserUserAgent(raw: string, productName: string) {
  const appToken = new RegExp(`^${productName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\/`, 'i');
  return raw
    .split(/\s+/)
    .filter((token) => token.length > 0 && !/^electron\//i.test(token) && !appToken.test(token))
    .join(' ');
}
