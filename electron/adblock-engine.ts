import { existsSync, statSync, unlinkSync } from 'node:fs';

// Ghostery's serialized engine is cached on disk forever by the library, which
// means filter lists would never refresh on an installed browser. Refresh the
// cache periodically so new ad/tracker rules actually reach the user.
export const AD_BLOCK_CACHE_MAX_AGE_MS = 5 * 24 * 60 * 60 * 1000;
const MIN_ENGINE_BYTES = 1024;

export function isAdBlockCacheStale(cachePath: string, now = Date.now(), maxAgeMs = AD_BLOCK_CACHE_MAX_AGE_MS): boolean {
  try {
    const stats = statSync(cachePath);
    if (!stats.isFile() || stats.size < MIN_ENGINE_BYTES) return true;
    return now - stats.mtimeMs > maxAgeMs;
  } catch {
    return false;
  }
}

/** Deletes a cached engine that is stale or unusable. Returns true when deleted. */
export function pruneAdBlockCache(cachePath: string, now = Date.now(), maxAgeMs = AD_BLOCK_CACHE_MAX_AGE_MS): boolean {
  if (!existsSync(cachePath) || !isAdBlockCacheStale(cachePath, now, maxAgeMs)) return false;
  try {
    unlinkSync(cachePath);
    return true;
  } catch {
    return false;
  }
}

export function blockedPercentage(blocked: number, total: number): number {
  if (!Number.isFinite(blocked) || !Number.isFinite(total) || total <= 0 || blocked <= 0) return 0;
  return Math.min(100, Math.round((blocked / total) * 100));
}
