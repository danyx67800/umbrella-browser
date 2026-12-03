export type BrowserShortcutInput = {
  type: string;
  key: string;
  control: boolean;
  meta: boolean;
  shift: boolean;
};

export type BrowserShortcutAction =
  | 'focus-address'
  | 'new-private-tab'
  | 'restore-tab'
  | 'new-tab'
  | 'close-tab'
  | 'reload'
  | 'find'
  | 'history'
  | 'downloads'
  | 'print'
  | 'previous-tab'
  | 'next-tab';

export function resolveBrowserShortcut(input: BrowserShortcutInput): BrowserShortcutAction | null {
  if (input.type !== 'keyDown' || (!input.control && !input.meta)) return null;
  const key = input.key.toLowerCase();
  if (key === 'l') return 'focus-address';
  if (key === 'n' && input.shift) return 'new-private-tab';
  if (key === 't' && input.shift) return 'restore-tab';
  if (key === 't') return 'new-tab';
  if (key === 'w') return 'close-tab';
  if (key === 'r') return 'reload';
  if (key === 'f') return 'find';
  if (key === 'h') return 'history';
  if (key === 'j') return 'downloads';
  if (key === 'p') return 'print';
  if (key === 'tab') return input.shift ? 'previous-tab' : 'next-tab';
  return null;
}
