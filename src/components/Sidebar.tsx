import { useEffect, useState } from 'react';
import {
  Bookmark, Clock3, CloudDownload, EyeOff, Plus, Pause, Search, Volume2, X
} from 'lucide-react';
import type { TabInfo } from '../../electron/preload';
import type { SidebarItemVisibility } from '../../electron/storage';
import type { LanguageCode } from '../../electron/languages';
import { translate } from '../i18n';

type Panel = 'home' | 'bookmarks' | 'history' | 'downloads' | 'extensions' | 'settings' | 'appearance';
type SidebarPanel = Exclude<Panel, 'home' | 'extensions' | 'appearance' | 'settings'>;
type Props = {
  language: LanguageCode;
  version: string;
  tabs: TabInfo[];
  activeTabId: string;
  panel: Panel;
  expanded: boolean;
  visibleItems?: SidebarItemVisibility;
  onNewTab: () => void;
  onSwitchTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onMoveTab: (id: string, index: number) => void;
  onTabContextMenu: (id: string, x: number, y: number) => void;
  onPanel: (panel: SidebarPanel) => void;
};

function TabFavicon({ tab }: { tab: TabInfo }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [tab.faviconUrl]);
  if (tab.suspended) return <Pause size={14} strokeWidth={2} />;
  if (tab.loading) return <span className="mini-spinner" />;
  if (tab.faviconUrl && !failed) {
    return <img className="tab-favicon-image" src={tab.faviconUrl} alt="" onError={() => setFailed(true)} />;
  }
  if (tab.isNewTab || !tab.url) {
    return tab.incognito
      ? <EyeOff size={15} strokeWidth={1.7} />
      : <Search size={15} strokeWidth={1.7} />;
  }
  return tab.incognito
    ? <EyeOff size={15} strokeWidth={1.7} />
    : <Search size={15} strokeWidth={1.7} />;
}

export default function Sidebar(props: Props) {
  const [dragged, setDragged] = useState<string | null>(null);
  const { language, version, tabs, activeTabId, panel, expanded, visibleItems, onNewTab, onSwitchTab, onCloseTab, onMoveTab, onTabContextMenu, onPanel } = props;
  const t = (text: string) => translate(language, text);
  const navItems: { id: SidebarPanel; label: string; icon: typeof Bookmark }[] = [
    { id: 'bookmarks', label: 'Preferiti', icon: Bookmark },
    { id: 'history', label: 'Cronologia', icon: Clock3 },
    { id: 'downloads', label: 'Download', icon: CloudDownload }
  ];
  const isNavItemVisible = (id: SidebarPanel) => visibleItems?.[id] !== false;

  return (
    <aside className={`sidebar ${expanded ? 'expanded' : 'collapsed'}`}>
      <div className="tab-list" role="listbox" aria-label={t('Schede aperte')}>
        {tabs.map((tab, index) => (
          <div
            key={tab.id}
            className={`tab-item ${activeTabId === tab.id ? 'active' : ''}`}
            draggable
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onTabContextMenu(tab.id, event.clientX, event.clientY);
            }}
            onAuxClick={(event) => {
              if (event.button === 1 && activeTabId === tab.id) { event.preventDefault(); onCloseTab(tab.id); }
            }}
            onDragStart={(event) => { setDragged(tab.id); event.dataTransfer.setData('text/plain', tab.id); event.dataTransfer.effectAllowed = 'move'; }}
            onDragOver={(event) => event.preventDefault()}
            onDrop={() => { if (dragged && dragged !== tab.id) onMoveTab(dragged, index); setDragged(null); }}
            onDragEnd={() => setDragged(null)}
          >
            <button className={`tab-select ${tab.suspended ? 'tab-select-suspended' : ''}`} onClick={() => onSwitchTab(tab.id)} title={`${tab.title || 'Nuova scheda'}${tab.url ? ` — ${tab.url}` : ''}${tab.suspended ? ' · Scheda sospesa, verrà ricaricata' : ''}`} aria-label={`Apri scheda ${tab.title || 'Nuova scheda'}${tab.suspended ? ', sospesa' : ''}`}>
              <span className={`tab-favicon ${tab.loading ? 'loading' : ''}`}><TabFavicon tab={tab} /></span>
              {expanded && <span className="tab-title">{tab.title || 'Nuova scheda'}{tab.suspended && <small> · Sospesa</small>}{tab.incognito && <small> · Privata</small>}</span>}
              {expanded && tab.audible && <Volume2 className="tab-audio" size={13} />}
            </button>
            {expanded && <button className="tab-close" aria-label={`Chiudi ${tab.title || 'scheda'}`} title="Chiudi scheda" onClick={(event) => { event.stopPropagation(); onCloseTab(tab.id); }}><X size={13} /></button>}
            {!expanded && <button className="tab-close collapsed-tab-close" aria-label={`Chiudi ${tab.title || 'scheda'}`} title="Chiudi scheda" onClick={(event) => { event.stopPropagation(); onCloseTab(tab.id); }}><X size={12} /></button>}
          </div>
        ))}
      </div>

      {visibleItems?.newTab !== false && <button className="new-tab-button" onClick={onNewTab} title={`${t('Nuova scheda')} (Ctrl+T)`}>
        <Plus size={17} strokeWidth={2.6} />
        {expanded && <><span>{t('Nuova scheda')}</span><kbd>Ctrl T</kbd></>}
      </button>}

      <div className="sidebar-bottom">
        <div className="sidebar-divider" />
        {navItems.filter(({ id }) => isNavItemVisible(id)).map(({ id, label, icon: Icon }) => (
          <button key={id} className={`sidebar-nav-item ${panel === id ? 'selected' : ''}`} onClick={() => onPanel(id)} title={t(label)} aria-label={t(label)}>
            <Icon size={17} strokeWidth={1.8} />
            {expanded && <span>{t(label)}</span>}
          </button>
        ))}
        <div className="sidebar-footer">
          {expanded && <div className="privacy-indicator">{t('Dati sul dispositivo')}</div>}
          {expanded && version && <span className="sidebar-version">UMBRELLA · {version}</span>}
        </div>
      </div>
    </aside>
  );
}

