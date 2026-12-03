export type StartPageShortcut = { id: string; title: string; url: string };
export const MAX_START_PAGE_SHORTCUTS = 4;

export type ShortcutUrlValidation =
  | { ok: true; url: string }
  | { ok: false; reason: 'invalid' | 'duplicate' | 'limit' };

export function normalizeStartPageShortcuts(value: unknown): StartPageShortcut[] {
  if (!Array.isArray(value)) return [];
  const shortcuts: StartPageShortcut[] = [];
  const ids = new Set<string>();
  const urls = new Set<string>();

  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Partial<StartPageShortcut>;
    if (typeof candidate.id !== 'string' || !candidate.id.trim()
      || typeof candidate.title !== 'string' || !candidate.title.trim()
      || typeof candidate.url !== 'string') continue;
    const id = candidate.id.trim();
    const url = normalizeShortcutUrl(candidate.url);
    if (!url || ids.has(id) || urls.has(url)) continue;
    shortcuts.push({ id, title: candidate.title.trim().slice(0, 160), url });
    ids.add(id);
    urls.add(url);
    if (shortcuts.length === MAX_START_PAGE_SHORTCUTS) break;
  }
  return shortcuts;
}

export function migrateStartPageShortcuts(savedValue: unknown, legacyBookmarks: unknown): StartPageShortcut[] {
  if (savedValue !== undefined) return normalizeStartPageShortcuts(savedValue);
  return normalizeStartPageShortcuts(Array.isArray(legacyBookmarks) ? legacyBookmarks.slice(0, MAX_START_PAGE_SHORTCUTS) : []);
}

export function validateStartPageShortcutUrl(
  shortcuts: StartPageShortcut[],
  value: string,
  editingId?: string
): ShortcutUrlValidation {
  const url = normalizeShortcutUrl(value);
  if (!url) return { ok: false, reason: 'invalid' };
  if (shortcuts.some((shortcut) => shortcut.id !== editingId && shortcut.url === url)) {
    return { ok: false, reason: 'duplicate' };
  }
  if (!editingId && shortcuts.length >= MAX_START_PAGE_SHORTCUTS) {
    return { ok: false, reason: 'limit' };
  }
  return { ok: true, url };
}

function normalizeShortcutUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}
