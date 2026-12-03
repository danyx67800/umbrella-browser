# UMBRELLA

**Umbrella 0.4.11** è un browser desktop Windows basato su **ungoogled-chromium**. Non usa più Electron: il motore è un build reale di ungoogled-chromium, avviato e controllato da un processo shell Node.js tramite il DevTools Protocol, mentre l'interfaccia Umbrella (nuova scheda, pannello, impostazioni, privacy, VPN) vive in un'estensione Manifest V3 caricata dal browser.

Il numero di versione resta **0.4.11** e le funzioni del prodotto restano le stesse; cambia il modo in cui sono realizzate. Il confronto puntuale è in [MIGRATION.md](MIGRATION.md).

## Architettura

```
Umbrella.cmd / npm start
        │
        ├── runtime/            shell Node 24 (nessun Electron)
        │     ├─ cli.ts         argomenti, istanza singola, ciclo di vita
        │     ├─ engine.ts      trova e avvia chrome.exe (ungoogled-chromium)
        │     ├─ browser.ts     schede, navigazione, sospensione, download (CDP)
        │     ├─ service.ts     stato, preferiti, cronologia, VPN, Discord, import
        │     ├─ adblock.ts     compilazione delle liste in regole DNR
        │     ├─ dialogs.ts     finestre native Windows (file, cartelle, salvataggio)
        │     ├─ default-browser.ts  registrazione nelle app predefinite
        │     └─ ipc.ts         RPC su 127.0.0.1 con token per l'estensione
        │
        ├── extension/          companion Manifest V3 (ID fisso)
        │     ├─ background.js  blocco annunci, eccezioni per sito, pannello laterale
        │     ├─ pages/         nuova scheda e pannello (React compilato)
        │     └─ rules/         ruleset declarativeNetRequest da EasyList/EasyPrivacy
        │
        └── chrome.exe          build ungoogled-chromium (non incluso nel repo)
```

Il profilo Chromium vive in `%LOCALAPPDATA%\Umbrella\profile`; i dati Umbrella (preferiti, cronologia, impostazioni, wallpaper, profili VPN) in `%LOCALAPPDATA%\Umbrella\data`. Il database della 0.4.x Electron viene adottato automaticamente al primo avvio, senza modificare l'originale.

## Requisiti

- Windows 10/11 x64.
- Node.js 24.
- Un build Windows x64 di **ungoogled-chromium** (cartella `chrome-win`.

## Avvio

```bash
npm install
npm run build
npm run engine:install     # scarica ungoogled-chromium portable nella cartella dati
npm start
```

`npm run engine:install` scarica l'ultimo archivio portable x64 dalla release di [ungoogled-chromium-windows](https://github.com/ungoogled-software/ungoogled-chromium-windows). In alternativa indica un build già presente:

```bash
set UMBRELLA_CHROMIUM=C:\ungoogled-chromium\chrome-win\chrome.exe
npm start
```

Controllo dello stato:

```bash
npm run typecheck
npm test
npm run build
npm start -- --diagnose
npm run verify:engine   # avvio headless del motore reale, senza toccare il profilo
```

`npm start -- https://esempio.com` apre un URL nel browser; se Umbrella è già in esecuzione il link viene inoltrato all'istanza attiva. `npm run dist` prepara la cartella portable in `dist/Umbrella`.

## Funzioni

### Nuova scheda
Pagina dell'estensione con orologio, ricerca DuckDuckGo, accessi rapidi indipendenti dai preferiti, wallpaper personalizzabile e testo in fondo. I bang (`!yt`, `!g`, `!wiki`, `!r`, `!gh`, `!amazon`, `!bing`, `!maps`) continuano a funzionare; i bang sconosciuti passano a DuckDuckGo. Il codice di risoluzione è lo stesso modulo `runtime/navigation.ts` della 0.4.11.

### Schede, finestre e navigazione
Sono quelle native di ungoogled-chromium: striscia schede, menu contestuale delle schede, gruppo di schede, ricerca nella pagina, stampa, scorciatoie (`Ctrl+T`, `Ctrl+W`, `Ctrl+Shift+T`, `Ctrl+Tab`, `Ctrl+L`, `Ctrl+R`, `Ctrl+F`, `Ctrl+Shift+N` per la finestra privata). La shell resta allineata alle schede via `Target.*` del DevTools Protocol.

### Sospensione delle schede inattive
La politica è la stessa (`runtime/tab-suspension.ts`: schede attive, private, in caricamento o con audio escluse). La shell congela le schede inattive con `Page.setWebLifecycleState` dopo il tempo scelto in **Privacy → Prestazioni** (mai, 5, 15, 30, 60 minuti; 30 di default) e le riattiva alla selezione.

### Preferiti, cronologia e download
Preferiti e cronologia restano l'archivio Umbrella, visibile nel pannello, con ricerca, rimozione, svuotamento, importazione/esportazione HTML e backup. I preferiti e la cronologia nativi di Chromium restano disponibili dalle sue pagine. I download sono tracciati via `Browser.downloadWillBegin`/`downloadProgress` e compaiono nel pannello con dimensione, stato e azioni (apri, mostra nel file system, annulla).

### Blocco annunci e tracker
`declarativeNetRequest` di Chromium, con una ruleset compilata a partire da **EasyList** ed **EasyPrivacy** (`npm run adblock:build`, 15.000 regole). Dal pannello Privacy puoi disattivare la protezione per tutto il browser o solo per l'origine corrente: le eccezioni diventano regole `allow` di sessione con priorità alta. Il conteggio delle richieste bloccate e i domini principali sono letti con `declarativeNetRequest.getMatchedRules`. Le regole cosmetiche (nascondere elementi nella pagina) non sono incluse: servirebbe un content script separato.

### Privacy per sito
Fotocamera/microfono, posizione e notifiche usano `contentSettings` per origine (Chiedi/Consenti/Blocca), con le stesse scelte conservate nel database Umbrella. Lettura appunti e MIDI non hanno un equivalente in `contentSettings`: restano al prompt nativo di Chromium e il pannello lo dichiara. Nelle schede private le eccezioni per sito non si applicano.

### Estensioni
L'estensione companion è sempre caricata. Puoi aggiungere altre estensioni Manifest V3 da cartella o dal Chrome Web Store (il CRX viene scaricato dal browser, estratto e caricato come cartella); l'aggiunta richiede il riavvio del motore, che la shell esegue da sola. Le estensioni girano con le API Chrome, quindi con più superfici di quelle disponibili in Electron.

### VPN WireGuard
Invariata: pannello VPN, importazione `.conf`, gestione del servizio WireGuard, verifica dell'handshake e avviso sulle route IPv4/IPv6. Richiede il client ufficiale WireGuard e i privilegi di amministratore al momento della connessione. Nessun server Umbrella: il profilo arriva dal provider. Dettagli in [VPN_SETUP.md](VPN_SETUP.md).

### Discord Activity
Invariata: Application ID configurabile, presenza "Naviga con Umbrella" senza URL né titoli. La connessione RPC vive nella shell Node, non nel browser.

### Importazione da altri browser
Invariata: rilevamento di profili Chromium, Gecko e Preferiti di Windows, lettura su copia temporanea del database (il profilo sorgente non viene modificato), limite di 3.000 URL recenti per profilo e 5.000 voci conservate. Password, cookie, sessioni ed estensioni non vengono copiati. Si apre da **Importa dati**, con la possibilità di scegliere manualmente una cartella.

### Browser predefinito
La shell registra in `HKCU` i ProgID `UmbrellaURL`/`UmbrellaHTML`, le associazioni HTTP/HTTPS/.htm/.html in `Software\Umbrella\Capabilities`, la voce in `Software\RegisteredApplications` e apre `ms-settings:defaultapps?registeredAppUser=Umbrella`. La verifica legge `UserChoice` per HTTP e HTTPS: la decisione finale resta di Windows.

### Aggiornamenti
Controllo della release GitHub del fork con confronto di versione; l'aggiornamento della cartella portable resta manuale, coerente con la versione portable 0.4.11. Su Windows l'eseguibile non è firmato digitalmente.

## Struttura del progetto

| Percorso | Contenuto |
| --- | --- |
| `runtime/` | shell Node, motore, CDP, servizi, utilità pure |
| `extension/` | manifest MV3, service worker, ruleset, pagine compilate |
| `src/pages/` | viste React (nuova scheda, pannello) |
| `src/components/` | componenti riusati dalla 0.4.11 (StartPage, VpnPanel, ColorPicker, LanguageSelect) |
| `runtime/*.test.ts`, `src/*.test.ts` | 84 test (`node --test`) |
| `runtime/tools/` | build della ruleset, download del motore, packaging |

## Dati e persistenza

- `%LOCALAPPDATA%\Umbrella\profile` — profilo Chromium (cookie, cache, sessioni, estensioni).
- `%LOCALAPPDATA%\Umbrella\data` — `browser-data.json` (preferiti, cronologia, impostazioni), wallpaper, profili VPN, backup.
- `%LOCALAPPDATA%\Umbrella\engine` — motore scaricato con `npm run engine:install`.
- `%LOCALAPPDATA%\Umbrella\runtime\ipc.json` — porta e token della sessione in corso (solo loopback).

## Note sulla sicurezza

La shell ascolta solo su `127.0.0.1`, richiede il token generato a ogni avvio e accetta come `Origin` unicamente l'ID fisso dell'estensione companion. Le pagine web non possono chiamare la RPC. I file di configurazione WireGuard sono scritti con permessi `0600`. L'importazione legge copie temporanee dei database e non tocca i profili originali. Vedi [SECURITY.md](SECURITY.md).

## Verifiche

- `npm run typecheck`: superato.
- `npm test`: 84 test superati.
- `npm run build`: pagine dell'estensione compilate.
- `npm run adblock:build`: 15.000 regole generate da EasyList + EasyPrivacy.
- `npm start -- --diagnose`: rilevamento del motore, del profilo e dell'estensione.

Le prove che richiedono un PC Windows con ungoogled-chromium installato sono descritte in [BUILD_STATUS.md](BUILD_STATUS.md).
