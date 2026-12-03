import assert from 'node:assert/strict';
import test from 'node:test';
import { searchHistory } from './history-search.ts';

const visit = (id: string, title: string, url = `https://${id}.example/`) => ({
  id,
  title,
  url,
  visitedAt: 1
});

test('searches older history entries beyond the initial renderer batch', () => {
  const entries = [
    ...Array.from({ length: 500 }, (_, index) => visit(`recent-${index}`, 'Recent page')),
    visit('older', 'Needle in old title')
  ];

  assert.deepEqual(searchHistory(entries, 'needle'), [visit('older', 'Needle in old title')]);
  assert.equal(searchHistory(entries, '').length, 500);
});

test('matches title and URL case-insensitively with a bounded result set', () => {
  const entries = [visit('one', 'First', 'https://example.COM/Docs'), visit('two', 'Second')];
  assert.deepEqual(searchHistory(entries, 'EXAMPLE.com', 1), [entries[0]]);
});
