import { ipcMain, type Session } from 'electron';
import type { ElectronBlocker } from '@ghostery/adblocker-electron';

// `ElectronBlocker.enableBlockingInSession` registers two global IPC handlers
// every time it is called. From the second session on that throws
// "Attempted to register a second handler", which aborts the call before the
// webRequest listeners are installed: only the first session (often a private
// one) ended up blocking anything. Umbrella wires the sessions itself and keeps
// the cosmetic-filter IPC handlers registered exactly once.
const COSMETIC_FILTERS_CHANNEL = '@ghostery/adblocker/inject-cosmetic-filters';
const MUTATION_OBSERVER_CHANNEL = '@ghostery/adblocker/is-mutation-observer-enabled';

let cosmeticSessions = 0;

export type AdBlockSessionHooks = {
  onBeforeRequest: (details: Electron.OnBeforeRequestListenerDetails, callback: (response: Electron.CallbackResponse) => void) => void;
  onHeadersReceived: (details: Electron.OnHeadersReceivedListenerDetails, callback: (response: Electron.HeadersReceivedResponse) => void) => void;
};

export function registerAdBlockInSession(
  ses: Session,
  blocker: ElectronBlocker,
  preloadPath: string,
  hooks: AdBlockSessionHooks
): () => void {
  const cosmeticFilters = blocker.config.loadCosmeticFilters === true && !!preloadPath;
  let preloadScriptId: string | undefined;
  let handlersRegistered = false;
  let active = true;

  const cleanup = () => {
    if (!active) return;
    active = false;
    try { ses.webRequest.onBeforeRequest(null); } catch { /* session already destroyed */ }
    try { ses.webRequest.onHeadersReceived(null); } catch { /* session already destroyed */ }
    if (preloadScriptId !== undefined) {
      try { ses.unregisterPreloadScript(preloadScriptId); } catch { /* session already destroyed */ }
      preloadScriptId = undefined;
    }
    if (handlersRegistered) {
      handlersRegistered = false;
      cosmeticSessions = Math.max(0, cosmeticSessions - 1);
      if (cosmeticSessions === 0) {
        try { ipcMain.removeHandler(COSMETIC_FILTERS_CHANNEL); } catch { /* not registered */ }
        try { ipcMain.removeHandler(MUTATION_OBSERVER_CHANNEL); } catch { /* not registered */ }
      }
    }
  };

  try {
    ses.webRequest.onBeforeRequest({ urls: ['<all_urls>'] }, hooks.onBeforeRequest);
    ses.webRequest.onHeadersReceived({ urls: ['<all_urls>'] }, hooks.onHeadersReceived);

    if (cosmeticFilters) {
      preloadScriptId = ses.registerPreloadScript({ type: 'frame', filePath: preloadPath });
      // The handlers are process-wide, but the sessions they serve are cleaned up
      // individually, so Umbrella counts them instead of re-registering.
      if (cosmeticSessions === 0) {
        ipcMain.handle(COSMETIC_FILTERS_CHANNEL, (event, url: string, message?: unknown) =>
          blocker.onInjectCosmeticFilters(event, url, message as never));
        ipcMain.handle(MUTATION_OBSERVER_CHANNEL, (event) => blocker.onIsMutationObserverEnabled(event));
      }
      cosmeticSessions += 1;
      handlersRegistered = true;
    }
  } catch (error) {
    cleanup();
    throw error;
  }

  return cleanup;
}
