import assert from 'node:assert/strict';
import test from 'node:test';
import { isTrustedIpcSender, isTrustedRendererUrl, isPopupIpcChannelAllowed } from './ipc-security.ts';

const expectedFile = 'file:///C:/Program%20Files/Umbrella/resources/app.asar/out/renderer/index.html';

test('accepts the trusted file renderer and its toolbar-popup query', () => {
  assert.equal(isTrustedRendererUrl(expectedFile, expectedFile), true);
  assert.equal(isTrustedRendererUrl(`${expectedFile}?popup=toolbar&type=vpn`, expectedFile), true);
});

test('rejects remote pages, different local files and protocol changes', () => {
  assert.equal(isTrustedRendererUrl('https://example.com/', expectedFile), false);
  assert.equal(isTrustedRendererUrl('file:///C:/Program%20Files/Umbrella/other.html', expectedFile), false);
  assert.equal(isTrustedRendererUrl('http://localhost:5173/', expectedFile), false);
});

test('accepts the configured development renderer but not another origin or path', () => {
  const expected = 'http://localhost:5173/';
  assert.equal(isTrustedRendererUrl('http://localhost:5173/?popup=toolbar', expected), true);
  assert.equal(isTrustedRendererUrl('http://127.0.0.1:5173/', expected), false);
  assert.equal(isTrustedRendererUrl('http://localhost:5173/other', expected), false);
});

test('requires a known window and its main frame', () => {
  const main = {};
  const popup = {};
  const frame = {};
  const base = {
    sender: main,
    senderFrame: frame,
    mainFrame: frame,
    mainWindowSender: main,
    popupWindowSender: popup,
    allowPopup: false,
    frameUrl: expectedFile,
    expectedRendererUrl: expectedFile
  };
  assert.equal(isTrustedIpcSender(base), true);
  assert.equal(isTrustedIpcSender({ ...base, sender: popup }), false);
  assert.equal(isTrustedIpcSender({ ...base, sender: popup, allowPopup: true }), true);
  assert.equal(isTrustedIpcSender({ ...base, sender: {}, allowPopup: true }), false);
  assert.equal(isTrustedIpcSender({ ...base, senderFrame: {} }), false);
  assert.equal(isTrustedIpcSender({ ...base, frameUrl: 'https://example.com/' }), false);
});

test('limits each toolbar popup to its own IPC channel set', () => {
  for (const kind of ['downloads', 'adblock', 'vpn', 'menu'] as const) {
    assert.equal(isPopupIpcChannelAllowed(kind, 'browser:get-state'), true);
    assert.equal(isPopupIpcChannelAllowed(kind, 'toolbar-popup:close'), true);
    assert.equal(isPopupIpcChannelAllowed(kind, 'toolbar-popup:resize'), true);
  }
  assert.equal(isPopupIpcChannelAllowed('vpn', 'vpn:connect'), true);
  assert.equal(isPopupIpcChannelAllowed('vpn', 'downloads:action'), false);
  assert.equal(isPopupIpcChannelAllowed('downloads', 'downloads:action'), true);
  assert.equal(isPopupIpcChannelAllowed('downloads', 'vpn:disconnect'), false);
  assert.equal(isPopupIpcChannelAllowed('adblock', 'settings:update'), true);
  assert.equal(isPopupIpcChannelAllowed('adblock', 'vpn:connect'), false);
  assert.equal(isPopupIpcChannelAllowed('menu', 'toolbar-popup:action'), true);
  assert.equal(isPopupIpcChannelAllowed('menu', 'settings:update'), false);
  assert.equal(isPopupIpcChannelAllowed(null, 'browser:get-state'), false);
});

test('rejects missing sender frames even when both frame references are absent', () => {
  const main = {};
  assert.equal(isTrustedIpcSender({
    sender: main,
    senderFrame: null,
    mainFrame: null,
    mainWindowSender: main,
    frameUrl: 'file:///app/index.html',
    expectedRendererUrl: 'file:///app/index.html'
  }), false);
});
