import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, ExternalLink, FileUp, Monitor, Moon, ShieldCheck, Sun } from 'lucide-react';
import type { AppSettings } from '../../electron/storage';
import type { DefaultBrowserResult } from '../../electron/preload';
import type { VpnStatus } from '../../electron/vpn';
import type { LanguageCode } from '../../electron/languages';
import { translate } from '../i18n';
import LanguageSelect from './LanguageSelect';

type Theme = AppSettings['theme'];
type Props = {
  initialTheme: Theme;
  initialLanguage: LanguageCode;
  importFeedback: string;
  onOpenImport: () => void;
  onImportFile: () => Promise<void>;
  onLanguageChange: (language: LanguageCode) => Promise<void>;
  onThemeChange: (theme: Theme) => Promise<void>;
  onComplete: (theme: Theme) => Promise<void>;
};

const steps = ['Importa dati', 'Browser predefinito', 'VPN', 'Tema'];

export default function Onboarding({ initialTheme, initialLanguage, importFeedback, onOpenImport, onImportFile, onLanguageChange, onThemeChange, onComplete }: Props) {
  const [step, setStep] = useState(0);
  const [theme, setTheme] = useState(initialTheme);
  const [language, setLanguage] = useState(initialLanguage);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [defaultStatus, setDefaultStatus] = useState<DefaultBrowserResult | null>(null);
  const [vpnStatus, setVpnStatus] = useState<VpnStatus | null>(null);
  const themeChangeRequest = useRef(0);
  const lastStep = steps.length - 1;
  const t = (text: string) => translate(language, text);

  useEffect(() => setLanguage(initialLanguage), [initialLanguage]);
  useEffect(() => setTheme(initialTheme), [initialTheme]);

  useEffect(() => {
    let mounted = true;
    void window.umbrella.getVpnState().then((value) => {
      if (mounted) setVpnStatus(value);
    }).catch(() => { /* the VPN panel stays optional */ });
    return () => { mounted = false; };
  }, [step]);

  useEffect(() => {
    let mounted = true;
    void window.umbrella.checkDefaultBrowser().then((result) => {
      if (mounted) setDefaultStatus(result);
    }).catch(() => {
      if (mounted) setDefaultStatus({ registered: false, isDefault: false, settingsOpened: false });
    });
    return () => { mounted = false; };
  }, []);

  const openDefaultSettings = async () => {
    setBusy(true);
    setFeedback('');
    try {
      const result = await window.umbrella.setDefaultBrowser();
      setDefaultStatus(result);
      setFeedback(result.isDefault
        ? t('Umbrella risulta già il browser predefinito.')
        : result.settingsOpened
          ? t('Nelle Impostazioni di Windows cerca Umbrella e selezionalo per HTTP e HTTPS. Poi torna qui e premi “Verifica”.')
          : t(result.message || 'Non è stato possibile aprire le impostazioni. Puoi cercare Umbrella manualmente nelle app predefinite.'));
    } catch (error) {
      console.error('[Umbrella] Could not register default browser:', error);
      setFeedback(t('Non è stato possibile registrare Umbrella. Prova ad aprire manualmente le app predefinite di Windows.'));
    } finally {
      setBusy(false);
    }
  };

  const verifyDefault = async () => {
    setBusy(true);
    try {
      const result = await window.umbrella.checkDefaultBrowser();
      setDefaultStatus(result);
      setFeedback(result.isDefault
        ? t('Perfetto: Umbrella è il browser predefinito.')
        : t('Windows non ha ancora assegnato entrambi i protocolli a Umbrella. Apri le impostazioni e seleziona HTTP e HTTPS.'));
    } catch {
      setFeedback(t('Non è stato possibile verificare lo stato del browser predefinito.'));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setBusy(true);
    try {
      await onComplete(theme);
    } catch (error) {
      console.error('[Umbrella] Could not complete first-run setup:', error);
      setFeedback(t('Non è stato possibile salvare le impostazioni. Riprova.'));
      setBusy(false);
    }
  };

  const selectTheme = (nextTheme: Theme) => {
    const requestId = ++themeChangeRequest.current;
    setTheme(nextTheme);
    setFeedback('');
    void onThemeChange(nextTheme).catch((error: unknown) => {
      console.error('[Umbrella] Could not preview the selected theme:', error);
      if (requestId !== themeChangeRequest.current) return;
      setTheme(initialTheme);
      setFeedback(t('Non è stato possibile applicare il tema selezionato.'));
    });
  };

  return (
    <div className="onboarding-backdrop">
      <section className="onboarding-card" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
        <div className="onboarding-brand"><span className="onboarding-mark"><img src="./assets/umbrella.png" alt="" /></span><span>UMBRELLA</span><span className="onboarding-brand-status" /></div>
        <LanguageSelect id="onboarding-language" language={language} className="onboarding-language" onChange={(next) => {
          setLanguage(next);
          setFeedback('');
          void onLanguageChange(next).catch((error: unknown) => {
            console.error('[Umbrella] Could not save the selected language:', error);
            setFeedback('Non è stato possibile salvare la lingua.');
          });
        }} />
        <p className="onboarding-kicker">{t('CONFIGURAZIONE INIZIALE')}</p>
        <h1 id="onboarding-title">{t(step === 0 ? 'Porta i tuoi dati su Umbrella' : step === 1 ? 'Scegli il browser predefinito' : step === 2 ? 'La VPN, se ti serve' : 'Dai il tuo stile a Umbrella')}</h1>
        <p className="onboarding-description">
          {t(step === 0
            ? 'Importa i tuoi preferiti e la cronologia dai browser già presenti sul tuo PC. Puoi farlo anche in seguito dalle Impostazioni.'
            : step === 1
              ? 'Registra Umbrella tra le app browser disponibili. Windows ti chiederà di confermare la scelta: nessuna app può cambiarla al posto tuo.'
              : step === 2
                ? 'Umbrella non include server VPN: usa il client ufficiale WireGuard e un profilo del tuo provider. Puoi anche saltare questo passaggio e configurarla quando vuoi.'
                : 'Scegli l’aspetto dell’interfaccia e delle ricerche DuckDuckGo.')}
        </p>

        <div className="onboarding-steps" aria-label={`${t('Passaggio')} ${step + 1} ${t('di')} ${steps.length}`}>
          {steps.map((label, index) => (
            <div className={`onboarding-step ${index === step ? 'active' : index < step ? 'done' : ''}`} key={label}>
              <span>{index < step ? <Check size={12} /> : index + 1}</span>{t(label)}
            </div>
          ))}
        </div>

        {step === 0 && <div className="onboarding-content">
          <div className="onboarding-feature-icon"><FileUp size={20} /></div>
          <h2>{t('Importa da qualsiasi browser supportato')}</h2>
          <p>{t('Umbrella cerca i profili presenti sul PC: Chrome, Edge, Firefox, Brave, Opera, Opera GX, Vivaldi, Yandex, Chromium e altri profili compatibili.')}</p>
          <button className="button-primary onboarding-action" onClick={onOpenImport} disabled={busy}>
            <FileUp size={15} /> {t('Importa dati da un browser')}
          </button>
          {importFeedback && <p className="onboarding-import-success" role="status">{t(importFeedback)}</p>}
          <small>{t('Puoi trasferire preferiti e cronologia. Password, cookie e sessioni non vengono copiati.')}</small>
          <button className="onboarding-file-link" onClick={() => void onImportFile()} disabled={busy}>{t('Importa un file HTML/JSON invece')}</button>
        </div>}

        {step === 1 && <div className="onboarding-content">
          <div className={`onboarding-feature-icon ${defaultStatus?.isDefault ? 'is-success' : ''}`}>
            {defaultStatus?.isDefault ? <Check size={20} /> : <ExternalLink size={20} />}
          </div>
          <h2>{defaultStatus?.isDefault ? t('Umbrella è già predefinito') : t('Apri i link con Umbrella')}</h2>
          <p>{defaultStatus?.isDefault
            ? t('I link HTTP e HTTPS del sistema vengono già aperti da Umbrella.')
            : t('Faremo comparire Umbrella nella pagina delle app predefinite di Windows. Nella schermata che si apre seleziona Umbrella e assegna HTTP e HTTPS.')}</p>
          <button className="button-primary onboarding-action" onClick={() => void openDefaultSettings()} disabled={busy || defaultStatus?.isDefault}>
            <ExternalLink size={15} /> {busy ? t('Apertura…') : t('Apri impostazioni Windows')}
          </button>
          <button className="button-quiet onboarding-verify" onClick={() => void verifyDefault()} disabled={busy}>
            <ShieldCheck size={14} /> {t('Verifica browser predefinito')}
          </button>
          <small>{t("Windows mantiene il controllo dell'impostazione predefinita per proteggere le tue preferenze.")}</small>
        </div>}

        {step === 2 && <div className="onboarding-content">
          <div className={`onboarding-feature-icon ${vpnStatus?.connected ? 'is-success' : ''}`}>
            {vpnStatus?.connected ? <Check size={20} /> : <ShieldCheck size={20} />}
          </div>
          <h2>{vpnStatus?.connected ? t('VPN connessa') : vpnStatus?.installed ? t('Aggiungi un profilo VPN') : t('Serve il client WireGuard')}</h2>
          <p>{vpnStatus?.connected
            ? t('Il tunnel è attivo: il traffico di Windows passa dal server scelto.')
            : vpnStatus?.installed
              ? t('WireGuard è installato. Scarica un file .conf dal tuo account Proton Free e importalo qui sotto.')
              : t('Installa il client ufficiale WireGuard, poi crea un profilo gratuito Proton e importa il file .conf. Tre passaggi, cinque minuti.')}</p>
          <div className="onboarding-vpn-steps">
            <span className={vpnStatus?.installed ? 'is-done' : ''}>{t('1. Installa WireGuard')}</span>
            <span className={vpnStatus?.profiles.length ? 'is-done' : ''}>{t('2. Crea il profilo Proton Free')}</span>
            <span className={vpnStatus?.profiles.length ? 'is-done' : ''}>{t('3. Importa il file .conf')}</span>
          </div>
          <div className="settings-button-row">
            {!vpnStatus?.installed && <button className="button-primary" disabled={busy} onClick={() => void window.umbrella.openVpnProvider('wireguard')}>{t('Scarica WireGuard')}</button>}
            <button className="button-quiet" disabled={busy} onClick={() => void window.umbrella.openVpnProvider('proton')}>{t('Profilo Proton Free')}</button>
            {vpnStatus?.installed && <button className="button-quiet" disabled={busy} onClick={() => void window.umbrella.importVpnProfile().then(() => window.umbrella.getVpnState()).then(setVpnStatus)}>{t('Importa configurazione')}</button>}
          </div>
          <small>{t('La VPN è di sistema: instrada tutto il traffico di Windows, non solo Umbrella, e non ha un Kill Switch dedicato.')}</small>
        </div>}

        {step === lastStep && <div className="onboarding-content">
          <div className="onboarding-theme-options">
            {([
              { value: 'light', label: 'Chiaro', detail: 'Bianco', Icon: Sun },
              { value: 'dark', label: 'Scuro', detail: 'Notte', Icon: Moon },
              { value: 'system', label: 'Sistema', detail: 'Segue Windows', Icon: Monitor }
            ] as const).map(({ value, label, detail, Icon }) => (
              <button key={value} className={`onboarding-theme ${theme === value ? 'selected' : ''}`} onClick={() => selectTheme(value)}>
                <Icon size={18} /><strong>{t(label)}</strong><small>{t(detail)}</small>
                {theme === value && <Check size={14} />}
              </button>
            ))}
          </div>
          <p className="onboarding-theme-note">{t('Potrai cambiare queste preferenze in qualsiasi momento dalle impostazioni.')}</p>
        </div>}

        {feedback && <p className="onboarding-feedback" role="status">{feedback}</p>}

        <div className="onboarding-footer">
          {step < lastStep
            ? <button className="onboarding-skip" disabled={busy} onClick={() => { setFeedback(''); setStep((current) => current + 1); }}>
              {t(step === 0 ? 'Configura più tardi' : step === 2 ? 'Salta la VPN' : 'Continua senza cambiare')}
            </button>
            : <button className="onboarding-skip" disabled={busy} onClick={() => { setFeedback(''); setStep(lastStep - 1); }}>
              {t('Indietro')}
            </button>}
          {step < lastStep
            ? <button className="button-primary" disabled={busy} onClick={() => { setFeedback(''); setStep((current) => current + 1); }}>{t('Continua')} <ArrowRight size={14} /></button>
            : <button className="button-primary" disabled={busy} onClick={() => void finish()}>{busy ? t('Salvataggio…') : t('Inizia a navigare')} <ArrowRight size={14} /></button>}
        </div>
      </section>
    </div>
  );
}
