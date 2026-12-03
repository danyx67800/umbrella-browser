import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle, ArrowUpRight, BookOpen, Check, ChevronDown, ChevronUp,
  CircleAlert, Download, Globe2, LoaderCircle, LockKeyhole, MapPin, Plus,
  Power, ShieldCheck, Trash2, WifiOff
} from 'lucide-react';
import type { VpnStatus } from '../../electron/vpn';
import type { LanguageCode } from '../../electron/languages';
import { translate } from '../i18n';

type GuideStep = {
  key: string;
  title: string;
  body: string;
  done: boolean;
  action?: () => void;
  actionLabel?: string;
};

function stateCopy(status: VpnStatus | null) {
  if (!status) return { caption: 'CONTROLLO IN CORSO', title: 'Verifica della VPN…', description: 'Controllo WireGuard e dello stato del tunnel.' };
  if (!status.supported) return { caption: 'NON DISPONIBILE', title: 'Funzione non supportata', description: status.error ?? 'La gestione integrata è disponibile su Windows.' };
  if (status.connected && status.handshakeVerified) return { caption: 'CONNESSIONE VERIFICATA', title: 'La VPN è connessa', description: 'WireGuard ha ricevuto un handshake recente dal server selezionato.' };
  if (status.connected) return { caption: 'TUNNEL ATTIVO · SERVER NON VERIFICATO', title: 'Interfaccia WireGuard attiva', description: 'Il tunnel è configurato, ma non è disponibile un handshake recente. Non possiamo confermare la risposta del server.' };
  if (status.connectionStalled) return { caption: 'SERVER NON RISPONDE', title: 'Connessione non riuscita', description: 'Il tunnel è stato avviato, ma non riceve risposta dal server. Interrompi il tentativo e prova un altro profilo.' };
  if (status.state === 'connecting') return { caption: 'CONNESSIONE IN CORSO', title: 'Avvio del tunnel…', description: 'Il servizio è partito; stiamo aspettando la risposta del server.' };
  if (!status.installed) return { caption: 'CONFIGURAZIONE NECESSARIA', title: 'Installa WireGuard', description: 'Umbrella usa il client ufficiale WireGuard per creare un tunnel VPN reale.' };
  if (!status.profiles.length) return { caption: 'CONFIGURAZIONE NECESSARIA', title: 'Importa un profilo VPN', description: 'Aggiungi un file .conf WireGuard del tuo provider gratuito.' };
  return { caption: 'NON CONNESSA', title: 'La connessione è inattiva', description: 'Seleziona un profilo e avvia il tunnel WireGuard.' };
}

export default function VpnPanel({ language }: { language: LanguageCode }) {
  const t = (text: string) => translate(language, text);
  const [status, setStatus] = useState<VpnStatus | null>(null);
  const [selectedId, setSelectedId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [removingId, setRemovingId] = useState('');
  const [guideOpen, setGuideOpen] = useState(false);
  const guideInitialized = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const next = await window.umbrella.getVpnState();
      if (!next) return;
      setStatus(next);
      setSelectedId((current) => {
        if (next.activeProfileId && next.profiles.some((profile) => profile.id === next.activeProfileId)) return next.activeProfileId;
        if (current && next.profiles.some((profile) => profile.id === current)) return current;
        return next.profiles[0]?.id ?? '';
      });
    } catch (error) {
      console.error('[Umbrella] Impossibile leggere lo stato VPN:', error);
      setMessage(t('Non riesco a leggere lo stato della VPN. Riprova.'));
    }
  }, [language]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  // Open the guide on first load only when the VPN still needs configuring.
  useEffect(() => {
    if (guideInitialized.current || !status) return;
    guideInitialized.current = true;
    setGuideOpen(!status.installed || status.profiles.length === 0);
  }, [status]);

  const stateText = stateCopy(status);
  const copy = { caption: t(stateText.caption), title: t(stateText.title), description: t(stateText.description) };
  const isConnected = !!status?.handshakeVerified;
  const isTunnelActive = !!status?.connected;
  const isUnverified = isTunnelActive && !isConnected;
  const isStalled = !!status?.connectionStalled;
  const isConnecting = status?.state === 'connecting' && !isStalled;
  const StatusIcon = isConnected ? ShieldCheck : isUnverified || isStalled ? AlertTriangle : isConnecting ? LoaderCircle : WifiOff;

  const importProfile = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.umbrella.importVpnProfile();
      setMessage(t(result.message));
      await refresh();
      if (result.profile) setSelectedId(result.profile.id);
    } catch (error) {
      console.error('[Umbrella] Importazione WireGuard non riuscita:', error);
      setMessage(t('Non è stato possibile importare il profilo. Controlla il file .conf.'));
    } finally { setBusy(false); }
  };

  const connect = async () => {
    if (!selectedId || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.umbrella.connectVpn(selectedId);
      setMessage(t(result.message));
      await refresh();
    } catch (error) {
      console.error('[Umbrella] Connessione WireGuard non riuscita:', error);
      setMessage(t('Non è stato possibile avviare WireGuard. Verifica l’installazione e i permessi.'));
    } finally { setBusy(false); }
  };

  const disconnect = async () => {
    if (busy) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await window.umbrella.disconnectVpn();
      setMessage(t(result.message));
      await refresh();
    } catch (error) {
      console.error('[Umbrella] Disconnessione WireGuard non riuscita:', error);
      setMessage(t('Non è stato possibile disconnettere WireGuard.'));
    } finally { setBusy(false); }
  };

  const removeProfile = async (id: string) => {
    if (busy) return;
    setBusy(true);
    setRemovingId(id);
    setMessage('');
    try {
      const result = await window.umbrella.removeVpnProfile(id);
      setMessage(t(result.message));
      await refresh();
    } catch (error) {
      console.error('[Umbrella] Rimozione profilo VPN non riuscita:', error);
      setMessage(t('Non è stato possibile rimuovere il profilo.'));
    } finally { setBusy(false); setRemovingId(''); }
  };

  const openProvider = (target: 'wireguard' | 'proton') => {
    void window.umbrella.openVpnProvider(target).then((opened) => {
      if (!opened) setMessage(t('Impossibile aprire la pagina richiesta.'));
    }).catch(() => setMessage(t('Impossibile aprire la pagina richiesta.')));
  };

  const hasProfile = !!status?.profiles.length;
  const guideSteps: GuideStep[] = [
    {
      key: 'wireguard',
      title: t('1. Installa WireGuard per Windows'),
      body: t('Umbrella usa il client ufficiale WireGuard: senza di lui il tunnel non può essere creato.'),
      done: !!status?.installed,
      action: () => openProvider('wireguard'),
      actionLabel: t('Apri wireguard.com/install')
    },
    {
      key: 'account',
      title: t('2. Crea un account Proton VPN Free'),
      body: t('La registrazione è gratuita e non richiede carta di pagamento.'),
      done: hasProfile,
      action: () => openProvider('proton'),
      actionLabel: t('Apri protonvpn.com/free-vpn')
    },
    {
      key: 'config',
      title: t('3. Genera il file WireGuard (.conf)'),
      body: t('Nell’account Proton apri Account → Download → WireGuard configuration, scegli un server del piano Free (es. Paesi Bassi), crea la configurazione e scarica il file.'),
      done: hasProfile
    },
    {
      key: 'import',
      title: t('4. Importa il .conf in Umbrella'),
      body: t('Premi Importa configurazione in questo pannello e seleziona il file appena scaricato.'),
      done: hasProfile,
      action: status?.installed ? () => void importProfile() : undefined,
      actionLabel: t('Importa configurazione')
    },
    {
      key: 'connect',
      title: t('5. Connetti e autorizza Windows'),
      body: t('Seleziona il profilo e premi Connetti VPN: Windows chiederà una volta l’autorizzazione amministrativa per creare il servizio del tunnel.'),
      done: !!status?.handshakeVerified
    }
  ];
  const guideDone = guideSteps.filter((step) => step.done).length;

  return (
    <section className="vpn-panel" aria-labelledby="vpn-panel-title">
      <div className="vpn-intro-row">
        <div className="vpn-brand-icon"><Globe2 size={16} /></div>
        <div className="vpn-intro-copy">
          <span className="vpn-eyebrow">{t('PRIVACY DI RETE')}</span>
          <h2 id="vpn-panel-title">Umbrella VPN</h2>
        </div>
        <span className="vpn-protocol-badge">WIREGUARD</span>
      </div>

      <div className={`vpn-status-card ${isConnected ? 'is-connected' : isUnverified ? 'is-unverified' : isStalled ? 'is-stalled' : isConnecting ? 'is-connecting' : ''}`} aria-live="polite">
        <div className="vpn-status-orbit" aria-hidden="true">
          <div className="vpn-status-orbit-inner"><StatusIcon size={25} strokeWidth={1.7} className={isConnecting ? 'vpn-spin' : ''} /></div>
        </div>
        <span className="vpn-status-caption"><i /> {copy.caption}</span>
        <h3>{copy.title}</h3>
        <p>{copy.description}</p>
        {isTunnelActive || isStalled ? (
          <button className="vpn-connect-button is-disconnect" type="button" disabled={busy} onClick={() => void disconnect()}>
            {busy ? <LoaderCircle size={15} className="vpn-spin" /> : <Power size={15} />}
            {busy ? t('Interruzione…') : isStalled ? t('Interrompi tentativo') : t('Disconnetti VPN')}
          </button>
        ) : status?.installed && status.profiles.length > 0 ? (
          <button className="vpn-connect-button" type="button" disabled={busy || !selectedId || isConnecting} onClick={() => void connect()}>
            {busy || isConnecting ? <LoaderCircle size={15} className="vpn-spin" /> : <Power size={15} />}
            {busy ? t('Avvio…') : isConnecting ? t('Connessione in corso…') : t('Connetti VPN')}
          </button>
        ) : !status?.installed && status?.supported ? (
          <button className="vpn-connect-button" type="button" disabled={busy} onClick={() => openProvider('wireguard')}>
            <Download size={15} /> {t('Scarica WireGuard')}
          </button>
        ) : status?.supported ? (
          <button className="vpn-connect-button" type="button" disabled={busy} onClick={() => void importProfile()}>
            <Plus size={15} /> {t('Importa configurazione')}
          </button>
        ) : null}
      </div>

      {status?.supported && status.profiles.length > 0 && (
        <div className="vpn-location-section">
          <div className="vpn-section-heading">
            <div>
              <span className="vpn-section-label">{t('PROFILO VPN')}</span>
              <strong><MapPin size={13} /> {t('Scegli un server importato')}</strong>
            </div>
            <button className="vpn-add-profile" type="button" onClick={() => void importProfile()} disabled={busy} aria-label={t('Importa un altro profilo WireGuard')}>
              <Plus size={13} /> {t('Aggiungi')}
            </button>
          </div>
          <div className="vpn-profile-list">
            {status.profiles.map((profile) => (
              <div className={`vpn-profile-row ${selectedId === profile.id ? 'is-selected' : ''}`} key={profile.id}>
                <button className="vpn-profile-select" type="button" onClick={() => setSelectedId(profile.id)} disabled={isTunnelActive || isConnecting || isStalled || busy} aria-pressed={selectedId === profile.id}>
                  <span className="vpn-profile-flag">{profile.country?.flag ?? '🌐'}</span>
                  <span className="vpn-profile-copy">
                    <strong>{profile.name}</strong>
                    <small>{profile.country?.name ?? profile.endpoint}</small>
                  </span>
                  {selectedId === profile.id && <Check size={14} className="vpn-profile-check" />}
                </button>
                <button className="vpn-profile-remove" type="button" onClick={() => void removeProfile(profile.id)} disabled={busy || isTunnelActive || isConnecting || isStalled} aria-label={`${t('Rimuovi il profilo')} ${profile.name}`} title={t('Rimuovi profilo')}>
                  {removingId === profile.id ? <LoaderCircle size={13} className="vpn-spin" /> : <Trash2 size={13} />}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="vpn-details-grid">
        <div className="vpn-detail-card">
          <span><Globe2 size={13} /> {t('IP pubblico')}</span>
          <strong>{status?.externalIp ?? (isConnected ? t('Verifica in corso…') : isUnverified ? t('Handshake non verificato') : t('Non connessa'))}</strong>
        </div>
        <div className="vpn-detail-card">
          <span><ShieldCheck size={13} /> {t('Protocollo')}</span>
          <strong>{status?.installed ? 'WireGuard' : t('Non configurato')}</strong>
        </div>
      </div>

      {!status?.installed && status?.supported && (
        <div className="vpn-setup-links">
          <button type="button" onClick={() => openProvider('proton')}><Globe2 size={13} /> {t('Crea un profilo gratuito Proton')} <ArrowUpRight size={12} /></button>
        </div>
      )}
      {status?.installed && status.profiles.length === 0 && (
        <div className="vpn-free-note">
          <div className="vpn-free-note-icon"><Check size={14} /></div>
          <div>
            <strong>{t('Puoi iniziare senza pagare')}</strong>
            <p>{t('Proton VPN offre un piano gratuito. Crea un profilo WireGuard dal tuo account e importalo qui.')}</p>
          </div>
          <button className="vpn-note-link" type="button" onClick={() => openProvider('proton')} aria-label={t('Apri Proton VPN Free')}><ArrowUpRight size={14} /></button>
        </div>
      )}
      {status?.supported && (
        <div className={`vpn-guide ${guideOpen ? 'is-open' : ''}`}>
          <button className="vpn-guide-toggle" type="button" onClick={() => setGuideOpen((open) => !open)} aria-expanded={guideOpen} aria-controls="vpn-guide-steps">
            <BookOpen size={13} />
            <span>{t('Come attivare la VPN')}</span>
            <small>{guideDone}/{guideSteps.length}</small>
            {guideOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </button>
          {guideOpen && (
            <ol className="vpn-guide-steps" id="vpn-guide-steps">
              {guideSteps.map((step, index) => (
                <li className={`vpn-guide-step ${step.done ? 'is-done' : ''}`} key={step.key}>
                  <span className="vpn-guide-step-index" aria-hidden="true">{step.done ? <Check size={10} /> : index + 1}</span>
                  <div className="vpn-guide-step-body">
                    <strong>{step.title}</strong>
                    <p>{step.body}</p>
                    {step.action && !step.done && (
                      <button className="vpn-guide-step-action" type="button" disabled={busy} onClick={step.action}>
                        {step.actionLabel} <ArrowUpRight size={11} />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
      {status?.warning && <div className="vpn-warning"><AlertTriangle size={14} /><span>{t(status.warning)}</span></div>}
      {status?.error && <div className="vpn-error"><CircleAlert size={14} /><span>{t(status.error)}</span></div>}
      {message && <p className="vpn-message" role="status">{message}</p>}

      <div className="vpn-disclaimer">
        <LockKeyhole size={12} />
        <span>{t('VPN di sistema: il profilo instrada il traffico di Windows, non solo Umbrella. Nessun Kill Switch dedicato.')}</span>
      </div>
    </section>
  );
}
