import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowUpRight, Bookmark, Clock3, Download, ExternalLink, FolderOpen, Globe2, Gauge, Import,
  Info, Palette, RefreshCw, Search, Settings, ShieldCheck, Trash2, Wifi
} from 'lucide-react';
import '../styles/tokens.css';
import '../styles/global.css';
import '../styles/panel.css';
import VpnPanel from '../components/VpnPanel.tsx';
import { translate } from '../i18n.ts';
import {
  activeTab, adBlockStats, getAdBlockSettings, installLegacyBridge,
  setAdBlockSettings, shell, type AdBlockSettings, type BridgeState, type ImportBrowserInfo
} from '../bridge.ts';
import type { UpdateState } from '../../runtime/releases.ts';

type Section = 'bookmarks' | 'history' | 'downloads' | 'privacy' | 'vpn' | 'import' | 'settings' | 'about';

const SECTIONS: { id: Section; label: string; icon: typeof Bookmark }[] = [
  { id: 'bookmarks', label: 'Preferiti', icon: Bookmark },
  { id: 'history', label: 'Cronologia', icon: Clock3 },
  { id: 'downloads', label: 'Download', icon: Download },
  { id: 'privacy', label: 'Privacy', icon: ShieldCheck },
  { id: 'vpn', label: 'VPN', icon: Wifi },
  { id: 'import', label: 'Importa dati', icon: Import },
  { id: 'settings', label: 'Impostazioni', icon: Settings },
  { id: 'about', label: 'Informazioni', icon: Info }
];

const initialSection = (): Section => {
  const hash = window.location.hash.replace('#', '') as Section;
  return SECTIONS.some((section) => section.id === hash) ? hash : 'bookmarks';
};

function Row({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`panel-row ${className}`}>{children}</div>;
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="panel-card">
      <header><h3>{title}</h3>{action}</header>
      {children}
    </section>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="panel-toggle">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function formatDate(value: number) {
  return new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function Bookmarks({ state, refresh }: { state: BridgeState; refresh: () => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [message, setMessage] = useState('');
  return (
    <>
      <Card title="Nuovo preferito">
        <form
          className="panel-form"
          onSubmit={async (event) => {
            event.preventDefault();
            const added = await shell.addBookmark(title, url);
            setMessage(added ? '' : 'Indirizzo non valido: usa http o https.');
            if (added) { setTitle(''); setUrl(''); await refresh(); }
          }}
        >
          <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Nome" />
          <input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://esempio.com" />
          <button className="button-primary" type="submit">Aggiungi</button>
        </form>
        {message && <p className="panel-feedback">{message}</p>}
        <Row className="panel-actions">
          <button className="button-quiet" onClick={async () => { const result = await shell.exportBookmarks(); setMessage(result.message); }}>
            <Download size={14} /> Esporta HTML
          </button>
          <button className="button-quiet" onClick={async () => { const result = await shell.importBookmarks(); setMessage(result.message); await refresh(); }}>
            <FolderOpen size={14} /> Importa HTML
          </button>
        </Row>
      </Card>
      <Card title={`Salvati (${state.bookmarks.length})`}>
        {state.bookmarks.length === 0 && <p className="panel-muted">Nessun preferito salvato.</p>}
        <ul className="panel-list">
          {state.bookmarks.map((bookmark) => (
            <li key={bookmark.id}>
              <div>
                <strong>{bookmark.title}</strong>
                <small>{bookmark.url}</small>
              </div>
              <span className="panel-list-actions">
                <button title="Apri" onClick={() => void shell.openTab(bookmark.url)}><ExternalLink size={14} /></button>
                <button title="Rimuovi" onClick={async () => { await shell.removeBookmark(bookmark.id); await refresh(); }}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function History({ state, refresh }: { state: BridgeState; refresh: () => Promise<void> }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(state.history);
  useEffect(() => { setResults(state.history); }, [state.history]);
  return (
    <>
      <Card
        title={`Cronologia (${state.historyCount})`}
        action={<button className="button-quiet" onClick={async () => { await shell.clearHistory(); await refresh(); }}>Svuota</button>}
      >
        <form
          className="panel-form"
          onSubmit={async (event) => { event.preventDefault(); setResults(await shell.searchHistory(query)); }}
        >
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cerca nella cronologia" />
          <button className="button-quiet" type="submit"><Search size={14} /> Cerca</button>
        </form>
        {results.length === 0 && <p className="panel-muted">Nessuna voce.</p>}
        <ul className="panel-list">
          {results.map((visit) => (
            <li key={visit.id}>
              <div>
                <strong>{visit.title}</strong>
                <small>{visit.url} · {formatDate(visit.visitedAt)}</small>
              </div>
              <span className="panel-list-actions">
                <button title="Apri" onClick={() => void shell.openTab(visit.url)}><ArrowUpRight size={14} /></button>
                <button title="Rimuovi" onClick={async () => { await shell.removeHistory(visit.id); await refresh(); }}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function Downloads({ state }: { state: BridgeState }) {
  return (
    <Card title="Download">
      {state.downloads.length === 0 && <p className="panel-muted">Nessun download in questa sessione.</p>}
      <ul className="panel-list">
        {state.downloads.map((download) => (
          <li key={download.id}>
            <div>
              <strong>{download.filename}</strong>
              <small>{download.state} · {Math.round(download.receivedBytes / 1024)} KB{download.totalBytes ? ` / ${Math.round(download.totalBytes / 1024)} KB` : ''}</small>
            </div>
            <span className="panel-list-actions">
              {download.state !== 'completed' && <button title="Annulla" onClick={() => void shell.downloadAction(download.id, 'cancel')}><Trash2 size={14} /></button>}
              <button title="Apri" onClick={() => void shell.downloadAction(download.id, 'open')}><ExternalLink size={14} /></button>
              <button title="Mostra nel file system" onClick={() => void shell.downloadAction(download.id, 'show')}><FolderOpen size={14} /></button>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Privacy({ embedded = false }: { embedded?: boolean }) {
  const [adblock, setAdblock] = useState<AdBlockSettings | null>(null);
  const [stats, setStats] = useState({ blocked: 0, topDomains: [] as { domain: string; count: number }[] });
  const [tab, setTab] = useState<{ id: string; origin: string | null; incognito: boolean } | null>(null);

  const load = useCallback(async () => {
    setAdblock(await getAdBlockSettings());
    const current = await activeTab();
    setTab(current);
    if (current) setStats(await adBlockStats(current.id));
  }, []);

  useEffect(() => { void load(); const timer = setInterval(() => void load(), 4000); return () => clearInterval(timer); }, [load]);

  const apply = async (next: AdBlockSettings) => {
    setAdblock(next);
    await setAdBlockSettings(next);
    await shell.updateSettings({ adBlockEnabled: next.enabled, adBlockExcludedSites: next.excludedOrigins }).catch(() => null);
  };

  const origin = tab?.origin ?? null;
  const excluded = Boolean(origin && adblock?.excludedOrigins.includes(origin));

  return (
    <>
      <Card title="Blocco annunci e tracker">
        <Toggle
          label="Protezione attiva in tutto il browser"
          checked={adblock?.enabled ?? true}
          onChange={(value) => void apply({ enabled: value, excludedOrigins: adblock?.excludedOrigins ?? [] })}
        />
        <p className="panel-muted">
          I filtri sono applicati dal processo che governa il browser, senza estensioni, con le liste EasyList ed EasyPrivacy compilate in locale.
        </p>
        {tab?.incognito && <p className="panel-feedback">Nelle schede private le eccezioni per sito non sono disponibili.</p>}
        {origin && !tab?.incognito && (
          <Toggle
            label={`Escludi ${new URL(origin).hostname} dal blocco`}
            checked={excluded}
            onChange={(value) => {
              if (!adblock) return;
              const origins = value
                ? [...adblock.excludedOrigins, origin]
                : adblock.excludedOrigins.filter((item) => item !== origin);
              void apply({ ...adblock, excludedOrigins: origins });
            }}
          />
        )}
        {origin ? (
          <p className="panel-muted">{stats.blocked} richieste bloccate su questa scheda. {stats.topDomains.map((item) => `${item.domain} (${item.count})`).join(' · ')}</p>
        ) : <p className="panel-muted">Apri un sito per vedere e modificare la protezione.</p>}
      </Card>
      {!embedded && <Card title="Permessi per sito">
        {origin ? (
          <>
            <p className="panel-muted">
              Fotocamera, microfono, posizione, notifiche, appunti e MIDI per {new URL(origin).hostname} sono gestiti dalle impostazioni di Chromium.
            </p>
            <div className="panel-actions">
              <button className="button-primary" onClick={() => void shell.openSiteSettings(origin)}>
                <Settings size={14} /> Apri impostazioni del sito
              </button>
              <button className="button-quiet" onClick={() => void shell.openSiteSettings()}>
                Tutte le impostazioni dei siti
              </button>
            </div>
          </>
        ) : (
          <p className="panel-muted">Apri un sito per gestirne i permessi nelle impostazioni di Chromium.</p>
        )}
      </Card>}
    </>
  );
}

function Embedded({ section }: { section: string }) {
  useEffect(() => {
    installLegacyBridge();
    document.body.classList.add('panel-embedded');
    return () => document.body.classList.remove('panel-embedded');
  }, []);

  return (
    <div className="panel-shell panel-embed">
      <main className="panel-content">
        {section === 'vpn' ? (
          <>
            <VpnPanel language="it" />
            <Card title="VPN di Windows">
              <p className="panel-muted">Chromium non ha impostazioni VPN: la connessione è gestita da Windows e dal client WireGuard.</p>
              <button className="button-quiet" onClick={() => void shell.openWindowsVpnSettings()}>
                <ExternalLink size={14} /> Apri impostazioni VPN di Windows
              </button>
            </Card>
          </>
        ) : <Privacy embedded />}
      </main>
    </div>
  );
}

function ImportData({ refresh }: { refresh: () => Promise<void> }) {
  const [browsers, setBrowsers] = useState<ImportBrowserInfo[] | null>(null);
  const [browserId, setBrowserId] = useState('');
  const [profileId, setProfileId] = useState('');
  const [bookmarks, setBookmarks] = useState(true);
  const [history, setHistory] = useState(true);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');

  const scan = useCallback(async () => {
    setBrowsers(null);
    const found = await shell.scanImportSources();
    setBrowsers(found);
    const first = found[0];
    setBrowserId(first?.id ?? '');
    setProfileId(first?.profiles[0]?.id ?? '');
  }, []);

  useEffect(() => { void scan(); }, [scan]);

  const browser = browsers?.find((item) => item.id === browserId);

  return (
    <Card title="Importa da un altro browser" action={<button className="button-quiet" onClick={() => void scan()}><RefreshCw size={14} /> Aggiorna</button>}>
      {browsers === null && <p className="panel-muted">Controllo dei profili installati…</p>}
      {browsers?.length === 0 && <p className="panel-muted">Nessun profilo importabile trovato. Puoi scegliere una cartella manualmente.</p>}
      {browsers && browsers.length > 0 && (
        <div className="panel-form panel-form-stacked">
          <label className="panel-setting">
            <span>Browser</span>
            <select value={browserId} onChange={(event) => {
              const next = event.target.value;
              setBrowserId(next);
              setProfileId(browsers.find((item) => item.id === next)?.profiles[0]?.id ?? '');
            }}>
              {browsers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="panel-setting">
            <span>Profilo</span>
            <select value={profileId} onChange={(event) => setProfileId(event.target.value)}>
              {(browser?.profiles ?? []).map((profile) => <option key={profile.id} value={profile.id}>{profile.label}</option>)}
            </select>
          </label>
          <Toggle label="Preferiti e segnalibri" checked={bookmarks} onChange={setBookmarks} />
          <Toggle label="Cronologia" checked={history} onChange={setHistory} />
          <button
            className="button-primary"
            disabled={busy || !browserId || !profileId}
            onClick={async () => {
              setBusy(true);
              try {
                const imported = await shell.importBrowserProfile(browserId, profileId, { bookmarks, history });
                setResult([imported.message, ...(imported.warnings ?? [])].join(' '));
                await refresh();
              } finally { setBusy(false); }
            }}
          >{busy ? 'Importazione…' : 'Importa selezionati'}</button>
        </div>
      )}
      <Row className="panel-actions">
        <button className="button-quiet" onClick={async () => {
          const custom = await shell.chooseCustomImportSource();
          if (!custom) return;
          setBrowsers((current) => [custom, ...(current ?? []).filter((item) => item.id !== custom.id)]);
          setBrowserId(custom.id);
          setProfileId(custom.profiles[0]?.id ?? '');
        }}><FolderOpen size={14} /> Cerca cartella</button>
      </Row>
      {result && <p className="panel-feedback">{result}</p>}
      <p className="panel-muted">Password, cookie e sessioni non vengono copiati. La lettura avviene localmente.</p>
    </Card>
  );
}

function SettingsSection({ state, refresh }: { state: BridgeState; refresh: () => Promise<void> }) {
  const settings = state.settings;
  const apply = async (patch: Partial<BridgeState['settings']>) => {
    await shell.updateSettings(patch);
    await refresh();
  };
  return (
    <>
      <Card title="Aspetto">
        <label className="panel-setting">
          <span>Lingua</span>
          <select value={settings.language} onChange={(event) => void apply({ language: event.target.value as BridgeState['settings']['language'] })}>
            <option value="it">Italiano</option>
            <option value="en">English</option>
            <option value="de">Deutsch</option>
            <option value="fr">Français</option>
            <option value="es">Español</option>
          </select>
        </label>
        <label className="panel-setting">
          <span>Tema delle pagine Umbrella</span>
          <select value={settings.theme} onChange={(event) => void apply({ theme: event.target.value as BridgeState['settings']['theme'] })}>
            <option value="dark">Scuro</option>
            <option value="light">Chiaro</option>
            <option value="system">Sistema</option>
          </select>
        </label>
        <label className="panel-setting">
          <span>Colore principale</span>
          <input type="color" value={settings.accent} onChange={(event) => void apply({ accent: event.target.value })} />
        </label>
        <Toggle label="Orologio nella nuova scheda" checked={settings.startPageClockVisible} onChange={(value) => void apply({ startPageClockVisible: value })} />
        <Toggle label="Accessi rapidi nella nuova scheda" checked={settings.startPageShortcutsVisible} onChange={(value) => void apply({ startPageShortcutsVisible: value })} />
        <Toggle label="Testo in fondo alla nuova scheda" checked={settings.startPageFooterVisible} onChange={(value) => void apply({ startPageFooterVisible: value })} />
        <div className="panel-actions">
          <button className="button-quiet" onClick={async () => { const result = await shell.chooseWallpaper(); await refresh(); if (!result.ok) alert(result.message); }}>
            <Palette size={14} /> Cambia sfondo
          </button>
          <button className="button-quiet" onClick={async () => { await shell.resetWallpaper(); await refresh(); }}>Ripristina sfondo</button>
        </div>
      </Card>
      <Card title="Prestazioni">
        <Toggle label="Modalità performance" checked={settings.performanceModeEnabled} onChange={(value) => void apply({ performanceModeEnabled: value })} />
        <label className="panel-setting">
          <span>Sospendi le schede inattive dopo</span>
          <select value={String(settings.tabSuspendAfterMinutes)} onChange={(event) => void apply({ tabSuspendAfterMinutes: Number(event.target.value) })}>
            <option value="0">Mai</option>
            <option value="5">5 minuti</option>
            <option value="15">15 minuti</option>
            <option value="30">30 minuti</option>
            <option value="60">60 minuti</option>
          </select>
        </label>
        <Toggle label="Riprendi la sessione all’avvio" checked={settings.restoreSession} onChange={(value) => void apply({ restoreSession: value })} />
      </Card>
      <Card title="Discord Activity">
        <Toggle label="Mostra l’attività Discord" checked={settings.discordActivityEnabled} onChange={(value) => void apply({ discordActivityEnabled: value })} />
        <label className="panel-setting">
          <span>Application ID</span>
          <input
            value={settings.discordClientId}
            placeholder="123456789012345678"
            onChange={(event) => void apply({ discordClientId: event.target.value })}
          />
        </label>
        <button className="button-quiet" onClick={() => void shell.openDiscordDeveloperPortal()}>
          <ExternalLink size={14} /> Apri il Discord Developer Portal
        </button>
      </Card>
    </>
  );
}

function About({ state, refresh }: { state: BridgeState; refresh: () => Promise<void> }) {
  const [update, setUpdate] = useState<UpdateState | null>(null);
  const [message, setMessage] = useState('');
  const [extensionInput, setExtensionInput] = useState('');
  const [defaultState, setDefaultState] = useState('');
  return (
    <>
      <Card title="Umbrella">
        <p className="panel-muted">Versione {state.version} · ungoogled-chromium {state.engineVersion ?? 'in avvio'}</p>
        <p className="panel-muted">Motore: build ungoogled-chromium gestito dal processo shell, senza Electron.</p>
        <button className="button-quiet" onClick={async () => { const next = await shell.checkForUpdates(); setUpdate(next); }}>
          <RefreshCw size={14} /> Controlla aggiornamenti
        </button>
        {update && (
          <p className="panel-feedback">
            {update.status === 'available'
              ? `Nuova versione ${update.availableVersion} disponibile.`
              : update.status === 'up-to-date' ? 'Umbrella è aggiornato.' : update.error ?? 'Controllo non riuscito.'}
            {update.status === 'available' && <button className="button-quiet" onClick={() => void shell.installUpdate()}>Apri la release</button>}
          </p>
        )}
      </Card>
      <Card title="Browser predefinito">
        <button className="button-quiet" onClick={async () => { const result = await shell.setDefaultBrowser(); setDefaultState(result.message ?? ''); await refresh(); }}>
          <Globe2 size={14} /> Registra Umbrella
        </button>
        <button className="button-quiet" onClick={async () => { const result = await shell.checkDefaultBrowser(); setDefaultState(result.isDefault ? 'Umbrella è il browser predefinito.' : 'Windows non ha ancora assegnato HTTP e HTTPS a Umbrella.'); }}>
          Verifica
        </button>
        {defaultState && <p className="panel-feedback">{defaultState}</p>}
      </Card>
      <Card title="Estensioni caricate da Umbrella">
        {state.extensions.length === 0 && <p className="panel-muted">Nessuna estensione aggiuntiva.</p>}
        <ul className="panel-list">
          {state.extensions.map((extension) => (
            <li key={extension.id}>
              <div><strong>{extension.name}</strong><small>{extension.version} · {extension.path}</small></div>
              <span className="panel-list-actions">
                <button title="Rimuovi" onClick={async () => { await shell.removeExtension(extension.id); await refresh(); }}><Trash2 size={14} /></button>
              </span>
            </li>
          ))}
        </ul>
        <div className="panel-actions">
          <button className="button-quiet" onClick={async () => { const result = await shell.addExtension(); setMessage(result.message); }}>
            <FolderOpen size={14} /> Aggiungi cartella
          </button>
        </div>
        <form className="panel-form" onSubmit={async (event) => { event.preventDefault(); const result = await shell.installStoreExtension(extensionInput); setMessage(result.message); await refresh(); }}>
          <input value={extensionInput} onChange={(event) => setExtensionInput(event.target.value)} placeholder="ID o link Chrome Web Store" />
          <button className="button-quiet" type="submit">Installa</button>
        </form>
        {message && <p className="panel-feedback">{message}</p>}
      </Card>
      <Card title="Dati">
        <button className="button-quiet" onClick={async () => { const result = await shell.clearBrowsingData(); setMessage(result.message); await refresh(); }}>
          <Trash2 size={14} /> Cancella cronologia, cache e cookie
        </button>
        <div className="panel-actions">
          <button className="button-quiet" onClick={async () => { const result = await shell.exportBackup(); setMessage(result.message); }}>Esporta backup</button>
          <button className="button-quiet" onClick={async () => { const result = await shell.importBackup(); setMessage(result.message); await refresh(); }}>Importa backup</button>
        </div>
        {message && <p className="panel-feedback">{message}</p>}
        <p className="panel-muted">I dati locali restano su questo dispositivo.</p>
      </Card>
    </>
  );
}

function Panel() {
  const [section, setSection] = useState<Section>(initialSection);
  const [state, setState] = useState<BridgeState | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setState(await shell.getState());
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Umbrella non è raggiungibile.');
    }
  }, []);

  useEffect(() => {
    installLegacyBridge();
    void refresh();
    const timer = setInterval(() => void refresh(), 3000);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    window.location.hash = section;
  }, [section]);

  const language = state?.settings.language ?? 'it';
  const t = (text: string) => translate(language, text);

  return (
    <div className="panel-shell">
      <aside className="panel-nav">
        <div className="panel-brand">
          <img src="./assets/umbrella.png" alt="" width={26} height={26} />
          <span>UMBRELLA<small>{state?.version ?? ''}</small></span>
        </div>
        {SECTIONS.map((item) => {
          const Icon = item.icon;
          return (
            <button key={item.id} className={item.id === section ? 'active' : ''} onClick={() => setSection(item.id)}>
              <Icon size={16} /> {t(item.label)}
            </button>
          );
        })}
        <button className="panel-nav-refresh" onClick={() => void refresh()}><RefreshCw size={14} /> {t('Aggiorna')}</button>
      </aside>

      <main className="panel-content">
        {state && !state.settings.onboardingCompleted && (
          <Card title="Configurazione iniziale">
            <p className="panel-muted">Porta i dati dal vecchio browser, registra Umbrella come browser predefinito e scegli l’aspetto. Ogni passaggio è facoltativo.</p>
            <div className="panel-actions">
              <button className="button-quiet" onClick={() => setSection('import')}><Import size={14} /> Importa dati</button>
              <button className="button-quiet" onClick={async () => { await shell.setDefaultBrowser(); await refresh(); }}><Globe2 size={14} /> Browser predefinito</button>
              <button className="button-quiet" onClick={() => setSection('vpn')}><Wifi size={14} /> VPN</button>
              <button className="button-quiet" onClick={() => setSection('settings')}><Palette size={14} /> Tema</button>
            </div>
            <div className="panel-actions">
              <button className="button-primary" onClick={async () => { await shell.updateSettings({ onboardingCompleted: true }); await refresh(); }}>Inizia a navigare</button>
            </div>
          </Card>
        )}
        {error && (
          <Card title="Umbrella non è avviato">
            <p className="panel-muted">{error}</p>
          </Card>
        )}
        {!state && !error && <p className="panel-muted">Caricamento…</p>}
        {state && section === 'bookmarks' && <Bookmarks state={state} refresh={refresh} />}
        {state && section === 'history' && <History state={state} refresh={refresh} />}
        {state && section === 'downloads' && <Downloads state={state} />}
        {state && section === 'privacy' && <Privacy />}
        {state && section === 'vpn' && (
          <>
            <VpnPanel language={language} />
            <Card title="VPN di Windows">
              <p className="panel-muted">Chromium non ha impostazioni VPN: la connessione è gestita da Windows e dal client WireGuard.</p>
              <button className="button-quiet" onClick={() => void shell.openWindowsVpnSettings()}>
                <ExternalLink size={14} /> Apri impostazioni VPN di Windows
              </button>
            </Card>
          </>
        )}
        {state && section === 'import' && <ImportData refresh={refresh} />}
        {state && section === 'settings' && <SettingsSection state={state} refresh={refresh} />}
        {state && section === 'about' && <About state={state} refresh={refresh} />}
      </main>
    </div>
  );
}

const embedSection = new URLSearchParams(window.location.search).get('embed');
createRoot(document.getElementById('root')!).render(
  embedSection ? <Embedded section={embedSection} /> : <Panel />
);
