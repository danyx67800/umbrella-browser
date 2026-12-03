import { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine, ArrowLeft, ArrowRight, Bookmark, Gauge, Globe2, LockKeyhole, MoreVertical,
  PanelLeft, Puzzle, RotateCw, Shield, ShieldCheck, ShieldOff, Square, X, Minus
} from 'lucide-react';
import type { ExtensionInfo, SitePrivacyState, TabInfo, ToolbarPopupKind } from '../../electron/preload';
import type { ToolbarItemVisibility } from '../../electron/storage';
import type { LanguageCode } from '../../electron/languages';
import { translate } from '../i18n';

type Props = {
  language: LanguageCode;
  activePanel: 'home' | 'bookmarks' | 'history' | 'downloads' | 'extensions' | 'settings' | 'appearance';
  activeTab: TabInfo | null;
  extensions: ExtensionInfo[];
  address: string;
  setAddress: (value: string) => void;
  onNewPrivateTab: () => void;
  onNavigate: () => void;
  onBack: () => void;
  onForward: () => void;
  onReload: () => void;
  onStop: () => void;
  onBookmark: () => void;
  isBookmarked: boolean;
  onExtensions: () => void;
  onToggleSidebar: () => void;
  performanceMode: boolean;
  onTogglePerformanceMode: () => void;
  sitePrivacy: SitePrivacyState | null;
  sitePrivacyAvailable: boolean;
  privacyOpen: boolean;
  onTogglePrivacy: () => void;
  toolbarItems?: ToolbarItemVisibility;
  blockedOnPage?: number;
  activeDownloads?: number;
};

function IncognitoIcon({ size = 17 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10h18M5 10l1.2-4h11.6l1.2 4" />
      <path d="M4 13h4a2 2 0 0 1 0 4H7a3 3 0 0 1-3-3v-1Zm12 0h4v1a3 3 0 0 1-3 3h-1a2 2 0 0 1 0-4Zm-7 2h6" />
    </svg>
  );
}

export default function Toolbar(props: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [toolbarMessage, setToolbarMessage] = useState('');
  const { language, activePanel, activeTab, extensions, address, setAddress, onNewPrivateTab, onNavigate, onBack, onForward, onReload, onStop, onBookmark, isBookmarked, onExtensions, onToggleSidebar, performanceMode, onTogglePerformanceMode, sitePrivacy, sitePrivacyAvailable, privacyOpen, onTogglePrivacy, toolbarItems, blockedOnPage = 0, activeDownloads = 0 } = props;
  const t = (text: string) => translate(language, text);
  const isVisible = (key: keyof ToolbarItemVisibility) => toolbarItems?.[key] !== false;

  useEffect(() => {
    const focus = () => { inputRef.current?.focus(); inputRef.current?.select(); };
    window.addEventListener('umbrella:focus-address', focus);
    return () => window.removeEventListener('umbrella:focus-address', focus);
  }, []);

  useEffect(() => {
    if (!toolbarMessage) return;
    const timeout = window.setTimeout(() => setToolbarMessage(''), 4000);
    return () => window.clearTimeout(timeout);
  }, [toolbarMessage]);

  const secure = activeTab?.url.startsWith('https://');
  const adBlockActive = !!sitePrivacy?.adBlockEnabled && !sitePrivacy.adBlockExcluded;
  const adBlockSite = sitePrivacy?.origin ? new URL(sitePrivacy.origin).hostname : '';
  const adBlockTitle = !sitePrivacy?.adBlockEnabled
    ? t('Blocco annunci disattivato nelle impostazioni')
    : !sitePrivacy.origin
      ? activeTab?.incognito ? t('Esclusione disponibile solo nelle schede normali') : t('Disponibile quando apri un sito')
      : sitePrivacy.adBlockExcluded
        ? `Riattiva blocco annunci e tracker su ${adBlockSite}`
        : `Disattiva blocco annunci e tracker su ${adBlockSite}`;
  const openToolbarPopup = async (kind: ToolbarPopupKind, button: HTMLButtonElement) => {
    const bounds = button.getBoundingClientRect();
    setToolbarMessage('');
    try {
      const opened = await window.umbrella.openToolbarPopup(kind, { right: bounds.right, bottom: bounds.bottom });
      if (!opened) setToolbarMessage('Impossibile aprire il menu.');
    } catch (error) {
      console.error(`[Umbrella] Could not open ${kind} popup:`, error);
      setToolbarMessage('Impossibile aprire il menu.');
    }
  };
  return (
    <header className="toolbar">
      <div className="navigation-controls">
        {isVisible('sidebarToggle') && <button className="icon-button sidebar-toggle-top"         aria-label={t('Mostra o nascondi barra laterale')} title={t('Sidebar')} onClick={onToggleSidebar}><PanelLeft size={17} /></button>}
        {isVisible('back') && <button className="icon-button" aria-label={t('Indietro')} onClick={onBack} disabled={!activeTab?.canGoBack}><ArrowLeft size={17} /></button>}
        {isVisible('forward') && <button className="icon-button" aria-label={t('Avanti')} onClick={onForward} disabled={!activeTab?.canGoForward}><ArrowRight size={17} /></button>}
        {isVisible('reload') && <button className="icon-button" aria-label={t(activeTab?.loading ? 'Interrompi' : 'Ricarica')} onClick={activeTab?.loading ? onStop : onReload}>
          {activeTab?.loading ? <X size={16} /> : <RotateCw size={16} />}
        </button>}
      </div>

      <form className="address-form" onSubmit={(event) => { event.preventDefault(); onNavigate(); }}>
        {isVisible('privacy') && <button className={`address-security ${secure ? 'secure' : ''} ${privacyOpen ? 'selected' : ''}`} type="button"         aria-label={t('Privacy e permessi del sito')} title={t('Privacy e permessi del sito')} aria-expanded={privacyOpen} disabled={!sitePrivacyAvailable} onClick={onTogglePrivacy}>
          {secure ? <LockKeyhole size={14} /> : <Shield size={15} />}
        </button>}
        <input
          ref={inputRef}
          className="address-input"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          onFocus={(event) => event.currentTarget.select()}
          placeholder={t('Cerca su DuckDuckGo o inserisci un indirizzo')}
          aria-label={t('Barra degli indirizzi e ricerca')}
          spellCheck={false}
        />
        {isVisible('bookmark') && <button className={`address-bookmark ${isBookmarked ? 'is-bookmarked' : ''}`} type="button" aria-label={t(isBookmarked ? 'Rimuovi dai preferiti' : 'Aggiungi ai preferiti')} onClick={onBookmark}>
          <Bookmark size={16} fill={isBookmarked ? 'currentColor' : 'none'} />
        </button>}
      </form>

      <div className="toolbar-actions">
        {isVisible('incognito') && <button
          className={`icon-button toolbar-incognito-button ${activeTab?.incognito ? 'is-private' : ''}`}
          aria-label={t(activeTab?.incognito ? 'Torna alle schede normali' : 'Passa alle schede incognito')}
          title={t(activeTab?.incognito ? 'Torna alle schede normali' : 'Passa alle schede incognito')}
          onClick={onNewPrivateTab}
        ><IncognitoIcon /></button>}
        {activeTab?.incognito && <div className="incognito-status" role="status" aria-label="Modalità incognito attiva" title="Stai navigando in incognito">
          <IncognitoIcon size={14} />
          <span>Incognito</span>
        </div>}
        {isVisible('downloads') && <button
          className="icon-button toolbar-download-button"
          title={t('Download recenti')}
          aria-haspopup="dialog"
          aria-label={activeDownloads ? `${t('Download recenti')}, ${activeDownloads} ${t('in corso')}` : t('Download recenti')}
          onClick={(event) => void openToolbarPopup('downloads', event.currentTarget)}
        ><ArrowDownToLine size={17} />
          {activeDownloads > 0 && <span className="toolbar-badge">{activeDownloads > 99 ? '99+' : activeDownloads}</span>}
        </button>}
        {isVisible('vpn') && <button
          className="icon-button toolbar-vpn-button"
          aria-label={t('Umbrella VPN')}
          title={t('Umbrella VPN')}
          aria-haspopup="dialog"
          onClick={(event) => void openToolbarPopup('vpn', event.currentTarget)}
        ><Globe2 size={17} /></button>}
        {isVisible('adBlock') && <>
          <button
            className={`icon-button toolbar-adblock-toggle ${adBlockActive ? 'is-active' : ''} ${sitePrivacy?.adBlockExcluded ? 'is-excluded' : ''}`}
            aria-label={t('Protezione annunci e tracker')}
            aria-pressed={adBlockActive}
            title={adBlockTitle}
            aria-haspopup="dialog"
            onClick={(event) => void openToolbarPopup('adblock', event.currentTarget)}
          >
            {sitePrivacy?.adBlockExcluded ? <ShieldOff size={17} /> : <ShieldCheck size={17} />}
            {adBlockActive && blockedOnPage > 0 && <span className="toolbar-badge is-quiet">{blockedOnPage > 99 ? '99+' : blockedOnPage}</span>}
          </button>
        </>}
        {isVisible('extensions') && <>
          <button className={`icon-button toolbar-extensions-button ${activePanel === 'extensions' ? 'is-selected' : ''}`} aria-label={t('Estensioni')} title={t('Estensioni')} aria-pressed={activePanel === 'extensions'} onClick={onExtensions}><Puzzle size={17} /></button>
          <div className="toolbar-extensions" aria-label="Estensioni installate">
            {extensions.filter((extension) => extension.enabled).map((extension) => (
            <button key={extension.id} className="toolbar-extension" title={extension.name} aria-label={`Apri estensione ${extension.name}`} onClick={(event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              void window.umbrella.openExtensionPopup(extension.id, { right: bounds.right, bottom: bounds.bottom })
                .then((result) => setToolbarMessage(result.ok ? '' : result.message ?? 'Impossibile aprire l’estensione.'))
                .catch((error: unknown) => {
                  console.error('[Umbrella] Could not open extension popup:', error);
                  setToolbarMessage(error instanceof Error ? error.message : 'Impossibile aprire l’estensione.');
                });
            }}>
              {extension.iconDataUrl
                ? <img src={extension.iconDataUrl} alt="" />
                : <span>{extension.name.slice(0, 1).toUpperCase()}</span>}
            </button>
            ))}
          </div>
        </>}
        <button className="icon-button toolbar-more-button" aria-label={t('Altre opzioni')} title={t('Altre opzioni')} aria-haspopup="dialog" onClick={(event) => void openToolbarPopup('menu', event.currentTarget)}><MoreVertical size={18} /></button>
      </div>
      {toolbarMessage && <div className="toolbar-extension-message" role="status">{toolbarMessage}</div>}
      {(isVisible('performanceMode') || performanceMode) && <button
        className={`icon-button performance-mode-toggle ${performanceMode ? 'active' : ''}`}
        aria-label={t(performanceMode ? 'Disattiva modalità performance' : 'Attiva modalità performance')}
        aria-pressed={performanceMode}
        title={t(performanceMode ? 'Disattiva modalità performance' : 'Attiva modalità performance')}
        onClick={onTogglePerformanceMode}
      >
        <Gauge size={17} />
      </button>}
      <div className="window-controls">
        <button className="window-control" aria-label="Minimizza" onClick={() => window.umbrella.windowAction('minimize')}><Minus size={14} /></button>
        <button className="window-control" aria-label="Massimizza" onClick={() => window.umbrella.windowAction('maximize')}><Square size={12} /></button>
        <button className="window-control close" aria-label="Chiudi" onClick={() => window.umbrella.windowAction('close')}><X size={15} /></button>
      </div>
    </header>
  );
}
