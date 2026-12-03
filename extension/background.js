/**
 * Umbrella service worker.
 *
 * The Electron build filtered requests in the main process with Ghostery's
 * engine. On ungoogled-chromium the same job belongs to the browser's own
 * declarativeNetRequest engine: the ruleset is compiled at build time and this
 * worker only toggles it and applies per-site exceptions.
 */
const RULESET_ID = 'umbrella-ads';
const RESOURCE_TYPES = [
  'main_frame', 'sub_frame', 'stylesheet', 'script', 'image', 'font', 'object',
  'xmlhttprequest', 'ping', 'csp_report', 'media', 'websocket', 'other'
];
const ALLOW_RULE_PRIORITY = 10_000;
const DEFAULT_SETTINGS = { enabled: true, excludedOrigins: [] };

async function readSettings() {
  try {
    const stored = await chrome.storage.local.get('adBlock');
    const value = stored.adBlock || {};
    return {
      enabled: value.enabled !== false,
      excludedOrigins: Array.isArray(value.excludedOrigins)
        ? value.excludedOrigins.filter((origin) => typeof origin === 'string')
        : DEFAULT_SETTINGS.excludedOrigins
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function hostnameOf(origin) {
  try { return new URL(origin).hostname; } catch { return ''; }
}

async function syncAdBlock() {
  const settings = await readSettings();
  await chrome.declarativeNetRequest.updateEnabledRulesets({
    enableRulesetIds: settings.enabled ? [RULESET_ID] : [],
    disableRulesetIds: settings.enabled ? [] : [RULESET_ID]
  });

  const existing = await chrome.declarativeNetRequest.getSessionRules();
  const removeRuleIds = existing.map((rule) => rule.id);
  const addRules = [];
  if (settings.enabled) {
    for (const origin of settings.excludedOrigins) {
      const hostname = hostnameOf(origin);
      if (!hostname) continue;
      addRules.push({
        id: addRules.length + 1,
        priority: ALLOW_RULE_PRIORITY,
        action: { type: 'allow' },
        condition: {
          initiatorDomains: [hostname],
          resourceTypes: RESOURCE_TYPES
        }
      });
    }
  }
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds, addRules });
  await chrome.action.setBadgeText({ text: settings.enabled ? '' : 'OFF' });
  await chrome.action.setBadgeBackgroundColor({ color: '#8b2a2a' });
  return { enabled: settings.enabled, exceptions: addRules.length };
}

chrome.runtime.onInstalled.addListener(() => { void syncAdBlock(); });
chrome.runtime.onStartup.addListener(() => { void syncAdBlock(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.adBlock) void syncAdBlock();
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message && message.type === 'adblock:sync') {
    syncAdBlock()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  if (message && message.type === 'adblock:state') {
    readSettings()
      .then((settings) => sendResponse({ ok: true, ...settings }))
      .catch((error) => sendResponse({ ok: false, error: String(error) }));
    return true;
  }
  return false;
});

if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

// Keep the session rules in place after a service-worker restart.
void syncAdBlock();
