import { useCallback, useEffect, useState } from 'react';
import { Gauge, RefreshCw } from 'lucide-react';
import type { TabMemorySnapshot } from '../../electron/preload';

export default function TabMemoryPanel() {
  const [snapshot, setSnapshot] = useState<TabMemorySnapshot | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      setSnapshot(await window.umbrella.getTabMemory());
    } catch (error) {
      console.error('[Umbrella] Could not read the tab memory:', error);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 15000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const heaviest = Math.max(1, ...(snapshot?.tabs ?? []).map((tab) => tab.memoryMb));

  return (
    <div className="tab-memory">
      <div className="tab-memory-head">
        <span><Gauge size={14} /> Memoria per scheda</span>
        <strong>{snapshot ? `${snapshot.totalMb.toLocaleString('it-IT')} MB totali` : 'Lettura…'}</strong>
        <button
          className="tab-memory-refresh"
          type="button"
          onClick={() => void refresh()}
          disabled={busy}
          aria-label="Aggiorna la memoria delle schede"
          title="Aggiorna"
        >
          <RefreshCw size={13} className={busy ? 'vpn-spin' : ''} />
        </button>
      </div>
      {snapshot?.tabs.length ? (
        <ul className="tab-memory-list">
          {snapshot.tabs.map((tab) => (
            <li className={tab.suspended ? 'is-suspended' : ''} key={tab.id}>
              <span className="tab-memory-title" title={tab.title}>{tab.title}{tab.incognito ? ' · privata' : ''}</span>
              <span className="tab-memory-bar"><i style={{ width: `${Math.round((tab.memoryMb / heaviest) * 100)}%` }} /></span>
              <small>{tab.suspended ? 'sospesa' : `${tab.memoryMb} MB`}</small>
            </li>
          ))}
        </ul>
      ) : (
        <small className="setting-note">{snapshot ? 'Nessuna scheda aperta.' : 'Calcolo in corso…'}</small>
      )}
      <small className="setting-note">Valori del working set del processo di ogni scheda. Con molte schede aperte, abbassare la soglia di sospensione riduce il totale.</small>
    </div>
  );
}
