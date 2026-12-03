import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAX_START_PAGE_SHORTCUTS,
  migrateStartPageShortcuts,
  normalizeStartPageShortcuts,
  validateStartPageShortcutUrl,
  type StartPageShortcut
} from './start-page-shortcuts.ts';

const shortcut = (id: string, url: string): StartPageShortcut => ({ id, title: id, url });

test('sanitizes persisted shortcuts, rejects unsafe and duplicate URLs, and caps the list', () => {
  const shortcuts = normalizeStartPageShortcuts([
    shortcut('one', 'https://example.com'),
    shortcut('unsafe', 'file:///secret.html'),
    shortcut('duplicate', 'https://example.com/'),
    ...Array.from({ length: MAX_START_PAGE_SHORTCUTS }, (_, index) =>
      shortcut(`extra-${index}`, `https://site-${index}.example`))
  ]);

  assert.equal(shortcuts.length, MAX_START_PAGE_SHORTCUTS);
  assert.deepEqual(shortcuts.map(({ id }) => id), ['one', 'extra-0', 'extra-1', 'extra-2']);
  assert.equal(shortcuts[0].url, 'https://example.com/');
});

test('migrates the previous bookmark-backed quick links once', () => {
  const legacy = [
    shortcut('one', 'https://one.example'),
    shortcut('two', 'https://two.example'),
    shortcut('three', 'https://three.example'),
    shortcut('four', 'https://four.example'),
    shortcut('five', 'https://five.example')
  ];

  assert.deepEqual(migrateStartPageShortcuts(undefined, legacy).map(({ id }) => id), ['one', 'two', 'three', 'four']);
  assert.deepEqual(migrateStartPageShortcuts([], legacy), []);
});

test('validates canonical URLs, duplicate entries, and the four-shortcut limit', () => {
  const current = Array.from({ length: MAX_START_PAGE_SHORTCUTS }, (_, index) =>
    shortcut(`shortcut-${index}`, `https://site-${index}.example/`));

  assert.deepEqual(validateStartPageShortcutUrl(current, 'https://site-0.example'), {
    ok: false,
    reason: 'duplicate'
  });
  assert.deepEqual(validateStartPageShortcutUrl(current, 'https://other.example'), {
    ok: false,
    reason: 'limit'
  });
  assert.deepEqual(validateStartPageShortcutUrl(current, 'javascript:alert(1)'), {
    ok: false,
    reason: 'invalid'
  });
  assert.deepEqual(validateStartPageShortcutUrl(current, 'https://other.example', 'shortcut-0'), {
    ok: true,
    url: 'https://other.example/'
  });
});
