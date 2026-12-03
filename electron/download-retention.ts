export function pruneCompletedDownloads<T>(
  downloads: Map<string, T>,
  getState: (item: T) => string,
  maxCompleted = 100
) {
  let completedCount = [...downloads.values()].filter((item) => getState(item) !== 'progressing').length;
  if (completedCount <= maxCompleted) return;

  for (const [id, item] of downloads) {
    if (getState(item) === 'progressing') continue;
    downloads.delete(id);
    completedCount -= 1;
    if (completedCount <= maxCompleted) return;
  }
}
