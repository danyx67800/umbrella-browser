import { useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react';
import {
  ArrowUpRight, BookmarkPlus, Pencil, Plus, Search, Trash2, X
} from 'lucide-react';
import type { StartPageShortcut } from '../../runtime/storage.ts';
import type { StartPageClockPosition, StartPageSearchIcon } from '../../runtime/storage.ts';
import type { LanguageCode } from '../../runtime/languages.ts';
import { translate } from '../i18n.ts';

type Props = {
  language: LanguageCode;
  shortcuts: StartPageShortcut[];
  onSearch: (value: string) => void;
  onOpen: (url: string) => void;
  onAddShortcut: (title: string, url: string) => Promise<{ ok: boolean; reason?: string }>;
  onUpdateShortcut: (id: string, title: string, url: string) => Promise<{ ok: boolean; reason?: string }>;
  onRemoveShortcut: (id: string) => Promise<boolean>;
  onSettings: () => void;
  wallpaperUrl: string | null;
  clockVisible: boolean;
  clockPosition: StartPageClockPosition;
  searchIcon: StartPageSearchIcon;
  clockColor: string;
  shortcutsVisible: boolean;
  footerVisible: boolean;
  footerText: string;
  preview?: boolean;
};

function Clock({ color, language }: { color: string; language: LanguageCode }) {
  const [now, setNow] = useState(() => new Date());
  const locale = { it: 'it-IT', en: 'en-US', de: 'de-DE', fr: 'fr-FR', es: 'es-ES' }[language];
  const timeFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), [locale]);
  const secondsFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { second: '2-digit' }), [locale]);
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }), [locale]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const time = timeFormatter.format(now);
  const seconds = secondsFormatter.format(now);
  const date = dateFormatter.format(now);
  const greeting = translate(language, now.getHours() < 12 ? 'BUONGIORNO' : now.getHours() < 18 ? 'BUON POMERIGGIO' : 'BUONA SERATA');

  return (
    <>
      <div className="clock-greeting">{greeting}</div>
      <div className="clock-face" aria-label={`Sono le ${time}`}>
        <span className="clock-time" style={{ color }}>{time}</span>
        <span className="clock-seconds">{seconds}</span>
      </div>
      <div className="clock-date">{date}</div>
    </>
  );
}

export default function StartPage({ language, shortcuts, onSearch, onOpen, onAddShortcut, onUpdateShortcut, onRemoveShortcut, onSettings, wallpaperUrl, clockVisible, clockPosition, searchIcon, clockColor, shortcutsVisible, footerVisible, footerText, preview = false }: Props) {
  const t = (text: string) => translate(language, text);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [editingShortcut, setEditingShortcut] = useState<StartPageShortcut | null>(null);
  const [contextMenu, setContextMenu] = useState<{ shortcut: StartPageShortcut; x: number; y: number } | null>(null);
  const [shortcutFeedback, setShortcutFeedback] = useState('');
  const visibleShortcuts = useMemo(() => shortcuts.slice(0, 4), [shortcuts]);

  useEffect(() => {
    if (!contextMenu) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setContextMenu(null);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [contextMenu]);

  const closeShortcutDialog = () => {
    setAdding(false);
    setEditingShortcut(null);
    setTitle('');
    setUrl('');
    setShortcutFeedback('');
  };

  const openAddDialog = () => {
    setEditingShortcut(null);
    setTitle('');
    setUrl('');
    setShortcutFeedback('');
    setAdding(true);
  };

  const openShortcutContextMenu = (event: MouseEvent<HTMLButtonElement>, shortcut: StartPageShortcut) => {
    event.preventDefault();
    event.stopPropagation();
    setShortcutFeedback('');
    setContextMenu({
      shortcut,
      x: Math.max(8, Math.min(event.clientX, window.innerWidth - 196)),
      y: Math.max(8, Math.min(event.clientY, window.innerHeight - 92))
    });
  };

  const editShortcut = () => {
    if (!contextMenu) return;
    setEditingShortcut(contextMenu.shortcut);
    setTitle(contextMenu.shortcut.title);
    setUrl(contextMenu.shortcut.url);
    setShortcutFeedback('');
    setContextMenu(null);
    setAdding(true);
  };

  const removeShortcut = async () => {
    if (!contextMenu) return;
    const shortcut = contextMenu.shortcut;
    setContextMenu(null);
    setShortcutFeedback('');
    try {
      if (!await onRemoveShortcut(shortcut.id)) {
        setShortcutFeedback('Non è stato possibile rimuovere l’accesso rapido.');
      }
    } catch (error) {
      console.error('[Umbrella] Could not remove the start-page shortcut:', error);
      setShortcutFeedback('Non è stato possibile rimuovere l’accesso rapido.');
    }
  };

  const saveShortcut = async (event: FormEvent) => {
    event.preventDefault();
    if (!title.trim() || !url.trim()) return;
    const normalized = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
    try {
      const result = editingShortcut
        ? await onUpdateShortcut(editingShortcut.id, title.trim(), normalized)
        : await onAddShortcut(title.trim(), normalized);
      if (!result.ok) {
        setShortcutFeedback(result.reason === 'duplicate'
          ? 'Questo accesso rapido esiste già.'
          : result.reason === 'limit'
            ? 'Puoi aggiungere al massimo 4 accessi rapidi.'
            : 'Controlla l’indirizzo web e riprova.');
        return;
      }
      closeShortcutDialog();
    } catch (error) {
      console.error('[Umbrella] Could not save the start-page shortcut:', error);
      setShortcutFeedback('Non è stato possibile salvare l’accesso rapido.');
    }
  };

  return (
    <main className={`start-page ${preview ? 'start-page-preview' : ''}`}>
      <div className={`start-backdrop ${wallpaperUrl ? 'has-custom-wallpaper' : ''}`} style={wallpaperUrl ? { backgroundImage: `url("${wallpaperUrl}")` } : undefined} aria-hidden="true" />
      <div className="start-atmosphere" aria-hidden="true" />

      <div className="start-content">
        {clockVisible && <div className={`start-clock clock-position-${clockPosition}`}><Clock color={clockColor} language={language} /></div>}

        <form className="home-search" onSubmit={(event) => { event.preventDefault(); onSearch(query); }}>
          {searchIcon === 'umbrella'
            ? <img className="start-search-brand" src="./assets/umbrella.png" alt="" />
            : <Search className="start-search-brand" size={24} aria-hidden="true" />}
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('Cerca sul web...')}
            aria-label={t('Cerca con DuckDuckGo o inserisci un indirizzo')}
          />
          <span className="search-provider">DUCKDUCKGO</span>
          <button type="submit" aria-label={t('Cerca')}><ArrowUpRight size={18} /></button>
        </form>

        {shortcutsVisible &&         <section className="shortcuts-section" aria-label={t('Accessi rapidi')}>
          <div className="shortcut-grid">
            {visibleShortcuts.map((item) => (
              <button
                className="shortcut-card"
                key={item.id}
                onClick={() => onOpen(item.url)}
                onContextMenu={(event) => openShortcutContextMenu(event, item)}
                title={item.url}
              >
                <span className="shortcut-icon saved"><Search size={23} strokeWidth={1.7} /></span>
                <span className="shortcut-title">{item.title}</span>
                <ArrowUpRight className="shortcut-open" size={13} />
              </button>
            ))}
            {visibleShortcuts.length < 4 && <button className="shortcut-card add-shortcut" onClick={openAddDialog}>
              <span className="shortcut-icon add"><Plus size={25} strokeWidth={1.6} /></span>
              <span className="shortcut-title">{t('Aggiungi')}</span>
            </button>}
          </div>
        </section>}
      </div>

      {footerVisible && <div className="start-footer">
        {footerText && <span>“{footerText}”</span>}
        <small>— UMBRELLA</small>
      </div>}

      {!preview && <button className="start-settings-button" onClick={onSettings} aria-label={t('Apri personalizzazione')} title={t('Personalizza Umbrella')}>
        <Pencil size={19} strokeWidth={1.8} />
      </button>}

      {contextMenu && <div
        className="shortcut-context-backdrop"
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) setContextMenu(null);
        }}
        onContextMenu={(event) => event.preventDefault()}
      >
        <div
          className="shortcut-context-menu"
          role="menu"
          aria-label={`${t('Opzioni per')} ${contextMenu.shortcut.title}`}
          style={{ left: contextMenu.x, top: contextMenu.y }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <button role="menuitem" onClick={editShortcut}><Pencil size={15} /> {t('Modifica')}</button>
          <button className="remove-shortcut-action" role="menuitem" onClick={() => void removeShortcut()}><Trash2 size={15} /> {t('Rimuovi')}</button>
        </div>
      </div>}

      {!adding && shortcutFeedback && <div className="shortcut-feedback" role="status">{shortcutFeedback}</div>}

      {adding && <div className="modal-backdrop" onClick={closeShortcutDialog}>
        <form className="dialog-card" onSubmit={saveShortcut} onClick={(event) => event.stopPropagation()}>
          <div className="dialog-head"><div><span className="dialog-kicker">{t('PERSONALIZZA')}</span><h2>{t(editingShortcut ? 'Modifica accesso rapido' : 'Nuovo accesso rapido')}</h2></div><button type="button" className="icon-button" onClick={closeShortcutDialog} aria-label={t('Chiudi')}><X size={17} /></button></div>
          <label>{t('Nome')}<input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('Es. Il mio sito')} required /></label>
          <label>{t('Indirizzo web')}<input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="esempio.com" required /></label>
          {shortcutFeedback && <small className="shortcut-dialog-feedback" role="alert">{shortcutFeedback}</small>}
          <div className="dialog-actions"><button type="button" className="button-quiet" onClick={closeShortcutDialog}>{t('Annulla')}</button><button type="submit" className="button-primary"><BookmarkPlus size={15} /> {t(editingShortcut ? 'Salva modifiche' : 'Salva accesso')}</button></div>
        </form>
      </div>}
    </main>
  );
}
