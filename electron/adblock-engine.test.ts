import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  AD_BLOCK_CACHE_MAX_AGE_MS,
  blockedPercentage,
  isAdBlockCacheStale,
  pruneAdBlockCache
} from './adblock-engine.ts';

test('treats a missing or tiny cache as unusable', () => {
  assert.equal(isAdBlockCacheStale('/does/not/exist.bin'), false);
  const directory = mkdtempSync(join(tmpdir(), 'umbrella-adblock-'));
  try {
    const cachePath = join(directory, 'engine.bin');
    writeFileSync(cachePath, '');
    assert.equal(isAdBlockCacheStale(cachePath), true);
    writeFileSync(cachePath, Buffer.alloc(4096));
    assert.equal(isAdBlockCacheStale(cachePath), false);
    const stats = statSync(cachePath);
    assert.equal(isAdBlockCacheStale(cachePath, stats.mtimeMs + AD_BLOCK_CACHE_MAX_AGE_MS + 1), true);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('prunes only stale caches', () => {
  const directory = mkdtempSync(join(tmpdir(), 'umbrella-adblock-'));
  try {
    const cachePath = join(directory, 'engine.bin');
    writeFileSync(cachePath, Buffer.alloc(4096));
    assert.equal(pruneAdBlockCache(cachePath), false);
    utimesSync(cachePath, new Date(0), new Date(0));
    assert.equal(pruneAdBlockCache(cachePath, Date.now() + AD_BLOCK_CACHE_MAX_AGE_MS + 1), true);
    assert.equal(pruneAdBlockCache(cachePath), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('computes the blocked percentage safely', () => {
  assert.equal(blockedPercentage(3, 12), 25);
  assert.equal(blockedPercentage(0, 12), 0);
  assert.equal(blockedPercentage(5, 0), 0);
  assert.equal(blockedPercentage(30, 10), 100);
  assert.equal(blockedPercentage(Number.NaN, 10), 0);
});
