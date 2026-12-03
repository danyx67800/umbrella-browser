export type WorkspaceTab = { id: string; incognito: boolean };

export function tabsForWorkspace<T extends WorkspaceTab>(tabs: T[], incognito: boolean) {
  return tabs.filter((tab) => tab.incognito === incognito);
}

export function preferredWorkspaceTabId<T extends WorkspaceTab>(
  tabs: T[],
  incognito: boolean,
  preferredId: string
) {
  const workspaceTabs = tabsForWorkspace(tabs, incognito);
  return workspaceTabs.some((tab) => tab.id === preferredId)
    ? preferredId
    : workspaceTabs[workspaceTabs.length - 1]?.id ?? '';
}

export function nextWorkspaceTabId<T extends WorkspaceTab>(
  tabs: T[],
  currentId: string,
  incognito: boolean,
  direction: -1 | 1
) {
  const workspaceTabs = tabsForWorkspace(tabs, incognito);
  if (workspaceTabs.length < 2) return currentId;
  const index = workspaceTabs.findIndex((tab) => tab.id === currentId);
  const nextIndex = (index + direction + workspaceTabs.length) % workspaceTabs.length;
  return workspaceTabs[nextIndex]?.id ?? currentId;
}
