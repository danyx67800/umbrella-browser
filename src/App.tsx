import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, Shield, X } from 'lucide-react';
import Sidebar from './components/Sidebar';
import Toolbar from './components/Toolbar';
import StartPage from './components/StartPage';
import AppearancePanel from './components/AppearancePanel';
import ManagerPanel from './components/ManagerPanel';
import Onboarding from './components/Onboarding';
import BrowserImportDialog from './components/BrowserImportDialog';
import SitePrivacyPanel from './components/SitePrivacyPanel';
import type { AppSettings } from '../electron/storage';
import type { BrowserState, TabInfo } from '../electron/preload';
import type { SitePermissionName } from '../electron/storage';
import type { PermissionRequest } from '../electron/preload';
import { DEFAULT_ACCENT_COLOR } from '../electron/customization-settings';
import { translate } from './i18n';
import { observeStartupState } from './startup-state';

type Panel = 'home' | 'bookmarks' | 'history' | 'downloads' | 'extensions' | 'settings' | 'appearance';

export default function App() {
  const [state, setState] = useState<BrowserState | null>(null);
  const [startupError, setStartupError] = useState(false);
  const [startupAttempt, setStartupAttempt] = useState(0);
  const [panel, setPanel] = useState<Panel>('home');
  const [sidebarExpanded, setSidebarExpanded] = useState(false);
  const [address, setAddress] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [permissionRequests, setPermissionRequests] = useState<PermissionRequest[]>([]);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [browserImportOpen, setBrowserImportOpen] = useState(false);
  const [importFeedback, setImportFeedback] = useState('');
  const [extensionInstallNotice, setExtensionInstallNotice] = useState('');
  const pageHostRef = useRef<HTMLDivElement>(null);
  const onboardingThemeRequest = useRef(0);

  const tabs = state?.tabs ?? [];
  const activeTab = useMemo<TabInfo | null>(() => tabs.find((tab) => tab.id === state?.activeTabId) ?? null, [tabs, state?.activeTabId]);
  const workspaceTabs = useMemo(() => tabs.filter((tab) => tab.incognito === !!activeTab?.incognito), [tabs, activeTab?.incognito]);
  const permissionRequest = permissionRequests.find((request) => request.tabId === state?.activeTabId) ?? null;
  const isBookmarked = !!activeTab?.url && !!state?.bookmarks.some((bookmark) => bookmark.url === activeTab.url);
  const performanceMode = state?.settings.performanceModeEnabled ?? false;
  const language = state?.settings.language ?? 'it';
  const t = (text: string) => translate(language, text);
  const incognitoMode = !!activeTab?.incognito;
  const onboardingVisible = !!state && !state.settings.onboardingCompleted;
  const showWebPage = !onboardingVisible && (panel === 'home' || performanceMode) && !!activeTab && !activeTab.isNewTab;

  useEffect(() => observeStartupState(
    () => window.umbrella.getState(),
    (result) => {
      if (result.status === 'loading') {
        setStartupError(false);
      } else if (result.status === 'error') {
        console.error('[Umbrella] Could not load the initial browser state:', result.error);
        setStartupError(true);
      } else {
        setState(result.value);
        setStartupError(false);
      }
    }
  ), [startupAttempt]);

  useEffect(() => window.umbrella.onState((next) => {
    setState((current) => (current ? { ...current, ...next } : next));
    setStartupError(false);
  }), []);

  useEffect(() => {
    if (state) setSidebarExpanded(!state.settings.sidebarCompact);
  }, [state?.settings.sidebarCompact]);

  useEffect(() => {
    setAddress(activeTab && !activeTab.isNewTab ? activeTab.url : '');
  }, [activeTab?.id, activeTab?.url, activeTab?.isNewTab]);

  useEffect(() => {
    const offFocus = window.umbrella.onFocusAddress(() => window.dispatchEvent(new Event('umbrella:focus-address')));
    const offFind = window.umbrella.onFindRequest(() => setFindOpen(true));
    const offDownloads = window.umbrella.onOpenDownloadsHistory(() => setPanel('downloads'));
    const offPanel = window.umbrella.onOpenPanelRequest((nextPanel) => setPanel(nextPanel));
    const offPermission = window.umbrella.onPermissionRequest((request) => {
      setPermissionRequests((current) => current.some((item) => item.id === request.id)
        ? current
        : [...current, request]);
    });
    const offPermissionCancelled = window.umbrella.onPermissionCancelled((ids) => {
      setPermissionRequests((current) => current.filter((request) => !ids.includes(request.id)));
    });
    return () => { offFocus(); offFind(); offDownloads(); offPanel(); offPermission(); offPermissionCancelled(); };
  }, []);

  useEffect(() => {
    let timeout: number | null = null;
    const unsubscribe = window.umbrella.onStoreInstallRequest((extensionId) => {
      if (timeout !== null) window.clearTimeout(timeout);
      setExtensionInstallNotice(t('Richiesta di installazione in corso…'));
      void window.umbrella.installStoreExtension(extensionId).then((result) => {
        setExtensionInstallNotice(t(result.message));
        timeout = window.setTimeout(() => setExtensionInstallNotice(''), 7000);
      }).catch((error: unknown) => {
        console.error('[Umbrella] Could not install the Chrome Web Store extension:', error);
        setExtensionInstallNotice(t('Installazione dal Chrome Web Store non riuscita.'));
        timeout = window.setTimeout(() => setExtensionInstallNotice(''), 7000);
      });
    });
    return () => {
      unsubscribe();
      if (timeout !== null) window.clearTimeout(timeout);
    };
  }, [language]);

  useEffect(() => {
    const root = document.documentElement;
    const theme = state?.settings.theme ?? 'dark';
    root.dataset.theme = theme;
    root.style.setProperty('--accent', state?.settings.accent ?? DEFAULT_ACCENT_COLOR);
    root.style.setProperty('--accent-soft', 'color-mix(in srgb, var(--accent) 15%, transparent)');
    root.style.setProperty('--accent-border', 'color-mix(in srgb, var(--accent) 38%, transparent)');
  }, [state?.settings.theme, state?.settings.accent]);

  const updateBounds = useCallback(() => {
    const host = pageHostRef.current;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    window.umbrella.setContentBounds({
      x: rect.left, y: rect.top, width: rect.width, height: Math.max(1, rect.height),
      visible: showWebPage && rect.width > 0 && rect.height > 0,
      rounded: state?.settings.pageCornersRounded ?? false
    });
  }, [showWebPage, activeTab?.id, panel, state?.settings.pageCornersRounded]);

  useEffect(() => {
    updateBounds();
    const host = pageHostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(updateBounds);
    observer.observe(host);
    window.addEventListener('resize', updateBounds);
    return () => { observer.disconnect(); window.removeEventListener('resize', updateBounds); };
  }, [updateBounds, sidebarExpanded]);

  const navigate = (input: string) => {
    if (!input.trim()) return;
    setPanel('home');
    void window.umbrella.navigate(input);
  };
  const openUrl = (url: string) => {
    setPanel('home');
    void window.umbrella.navigate(url);
  };
  const newTab = () => { setPanel('home'); void window.umbrella.newTab(); };
  const toggleIncognitoMode = () => { setPanel('home'); void window.umbrella.toggleIncognitoMode(); };
  const switchTab = (id: string) => { setPanel('home'); void window.umbrella.switchTab(id); };
  const changePanel = (next: Panel) => setPanel(next);
  const updateSettings = (patch: Partial<BrowserState['settings']>) => { void window.umbrella.updateSettings(patch); };
  const previewOnboardingTheme = async (theme: AppSettings['theme']) => {
    const requestId = ++onboardingThemeRequest.current;
    const root = document.documentElement;
    const previousTheme = root.dataset.theme ?? state?.settings.theme ?? 'dark';
    root.dataset.theme = theme;
    try {
      const settings = await window.umbrella.updateSettings({ theme });
      if (requestId === onboardingThemeRequest.current) {
        setState((current) => current ? { ...current, settings } : current);
      }
    } catch (error) {
      if (requestId === onboardingThemeRequest.current) root.dataset.theme = previousTheme;
      throw error;
    }
  };
  const completeOnboarding = async (theme: AppSettings['theme']) => {
    const settings = await window.umbrella.updateSettings({ theme, onboardingCompleted: true });
    setState((current) => current ? { ...current, settings } : current);
  };
  const changeLanguage = async (nextLanguage: AppSettings['language']) => {
    const settings = await window.umbrella.updateSettings({ language: nextLanguage });
    setState((current) => current ? { ...current, settings } : current);
  };
  const setSitePermission = (permission: SitePermissionName, allowed: boolean | null) => {
    const origin = state?.sitePrivacy.origin;
    return origin ? window.umbrella.setSitePermission(origin, permission, allowed) : Promise.resolve(false);
  };
  const setSiteAdBlockExcluded = (excluded: boolean) => {
    const origin = state?.sitePrivacy.origin;
    return origin ? window.umbrella.setSiteAdBlockExcluded(origin, excluded) : Promise.resolve(false);
  };

  const searchHistory = useCallback((query: string) => window.umbrella.searchHistory(query), []);

  const runFind = (value: string) => {
    setFindQuery(value);
    if (value.trim()) void window.umbrella.findInPage(value);
    else void window.umbrella.stopFind();
  };
  const answerPermission = (id: string, allowed: boolean) => {
    void window.umbrella.respondToPermission(id, allowed).then((answered) => {
      if (answered) setPermissionRequests((current) => current.filter((request) => request.id !== id));
    }).catch((error: unknown) => console.error('[Umbrella] Could not answer site permission:', error));
  };
  const closeFind = () => { setFindOpen(false); setFindQuery(''); void window.umbrella.stopFind(); };
  const renderStartPage = (preview = false) => {
    if (!state) return null;
    return <StartPage
      language={language}
      shortcuts={state.startPageShortcuts}
      wallpaperUrl={state.wallpaperUrl}
      onSearch={navigate}
      onOpen={openUrl}
      onAddShortcut={(title, url) => window.umbrella.addStartPageShortcut(title, url)}
      onUpdateShortcut={(id, title, url) => window.umbrella.updateStartPageShortcut(id, title, url)}
      onRemoveShortcut={(id) => window.umbrella.removeStartPageShortcut(id)}
      onSettings={() => setPanel('appearance')}
      clockVisible={state.settings.startPageClockVisible && (!performanceMode || preview)}
      clockPosition={state.settings.startPageClockPosition}
      searchIcon={state.settings.startPageSearchIcon}
      clockColor={state.settings.startPageClockColor}
      shortcutsVisible={state.settings.startPageShortcutsVisible}
      footerVisible={state.settings.startPageFooterVisible}
      footerText={state.settings.startPageFooterText}
      preview={preview}
    />;
  };

  return (
    <div className={`app-shell ${sidebarExpanded ? 'sidebar-wide' : ''} ${performanceMode ? 'performance-mode' : ''} ${incognitoMode ? 'incognito-mode' : ''}`}>
      <Toolbar
        language={language}
        activePanel={panel}
        activeTab={activeTab}
        extensions={state?.extensions ?? []}
        address={address}
        setAddress={setAddress}
        onNewPrivateTab={toggleIncognitoMode}
        onNavigate={() => navigate(address)}
        onBack={() => void window.umbrella.back()}
        onForward={() => void window.umbrella.forward()}
        onReload={() => void window.umbrella.reload()}
        onStop={() => void window.umbrella.stop()}
        onBookmark={() => void window.umbrella.toggleBookmark()}
        isBookmarked={isBookmarked}
        onExtensions={() => setPanel('extensions')}
        onToggleSidebar={() => setSidebarExpanded((value) => {
          const expanded = !value;
          updateSettings({ sidebarCompact: !expanded });
          return expanded;
        })}
        performanceMode={performanceMode}
        sitePrivacy={state?.sitePrivacy ?? null}
        sitePrivacyAvailable={!!state?.sitePrivacy.origin}
        privacyOpen={privacyOpen}
        onTogglePrivacy={() => setPrivacyOpen((open) => !open)}
        toolbarItems={state?.settings.toolbarItems}
        blockedOnPage={state?.sitePrivacy.blockedRequestCount ?? 0}
        activeDownloads={(state?.downloads ?? []).filter((download) => download.state === 'progressing').length}
        onTogglePerformanceMode={() => {
          if (state) updateSettings({ performanceModeEnabled: !performanceMode });
        }}
      />

      <div className="browser-body">
        <Sidebar
          language={language}
          version={state?.version ?? ''}
          tabs={workspaceTabs}
          activeTabId={state?.activeTabId ?? ''}
          panel={panel}
          expanded={performanceMode || sidebarExpanded}
          visibleItems={state?.settings.sidebarItems}
          onNewTab={newTab}
          onSwitchTab={switchTab}
          onCloseTab={(id) => void window.umbrella.closeTab(id)}
          onMoveTab={(id, index) => void window.umbrella.moveTab(id, index)}
          onTabContextMenu={(id, x, y) => void window.umbrella.showTabContextMenu(id, x, y)}
          onPanel={changePanel}
        />

        <section className="main-shell">
          {!state ? (
            <div className="workspace startup-shell">
              <div className="startup-shell-content" role={startupError ? 'alert' : 'status'} aria-live="polite">
                <span className="startup-shell-brand">Umbrella</span>
                <p>{startupError ? t('Umbrella impiega più tempo del previsto.') : t('Preparazione del browser…')}</p>
                {startupError && <button className="button-primary" onClick={() => setStartupAttempt((attempt) => attempt + 1)}>
                  {t('Riprova')}
                </button>}
              </div>
            </div>
          ) : (
          <div className={`workspace ${panel !== 'home' ? 'workspace-panel' : ''} ${state.settings.pageCornersRounded ? 'rounded-page' : ''}`}>
            {panel === 'home' && activeTab?.isNewTab && renderStartPage()}
            {!performanceMode && panel === 'appearance' && <div className="appearance-layout">
              <div className="appearance-preview">{renderStartPage(true)}</div>
              <AppearancePanel
                state={state}
                language={language}
                onSettings={updateSettings}
                onChooseWallpaper={() => window.umbrella.chooseWallpaper()}
                onResetWallpaper={() => window.umbrella.resetWallpaper()}
                onClose={() => setPanel('home')}
              />
            </div>}
            {!performanceMode && panel !== 'home' && panel !== 'appearance' && <ManagerPanel
              panel={panel}
              state={state}
              onOpen={openUrl}
              onOpenInNewTab={(url) => { void window.umbrella.newTab(url); }}
              onSearchHistory={searchHistory}
              onSettings={updateSettings}
              onClearHistory={() => void window.umbrella.clearHistory()}
              onChooseWallpaper={() => void window.umbrella.chooseWallpaper()}
              onResetWallpaper={() => void window.umbrella.resetWallpaper()}
              onAddExtension={() => window.umbrella.addExtension()}
              onInstallStoreExtension={(input) => window.umbrella.installStoreExtension(input)}
              onSetExtensionEnabled={(id, enabled) => window.umbrella.setExtensionEnabled(id, enabled)}
              onRemoveExtension={(id) => window.umbrella.removeExtension(id)}
              onOpenBrowserImport={() => { setImportFeedback(''); setBrowserImportOpen(true); }}
              onOpenAppearance={() => setPanel('appearance')}
              onOpenExtensions={() => setPanel('extensions')}
            />}
            <div ref={pageHostRef} className={`web-page-host ${showWebPage ? 'visible' : 'hidden'}`} aria-hidden="true" />
            {privacyOpen && state?.sitePrivacy.origin && <SitePrivacyPanel
              language={language}
              state={state.sitePrivacy}
              onClose={() => setPrivacyOpen(false)}
              onPermissionChange={setSitePermission}
              onAdBlockChange={setSiteAdBlockExcluded}
            />}
            {findOpen && showWebPage && <div className="find-bar">
              <Search size={15} /><input autoFocus value={findQuery} onChange={(e) => runFind(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') closeFind(); }} placeholder={t('Trova nella pagina...')} />
              <button className="icon-button" aria-label={t('Chiudi ricerca')} onClick={closeFind}><X size={15} /></button>
            </div>}
            {permissionRequest && showWebPage && <div className="permission-popover" role="dialog" aria-label={t('Autorizzazione del sito')}>
              <div className="permission-popover-head">
                <span className="permission-icon"><Shield size={16} /></span>
                <div>
                  <strong>{permissionRequest.hostname}</strong>
                  <span>{t('richiede il permesso:')} {{
                    media: t('fotocamera e microfono'),
                    geolocation: t('posizione'),
                    notifications: t('notifiche'),
                    'clipboard-read': t('lettura degli appunti'),
                    midiSysex: t('dispositivi MIDI')
                  }[permissionRequest.permission] ?? permissionRequest.permission}</span>
                </div>
              </div>
              <div className="permission-actions">
                <button className="button-quiet" onClick={() => {
                  answerPermission(permissionRequest.id, false);
                }}>{t('Blocca')}</button>
                <button className="button-primary" onClick={() => {
                  answerPermission(permissionRequest.id, true);
                }}>{t('Consenti')}</button>
              </div>
            </div>}
          </div>
          )}
        </section>
      </div>
      {onboardingVisible && state && <Onboarding
        initialTheme={state.settings.theme}
        initialLanguage={language}
        importFeedback={importFeedback}
        onOpenImport={() => { setImportFeedback(''); setBrowserImportOpen(true); }}
        onImportFile={async () => {
          try {
            const result = await window.umbrella.importBookmarks();
            setImportFeedback(result.message);
          } catch {
            setImportFeedback('Importazione del file non riuscita.');
          }
        }}
        onLanguageChange={changeLanguage}
        onThemeChange={previewOnboardingTheme}
        onComplete={completeOnboarding}
      />}
      {browserImportOpen && <BrowserImportDialog
        language={language}
        onClose={() => setBrowserImportOpen(false)}
        onImported={(result) => setImportFeedback(result.message)}
      />}
      {extensionInstallNotice && <div className="store-install-notice" role="status">{extensionInstallNotice}</div>}
    </div>
  );
}
