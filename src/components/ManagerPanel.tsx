import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowUpRight, Bookmark, Check, Clock3, Download, ExternalLink, FileDown, FileUp, FolderOpen,
  Gauge, ImagePlus, Info, Keyboard, Palette, Pause, Play, Puzzle, RefreshCw, Search, Settings,
  Settings2, ShieldCheck, Trash2, UserRound, X
} from 'lucide-react';
import { downloadFileMeta } from './download-file';
import type { BrowserState, DefaultBrowserResult } from '../../electron/preload';
import { sidebarVisibilityOptions, toolbarVisibilityOptions } from './customization-options';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_SIDEBAR_ITEM_VISIBILITY,
  DEFAULT_START_PAGE_CLOCK_COLOR,
  DEFAULT_START_PAGE_FOOTER_TEXT,
  DEFAULT_START_PAGE_SEARCH_ICON,
  DEFAULT_TOOLBAR_ITEM_VISIBILITY
} from '../../electron/customization-settings';
import UpdateCard from './UpdateCard';
import TabMemoryPanel from './TabMemoryPanel';
import BackupCard from './BackupCard';
import ColorPicker from './ColorPicker';
import LanguageSelect from './LanguageSelect';
import { translate } from '../i18n';

type Panel = 'bookmarks' | 'history' | 'downloads' | 'extensions' | 'settings';
type SettingsSection = 'appearance' | 'privacy' | 'performance' | 'default-browser' | 'startup' | 'downloads' | 'data' | 'about';
type Props = {
  panel: Panel;
  state: BrowserState;
  onOpen: (url: string) => void;
  onOpenInNewTab: (url: string) => void;
  onSearchHistory: (query: string) => Promise<BrowserState['history']>;
  onSettings: (patch: Partial<BrowserState['settings']>) => void;
  onClearHistory: () => void;
  onChooseWallpaper: () => void;
  onResetWallpaper: () => void;
  onAddExtension: () => Promise<{ ok: boolean; message: string }> ;
  onInstallStoreExtension: (input: string) => Promise<{ ok: boolean; message: string }>;
  onSetExtensionEnabled: (id: string, enabled: boolean) => Promise<boolean>;
  onRemoveExtension: (id: string) => Promise<boolean>;
  onOpenBrowserImport: () => void;
  onOpenAppearance: () => void;
  onOpenExtensions: () => void;
};

const settingsSections: { id: SettingsSection; label: string; icon: typeof Bookmark; keywords: string }[] = [
  { id: 'data', label: 'Profili e dati', icon: UserRound, keywords: 'profili importa esporta preferiti cronologia discord' },
  { id: 'appearance', label: 'Aspetto e comportamento', icon: Palette, keywords: 'tema personalizzazione wallpaper sfondo toolbar barra orologio' },
  { id: 'privacy', label: 'Privacy e sicurezza', icon: ShieldCheck, keywords: 'ad blocker cookie dati navigazione permessi' },
  { id: 'performance', label: 'Prestazioni', icon: Gauge, keywords: 'performance memoria sospensione schede inattive' },
  { id: 'default-browser', label: 'Browser predefinito', icon: ExternalLink, keywords: 'browser default link windows' },
  { id: 'startup', label: "All'avvio", icon: Play, keywords: 'ripristina sessione schede' },
  { id: 'downloads', label: 'Download', icon: Download, keywords: 'scaricamento salva notifiche' },
  { id: 'about', label: 'Informazioni', icon: Info, keywords: 'aggiornamenti versione umbrella' }
];

const formatBytes = (bytes: number) => {
  if (!bytes) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(index ? 1 : 0)} ${units[index]}`;
};
const formatDate = (value: number) => new Intl.DateTimeFormat('it-IT', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

function SettingCardTitle({ icon: Icon, children }: { icon: typeof Bookmark; children: ReactNode }) {
  return <h3 className="settings-card-heading"><span><Icon size={15} /></span>{children}</h3>;
}

export default function ManagerPanel({ panel, state, onOpen, onOpenInNewTab, onSearchHistory, onSettings, onClearHistory, onChooseWallpaper, onResetWallpaper, onAddExtension, onInstallStoreExtension, onSetExtensionEnabled, onRemoveExtension, onOpenBrowserImport, onOpenAppearance, onOpenExtensions }: Props) {
  const t = (text: string) => translate(state.settings.language, text);
  const [search, setSearch] = useState('');
  const [history, setHistory] = useState<BrowserState['history']>(state.history);
  const [historyError, setHistoryError] = useState('');
  const [settingsSection, setSettingsSection] = useState<SettingsSection>('appearance');
  const [settingsSearch, setSettingsSearch] = useState('');
  const [extensionFeedback, setExtensionFeedback] = useState('');
  const [installingExtension, setInstallingExtension] = useState(false);
  const [storeLink, setStoreLink] = useState('');
  const [storeFeedback, setStoreFeedback] = useState('');
  const [installingStore, setInstallingStore] = useState(false);
  const [extensionView, setExtensionView] = useState<'extensions' | 'shortcuts'>('extensions');
  const [extensionSearch, setExtensionSearch] = useState('');
  const [developerMode, setDeveloperMode] = useState(false);
  const [bookmarkFeedback, setBookmarkFeedback] = useState('');
  const [defaultBrowserStatus, setDefaultBrowserStatus] = useState<DefaultBrowserResult | null>(null);
  const [defaultBrowserFeedback, setDefaultBrowserFeedback] = useState('');
  const [defaultBrowserBusy, setDefaultBrowserBusy] = useState(false);
  const [uninstallFeedback, setUninstallFeedback] = useState('');
  const [uninstallBusy, setUninstallBusy] = useState(false);
  const [discordClientId, setDiscordClientId] = useState(state.settings.discordClientId);
  const [discordFeedback, setDiscordFeedback] = useState('');
  const bookmarks = useMemo(() => state.bookmarks.filter((item) => `${item.title} ${item.url}`.toLowerCase().includes(search.toLowerCase())), [state.bookmarks, search]);
  const visibleSettingsSections = settingsSections.filter((section) => `${t(section.label)} ${section.keywords}`.toLowerCase().includes(settingsSearch.trim().toLowerCase()));
  const filteredExtensions = state.extensions.filter((extension) => `${extension.name} ${extension.version} ${extension.id}`.toLowerCase().includes(extensionSearch.trim().toLowerCase()));
  const downloads = state.downloads;

  useEffect(() => {
    setDiscordClientId(state.settings.discordClientId);
  }, [state.settings.discordClientId]);

  useEffect(() => {
    if (panel !== 'history') return;
    let active = true;
    void onSearchHistory(search).then((results) => {
      if (!active) return;
      setHistory(results);
      setHistoryError('');
    }).catch((error: unknown) => {
      console.error('[Umbrella] Could not search browser history:', error);
      if (active) setHistoryError('Non è stato possibile cercare nella cronologia.');
    });
    return () => { active = false; };
  }, [panel, search, onSearchHistory, state.historyCount, state.history[0]?.id]);

  useEffect(() => {
    if (panel !== 'settings') return;
    let active = true;
    void window.umbrella.checkDefaultBrowser().then((result) => {
      if (active) setDefaultBrowserStatus(result);
    }).catch((error) => {
      console.error('[Umbrella] Could not check default browser:', error);
      if (active) setDefaultBrowserFeedback('Non è stato possibile verificare il browser predefinito.');
    });
    return () => { active = false; };
  }, [panel]);

  const openDefaultBrowserSettings = async () => {
    setDefaultBrowserBusy(true);
    setDefaultBrowserFeedback('');
    try {
      const result = await window.umbrella.setDefaultBrowser();
      setDefaultBrowserStatus(result);
      setDefaultBrowserFeedback(result.isDefault
        ? 'Umbrella è già il browser predefinito.'
        : result.settingsOpened
          ? 'Nelle Impostazioni di Windows seleziona Umbrella per HTTP e HTTPS, poi torna qui e verifica.'
          : result.message || 'Non è stato possibile aprire le Impostazioni di Windows.');
    } catch (error) {
      console.error('[Umbrella] Could not open default browser settings:', error);
      setDefaultBrowserFeedback('Non è stato possibile aprire le Impostazioni di Windows.');
    } finally {
      setDefaultBrowserBusy(false);
    }
  };

  const verifyDefaultBrowser = async () => {
    setDefaultBrowserBusy(true);
    setDefaultBrowserFeedback('');
    try {
      const result = await window.umbrella.checkDefaultBrowser();
      setDefaultBrowserStatus(result);
      setDefaultBrowserFeedback(result.isDefault
        ? 'Umbrella è il browser predefinito.'
        : 'Windows non ha ancora assegnato entrambi i protocolli HTTP e HTTPS a Umbrella.');
    } catch (error) {
      console.error('[Umbrella] Could not verify default browser:', error);
      setDefaultBrowserFeedback('Non è stato possibile verificare il browser predefinito.');
    } finally {
      setDefaultBrowserBusy(false);
    }
  };

  const saveDiscordClientId = () => {
    const clientId = discordClientId.trim();
    if (clientId && !/^\d{17,20}$/.test(clientId)) {
      setDiscordFeedback('L’ID applicazione Discord deve contenere da 17 a 20 cifre.');
      return;
    }
    onSettings({
      discordClientId: clientId,
      discordActivityEnabled: clientId ? state.settings.discordActivityEnabled : false
    });
    setDiscordFeedback(clientId ? 'ID applicazione salvato.' : 'ID rimosso; attività Discord disattivata.');
  };
  const resetCustomization = () => onSettings({
    theme: 'dark',
    accent: DEFAULT_ACCENT_COLOR,
    startPageClockVisible: false,
    startPageClockPosition: 'center',
    startPageSearchIcon: DEFAULT_START_PAGE_SEARCH_ICON,
    startPageClockColor: DEFAULT_START_PAGE_CLOCK_COLOR,
    startPageShortcutsVisible: false,
    startPageFooterVisible: false,
    startPageFooterText: DEFAULT_START_PAGE_FOOTER_TEXT,
    sidebarCompact: true,
    pageCornersRounded: false,
    sidebarItems: { ...DEFAULT_SIDEBAR_ITEM_VISIBILITY },
    toolbarItems: { ...DEFAULT_TOOLBAR_ITEM_VISIBILITY }
  });
  const updateClockPosition = (value: string) => {
    if (value === 'center' || value === 'top-left' || value === 'top-right') {
      onSettings({ startPageClockPosition: value });
    }
  };

  const openDiscordDeveloperPortal = async () => {
    try {
      const opened = await window.umbrella.openDiscordDeveloperPortal();
      if (!opened) setDiscordFeedback('Non è stato possibile aprire il Discord Developer Portal.');
    } catch (error) {
      console.error('[Umbrella] Could not open the Discord Developer Portal:', error);
      setDiscordFeedback('Non è stato possibile aprire il Discord Developer Portal.');
    }
  };

  const uninstallUmbrella = async () => {
    setUninstallBusy(true);
    setUninstallFeedback('');
    try {
      const result = await window.umbrella.uninstallUmbrella();
      setUninstallFeedback(result.message);
    } catch (error) {
      console.error('[Umbrella] Could not start uninstall:', error);
      setUninstallFeedback('Non è stato possibile avviare la disinstallazione.');
    } finally {
      setUninstallBusy(false);
    }
  };

  const importBookmarks = async () => {
    try {
      const result = await window.umbrella.importBookmarks();
      setBookmarkFeedback(result.message);
    } catch (error) {
      console.error('[Umbrella] Could not import bookmarks:', error);
      setBookmarkFeedback('Importazione dei preferiti non riuscita.');
    }
  };

  if (panel === 'settings') return (
    <main className="manager-page settings-page">
      <header className="settings-page-header">
        <div className="manager-icon"><Settings size={18} /></div>
        <div><span className="manager-kicker">UMBRELLA</span><h1>{t('Impostazioni')}</h1></div>
      </header>
      <div className="settings-layout">
        <aside className="settings-navigation">
          <label className="settings-search">
            <Search size={14} />
            <input aria-label={t('Cerca una sezione delle impostazioni')} placeholder={t('Cerca nelle impostazioni')} value={settingsSearch} onChange={(event) => setSettingsSearch(event.target.value)} />
          </label>
          <nav aria-label="Sezioni impostazioni">
            {visibleSettingsSections.map(({ id, label, icon: Icon }) => (
              <button key={id} className={`settings-nav-item ${settingsSection === id ? 'selected' : ''}`} aria-current={settingsSection === id ? 'page' : undefined} onClick={() => setSettingsSection(id)}>
              <Icon size={15} /><span>{t(label)}</span>
              </button>
            ))}
            <div className="settings-nav-divider" />
            <button className="settings-nav-item" onClick={onOpenExtensions}><Puzzle size={15} /><span>{t('Estensioni')}</span><ExternalLink size={12} /></button>
          </nav>
          {visibleSettingsSections.length === 0 && <p className="settings-search-empty">Nessuna sezione trovata.</p>}
        </aside>
        <section className="settings-content">
          <div className="settings-content-heading">
            <span className="manager-kicker">{t('PREFERENZE DEL BROWSER')}</span>
            <h2>{t(settingsSections.find((section) => section.id === settingsSection)?.label ?? '')}</h2>
          </div>
          <div className="settings-grid">
            {settingsSection === 'appearance' && <>
              <section className="settings-card"><SettingCardTitle icon={Palette}>{t('Tema')}</SettingCardTitle><p>{t('Scegli l’aspetto dell’interfaccia e delle ricerche DuckDuckGo.')}</p>
                <LanguageSelect id="settings-language" language={state.settings.language} onChange={(language) => onSettings({ language })} />
                <div className="theme-options">
                  {(['dark', 'light', 'system'] as const).map((theme) => <button key={theme} className={`theme-option ${state.settings.theme === theme ? 'selected' : ''}`} onClick={() => onSettings({ theme })}>
                    <span className={`theme-preview ${theme}`}><i /><i /></span><span>{t(theme === 'dark' ? 'Scuro' : theme === 'light' ? 'Chiaro' : 'Sistema')}</span>{state.settings.theme === theme && <Check size={14} />}
                  </button>)}
                </div>
              </section>
              <section className="settings-card"><SettingCardTitle icon={ImagePlus}>{t('Personalizzazione della Nuova scheda')}</SettingCardTitle><p>{t("Personalizza sfondo, orologio, colori e accessi rapidi. Le tue opzioni restano disponibili nell'anteprima live.")}</p>
                <div className="settings-button-row"><button className="button-primary" onClick={onOpenAppearance}>Apri anteprima live</button></div>
                <label className="setting-toggle"><span><strong>Mostra l’orologio</strong><small>Visualizza ora, data e saluto nella Nuova scheda.</small></span><input type="checkbox" checked={state.settings.startPageClockVisible} onChange={(event) => onSettings({ startPageClockVisible: event.target.checked })} /><i /></label>
                <label className="setting-field" htmlFor="clock-position"><strong>Posizione dell’orologio</strong><select id="clock-position" value={state.settings.startPageClockPosition} disabled={!state.settings.startPageClockVisible} onChange={(event) => updateClockPosition(event.target.value)}>
                  <option value="center">Centrato</option><option value="top-left">In alto a sinistra</option><option value="top-right">In alto a destra</option>
                </select></label>
                <ColorPicker id="clock-color" label="Colore dell’orologio" value={state.settings.startPageClockColor} disabled={!state.settings.startPageClockVisible} onChange={(value) => onSettings({ startPageClockColor: value })} />
                <ColorPicker id="accent-color" label="Colore principale di Umbrella" value={state.settings.accent} onChange={(value) => onSettings({ accent: value })} />
                <label className="setting-toggle"><span><strong>Mostra gli accessi rapidi</strong><small>Visualizza i preferiti e i siti suggeriti nella Nuova scheda.</small></span><input type="checkbox" checked={state.settings.startPageShortcutsVisible} onChange={(event) => onSettings({ startPageShortcutsVisible: event.target.checked })} /><i /></label>
                <div className={`wallpaper-preview ${state.wallpaperUrl ? 'custom' : ''}`} style={state.wallpaperUrl ? { backgroundImage: `linear-gradient(90deg, rgba(10,14,27,.25), rgba(10,14,27,.05)), url("${state.wallpaperUrl}")` } : undefined}><span>{state.wallpaperUrl ? 'SFONDO PERSONALIZZATO' : 'SFONDO UMBRELLA'}</span></div>
                <div className="settings-button-row"><button className="button-primary" onClick={onChooseWallpaper}><ImagePlus size={15} /> Cambia sfondo</button>{state.wallpaperUrl && <button className="button-quiet" onClick={onResetWallpaper}>Rimuovi</button>}</div>
                <small className="setting-note">JPG, PNG, WEBP o GIF · massimo 30 MB · salvato sul dispositivo</small>
              </section>
              <section className="settings-card"><SettingCardTitle icon={Settings2}>{t('Barre degli strumenti')}</SettingCardTitle><p>{t('Personalizza le voci della barra laterale e i pulsanti superiori.')}</p>
                <label className="setting-toggle"><span><strong>Barra laterale compatta</strong><small>Mostra le schede e le azioni come icone.</small></span><input type="checkbox" checked={state.settings.sidebarCompact} onChange={(event) => onSettings({ sidebarCompact: event.target.checked })} /><i /></label>
                <label className="setting-toggle"><span><strong>Angoli arrotondati della pagina</strong><small>Arrotonda l’area dei siti visitati senza modificare la barra laterale.</small></span><input type="checkbox" checked={state.settings.pageCornersRounded} onChange={(event) => onSettings({ pageCornersRounded: event.target.checked })} /><i /></label>
                <h4>Voci della barra laterale</h4>
                {sidebarVisibilityOptions.map(({ key, label, icon: Icon }) => <label className="setting-toggle" key={key}><span className="setting-option-label"><Icon size={14} /><strong>{label}</strong></span><input type="checkbox" checked={state.settings.sidebarItems[key]} onChange={(event) => onSettings({ sidebarItems: { ...state.settings.sidebarItems, [key]: event.target.checked } })} /><i /></label>)}
                <h4>Pulsanti della barra superiore</h4>
                {toolbarVisibilityOptions.map(({ key, label, icon: Icon }) => <label className="setting-toggle" key={key}><span className="setting-option-label"><Icon size={14} /><strong>{label}</strong></span><input type="checkbox" checked={state.settings.toolbarItems[key]} onChange={(event) => onSettings({ toolbarItems: { ...state.settings.toolbarItems, [key]: event.target.checked } })} /><i /></label>)}
                <div className="settings-button-row"><button className="button-quiet" onClick={resetCustomization}>Ripristina personalizzazione</button></div>
                <small className="setting-note">Impostazioni e controlli della finestra restano sempre disponibili.</small>
              </section>
            </>}
            {settingsSection === 'privacy' && <>
              <section className="settings-card"><SettingCardTitle icon={ShieldCheck}>{t('Blocco annunci integrato')}</SettingCardTitle><p>{t('Filtra richieste pubblicitarie e tracker nelle pagine web.')}</p>
                <label className="setting-toggle"><span><strong>Ad blocker</strong><small>{state.settings.adBlockEnabled ? state.adBlockReady ? 'Filtri attivi nelle sessioni del browser.' : state.adBlockError ? 'Filtri non caricati: controlla la connessione.' : 'Caricamento dei filtri in corso…' : 'Blocco annunci disattivato.'}</small></span><input type="checkbox" checked={state.settings.adBlockEnabled} onChange={(event) => onSettings({ adBlockEnabled: event.target.checked })} /><i /></label>
                <small className="setting-note">I filtri vengono scaricati e conservati localmente. Permessi ed eccezioni del sito corrente sono disponibili dall’icona accanto alla barra degli indirizzi.</small>
              </section>
              <section className="settings-card"><SettingCardTitle icon={ExternalLink}>{t('Popup di accesso')}</SettingCardTitle><p>{t('Le finestre aperte da “Accedi con Google”, Apple, Microsoft e Facebook devono restare finestre separate: una scheda non ha window.opener e il login non si completa.')}</p>
                <label className="setting-toggle"><span><strong>Consenti popup di accesso</strong><small>{state.settings.authPopupsEnabled ? 'Le finestre di accesso si aprono quando un sito le richiede e si chiudono da sole.' : 'Bloccate: i login che usano un popup potrebbero non completarsi.'}</small></span><input type="checkbox" checked={state.settings.authPopupsEnabled} onChange={(event) => onSettings({ authPopupsEnabled: event.target.checked })} /><i /></label>
                <small className="setting-note">Riguarda i provider noti, gli URL HTTPS con caratteristiche OAuth e i popup vuoti usati per inviare un form. I link normali continuano ad aprirsi in una scheda.</small>
              </section>
              <section className="settings-card"><SettingCardTitle icon={ShieldCheck}>{t('Dati di navigazione')}</SettingCardTitle><p>{t('Gestisci cookie, cache e dati salvati dai siti web.')}</p>
                <div className="settings-action-row"><span><ShieldCheck size={17} /> Dati e permessi dei siti</span><button className="button-quiet" onClick={() => void window.umbrella.clearBrowsingData()}>Cancella dati</button></div>
              </section>
            </>}
            {settingsSection === 'performance' && <section className="settings-card"><SettingCardTitle icon={Gauge}>{t('Prestazioni e memoria')}</SettingCardTitle><p>{t('Riduci il consumo di risorse gestendo le schede inattive.')}</p>
              <label className="setting-toggle"><span><strong>Modalità performance</strong><small>Riduce gli effetti e sospende le schede inattive dopo 5 minuti, con ricaricamento quando le riapri.</small></span><input type="checkbox" checked={state.settings.performanceModeEnabled} onChange={(event) => onSettings({ performanceModeEnabled: event.target.checked })} /><i /></label>
              <label className="setting-field" htmlFor="tab-suspend-time"><strong>Sospensione automatica delle schede inattive</strong><select id="tab-suspend-time" value={state.settings.tabSuspendAfterMinutes} onChange={(event) => onSettings({ tabSuspendAfterMinutes: Number(event.target.value) })}>
                <option value={0}>Mai</option><option value={5}>Dopo 5 minuti</option><option value={15}>Dopo 15 minuti</option><option value={30}>Dopo 30 minuti</option><option value={60}>Dopo 60 minuti</option>
              </select></label>
              <small className="setting-note">Le schede inattive vengono scaricate dalla memoria e ricaricate quando le riapri. Eventuali dati non salvati nei moduli della pagina potrebbero andare persi.</small>
              <TabMemoryPanel />
            </section>}
            {settingsSection === 'startup' && <section className="settings-card"><SettingCardTitle icon={Play}>{t("All'avvio")}</SettingCardTitle><p>{t('Scegli se riprendere la navigazione da dove avevi lasciato.')}</p>
              <label className="setting-toggle"><span><strong>Ripristina le schede</strong><small>Riapri le schede normali dopo la chiusura.</small></span><input type="checkbox" checked={state.settings.restoreSession} onChange={(event) => onSettings({ restoreSession: event.target.checked })} /><i /></label>
            </section>}
            {settingsSection === 'downloads' && <section className="settings-card"><SettingCardTitle icon={Download}>{t('Gestione file')}</SettingCardTitle><p>{t('Personalizza il comportamento dei download.')}</p>
              <label className="setting-toggle"><span><strong>Chiedi dove salvare</strong><small>Mostra la finestra di scelta prima di scaricare.</small></span><input type="checkbox" checked={state.settings.askDownloadLocation} onChange={(event) => onSettings({ askDownloadLocation: event.target.checked })} /><i /></label>
              <label className="setting-toggle"><span><strong>Notifiche di completamento</strong><small>Mostra feedback quando un download termina.</small></span><input type="checkbox" checked={state.settings.downloadNotifications} onChange={(event) => onSettings({ downloadNotifications: event.target.checked })} /><i /></label>
            </section>}
            {settingsSection === 'data' && <>
              <section className="settings-card"><SettingCardTitle icon={FileUp}>{t('Importa o esporta i tuoi dati')}</SettingCardTitle><p>{t('Trasferisci preferiti e cronologia da Chrome, Edge, Firefox, Brave, Opera, Vivaldi e altri profili compatibili.')}</p>
                <div className="settings-button-row"><button className="button-primary" onClick={onOpenBrowserImport}><FileUp size={15} /> Importa da un browser</button><button className="button-quiet" onClick={() => void window.umbrella.exportBookmarks()}><FileDown size={15} /> Esporta preferiti</button></div>
                <div className="settings-button-row"><button className="button-quiet" onClick={() => void importBookmarks()}><FileUp size={14} /> Importa file HTML / JSON</button></div>
                {bookmarkFeedback && <small className="setting-note" role="status">{bookmarkFeedback}</small>}
              </section>
              <BackupCard />
              <section className="settings-card"><SettingCardTitle icon={UserRound}>Discord Activity</SettingCardTitle><p>Mostra sul tuo profilo che stai usando Umbrella. Non vengono condivisi i siti visitati o i titoli delle schede.</p>
                <label className="setting-field" htmlFor="discord-client-id"><strong>ID applicazione Discord</strong><input id="discord-client-id" type="text" inputMode="numeric" autoComplete="off" maxLength={20} value={discordClientId} onChange={(event) => { setDiscordClientId(event.target.value); setDiscordFeedback(''); }} placeholder="Es. 123456789012345678" /></label>
                <div className="settings-button-row"><button className="button-primary" onClick={saveDiscordClientId}>Salva ID</button><button className="button-quiet" onClick={() => void openDiscordDeveloperPortal()}><ExternalLink size={14} /> Developer Portal</button></div>
                {discordFeedback && <small className="setting-note" role="status">{discordFeedback}</small>}
                <label className="setting-toggle"><span><strong>Attività Discord</strong><small>{state.settings.discordActivityEnabled ? 'Umbrella proverà a mostrare la presenza quando Discord è aperto.' : 'Inserisci e salva un ID applicazione per attivarla.'}</small></span><input type="checkbox" checked={state.settings.discordActivityEnabled} disabled={!/^\d{17,20}$/.test(state.settings.discordClientId)} onChange={(event) => onSettings({ discordActivityEnabled: event.target.checked })} /><i /></label>
                <small className="setting-note">Crea un’applicazione nel Discord Developer Portal e copia il suo Application ID. Discord deve essere aperto perché l’attività sia visibile.</small>
                <small className="setting-note">Per mostrare il logo, carica <code>umbrella-icon.png</code> accanto a Umbrella.exe in Rich Presence → Art Assets e usa la chiave <code>umbrella</code>.</small>
              </section>
            </>}
            {settingsSection === 'about' && <>
              <UpdateCard />
              <section className="settings-card about-card"><SettingCardTitle icon={Info}>{t('Informazioni')}</SettingCardTitle><div className="about-brand"><div><strong>UMBRELLA</strong><small>Versione {state.version} · Chromium / Electron</small></div></div><p>{t('Un browser indipendente, progettato per lasciare spazio a ciò che conta.')}</p>
                <div className="settings-button-row"><button className="button-quiet uninstall-button" disabled={uninstallBusy} onClick={() => void uninstallUmbrella()}><Trash2 size={14} /> {uninstallBusy ? t('Avvio…') : t('Disinstalla Umbrella')}</button></div>
                {uninstallFeedback && <small className="setting-note" role="status">{uninstallFeedback}</small>}
              </section>
            </>}
            {settingsSection === 'default-browser' && <section className="settings-card"><SettingCardTitle icon={ExternalLink}>{t(defaultBrowserStatus?.isDefault ? 'Umbrella è il browser predefinito' : 'Apri i link con Umbrella')}</SettingCardTitle><p>{t('Windows richiede una conferma esplicita per i protocolli web. Puoi avviare la procedura anche dopo aver completato la configurazione iniziale.')}</p>
              <div className="settings-button-row"><button className="button-primary" onClick={() => void openDefaultBrowserSettings()} disabled={defaultBrowserBusy}><Settings2 size={15} /> {defaultBrowserBusy ? 'Apertura…' : 'Apri impostazioni Windows'}</button><button className="button-quiet" onClick={() => void verifyDefaultBrowser()} disabled={defaultBrowserBusy}><ShieldCheck size={14} /> Verifica</button></div>
              {defaultBrowserFeedback && <small className="setting-note" role="status">{defaultBrowserFeedback}</small>}
            </section>}
          </div>
        </section>
      </div>
    </main>
  );

  if (panel === 'extensions') return (
    <main className="manager-page extensions-page">
      <header className="extensions-topbar">
        <h1>Estensioni</h1>
        <label className="extensions-search"><Search size={15} /><input value={extensionSearch} onChange={(event) => setExtensionSearch(event.target.value)} placeholder="Cerca tra le estensioni" aria-label="Cerca tra le estensioni" /></label>
        <label className="extensions-developer-toggle"><span>Modalità sviluppatore</span><input type="checkbox" checked={developerMode} onChange={(event) => setDeveloperMode(event.target.checked)} /><i /></label>
      </header>
      {developerMode && <section className="extensions-developer-tools">
        <button className="button-quiet" disabled={installingExtension} onClick={async () => {
          setInstallingExtension(true);
          setExtensionFeedback('');
          try {
            const result = await onAddExtension();
            setExtensionFeedback(result.message);
          } catch (error) {
            console.error('[Umbrella] Extension folder installation failed:', error);
            setExtensionFeedback('Installazione non riuscita.');
          } finally {
            setInstallingExtension(false);
          }
        }}><Puzzle size={14} /> {installingExtension ? 'Installazione…' : 'Carica estensione non pacchettizzata'}</button>
        <button className="button-quiet" onClick={() => onOpenInNewTab('https://chromewebstore.google.com/category/extensions')}><ExternalLink size={14} /> Chrome Web Store</button>
        {extensionFeedback && <span className="extension-feedback" role="status">{extensionFeedback}</span>}
      </section>}

      <div className="extensions-layout">
        <nav className="extensions-navigation" aria-label="Sezioni estensioni">
          <button className={extensionView === 'extensions' ? 'selected' : ''} aria-current={extensionView === 'extensions' ? 'page' : undefined} onClick={() => setExtensionView('extensions')}><Puzzle size={16} /> Le mie estensioni</button>
          <button className={extensionView === 'shortcuts' ? 'selected' : ''} aria-current={extensionView === 'shortcuts' ? 'page' : undefined} onClick={() => setExtensionView('shortcuts')}><Keyboard size={16} /> Scorciatoie da tastiera</button>
        </nav>

        <section className="extensions-content">
          {extensionView === 'extensions' ? <>
            <div className="extensions-content-heading">
              <h2>Tutte le estensioni</h2>
              <span>{state.extensions.length} installate</span>
            </div>
            {developerMode && <details className="extension-store-tools">
              <summary>Installa dal Chrome Web Store tramite link o identificativo</summary>
              <form className="extension-store-form" onSubmit={async (event) => {
                event.preventDefault();
                if (!storeLink.trim() || installingStore) return;
                setInstallingStore(true);
                setStoreFeedback('');
                try {
                  const result = await onInstallStoreExtension(storeLink.trim());
                  setStoreFeedback(result.message);
                  if (result.ok) setStoreLink('');
                } catch (error) {
                  console.error('[Umbrella] Chrome Web Store extension installation failed:', error);
                  setStoreFeedback('Installazione dal Web Store non riuscita.');
                } finally {
                  setInstallingStore(false);
                }
              }}>
                <input aria-label="Link dell’estensione del Chrome Web Store" placeholder="https://chromewebstore.google.com/detail/nome/abcdef…" value={storeLink} spellCheck={false} onChange={(event) => { setStoreLink(event.target.value); setStoreFeedback(''); }} />
                <button className="button-primary" type="submit" disabled={installingStore || !storeLink.trim()}><Download size={14} /> {installingStore ? 'Download…' : 'Installa'}</button>
              </form>
              {storeFeedback && <div className="extension-feedback" role="status">{storeFeedback}</div>}
              <small>Alcune API Chromium non sono supportate da Electron; le estensioni non sono disponibili nelle schede private.</small>
            </details>}
            <div className="extensions-list">
              {filteredExtensions.length ? filteredExtensions.map((extension) => <article className="extension-card" key={extension.id}>
                <div className="extension-card-heading">
                  <span className="extension-app-icon">{extension.iconDataUrl ? <img src={extension.iconDataUrl} alt="" /> : <Puzzle size={24} />}</span>
                  <div className="extension-meta"><strong>{extension.name}</strong><small>Versione {extension.version}</small></div>
                  <label className="extension-toggle" title={extension.enabled ? 'Disattiva estensione' : 'Attiva estensione'}><input type="checkbox" checked={extension.enabled} onChange={(event) => void onSetExtensionEnabled(extension.id, event.target.checked)} /><i /></label>
                </div>
                <div className="extension-card-id">ID: <code>{extension.id}</code></div>
                <div className="extension-card-actions">
                  <span className={extension.enabled ? 'is-enabled' : 'is-disabled'}>{extension.enabled ? 'Attiva' : 'Disattivata'}</span>
                  <button className="button-quiet danger-quiet" onClick={() => void onRemoveExtension(extension.id)}><Trash2 size={14} /> Rimuovi</button>
                </div>
              </article>) : <div className="empty-state"><span><Puzzle size={20} /></span><strong>{state.extensions.length ? 'Nessuna estensione trovata' : 'Nessuna estensione installata'}</strong><p>{state.extensions.length ? 'Prova con un altro nome o identificativo.' : 'Attiva la modalità sviluppatore e carica una cartella di estensione compatibile per iniziare.'}</p></div>}
            </div>
          </> : <section className="extensions-shortcuts-empty">
            <span><Keyboard size={20} /></span>
            <h2>Scorciatoie da tastiera</h2>
            <p>La gestione dei comandi delle estensioni non è ancora supportata da Umbrella. Non è possibile assegnare scorciatoie Chrome alle estensioni in questa versione.</p>
          </section>}
        </section>
      </div>
    </main>
  );

  const headings = {
    bookmarks: { title: 'Preferiti', caption: 'I siti che vuoi tenere a portata di mano.', icon: Bookmark, count: state.bookmarks.length },
    history: { title: 'Cronologia', caption: 'Le tue visite recenti su questo dispositivo.', icon: Clock3, count: state.historyCount },
    downloads: { title: 'Download', caption: 'File scaricati e trasferimenti in corso.', icon: Download, count: downloads.length }
  } as const;
  const config = headings[panel];
  const Icon = config.icon;

  return (
    <main className="manager-page">
      <div className="manager-header"><div className="manager-icon"><Icon size={18} /></div><div><span className="manager-kicker">LA TUA LIBRERIA</span><h1>{config.title}</h1><p>{config.caption}</p></div><span className="manager-total">{config.count} elementi</span></div>
      {panel !== 'downloads' && <div className="manager-toolbar"><div className="manager-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={`Cerca ${panel === 'history' ? 'nella cronologia' : 'nei preferiti'}...`} /></div>
        {panel === 'history' && <button className="button-quiet danger-quiet" onClick={onClearHistory}><Trash2 size={14} /> Cancella cronologia</button>}
      </div>}

      {panel === 'bookmarks' && <div className="manager-list">
        {bookmarks.length ? bookmarks.map((item) => <div className="manager-row" key={item.id}>
          <span className="manager-favicon"><Search size={17} /></span><button className="manager-row-main" onClick={() => onOpen(item.url)}><strong>{item.title}</strong><small>{item.url}</small></button>
          <button className="icon-button" title="Apri in una nuova scheda" onClick={() => onOpenInNewTab(item.url)}><ArrowUpRight size={16} /></button>
          <button className="icon-button danger-hover" title="Rimuovi preferito" onClick={() => void window.umbrella.removeBookmark(item.id)}><X size={15} /></button>
        </div>) : <Empty icon={<Bookmark size={20} />} title="Nessun preferito trovato" detail="Aggiungi i siti che visiti più spesso con l'icona a forma di segnalibro." />}
      </div>}

      {panel === 'history' && <div className="manager-list">
        {historyError ? <Empty icon={<Clock3 size={20} />} title="Ricerca non riuscita" detail={historyError} /> : history.length ? history.map((item) => <div className="manager-row" key={item.id}>
          <span className="manager-favicon"><Clock3 size={16} /></span><button className="manager-row-main" onClick={() => onOpen(item.url)}><strong>{item.title}</strong><small>{item.url}</small></button>
          <span className="history-date">{formatDate(item.visitedAt)}</span>
          <button className="icon-button" title="Apri in una nuova scheda" onClick={() => onOpenInNewTab(item.url)}><ArrowUpRight size={16} /></button>
          <button className="icon-button danger-hover" title="Rimuovi voce" onClick={() => void window.umbrella.removeHistory(item.id)}><X size={15} /></button>
        </div>) : <Empty icon={<Clock3 size={20} />} title="La cronologia è vuota" detail="Le pagine visitate appariranno qui. La navigazione privata non viene registrata." />}
      </div>}

      {panel === 'downloads' && <div className="manager-list downloads-list">
        {downloads.length ? [...downloads].reverse().map((item) => {
          const percent = item.totalBytes > 0 ? Math.min(100, (item.receivedBytes / item.totalBytes) * 100) : 0;
          const complete = item.state === 'completed';
          const failed = item.state === 'interrupted' || item.state === 'cancelled';
          const meta = downloadFileMeta(item.filename);
          const Icon = meta.icon;
          const stateLabel = complete ? 'Fine' : item.state === 'cancelled' ? 'Annullato' : failed ? 'Interrotto' : item.paused ? 'In pausa' : 'In corso';
          const detail = complete
            ? `${meta.label} · ${formatBytes(item.receivedBytes)}`
            : failed
              ? meta.label
              : item.totalBytes > 0
                ? `${meta.label} · ${formatBytes(item.receivedBytes)} di ${formatBytes(item.totalBytes)}`
                : `${meta.label} · ${formatBytes(item.receivedBytes)}`;
          return <div className={`download-row ${complete ? 'is-complete' : failed ? 'is-failed' : ''}`} key={item.id}>
            <div className={`download-file-icon tone-${meta.tone}`}><Icon size={18} /></div>
            <div className="download-info"><strong title={item.filename}>{item.filename}</strong><small>{detail}</small>
              {!complete && !failed && <div className="download-progress"><span style={{ width: `${item.paused ? 100 : percent}%` }} /></div>}
            </div>
            <span className={`download-state ${complete ? 'is-complete' : failed ? 'is-failed' : ''}`}>{stateLabel}{item.state === 'progressing' && !item.paused ? ` · ${Math.round(percent)}%` : ''}</span>
            <div className="download-actions">
              {item.state === 'progressing' && <button className="icon-button" aria-label={item.paused ? 'Riprendi' : 'Pausa'} onClick={() => void window.umbrella.downloadAction(item.id, item.paused ? 'resume' : 'pause')}>{item.paused ? <Play size={15} /> : <Pause size={15} />}</button>}
              {complete && <><button className="icon-button" title="Apri file" onClick={() => void window.umbrella.downloadAction(item.id, 'open')}><ArrowUpRight size={15} /></button><button className="icon-button" title="Mostra nella cartella" onClick={() => void window.umbrella.downloadAction(item.id, 'show')}><FolderOpen size={15} /></button></>}
              {!complete && !failed && <button className="icon-button danger-hover" title="Annulla" onClick={() => void window.umbrella.downloadAction(item.id, 'cancel')}><X size={15} /></button>}
              {failed && <RefreshCw size={15} className="muted-icon" />}
            </div>
          </div>;
        }) : <Empty icon={<Download size={20} />} title="Nessun download" detail="Quando scarichi un file, il trasferimento apparirà qui." />}
      </div>}
    </main>
  );
}

function Empty({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return <div className="empty-state"><span>{icon}</span><strong>{title}</strong><p>{detail}</p></div>;
}
