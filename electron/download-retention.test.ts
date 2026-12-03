import assert from 'node:assert/strict';
import test from 'node:test';
import { pruneCompletedDownloads } from './download-retention.ts';

test('keeps only the newest completed downloads without removing active transfers', () => {
  const downloads = new Map([
    ['old', { state: 'completed' }],
    ['active', { state: 'progressing' }],
    ['recent', { state: 'interrupted' }],
    ['newest', { state: 'completed' }]
  ]);

  pruneCompletedDownloads(downloads, (item) => item.state, 2);

  assert.deepEqual([...downloads.keys()], ['active', 'recent', 'newest']);
});

test('does not trim active transfers when they exceed the completed-history limit', () => {
  const downloads = new Map([
    ['one', { state: 'progressing' }],
    ['two', { state: 'progressing' }]
  ]);

  pruneCompletedDownloads(downloads, (item) => item.state, 1);

  assert.equal(downloads.size, 2);
});
