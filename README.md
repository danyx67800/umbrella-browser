# UMBRELLA

**Umbrella 0.4.11** è un browser desktop Windows basato su **ungoogled-chromium**. Non usa Electron e **non usa un'estensione**: è un processo shell Node.js che avvia un motore ungoogled-chromium reale, ne serve l'interfaccia (nuova scheda, pannello, impostazioni, privacy, VPN) su un'origine loopback e ne governa le funzioni tramite il DevTools Protocol.

Il numero di versione resta **0.4.11** e le funzioni del prodotto restano le stesse; cambia il modo in cui sono realizzate. Il confronto puntuale è in [MIGRATION.md](MIGRATION.md).

## Architettura

```
Umbrella.cmd / npm start
        │
        ├── runtime/            shell Node 24 (nessun Electron)
        │     ├─ cli.ts         argomenti, istanza singola, ciclo di vita
        │     ├─ engine.ts      trova e avvia chrome.exe (ungoogled-chromium)
        │     ├─ browser.ts     schede, navigazione, sospensione, download, richieste (CDP)
        │     ├─ service.ts     stato, preferiti, cronologia, VPN, Discord, import, filtri
        │     ├─ adblock.ts     motore EasyList/EasyPrivacy nel processo del browser
        │     ├─ ipc.ts         server loopback: pagine UI + RPC con token
        │     ├─ dialogs.ts     finestre native Windows (file, cartelle, salvataggio)
        │     ├─ default-browser.ts  registrazione nelle app predefinite
        │     └─ tools/         build filtri, download motore, verifica, packaging
        │
        ├── ui/                 interfaccia React compilata, servita da runtime/ipc.ts
        │     ├─ newtab.html    nuova scheda (StartPage 0.4.11)
        │     └─ panel.html     pannello e impostazioni
        │
        ├── data/               adblock-engine.bin (liste compilate in locale)
        └── chrome.exe          build ungoogled-chromium (non incluso nel repo)
```

Il profilo Chromium vive in `%LOCALAPPDATA%\Umbrella\profile`; i dati Umbrella (preferiti, cronologia, impostazioni, wallpaper, profili VPN) in `%LOCALAPPDATA%\Umbrella\data`. Il database della 0.4.x Electron viene adottato automaticamente al primo avvio, senza modificare l'originale.

La shell parte, apre il server loopback e solo dopo avvia il browser. Quando Chromium crea una nuova scheda (`chrome://newtab`), il controller la porta sulla pagina servita da Umbrella: la nuova scheda è quindi quella di sempre, senza estensione. Il pannello e le impostazioni sono pagine dello stesso origin, aperte dal browser come schede normali.

## Requisiti

- Windows 10/11 x64.
- Node.js 24.
- Un build Windows x64 di **ungoogled-chromium** (cartella `chrome-win`).

## Avvio

```bash
npm install
npm run build
npm run adblock:build     # compila EasyList + EasyPrivacy in data/
npm run engine:install    # scarica ungoogled-chromium portable nella cartella dati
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

Per avere le sezioni Privacy e VPN dentro `chrome://settings` serve un motore compilato con la patch descritta in [chromium/README.md](chromium/README.md). La shell usa la porta fissa `47821` per farsi incorporare; se è occupata si ferma con un errore esplicito.

## Builder Windows per Chromium

In `tools/umbrella-builder` c'è una piccola app WinForms (.NET Framework 4.8, nessuna dipendenza) che compila un sorgente Chromium già sincronizzato: selezioni la cartella `src`, applica `chromium/umbrella-settings.patch` se manca, crea `args.gn` quando serve, lancia `gn gen` e poi `autoninja -C out\Default chrome`. Mostra log e avanzamento, salva il log e permette di annullare la build. Non scarica il sorgente e non crea il pacchetto finale.

```bash
cd tools/umbrella-builder
build.cmd
UmbrellaBuilder.exe
```

Dettagli, prerequisiti e controlli `--check`/`--dry-run` in [`tools/umbrella-builder/README.md`](tools/umbrella-builder/README.md).

## Funzioni

### Nuova scheda
La pagina 0.4.11, invariata: orologio, ricerca DuckDuckGo, accessi rapidi indipendenti dai preferiti, wallpaper personalizzabile e testo in fondo. I bang (`!yt`, `!g`, `!wiki`, `!r`, `!gh`, `!amazon`, `!bing`, `!maps`) continuano a funzionare; i bang sconosciuti passano a DuckDuckGo. Il codice di risoluzione è lo stesso modulo `runtime/navigation.ts`. La pagina è servita da Umbrella su `127.0.0.1`, quindi l'indirizzo visibile nella barra è quello locale.

### Schede, finestre e navigazione
Sono quelle native di ungoogled-chromium: striscia schede, menu contestuale, gruppi di schede, ricerca nella pagina, stampa, scorciatoie (`Ctrl+T`, `Ctrl+W`, `Ctrl+Shift+T`, `Ctrl+Tab`, `Ctrl+L`, `Ctrl+R`, `Ctrl+F`, `Ctrl+Shift+N` per la finestra privata). La shell resta allineata alle schede via `Target.*` del DevTools Protocol.

### Sospensione delle schede inattive
La politica è la stessa (`runtime/tab-suspension.ts`: schede attive, private, in caricamento o con audio escluse). La shell congela le schede inattive con `Page.setWebLifecycleState` dopo il tempo scelto in **Privacy → Prestazioni** (mai, 5, 15, 30, 60 minuti; 30 di default) e le riattiva alla selezione.

### Preferiti, cronologia e download
Preferiti e cronologia restano l'archivio Umbrella, visibile nel pannello, con ricerca, rimozione, svuotamento, importazione/esportazione HTML e backup. I preferiti e la cronologia nativi di Chromium restano disponibili dalle sue pagine. I download sono tracciati via `Browser.downloadWillBegin`/`downloadProgress` e compaiono nel pannello con dimensione, stato e azioni (apri, mostra nel file system, annulla).

### Blocco annunci e tracker
Il motore di filtri (**Ghostery**, lo stesso della 0.4.11 Electron) gira **nel processo che governa il browser**. `npm run adblock:build` compila EasyList ed EasyPrivacy in `data/adblock-engine.bin` (137.069 righe, circa 5 MB); all'avvio la shell lo deserializza e intercetta le richieste HTTP(S) con `Fetch.requestPaused`, decidendo blocco o proseguimento. Dal pannello Privacy puoi disattivare la protezione per tutto il browser o per l'origine corrente. I conteggi per scheda e i domini principali sono tenuti dal controller; i totali finiscono nel database. Le regole cosmetiche (nascondere elementi nella pagina) non sono applicate: richiederebbero iniezione di CSS e non fanno parte di questa integrazione.

### Impostazioni dentro Chromium
Con un motore compilato dalla patch [`chromium/umbrella-settings.patch`](chromium/README.md), la pagina **Privacy e sicurezza** di `chrome://settings` mostra una sezione **Umbrella** con i controlli del blocco annunci e il pannello VPN. La sezione carica le pagine `?embed=privacy` e `?embed=vpn` servite dalla shell; la shell accetta di essere incorniciata solo da pagine `chrome://` (in pratica `chrome://settings`) e solo per quelle pagine. La porta UI predefinita è **47821**, perché l'URL è noto al build di Chromium. Senza quella build le stesse funzioni restano nel pannello Umbrella.

### Privacy per sito
Fotocamera/microfono, posizione, notifiche, lettura appunti e MIDI sono **impostazioni native di Chromium**: si gestiscono da `chrome://settings/content/all` o dalla pagina dei dettagli del singolo sito. Il pannello Privacy si limita ad aprire quelle pagine. Al primo avvio le vecchie scelte salvate nella 0.4.11 vengono versate una volta nei permessi di Chromium e poi rimosse dal database Umbrella, così le modifiche fatte nelle impostazioni native non vengono sovrascritte. Nelle schede private le eccezioni per sito non si applicano.

### Estensioni
Umbrella non ne ha bisogno, ma puoi aggiungere estensioni Manifest V3 da cartella o dal Chrome Web Store (il CRX viene scaricato dalla shell, estratto e caricato come cartella); l'aggiunta richiede il riavvio del motore, che la shell esegue da sola.

### VPN WireGuard
Pannello VPN, importazione `.conf`, gestione del servizio WireGuard, verifica dell'handshake e avviso sulle route IPv4/IPv6. Richiede il client ufficiale WireGuard e i privilegi di amministratore al momento della connessione. Nessun server Umbrella: il profilo arriva dal provider. Con la patch Chromium il pannello compare anche nella sezione **Umbrella** di `chrome://settings/privacy`; Chromium non ha un'API VPN su Windows, quindi la connessione resta gestita da Windows e da WireGuard. Dettagli in [VPN_SETUP.md](VPN_SETUP.md).

### Discord Activity
Invariata: Application ID configurabile, presenza "Naviga con Umbrella" senza URL né titoli. La connessione RPC vive nella shell Node, non nel browser.

### Importazione da altri browser
Invariata: rilevamento di profili Chromium, Gecko e Preferiti di Windows, lettura su copia temporanea del database (il profilo sorgente non viene modificato), limite di 3.000 URL recenti per profilo e 5.000 voci conservate. Password, cookie, sessioni ed estensioni non vengono copiati. Si apre da **Importa dati**, con la possibilità di scegliere manualmente una cartella.

### Browser predefinito
La shell registra in `HKCU` i ProgID `UmbrellaURL`/`UmbrellaHTML`, le associazioni HTTP/HTTPS/.htm/.html in `Software\Umbrella\Capabilities`, la voce in `Software\RegisteredApplications` e apre `ms-settings:defaultapps?registeredAppUser=Umbrella`. La verifica legge `UserChoice` per HTTP e HTTPS: la decisione finale resta di Windows.

### Aggiornamenti
Controllo della release GitHub del fork con confronto di versione; l'aggiornamento della cartella portable resta manuale, coerente con la versione portable 0.4.11. Su Windows l'eseguibile non è firmato digitalmente.

## Cosa cambia nell'uso

- La nuova scheda e il pannello sono pagine servite da Umbrella: l'indirizzo `http://127.0.0.1:<porta>/ui/...` è visibile nella barra, come per qualunque pagina locale.
- Il pannello non è il side panel di Chromium: si apre come scheda accanto a quella corrente. Un side panel personalizzato richiederebbe un'estensione o un fork del motore.
- L'intercettazione delle richieste aggiunge un passaggio nella shell per ogni richiesta HTTP(S). Nei test headless le pagine si caricano normalmente; il costo su pagine molto pesanti non è stato misurato.
- I filtri cosmetici non sono inclusi (solo blocco di rete).

## Struttura del progetto

| Percorso | Contenuto |
| --- | --- |
| `runtime/` | shell Node, motore, CDP, servizi, filtri, server UI/RPC, utilità pure |
| `ui/` | interfaccia compilata da `npm run build` (non versionata) |
| `data/` | motore di filtri compilato (non versionato) |
| `src/pages/` | viste React (nuova scheda, pannello) |
| `src/components/` | componenti riusati dalla 0.4.11 (StartPage, VpnPanel, ColorPicker, LanguageSelect) |
| `runtime/*.test.ts`, `src/*.test.ts` | 77 test (`node --test`) |
| `runtime/tools/` | build dei filtri, download del motore, verifica, packaging |

## Dati e persistenza

- `%LOCALAPPDATA%\Umbrella\profile` — profilo Chromium (cookie, cache, sessioni, estensioni).
- `%LOCALAPPDATA%\Umbrella\data` — `browser-data.json` (preferiti, cronologia, impostazioni), wallpaper, profili VPN, backup.
- `%LOCALAPPDATA%\Umbrella\engine` — motore scaricato con `npm run engine:install`.
- `%LOCALAPPDATA%\Umbrella\runtime\ipc.json` — porta e token della sessione in corso (solo loopback).
- `%LOCALAPPDATA%\Umbrella\runtime\engine.log` — output di Chromium, utile se l'avvio non riesce.

## Note sulla sicurezza

La shell ascolta solo su `127.0.0.1`, richiede il token generato a ogni avvio e accetta come `Origin` solo il proprio origin loopback. Le pagine UI sono servite con CSP e `frame-ancestors 'none'`; il token è leggibile solo dalla stessa origine (`/ui/config.json` rifiuta le richieste cross-site). Le pagine web non possono chiamare la RPC. I file di configurazione WireGuard sono scritti con permessi `0600`. L'importazione legge copie temporanee dei database e non tocca i profili originali. Vedi [SECURITY.md](SECURITY.md).

## Verifiche

- `npm run typecheck`: superato.
- `npm test`: 77 test superati.
- `npm run build`: pagine `newtab` e `panel` compilate in `ui/`.
- `npm run adblock:build`: 137.069 righe di filtro compilate in 5,2 MB.
- `npm run verify:engine`: 21/21 controlli end-to-end sul motore reale, senza estensione.
- `npm start -- --diagnose`: motore, profilo, interfaccia, filtri e stato IPC.

Le prove che richiedono un PC Windows con ungoogled-chromium installato sono descritte in [BUILD_STATUS.md](BUILD_STATUS.md).
