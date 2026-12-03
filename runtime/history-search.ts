import type { Visit } from './storage.ts';

export const HISTORY_SEARCH_RESULT_LIMIT = 500;

export function searchHistory(entries: Visit[], query: string, limit = HISTORY_SEARCH_RESULT_LIMIT): Visit[] {
  const normalizedQuery = query.trim().toLowerCase();
  const matches = normalizedQuery
    ? entries.filter((entry) => `${entry.title} ${entry.url}`.toLowerCase().includes(normalizedQuery))
    : entries;
  return matches.slice(0, limit);
}
