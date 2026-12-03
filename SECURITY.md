# Note di sicurezza — Umbrella 0.5.0 (in sviluppo)

## Protezioni e isolamento

- Le pagine remote non ricevono integrazione Node.js.
- `contextIsolation`, `sandbox` e `webSecurity` sono abilitati; le API della UI passano attraverso il preload e IPC.
- La navigazione web standard è limitata a HTTP/HTTPS; i popup sono gestiti dal processo principale.
- Le sessioni private usano partizioni in memoria; i download privati sono visibili solo in modalità privata e la sessione viene svuotata dopo la chiusura della scheda e il completamento degli eventuali download.
- Le estensioni richiedono conferma dell'utente e possono essere caricate solo da cartelle estratte Manifest V3 nella sessione persistente normale. Installare solo estensioni attendibili.
- Il blocco annunci usa liste di filtri scaricate e conservate in cache locale; al primo avvio necessita di rete e, se non esiste una cache valida, la protezione può non essere disponibile.

## IPC e finestre renderer

- Le richieste IPC sono accettate solo dalla finestra Umbrella principale o dai canali esplicitamente autorizzati del popup toolbar.
- Il frame mittente deve essere il frame principale e l'URL deve corrispondere al documento renderer locale (o all'esatto documento del server Vite configurato in sviluppo).
- La navigazione del renderer principale e del popup verso documenti esterni viene bloccata. Le schede web remote non condividono il preload dell'interfaccia.
- Il popup toolbar può usare solo un insieme ristretto di canali IPC; l'aggiornamento delle impostazioni dal popup è limitato all'interruttore AdBlock.

## Audit delle dipendenze

- Verifica eseguita nella CI Windows del 3 dicembre 2026: `npm audit --omit=dev` ha riportato **0 vulnerabilità** nella dependency tree di produzione/runtime.
- L'audit completo ha riportato **7 pacchetti vulnerabili** nelle dipendenze di sviluppo e packaging: 1 high (`tar`) e 6 moderate legati alla catena Electron Builder/`minimatch`. L'override di `cross-spawn` è già presente nel lockfile e non compare nel report corrente.
- Questi risultati riguardano il toolchain di sviluppo/build e non dimostrano una vulnerabilità nelle dipendenze runtime distribuite. Restano comunque da trattare prima di un flusso di build affidabile: `tar` 8 introduce modifiche API non retrocompatibili e `minimatch` 11 è ESM-only; non vanno forzati con override finché la versione stabile di Electron Builder non li supporta.
- La CI conserva due report JSON distinti, uno completo e uno senza devDependencies.

## Importazione dati da browser

- La scansione dei profili viene eseguita localmente nel processo principale e non carica l'elenco su servizi esterni.
- Per percorsi personalizzati, la cartella viene scelta tramite il dialogo nativo Electron; il renderer riceve solo un identificatore hash e le informazioni del profilo, non il percorso assoluto.
- L'interfaccia riceve identificatori hash per i profili, non percorsi assoluti.
- Preferiti Chromium vengono letti dal file `Bookmarks`; preferiti e cronologia Gecko vengono letti da `places.sqlite`; la cronologia Chromium viene letta da `History`.
- Per SQLite, Umbrella crea una copia temporanea del database e degli eventuali file `-wal`/`-shm`, interroga la copia e rimuove la cartella temporanea. Il database sorgente non viene aperto in scrittura.
- Umbrella non legge né trasferisce password, carte di pagamento, cookie, token/sessioni di accesso, estensioni o schede aperte.
- È consigliato chiudere il vecchio browser prima dell'importazione, per ridurre il rischio di leggere un archivio in aggiornamento.

## Registrazione browser predefinito Windows

- Le capacità di Umbrella vengono registrate nell'hive `HKEY_CURRENT_USER`, senza richiedere privilegi amministrativi per scrivere nelle chiavi del profilo utente.
- La registrazione crea ProgID e associazioni per HTTP/HTTPS e HTML, poi apre le impostazioni di Windows.
- Umbrella non modifica le chiavi protette `UserChoice` e non tenta di forzare il browser predefinito. Windows richiede all'utente di confermare la scelta.
- Il controllo dello stato verifica separatamente le associazioni effettive HTTP e HTTPS.

## VPN WireGuard

- Il renderer non può scegliere liberamente percorsi o avviare processi: importa profili tramite dialogo nativo e invoca azioni IPC controllate dal processo principale.
- La configurazione è limitata a direttive WireGuard dichiarative; direttive personalizzate come `PostUp` e `PostDown` vengono rifiutate.
- I profili WireGuard archiviati da Umbrella sono cifrati tramite `safeStorage` e la protezione Windows DPAPI. I profili legacy in chiaro vengono migrati solo dopo verifica della copia cifrata; se la cifratura non è disponibile, Umbrella conserva la copia legacy e avvisa l'utente, ma non importa nuovi profili.
- Per installare il servizio WireGuard viene creato `vpn/active/UmbrellaVPN.conf.dpapi` nel formato nativo WireGuard per Windows: DPAPI protegge il contenuto a livello macchina e usa il nome del tunnel come descrizione verificata da WireGuard. Umbrella verifica il round-trip prima di avviare il servizio e non scrive una copia temporanea .conf in chiaro su disco.
- Il file .conf.dpapi e gli eventuali file di lavoro legacy vengono eliminati solo dopo una conferma di arresto del servizio da Windows. Se lo stato del servizio è sconosciuto, Umbrella conserva i file per sicurezza. La directory dati per utente deve mantenere le ACL Windows predefinite e non va condivisa.
- Attivazione e disattivazione invocano il client ufficiale WireGuard con elevazione amministrativa di Windows. Le route effettive dipendono dal profilo importato.
- La sola presenza del servizio non è sufficiente: Umbrella distingue un adattatore attivo da un peer verificato e mostra lo stato verificato solo con un handshake recente. Se l'adattatore è attivo ma l'handshake non è disponibile, il pannello lo segnala e mantiene la possibilità di disconnettere. L'IP pubblico viene consultato tramite un endpoint esterno solo dopo un handshake recente del peer.
- Non è implementato un Kill Switch dedicato; la funzionalità non deve essere descritta come protezione garantita contro la perdita del tunnel.

## Limiti aperti

Restano da valutare: UI completa per certificati/interstitial di sicurezza, aggiornamento programmato dei filtri, safe browsing, protezione del file temporaneo WireGuard durante l'attività del tunnel, firma degli installer/aggiornamenti, audit di penetrazione e test runtime automatizzati su Windows.

Prima della distribuzione pubblica, seguire la checklist ufficiale di sicurezza Electron: https://www.electronjs.org/docs/latest/tutorial/security
