import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight, Bookmark, Download, ExternalLink, EyeOff, FolderOpen, History, Plus, Power,
  Printer, Puzzle, RefreshCw, RotateCcw, Search, Settings, ShieldCheck, ShieldOff, X
} from 'lucide-react';
import type { BrowserState, DownloadInfo, ToolbarMenuAction, ToolbarPopupKind } from '../../electron/preload';
import VpnPanel from './VpnPanel';
import { downloadFileMeta } from './download-file';
import type { LanguageCode } from '../../electron/languages';
import { DEFAULT_ACCENT_COLOR } from '../../electron/customization-settings';
import { translate } from '../i18n';

type Props = { kind: ToolbarPopupKind };

const numberFormat = new Intl.NumberFormat('it-IT');

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const amount = new Intl.NumberFormat('it-IT', { maximumFractionDigits: index ? 1 : 0 })
    .format(bytes / Math.pow(1024, index));
  return `${amount} ${units[index]}`;
}

function formatRemainingTime(seconds: number) {
  if (seconds >= 3600) {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    return minutes ? `${hours} ore e ${minutes} min` : `${hours} ore`;
  }
  if (seconds >= 60) return `${Math.ceil(seconds / 60)} min`;
  return `${Math.max(1, seconds)} sec`;
}

function downloadStatus(download: DownloadInfo) {
  const size = formatBytes(download.receivedBytes);
  if (download.state === 'completed') return `${size} · Fine`;
  if (download.state === 'cancelled') return 'Operazione annullata';
  if (download.state === 'interrupted') return download.receivedBytes ? `${size} · Interrotto` : 'Download interrotto';
  if (download.paused) return `${size} · In pausa`;
  const total = download.totalBytes > 0
    ? `${size} di ${formatBytes(download.totalBytes)}`
    : `${size} scaricati`;
  const remaining = download.remainingSeconds === null
    ? 'calcolo del tempo rimanente…'
    : `${formatRemainingTime(download.remainingSeconds)} rimanenti`;
  return `${total} · ${remaining}`;
}

export default function ToolbarPopup({ kind }: Props) {
  const [state, setState] = useState<BrowserState | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const rootRef = useRef<HTMLElement | null>(null);
  const firstMenuActionRef = useRef<HTMLButtonElement | null>(null);
  const language: LanguageCode = state?.settings.language ?? 'it';
  const t = (text: string) => translate(language, text);

  // Ask the main process for a window as tall as this panel's content, so an
  // almost empty popup stays short instead of occupying a fixed tall box.
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    let frame = 0;
    const report = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        const current = rootRef.current;
        if (!current) return;
        const height = kind === 'menu'
          ? current.scrollHeight + current.offsetHeight - current.clientHeight
          : current.getBoundingClientRect().height;
        const roundedHeight = Math.ceil(height);
        if (roundedHeight > 0) void window.umbrella.resizeToolbarPopup(roundedHeight);
      });
    };
    const observer = new ResizeObserver(report);
    observer.observe(node);
    report();
    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [kind]);

  useEffect(() => {
    let active = true;
    let receivedState = false;
    const unsubscribe = window.umbrella.onState((nextState) => {
      receivedState = true;
      setState(nextState);
    });
    void window.umbrella.getState().then((nextState) => {
      if (active && !receivedState) setState(nextState);
    }).catch((error: unknown) => {
      console.error('[Umbrella] Could not load toolbar popup state:', error);
      if (active) setMessage('Impossibile caricare le informazioni.');
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') void window.umbrella.closeToolbarPopup();
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, []);

  useEffect(() => {
    if (kind === 'menu') firstMenuActionRef.current?.focus();
  }, [kind]);

  useEffect(() => {
    document.documentElement.dataset.theme = state?.settings.theme ?? 'dark';
    document.documentElement.style.setProperty('--accent', state?.settings.accent ?? DEFAULT_ACCENT_COLOR);
    document.documentElement.style.setProperty('--accent-soft', 'color-mix(in srgb, var(--accent) 15%, transparent)');
    document.documentElement.style.setProperty('--accent-border', 'color-mix(in srgb, var(--accent) 38%, transparent)');
  }, [state?.settings.theme, state?.settings.accent]);

  const close = () => {
    void window.umbrella.closeToolbarPopup().catch((error: unknown) => {
      console.error('[Umbrella] Could not close toolbar popup:', error);
      setMessage('Impossibile chiudere il menu.');
    });
  };

  const sitePrivacy = state?.sitePrivacy;
  const activeTab = state?.tabs.find((tab) => tab.id === state.activeTabId);
  const downloads = [...(state?.downloads ?? [])].reverse().slice(0, 5);
  const protectionEnabled = !!state?.settings.adBlockEnabled;
  const siteExcluded = !!sitePrivacy?.adBlockExcluded;
  const siteLabel = sitePrivacy?.origin
    ? new URL(sitePrivacy.origin).hostname
    : activeTab?.incognito ? 'Scheda privata' : 'Nessun sito aperto';

  const toggleGlobalProtection = async () => {
    if (busy || !state) return;
    setBusy(true);
    setMessage('');
    try {
      await window.umbrella.updateSettings({ adBlockEnabled: !protectionEnabled });
      setState(await window.umbrella.getState());
    } catch (error) {
      console.error('[Umbrella] Could not toggle the ad blocker:', error);
      setMessage('Impossibile modificare il blocco annunci.');
    } finally {
      setBusy(false);
    }
  };

  const toggleSiteProtection = async () => {
    if (!sitePrivacy?.origin || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const saved = await window.umbrella.setSiteAdBlockExcluded(sitePrivacy.origin, !siteExcluded);
      if (!saved) setMessage('Impossibile modificare la protezione per questo sito.');
      else setState(await window.umbrella.getState());
    } catch (error) {
      console.error('[Umbrella] Could not toggle site ad blocking:', error);
      setMessage('Impossibile modificare la protezione per questo sito.');
    } finally {
      setBusy(false);
    }
  };

  const reloadPage = () => {
    void window.umbrella.reload();
    close();
  };
  const runMenuAction = async (action: ToolbarMenuAction) => {
    try {
      const completed = await window.umbrella.toolbarMenuAction(action);
      if (!completed) {
        setMessage(action === 'restore-tab'
          ? 'Non ci sono schede chiuse da ripristinare.'
          : action === 'print'
            ? 'Nessuna pagina disponibile da stampare.'
            : 'Impossibile completare questa azione.');
      }
    } catch (error) {
      console.error('[Umbrella] Could not run toolbar menu action:', error);
      setMessage('Impossibile completare questa azione.');
    }
  };

  return (
    <main ref={rootRef} className={`toolbar-popup-root ${kind === 'menu' ? 'is-menu' : kind === 'adblock' ? 'is-adblock' : kind === 'vpn' ? 'is-vpn' : 'is-downloads'}`}>
      {kind !== 'menu' && <header className="toolbar-popup-header">
        <strong>{t(kind === 'downloads' ? 'Cronologia dei download recenti' : kind === 'vpn' ? 'Umbrella VPN' : 'Protezione del sito')}</strong>
        <button className="icon-button popup-close" aria-label="Chiudi menu" onClick={close}><X size={15} /></button>
      </header>}

      {kind === 'menu' ? <nav className="toolbar-popup-menu" aria-label={t('Altre opzioni')}>
        <button ref={firstMenuActionRef} onClick={() => void runMenuAction('new-tab')}><Plus size={15} /><span>{t('Nuova scheda')}</span><kbd>Ctrl+T</kbd></button>
        <button onClick={() => void runMenuAction('new-private-tab')}><EyeOff size={15} /><span>{t('Nuova scheda in incognito')}</span><kbd>Ctrl+Maiusc+N</kbd></button>
        <div className="toolbar-popup-menu-separator" />
        <button onClick={() => void runMenuAction('history')}><History size={15} /><span>{t('Cronologia')}</span><kbd>Ctrl+H</kbd></button>
        <button onClick={() => void runMenuAction('downloads')}><Download size={15} /><span>{t('Download')}</span><kbd>Ctrl+J</kbd></button>
        <button onClick={() => void runMenuAction('bookmarks')}><Bookmark size={15} /><span>{t('Preferiti')}</span></button>
        <button onClick={() => void runMenuAction('extensions')}><Puzzle size={15} /><span>{t('Estensioni')}</span></button>
        <button onClick={() => void runMenuAction('restore-tab')}><RotateCcw size={15} /><span>{t('Ripristina scheda chiusa')}</span><kbd>Ctrl+Maiusc+T</kbd></button>
        <div className="toolbar-popup-menu-separator" />
        <button onClick={() => void runMenuAction('find')}><Search size={15} /><span>{t('Cerca nella pagina')}</span><kbd>Ctrl+F</kbd></button>
        <button onClick={() => void runMenuAction('print')}><Printer size={15} /><span>{t('Stampa...')}</span><kbd>Ctrl+P</kbd></button>
        <div className="toolbar-popup-menu-separator" />
        <button onClick={() => void runMenuAction('appearance')}><Settings size={15} /><span>{t('Personalizza Umbrella')}</span></button>
        <button onClick={() => void runMenuAction('settings')}><Settings size={15} /><span>{t('Impostazioni')}</span></button>
      </nav> : kind === 'vpn' ? <VpnPanel language={language} /> : kind === 'downloads' ? <>
        {downloads.length
          ? <div className="download-popover-list">{downloads.map((download) => {
            const meta = downloadFileMeta(download.filename);
            const Icon = meta.icon;
            const progress = download.totalBytes > 0
              ? Math.min(100, Math.round((download.receivedBytes / download.totalBytes) * 100))
              : 0;
            const complete = download.state === 'completed';
            return <div className="download-popover-item" key={download.id}>
              <span className={`download-file-icon tone-${meta.tone}`} title={meta.label}><Icon size={16} /></span>
              <div className="download-popover-info">
                <strong title={download.filename}>{download.filename}</strong>
                <small className={download.state === 'cancelled' || download.state === 'interrupted' ? 'is-error' : ''}>
                  {downloadStatus(download)}
                </small>
                {download.state === 'progressing' && <div className="download-progress-track" aria-label={`${progress}% scaricato`}>
                  <span style={{ width: `${progress}%` }} />
                </div>}
              </div>
              {complete && <button
                className="icon-button download-popover-action"
                title="Mostra nella cartella"
                aria-label={`Mostra ${download.filename} nella cartella`}
                onClick={() => void window.umbrella.downloadAction(download.id, 'show')}
              ><FolderOpen size={14} /></button>}
            </div>;
          })}</div>
          : <div className="download-popover-empty-state">
            <span><ArrowUpRight size={17} /></span>
            <strong>{t('Nessun download recente')}</strong>
            <p>{t('I file che scarichi compariranno qui con dimensione e stato.')}</p>
          </div>}
        <button className="download-history-link" onClick={() => {
          void window.umbrella.openDownloadsHistory().then((opened) => {
            if (!opened) setMessage('Impossibile aprire la cronologia dei download.');
          }).catch((error: unknown) => {
            console.error('[Umbrella] Could not open download history:', error);
            setMessage('Impossibile aprire la cronologia dei download.');
          });
        }}>{t('Cronologia dei download completa')} <ExternalLink size={14} /></button>
      </> : <>
        <div className="adblock-site">{siteLabel}</div>
        <button
          className={`adblock-power ${protectionEnabled ? 'is-on' : 'is-off'} ${siteExcluded ? 'is-paused' : ''}`}
          aria-pressed={protectionEnabled}
          title={t(protectionEnabled ? 'Disattiva il blocco annunci per tutto il browser' : 'Attiva il blocco annunci')}
          disabled={busy}
          onClick={() => void toggleGlobalProtection()}
        >
          <Power size={28} />
        </button>
        <p className="adblock-power-label">
          {!protectionEnabled
            ? t('Protezione disattivata')
            : siteExcluded ? t('In pausa su questo sito') : t('Protezione attiva')}
        </p>

        {protectionEnabled && !state?.adBlockReady
          ? <p className="adblock-popover-note">{state?.adBlockError ? t('I filtri non sono stati caricati. Controlla la connessione e riprova.') : t('Caricamento dei filtri in corso…')}</p>
          : <div className="adblock-stats">
            <div className="adblock-stat">
              <span>{t('Bloccati su questa pagina')}</span>
              <strong>{numberFormat.format(sitePrivacy?.blockedRequestCount ?? 0)} <small>{sitePrivacy?.blockedPagePercent ?? 0}%</small></strong>
            </div>
            <div className="adblock-stat">
              <span>{t('Domini connessi')}</span>
              <strong>{numberFormat.format(sitePrivacy?.connectedDomainCount ?? 0)} <small>di {numberFormat.format(sitePrivacy?.knownDomainCount ?? 0)}</small></strong>
            </div>
            <div className="adblock-stat">
              <span>{t('Bloccati dall’installazione')}</span>
              <strong>{numberFormat.format(sitePrivacy?.blockedTotal ?? 0)} <small>{sitePrivacy?.blockedTotalPercent ?? 0}%</small></strong>
            </div>
          </div>}

        {protectionEnabled && sitePrivacy?.origin
          ? <button
            className={`adblock-site-action ${siteExcluded ? 'is-excluded' : ''}`}
            disabled={busy}
            onClick={() => void toggleSiteProtection()}
          >{siteExcluded
            ? <><ShieldCheck size={14} /> {t('Riattiva su questo sito')}</>
            : <><ShieldOff size={14} /> {t('Disattiva su questo sito')}</>}</button>
          : !sitePrivacy?.origin && <p className="adblock-popover-note">
            {activeTab?.incognito
              ? t('Le eccezioni per sito non sono disponibili nelle schede private.')
              : t('Apri un sito per vedere e modificare la protezione.')}
          </p>}

        <button className="adblock-reload" onClick={reloadPage}><RefreshCw size={13} /> {t('Ricarica la pagina')}</button>
      </>}

      {message && <p className="toolbar-popup-message" role="status">{message}</p>}
    </main>
  );
}
