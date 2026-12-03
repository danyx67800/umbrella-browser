# Migrazione: da Electron a ungoogled-chromium (0.4.11)

Questo fork parte dal sorgente 0.4.11 di `perosss03-spec/umbrella-browser` e ne
sostituisce il runtime. La versione resta **0.4.11**: cambia il motore, non il
prodotto.

## Perché cambia il runtime

La 0.4.11 era un'applicazione Electron: la finestra, la toolbar, la striscia
schede e i contenuti web erano tutti disegnati da Electron, con `WebContentsView`
per le pagine. Una base ungoogled-chromium non funziona così: il browser *è*
Chromium, quindi la sua interfaccia nativa (schede, barra degli indirizzi, menu,
finestra privata, ricerca nella pagina) non è più qualcosa che Umbrella disegna.
Quello che Umbrella possiede è il motore, il profilo, le politiche e le sue
pagine.

Il risultato è un progetto con tre parti:

1. **shell** (`runtime/`, Node 24, nessun Electron) — trova e avvia
   `chrome.exe`, mantiene il profilo, parla DevTools Protocol, espone i servizi
   del prodotto (preferiti, cronologia, download, VPN, Discord, import,
   browser predefinito, aggiornamenti).
2. **estensione companion** (`extension/`, Manifest V3, ID fisso) — nuova
   scheda, pannello, impostazioni, blocco annunci e permessi per sito.
3. **motore** — un build Windows x64 di ungoogled-chromium, non incluso nel
   repository.

## Cosa è stato rimosso

| File 0.4.11 | Sostituito da |
| --- | --- |
| `electron/main.ts` (2.985 righe) | `runtime/cli.ts`, `runtime/browser.ts`, `runtime/service.ts` |
| `electron/preload.ts` | `src/bridge.ts` (RPC loopback) + `runtime/service.ts` |
| `electron/adblock-session.ts` + `@ghostery/adblocker-electron` | `runtime/adblock.ts` + `extension/rules/adblock.json` (declarativeNetRequest) |
| `electron/context-menu.ts`, `popups.ts`, `pending-permissions.ts` | menu, finestre e prompt nativi di Chromium |
| `electron/extension-popup-bounds.ts` | popup delle estensioni gestiti da Chromium |
| `electron/keyboard-shortcuts.ts` | scorciatoie native del browser |
| `electron/tab-workspaces.ts` | gruppi di schede nativi |
| `electron/user-agent.ts` | user agent nativo del motore |
| `electron/updates.ts`, `update-assets.ts`, `electron-updater` | `runtime/releases.ts` (release GitHub) |
| `electron.vite.config.ts`, `electron-builder`, `index.html` della finestra | `vite.config.ts` (pagine dell'estensione) |
| `src/App.tsx`, `Toolbar.tsx`, `Sidebar.tsx`, `ToolbarPopup.tsx`, `TabMemoryPanel.tsx` | interfaccia nativa di Chromium + `src/pages/panel.tsx` |

Il codice puro è stato conservato: `bookmarks`, `browser-import`, `navigation`,
`history-search`, `tab-suspension`, `start-page-shortcuts`, `customization-settings`,
`vpn`, `discord-presence`, `backup`, `crx`, `languages`, `i18n` e i loro test.
I moduli spostati da `electron/` a `runtime/` mantengono lo stesso codice, con
l'unica modifica delle importazioni.

## Matrice delle funzioni

| Funzione 0.4.11 | Stato nel fork | Note |
| --- | --- | --- |
| Toolbar, striscia schede, sidebar verticale | **Interfaccia nativa** | Le schede e la barra sono quelle di ungoogled-chromium; il pannello Umbrella è un side panel dell'estensione |
| Pulsanti finestra personalizzati | **Nativi** | Minimizza/massimizza/chiudi di Chromium |
| Nuova scheda (orologio, ricerca, accessi rapidi, wallpaper, footer) | **Mantenuta** | `src/components/StartPage.tsx`, invariato |
| Bang di ricerca | **Mantenuta** | `runtime/navigation.ts`, invariato |
| Preferiti e cronologia Umbrella | **Mantenuta** | Stesso database, pannello con ricerca/rimozione/export |
| Preferiti e cronologia nativi del browser | **Aggiunta** | Chromium li offre con le proprie pagine |
| Download manager (elenco, dimensione, tempo residuo) | **Mantenuta** | Eventi `Browser.download*`; apertura, cartella e annullamento |
| Pausa/ripresa di un download | **Non disponibile** | Il protocollo DevTools non espone pause/resume; l'annullamento sì |
| Scelta della cartella per ogni download | **Adattata** | I download finiscono in `<profilo>/Downloads`; la richiesta per singolo file è un'impostazione di Chromium |
| Schede private | **Nativa** | `Ctrl+Shift+N`; ogni gruppo privato creato dal pannello usa un browser context isolato |
| Estensioni Manifest V3 da cartella | **Mantenuta** | `--load-extension` + riavvio automatico del motore |
| Installazione dal Chrome Web Store | **Adattata** | Il CRX viene scaricato dalla shell, estratto e caricato come cartella |
| Blocco annunci e tracker | **Adattata** | `declarativeNetRequest` con 15.000 regole da EasyList/EasyPrivacy; nessuna regola cosmetica |
| Conteggio richieste bloccate e domini | **Mantenuta** | `getMatchedRules` + indice della ruleset |
| Eccezioni per sito | **Mantenuta** | Regole `allow` di sessione con priorità alta |
| Permessi per sito (fotocamera/microfono, posizione, notifiche) | **Mantenuta** | `contentSettings` per origine |
| Permessi appunti e MIDI | **Adattata** | Nessun `contentSettings` equivalente: restano al prompt di Chromium, dichiarato nel pannello |
| Sospensione schede inattive | **Mantenuta** | Stessa politica; congelamento con `Page.setWebLifecycleState` |
| VPN WireGuard (import `.conf`, servizio, handshake) | **Mantenuta** | `runtime/vpn.ts`, invariato |
| Discord Activity | **Mantenuta** | `runtime/discord-presence.ts`, invariato |
| Importazione da altri browser | **Mantenuta** | Stesso rilevatore e stessa lettura su copie temporanee |
| Browser predefinito su Windows | **Mantenuta** | ProgID + Capabilities + `ms-settings:defaultapps`, verifica `UserChoice` |
| Configurazione iniziale multilingua | **Adattata** | Scheda "Configurazione iniziale" nel pannello con gli stessi quattro passaggi facoltativi |
| Temi e colore principale | **Adattata** | Si applicano alle pagine Umbrella; l'interfaccia di Chromium segue il tema di Windows |
| Modalità performance | **Mantenuta** | Flag del motore + politica di sospensione più aggressiva |
| Ripristino sessione | **Nativa** | `--restore-last-session` quando l'opzione è attiva |
| Ricerca nella pagina, stampa, scorciatoie | **Nativo** | Comandi di Chromium |
| Personalizzazione di sidebar e toolbar | **Non applicabile** | Gli elementi sono quelli nativi; i campi restano nel database per compatibilità |
| Aggiornamenti automatici | **Adattata** | Controllo della release GitHub e download manuale della cartella portable |
| Backup locale | **Adattata** | Formato JSON compatibile, con envelope base64 invece della cifratura DPAPI di Electron |
| Dati in `userData/Umbrella` | **Mantenuta** | Adozione automatica del database Electron al primo avvio |

## Sicurezza del nuovo modello

- La shell ascolta su `127.0.0.1` con porta casuale e token per avvio; l'unico
  `Origin` accettato è l'ID fisso dell'estensione companion (chiave pubblica nel
  manifest). Una pagina web non può raggiungere la RPC.
- Le pagine web non ricevono privilegi: girano nel processo di rendering di
  Chromium, con la sandbox del browser.
- Le finestre di dialogo native sono invocate dalla shell tramite PowerShell,
  non dal renderer.
- Le liste di filtro vengono scaricate solo in fase di build; il browser
  installato non contatta easylist.to.
- I profili VPN sono scritti con permessi `0600`, come nella 0.4.11.

## Verifiche eseguite

- `npm run typecheck` — superato.
- `npm test` — 84 test superati (inclusi i test storici di importazione,
  navigazione, VPN, sospensione, backup e cronologia).
- `npm run build` — pagine `newtab` e `panel` compilate in `extension/pages`.
- `npm run adblock:build` — 15.000 regole generate (EasyList 2,0 MB +
  EasyPrivacy 1,5 MB).
- `npm run verify:engine` — 12/12 controlli end-to-end su ungoogled-chromium 158:
  avvio headless, RPC con token, estensione caricata con l'ID atteso, nuova
  scheda e pannello renderizzati, apertura scheda, navigazione, sospensione,
  chiusura pulita.
- `npm start -- --diagnose` — motore, profilo, estensione e stato IPC.

## Verifiche non completate

- Il caricamento è verificato in modalità headless; l'uso in una finestra
  normale e il pannello laterale di Chromium restano da provare sul PC di
  destinazione. Il repository non include il motore.
- L'importazione da profili reali, la VPN con WireGuard installato e la
  selezione di HTTP/HTTPS nelle Impostazioni di Windows restano prove manuali,
  come già nella 0.4.11.
