import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildChromeWebStoreInstallBridge,
  chromeWebStoreInstallRequestId,
  chromeWebStorePageExtensionId
} from './crx-store-bridge.ts';

const extensionId = 'cjpalhdlnbpafiamejdnhcphjbkeiagm';

test('only enables install links on official Chrome Web Store detail pages', () => {
  assert.equal(chromeWebStorePageExtensionId(`https://chromewebstore.google.com/detail/extension/${extensionId}`), extensionId);
  assert.equal(chromeWebStorePageExtensionId(`https://chrome.google.com/webstore/detail/extension/${extensionId}`), extensionId);
  assert.equal(chromeWebStorePageExtensionId(`https://example.com/detail/extension/${extensionId}`), null);
  assert.equal(chromeWebStorePageExtensionId(`https://chromewebstore.google.com/category/extensions/${extensionId}`), null);
});

test('validates the private install bridge protocol', () => {
  assert.equal(chromeWebStoreInstallRequestId(`umbrella-install://${extensionId}`), extensionId);
  assert.equal(chromeWebStoreInstallRequestId('umbrella-install://not-an-extension'), null);
  assert.equal(chromeWebStoreInstallRequestId(`https://chromewebstore.google.com/detail/${extensionId}`), null);
});

test('generates a click bridge for a validated extension identifier', () => {
  const script = buildChromeWebStoreInstallBridge(extensionId);
  assert.match(script, /aggiungi/i);
  assert.match(script, new RegExp(`umbrella-install://${extensionId}`));
  assert.throws(() => buildChromeWebStoreInstallBridge('invalid'));
});
