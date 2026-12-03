export type IpcTrustContext = {
  sender: unknown;
  senderFrame: unknown;
  mainFrame: unknown;
  mainWindowSender: unknown;
  popupWindowSender?: unknown;
  allowPopup?: boolean;
  frameUrl: string;
  expectedRendererUrl: string;
};

/**
 * Accept only the application's own renderer document. Query parameters are
 * allowed because the toolbar popup uses the same document with a query flag.
 */
export function isTrustedRendererUrl(candidate: string, expected: string) {
  try {
    const actualUrl = new URL(candidate);
    const expectedUrl = new URL(expected);
    if (actualUrl.protocol !== expectedUrl.protocol) return false;
    if (actualUrl.host !== expectedUrl.host) return false;
    if (actualUrl.pathname !== expectedUrl.pathname) return false;
    if (actualUrl.protocol !== 'file:' && actualUrl.origin !== expectedUrl.origin) return false;
    return true;
  } catch {
    return false;
  }
}

/** Require a known Umbrella window, its top-level frame, and the trusted UI URL. */
export function isTrustedIpcSender(context: IpcTrustContext) {
  const isMainWindow = context.sender === context.mainWindowSender;
  const isAllowedPopup = context.allowPopup === true
    && context.popupWindowSender != null
    && context.sender === context.popupWindowSender;
  if (!isMainWindow && !isAllowedPopup) return false;
  if (context.senderFrame !== context.mainFrame) return false;
  return isTrustedRendererUrl(context.frameUrl, context.expectedRendererUrl);
}
