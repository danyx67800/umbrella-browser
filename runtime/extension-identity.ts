/**
 * The companion extension ships with a fixed public key in its manifest, so
 * every installation gets the same extension ID. The shell validates that ID
 * as the only origin allowed to call its loopback RPC endpoint.
 */
export const COMPANION_EXTENSION_ID = 'ofgfjpdnapmjnabiecnnhiplgfljcljp';
export const COMPANION_EXTENSION_ORIGIN = `chrome-extension://${COMPANION_EXTENSION_ID}`;

export type CompanionUrls = {
  newTab: string;
  panel: string;
  options: string;
};

export function companionUrls(): CompanionUrls {
  return {
    newTab: `${COMPANION_EXTENSION_ORIGIN}/pages/newtab.html`,
    panel: `${COMPANION_EXTENSION_ORIGIN}/pages/panel.html`,
    options: `${COMPANION_EXTENSION_ORIGIN}/pages/panel.html#settings`
  };
}
