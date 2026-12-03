import assert from 'node:assert/strict';
import test from 'node:test';
import { isTrustedIpcSender, isTrustedRendererUrl } from './ipc-security.ts';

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
