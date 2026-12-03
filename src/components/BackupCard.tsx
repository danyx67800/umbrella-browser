import { useState } from 'react';
import { FileDown, FileUp, ShieldCheck } from 'lucide-react';

export default function BackupCard() {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const run = async (action: 'export' | 'import') => {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    try {
      const result = action === 'export'
        ? await window.umbrella.exportBackup()
        : await window.umbrella.importBackup();
      setFeedback(result.message);
    } catch (error) {
      console.error('[Umbrella] Backup non riuscito:', error);
      setFeedback('Operazione non riuscita.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="settings-card">
      <h3>Backup cifrato locale</h3>
      <p>Un unico file con impostazioni, preferiti, cronologia, accessi rapidi e profili VPN.</p>
      <div className="settings-button-row">
        <button className="button-primary" onClick={() => void run('export')} disabled={busy}>
          <FileDown size={15} /> Esporta backup
        </button>
        <button className="button-quiet" onClick={() => void run('import')} disabled={busy}>
          <FileUp size={15} /> Importa backup
        </button>
      </div>
      {feedback && <small className="setting-note" role="status">{feedback}</small>}
      <small className="setting-note">
        <ShieldCheck size={12} /> Il file è cifrato con la chiave di Windows dell'utente corrente (DPAPI): si riapre solo su questo account, e senza la chiave è illeggibile.
      </small>
    </section>
  );
}
