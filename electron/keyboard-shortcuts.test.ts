import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveBrowserShortcut } from './keyboard-shortcuts.ts';

const key = (value: string, shift = false, control = true) => ({
  type: 'keyDown',
  key: value,
  control,
  meta: false,
  shift
});

test('maps Ctrl+Shift+Tab backwards and Ctrl+Tab forwards', () => {
  assert.equal(resolveBrowserShortcut(key('Tab', true)), 'previous-tab');
  assert.equal(resolveBrowserShortcut(key('Tab')), 'next-tab');
});

test('recognizes private tabs and ignores browser shortcuts without a modifier', () => {
  assert.equal(resolveBrowserShortcut(key('N', true)), 'new-private-tab');
  assert.equal(resolveBrowserShortcut(key('t', false, false)), null);
});

test('maps browser menu shortcuts for history, downloads, and printing', () => {
  assert.equal(resolveBrowserShortcut(key('h')), 'history');
  assert.equal(resolveBrowserShortcut(key('j')), 'downloads');
  assert.equal(resolveBrowserShortcut(key('p')), 'print');
});
