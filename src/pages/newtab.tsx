import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles/tokens.css';
import '../styles/global.css';
import StartPage from '../components/StartPage.tsx';
import { openPanel, shell, shellAvailable, type BridgeState } from '../bridge.ts';
import { resolveNavigation } from '../../runtime/navigation.ts';
import { translate } from '../i18n.ts';

function NewTab() {
  const [state, setState] = useState<BridgeState | null>(null);
  const [wallpaper, setWallpaper] = useState<string | null>(null);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      setState(await shell.getState());
      setWallpaper(await shell.getWallpaper());
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Umbrella non è raggiungibile.');
    }
  };

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { void load(); }, 5000);
    return () => window.clearInterval(timer);
  }, []);

  if (error) {
    return (
      <main className="shell-offline">
        <img src="./assets/umbrella.png" alt="" width={64} height={64} />
        <h1>Umbrella non è avviato</h1>
        <p>{error}</p>
        <p className="shell-offline-hint">Avvia Umbrella dall’app: la nuova scheda si collega al browser in esecuzione.</p>
        <button className="button-primary" onClick={() => void shellAvailable().then(() => load())}>Riprova</button>
      </main>
    );
  }

  if (!state) {
    return <main className="shell-offline"><p>{translate('it', 'Caricamento di Umbrella…')}</p></main>;
  }

  const settings = state.settings;
  const language = settings.language;

  return (
    <StartPage
      language={language}
      shortcuts={state.startPageShortcuts}
      wallpaperUrl={wallpaper}
      clockVisible={settings.startPageClockVisible}
      clockPosition={settings.startPageClockPosition}
      searchIcon={settings.startPageSearchIcon}
      clockColor={settings.startPageClockColor}
      shortcutsVisible={settings.startPageShortcutsVisible}
      footerVisible={settings.startPageFooterVisible}
      footerText={settings.startPageFooterText}
      preview={false}
      onSearch={(query) => window.location.assign(resolveNavigation(query, settings.theme))}
      onOpen={(url) => window.location.assign(url)}
      onSettings={() => void openPanel('settings')}
      onAddShortcut={async (title, url) => {
        const result = await shell.addStartPageShortcut(title, url);
        await load();
        return result;
      }}
      onUpdateShortcut={async (id, title, url) => {
        const result = await shell.updateStartPageShortcut(id, title, url);
        await load();
        return result;
      }}
      onRemoveShortcut={async (id) => {
        const removed = await shell.removeStartPageShortcut(id);
        await load();
        return removed;
      }}
    />
  );
}

createRoot(document.getElementById('root')!).render(<NewTab />);
