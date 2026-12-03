import assert from 'node:assert/strict';
import test from 'node:test';
import { nextWorkspaceTabId, preferredWorkspaceTabId, tabsForWorkspace } from './tab-workspaces.ts';

const tabs = [
  { id: 'normal-1', incognito: false },
  { id: 'private-1', incognito: true },
  { id: 'normal-2', incognito: false },
  { id: 'private-2', incognito: true }
];

test('keeps normal and private tab lists in separate workspaces', () => {
  assert.deepEqual(tabsForWorkspace(tabs, false).map((tab) => tab.id), ['normal-1', 'normal-2']);
  assert.deepEqual(tabsForWorkspace(tabs, true).map((tab) => tab.id), ['private-1', 'private-2']);
});

test('restores the preferred tab in a workspace or chooses its latest tab', () => {
  assert.equal(preferredWorkspaceTabId(tabs, false, 'normal-1'), 'normal-1');
  assert.equal(preferredWorkspaceTabId(tabs, false, 'missing'), 'normal-2');
  assert.equal(preferredWorkspaceTabId(tabs, true, 'normal-1'), 'private-2');
});

test('cycles tabs without crossing the workspace boundary', () => {
  assert.equal(nextWorkspaceTabId(tabs, 'normal-1', false, 1), 'normal-2');
  assert.equal(nextWorkspaceTabId(tabs, 'normal-1', false, -1), 'normal-2');
  assert.equal(nextWorkspaceTabId(tabs, 'private-1', true, 1), 'private-2');
  assert.equal(nextWorkspaceTabId(tabs.slice(0, 1), 'normal-1', false, 1), 'normal-1');
});
