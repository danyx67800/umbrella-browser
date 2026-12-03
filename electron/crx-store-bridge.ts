export { chromeWebStoreInstallRequestId, chromeWebStorePageExtensionId } from './chrome-web-store-urls.ts';

export function buildChromeWebStoreInstallBridge(extensionId: string) {
  if (!/^[a-p]{32}$/.test(extensionId)) throw new Error('Identificatore estensione non valido.');
  const installUrl = `umbrella-install://${extensionId}`;
  return `(() => {
    const target = ${JSON.stringify(installUrl)};
    const actionText = /^(add|add to chrome|aggiungi|aggiungi a chrome)$/i;
    const seen = new WeakSet();
    const observed = new WeakSet();
    const observer = new MutationObserver(() => scan(document));
    const scan = (root) => {
      if (!root || !root.querySelectorAll) return;
      if (!observed.has(root)) {
        observer.observe(root, { childList: true, subtree: true, characterData: true });
        observed.add(root);
      }
      for (const element of root.querySelectorAll('button, [role="button"], cr-button')) {
        const label = (element.innerText || element.getAttribute('aria-label') || '').trim();
        if (actionText.test(label)) {
          element.removeAttribute('disabled');
          element.removeAttribute('aria-disabled');
          if ('disabled' in element) element.disabled = false;
          element.style.pointerEvents = 'auto';
          element.style.opacity = '1';
          if (!seen.has(element)) {
            seen.add(element);
            element.addEventListener('click', (event) => {
              event.preventDefault();
              event.stopImmediatePropagation();
              window.location.href = target;
            }, true);
          }
        }
        if (element.shadowRoot) scan(element.shadowRoot);
      }
    };
    scan(document);
  })();`;
}
