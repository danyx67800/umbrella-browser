import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Bookmark, Check, Clock3, FileUp, FolderOpen, Globe2,
  LoaderCircle, RefreshCw, ShieldCheck, X
} from 'lucide-react';
import type { BrowserImportResult, ImportBrowserInfo } from '../../electron/preload';
import type { LanguageCode } from '../../electron/languages';
import { translate } from '../i18n';

type Props = { language: LanguageCode; onClose: () => void; onImported?: (result: BrowserImportResult) => void };

const browserBrand = (name: string) => {
  const lower = name.toLowerCase();
  if (lower.includes('chrome') || lower.includes('chromium')) return 'chrome';
  if (lower.includes('edge')) return 'edge';
  if (lower.includes('internet explorer') || lower.includes('legacy')) return 'ie';
  if (lower.includes('firefox')) return 'firefox';
  if (lower.includes('brave')) return 'brave';
  if (lower.includes('opera')) return 'opera';
  if (lower.includes('vivaldi')) return 'vivaldi';
  if (lower.includes('yandex')) return 'yandex';
  if (lower.includes('waterfox')) return 'waterfox';
  if (lower.includes('librewolf')) return 'librewolf';
  return 'generic';
};

function BrowserBrandLogo({ name }: { name: string }) {
  const brand = browserBrand(name);
  return (
    <span className={`browser-brand ${brand}`} aria-hidden="true">
      {brand === 'chrome' ? <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="14" fill="#fbbc04" />
        <path d="M16 16 8.7 28A14 14 0 0 1 3.9 6.1L11 6l5 8.7Z" fill="#34a853" />
        <path d="M3.9 6.1A14 14 0 0 1 28.1 7L24.5 14H14.4l-3.5-8Z" fill="#ea4335" />
        <circle cx="16" cy="16" r="6.3" fill="#4285f4" stroke="#f8faff" strokeWidth="1.5" />
      </svg> : brand === 'ie' ? <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="13" fill="#087bd1" />
        <path d="M25.2 14.1H10.6c.6-3 2.4-4.8 5-4.8 2.2 0 3.8 1.2 4.4 3.3h4.2C23.3 8.5 19.9 6 15.4 6 9.6 6 5.7 10.1 5.7 16.3c0 6 3.8 9.7 9.8 9.7 4.7 0 8.2-2.6 9-6.8h-4.2c-.5 2-2.1 3.1-4.6 3.1-2.9 0-4.8-1.8-5.1-4.8h14.6v-1.2c0-.8 0-1.5-.1-2.2Z" fill="#fff" />
        <path d="M6.5 18.1c2.7-5.1 9.5-7.5 17.4-5.6l1-2.1c-6.8-4.1-16.2-2.4-19.8 4.3-.6 1.1-.9 2.3-1 3.4h2.4Z" fill="#19b9ee" />
      </svg> : brand === 'edge' ? <svg viewBox="0 0 32 32">
        <defs><linearGradient id="edge-logo-gradient" x1="5" y1="27" x2="27" y2="7" gradientUnits="userSpaceOnUse"><stop stopColor="#0c8b83" /><stop offset=".52" stopColor="#16b8c2" /><stop offset="1" stopColor="#1675d1" /></linearGradient></defs>
        <path d="M27.8 20.2c-.7 5.2-5.3 8.4-11.4 8.4-7.5 0-13-5.2-13-12.1C3.4 9.6 8.9 3.4 16.4 3.4c6.1 0 10.7 3.9 11.6 9.7-2.1-2.1-4.9-3.1-8-3.1-5.5 0-9.5 3.2-10.4 7.7 2-2.3 4.9-3.4 8.1-3.4 4.8 0 8.2 2.2 10.1 5.9Z" fill="url(#edge-logo-gradient)" />
        <path d="M8.8 18.1c.9-4.5 4.9-7.7 10.4-7.7 3.1 0 5.9 1 8 3.1.2 1 .3 2 .3 3.1v1.1c-1.6-1.4-3.8-2.1-6.5-2.1-3.2 0-6.1 1.1-8.1 3.4-1.5 1.7-2.3 4-2.1 6.2-2.5-1.7-3.8-4.2-3.8-7.1Z" fill="#13a9ad" />
      </svg> : brand === 'firefox' ? <svg viewBox="0 0 32 32">
        <path d="M25.8 7.4c.5 2.7-.7 4.4-2.1 5.5 2.6.1 4.3 2.1 4.3 5.1 0 6-5.1 10.1-11.8 10.1-6.2 0-10.7-3.9-10.7-9.8 0-3.3 1.4-6.2 4.2-8.4l.2 3.6c1.6-3.8 4.7-6.6 9.3-7.5-.3 2.3 1.4 3.2 2.4 4.2 1.4-1.2 2.1-2 2.1-2.8Z" fill="#ff7139" />
        <path d="M9.6 21.8c1.6 2.4 4.1 3.7 7.4 3.7 4.7 0 8-2.5 8-6.4 0-2.6-1.7-4.2-4.2-4.2-1.5 0-2.7.6-3.5 1.8.2-2-1-3.6-2.8-4.2-3.3 1.5-5.3 4.4-4.9 9.3Z" fill="#ffb238" />
        <path d="M17 25.5c4.7 0 8-2.5 8-6.4 0-2.6-1.7-4.2-4.2-4.2-1.5 0-2.7.6-3.5 1.8-.3-2.3-1.8-3.7-4-3.7-2.4 0-4.2 1.8-4.2 4.6 0 4.8 3 7.9 7.9 7.9Z" fill="#7b35c8" opacity=".8" />
      </svg> : brand === 'brave' ? <svg viewBox="0 0 32 32">
        <path d="m8 4 8-2 8 2 5 7-2.4 11.5L16 30 5.4 22.5 3 11l5-7Z" fill="#fb542b" />
        <path d="m10 8 6-1.4L22 8l3.2 4.2-1.7 8.4-7.5 5.5-7.5-5.5-1.7-8.4L10 8Z" fill="#fff3e8" />
        <path d="M12 12h8v6.2c0 1.9-1.6 3.1-4 3.8-2.4-.7-4-1.9-4-3.8V12Z" fill="#fb542b" />
        <path d="M14 14h4v3h-4z" fill="#fff3e8" />
      </svg> : brand === 'opera' ? <svg viewBox="0 0 32 32">
        <path d="M16 2.5c-8 0-13.5 5.6-13.5 13.5S8 29.5 16 29.5 29.5 24 29.5 16 24 2.5 16 2.5Zm0 5.2c4.7 0 7.5 3.2 7.5 8.3s-2.8 8.3-7.5 8.3-7.5-3.2-7.5-8.3 2.8-8.3 7.5-8.3Z" fill="#ff1b2d" fillRule="evenodd" />
      </svg> : brand === 'vivaldi' ? <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="14" fill="#ef3939" />
        <path d="m8.1 9 5.9 13.7L16 27l2-4.3L24 9h-4l-4 9.2L12 9H8.1Z" fill="#fff" />
      </svg> : brand === 'yandex' ? <svg viewBox="0 0 32 32">
        <text x="16" y="25" textAnchor="middle" fill="#fc3f1d" fontSize="27" fontWeight="700" fontFamily="Arial,sans-serif">Y</text>
      </svg> : brand === 'waterfox' ? <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="13.5" fill="#156f8a" />
        <path d="M7 22.5 14 9l3.3 6.1L21 9l4 13.5h-3.5l-1.8-6.2-3.3 5.6-3.1-5.6-2.5 6.2H7Z" fill="#e9fbff" />
      </svg> : brand === 'librewolf' ? <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="13.5" fill="#1c526f" />
        <path d="m8 7 6 3 4-2 6 1-3 5 3 4-5 1-3 6-3-6-5-1 3-4-3-7Z" fill="#d8f3e7" />
        <circle cx="19.5" cy="13.8" r="1" fill="#18354b" />
      </svg> : <svg viewBox="0 0 32 32">
        <circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M4.5 16h23M16 4c3.2 3.3 4.8 7.3 4.8 12S19.2 24.7 16 28c-3.2-3.3-4.8-7.3-4.8-12S12.8 7.3 16 4Z" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>}
    </span>
  );
}

export default function BrowserImportDialog({ language, onClose, onImported }: Props) {
  const t = (text: string) => translate(language, text);
  const [browsers, setBrowsers] = useState<ImportBrowserInfo[]>([]);
  const [selectedBrowserId, setSelectedBrowserId] = useState('');
  const [selectedProfileId, setSelectedProfileId] = useState('');
  const [includeBookmarks, setIncludeBookmarks] = useState(true);
  const [includeHistory, setIncludeHistory] = useState(true);
  const [busy, setBusy] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<BrowserImportResult | null>(null);
  const [fileFeedback, setFileFeedback] = useState('');

  const selectedBrowser = useMemo(
    () => browsers.find((browser) => browser.id === selectedBrowserId) ?? null,
    [browsers, selectedBrowserId]
  );
  const selectedProfile = useMemo(
    () => selectedBrowser?.profiles.find((profile) => profile.id === selectedProfileId) ?? selectedBrowser?.profiles[0] ?? null,
    [selectedBrowser, selectedProfileId]
  );

  const scan = async (quiet = false) => {
    if (quiet) setScanning(true); else setBusy(true);
    setResult(null);
    setFileFeedback('');
    try {
      const found = await window.umbrella.scanImportSources();
      setBrowsers(found);
      setSelectedBrowserId((current) => found.some((browser) => browser.id === current) ? current : '');
      setSelectedProfileId('');
    } catch (error) {
      console.error('[Umbrella] Browser discovery failed:', error);
      setFileFeedback(t('Non è stato possibile analizzare i profili browser di questo PC.'));
    } finally {
      setBusy(false);
      setScanning(false);
    }
  };

  useEffect(() => { void scan(); }, []);

  const chooseBrowser = (browser: ImportBrowserInfo) => {
    setSelectedBrowserId(browser.id);
    const profile = browser.profiles[0];
    setSelectedProfileId(profile?.id ?? '');
    setIncludeBookmarks(!!profile?.bookmarksAvailable);
    setIncludeHistory(!!profile?.historyAvailable);
    setResult(null);
  };

  const importSelected = async () => {
    if (!selectedBrowser || !selectedProfile || (!includeBookmarks && !includeHistory)) return;
    setBusy(true);
    setResult(null);
    try {
      const response = await window.umbrella.importBrowserProfile(
        selectedBrowser.id,
        selectedProfile.id,
        { bookmarks: includeBookmarks, history: includeHistory }
      );
      setResult(response);
      onImported?.(response);
    } catch (error) {
      console.error('[Umbrella] Browser data import failed:', error);
      setResult({
        ok: false, bookmarksImported: 0, historyImported: 0,
        message: t('Importazione non riuscita. Riprova oppure esporta i preferiti dal vecchio browser.'),
        warnings: []
      });
    } finally {
      setBusy(false);
    }
  };

  const chooseCustomFolder = async () => {
    setBusy(true);
    setFileFeedback('');
    try {
      const customBrowser = await window.umbrella.chooseCustomImportSource();
      if (!customBrowser) return;
      setBrowsers((current) => [...current.filter((browser) => browser.id !== customBrowser.id), customBrowser]);
      chooseBrowser(customBrowser);
    } catch (error) {
      console.error('[Umbrella] Custom browser profile selection failed:', error);
      setFileFeedback(error instanceof Error ? error.message : t('La cartella selezionata non contiene un profilo supportato.'));
    } finally {
      setBusy(false);
    }
  };

  const importFile = async () => {
    setBusy(true);
    setFileFeedback('');
    try {
      const response = await window.umbrella.importBookmarks();
      setFileFeedback(response.message);
      onImported?.({ ok: response.ok, bookmarksImported: response.count, historyImported: 0, message: response.message, warnings: [] });
    } catch (error) {
      console.error('[Umbrella] Manual bookmark import failed:', error);
      setFileFeedback(t('Impossibile importare il file selezionato.'));
    } finally {
      setBusy(false);
    }
  };

  const back = () => {
    if (result) { setResult(null); return; }
    setSelectedBrowserId('');
    setSelectedProfileId('');
  };

  return (
    <div className="browser-import-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <section className="browser-import-dialog" role="dialog" aria-modal="true" aria-labelledby="browser-import-title">
        <header className="browser-import-header">
          <div className="browser-import-brand">
            <span className="browser-import-brand-mark"><img src="./assets/umbrella.png" alt="" /></span>
            <span><strong>UMBRELLA</strong><small>TRASFERIMENTO DATI</small></span>
          </div>
          <button className="icon-button" onClick={onClose} disabled={busy} aria-label={t('Chiudi importazione')}><X size={17} /></button>
        </header>

        <div className="browser-import-heading">
          <span className="browser-import-eyebrow">{t('IMPORTA I TUOI DATI')}</span>
          <h2 id="browser-import-title">{t(result ? (result.ok ? 'Trasferimento completato' : 'Importazione non completata') : selectedBrowser ? 'Scegli cosa trasferire' : 'Da quale browser arrivi?')}</h2>
          <p>{t(result
            ? 'I dati importati sono stati aggiunti al tuo profilo Umbrella. Quelli già presenti non vengono duplicati.'
            : selectedBrowser
              ? `Hai selezionato ${selectedBrowser.name}. Puoi importare da uno dei suoi profili presenti sul PC.`
              : 'Abbiamo cercato i profili browser disponibili su questo PC. Scegli quello da cui vuoi importare.')}</p>
        </div>

        {!result && !selectedBrowser && <div className="browser-import-list-area">
          <div className="browser-import-list-label">
            <span>{busy ? t('RICERCA DEI BROWSER…') : `${browsers.length} ${t('BROWSER TROVATI')}`}</span>
            <button className="browser-import-refresh" onClick={() => void scan(true)} disabled={busy || scanning}>
              {scanning ? <LoaderCircle size={13} className="spin" /> : <RefreshCw size={13} />} {t('Aggiorna')}
            </button>
          </div>
          {busy ? <div className="browser-import-loading"><LoaderCircle size={20} className="spin" /><span>{t('Controllo dei profili installati…')}</span></div>
            : browsers.length ? <div className="browser-import-grid">
              {browsers.map((browser) => {
                const bookmarkProfiles = browser.profiles.filter((profile) => profile.bookmarksAvailable).length;
                const historyProfiles = browser.profiles.filter((profile) => profile.historyAvailable).length;
                return <button key={browser.id} className="browser-import-option" onClick={() => chooseBrowser(browser)}>
                  <BrowserBrandLogo name={browser.name} />
                  <span className="browser-import-option-copy">
                    <strong>{browser.name}</strong>
                    <small>{browser.profiles.length} {browser.profiles.length === 1 ? 'profilo' : 'profili'} · {browser.engine}</small>
                    <small className="browser-import-support">{bookmarkProfiles > 0 ? 'Preferiti' : ''}{bookmarkProfiles && historyProfiles ? ' · ' : ''}{historyProfiles > 0 ? 'Cronologia' : ''}</small>
                  </span>
                  <ArrowRight size={15} />
                </button>;
              })}
            </div> : <div className="browser-import-empty">
              <span><Globe2 size={23} /></span>
              <strong>{t('Non abbiamo trovato profili browser importabili')}</strong>
              <p>{t('Puoi comunque importare un file HTML dei preferiti esportato dal tuo vecchio browser.')}</p>
            </div>}
          <div className="browser-import-manual">
            <div><strong>{t('Il tuo browser non compare?')}</strong><small>{t('Seleziona la cartella del profilo Chromium/Firefox oppure importa i preferiti da un file HTML/JSON.')}</small></div>
            <div className="browser-import-manual-actions">
              <button className="button-quiet" onClick={() => void chooseCustomFolder()} disabled={busy}><FolderOpen size={14} /> {t('Cerca cartella')}</button>
              <button className="button-quiet" onClick={() => void importFile()} disabled={busy}><FileUp size={14} /> {t('Importa file')}</button>
            </div>
          </div>
          {fileFeedback && <p className="browser-import-feedback" role="status">{fileFeedback}</p>}
        </div>}

        {!result && selectedBrowser && selectedProfile && <div className="browser-import-details">
          <button className="browser-import-back" onClick={back}><ArrowLeft size={14} /> {t('Cambia browser')}</button>
          <div className="browser-import-selected">
            <BrowserBrandLogo name={selectedBrowser.name} />
            <div><strong>{selectedBrowser.name}</strong><small>{selectedBrowser.engine} · {selectedBrowser.profiles.length} profili rilevati</small></div>
          </div>
          <label className="browser-import-label" htmlFor="browser-import-profile">{t('Profilo da importare')}</label>
          <select id="browser-import-profile" value={selectedProfile.id} onChange={(event) => {
            const profile = selectedBrowser.profiles.find((item) => item.id === event.target.value);
            setSelectedProfileId(event.target.value);
            setIncludeBookmarks(!!profile?.bookmarksAvailable);
            setIncludeHistory(!!profile?.historyAvailable);
          }}>
            {selectedBrowser.profiles.map((profile) => (
              <option key={profile.id} value={profile.id}>{profile.label}</option>
            ))}
          </select>
          <div className="browser-import-data-label">{t('SCEGLI I DATI DA TRASFERIRE')}</div>
          <label className={`browser-import-data-option ${!selectedProfile.bookmarksAvailable ? 'disabled' : ''}`}>
            <span className="browser-import-data-icon"><Bookmark size={16} /></span>
            <span><strong>{t('Preferiti')}</strong><small>{t('Segnalibri e cartelle salvate')}</small></span>
            <input type="checkbox" checked={includeBookmarks} disabled={!selectedProfile.bookmarksAvailable || busy} onChange={(event) => setIncludeBookmarks(event.target.checked)} />
            <i />
          </label>
          <label className={`browser-import-data-option ${!selectedProfile.historyAvailable ? 'disabled' : ''}`}>
            <span className="browser-import-data-icon"><Clock3 size={16} /></span>
            <span><strong>{t('Cronologia')}</strong><small>{t('Siti visitati e date delle visite')}</small></span>
            <input type="checkbox" checked={includeHistory} disabled={!selectedProfile.historyAvailable || busy} onChange={(event) => setIncludeHistory(event.target.checked)} />
            <i />
          </label>
          <div className="browser-import-private-note">
            <ShieldCheck size={15} />
            <span>{t('La lettura viene eseguita localmente. Password, cookie e sessioni non vengono copiati: possono contenere credenziali protette dal sistema operativo.')}</span>
          </div>
          {fileFeedback && <p className="browser-import-feedback" role="status">{fileFeedback}</p>}
        </div>}

        {result && <div className="browser-import-result">
          <div className={`browser-import-result-icon ${result.ok ? 'success' : 'warning'}`}>
            {result.ok ? <Check size={22} /> : <X size={22} />}
          </div>
          <strong>{result.message}</strong>
          <div className="browser-import-stats">
            <span><Bookmark size={15} /><b>{result.bookmarksImported}</b><small>{t('Preferiti')}</small></span>
            <span><Clock3 size={15} /><b>{result.historyImported}</b><small>{t('Cronologia')}</small></span>
          </div>
          {result.warnings.length > 0 && <div className="browser-import-warnings">{result.warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>}
        </div>}

        <footer className="browser-import-footer">
          {result
            ? <button className="button-primary" onClick={onClose}>{t('Fatto')} <Check size={15} /></button>
            : selectedBrowser
              ? <>
                <button className="button-quiet" disabled={busy} onClick={back}>{t('Indietro')}</button>
                <button className="button-primary" disabled={busy || (!includeBookmarks && !includeHistory)} onClick={() => void importSelected()}>
                  {busy ? <><LoaderCircle size={15} className="spin" /> {t('Importazione…')}</> : <>{t('Importa selezionati')} <ArrowRight size={15} /></>}
                </button>
              </>
              : <button className="button-primary" onClick={onClose}>{t('Continua')} <ArrowRight size={15} /></button>}
        </footer>
      </section>
    </div>
  );
}
