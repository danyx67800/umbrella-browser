# Umbrella - brief per la revisione con Claude Code

## Obiettivo

Analizza il codice di Umbrella per individuare bug riproducibili, rischi di regressione e aree che meritano modifiche. Prima di cambiare file, restituisci un rapporto con le prove e le correzioni consigliate: l'autore deciderà quali interventi implementare.

Non proporre riscritture generiche o modifiche solo estetiche. Se non trovi un problema concreto, dichiaralo. Distingui sempre i difetti verificati dai rischi teorici.

## Prodotto e stack

Umbrella è un browser desktop personale per Windows 10/11 x64, versione sorgente 0.4.6. È costruito con:

- Electron 45.4.1 (Chromium 156, secondo il README del progetto)
- React 19 e TypeScript 7
- Vite 8 ed electron-vite 6
- `WebContentsView` per visualizzare le pagine web, senza iframe
- DuckDuckGo come ricerca predefinita
- `@ghostery/adblocker-electron` per bloccare annunci e tracker

È un progetto personale, quindi privilegia correzioni piccole, verificabili e mantenibili da una sola persona.

## Architettura essenziale

- `electron/main.ts`: processo principale. Gestisce finestra, schede, `WebContentsView`, sessioni, navigazione, download, permessi, ad blocker, estensioni, aggiornamenti, importazione dati e IPC.
- `electron/preload.ts`: API `window.umbrella` esposta al renderer tramite `contextBridge`; le operazioni native sono mediate via IPC.
- `electron/storage.ts`: tipi, impostazioni, preferiti, cronologia e persistenza JSON nella directory dati dell'utente.
- `electron/*.ts`: logica separata e testata per navigazione, menu contestuali, importazione browser, sospensione schede, aggiornamenti, permessi e altre funzioni.
- `src/App.tsx`: composizione dell'interfaccia e collegamento ai comandi del preload.
- `src/components/`: toolbar, sidebar, nuova scheda, impostazioni/gestione, privacy per sito, onboarding e importazione browser.

Le pagine web hanno `nodeIntegration: false`, `contextIsolation: true`, `sandbox: true` e `webSecurity: true`. Le schede normali usano la partizione persistente `persist:umbrella`; le schede private usano partizioni distinte. La navigazione web è limitata a HTTP/HTTPS, con gestione dedicata per `mailto:` e popup OAuth Google.

## Funzionalità principali

- Schede, ripristino sessione, schede chiuse di recente e sospensione configurabile delle schede inattive.
- Modalità privata, preferiti, cronologia, download e ricerca nella pagina.
- Estensioni locali già estratte in formato Manifest V3; non tutte le API Chrome sono necessariamente supportate da Electron.
- Ghostery ad blocker e impostazioni privacy/permessi per sito.
- Nuova scheda con ricerca, wallpaper, orologio, scorciatoie e testo del footer personalizzabili.
- Impostazioni per tema, colore, sidebar compatta, angoli arrotondati, elementi visibili di toolbar/sidebar, privacy, prestazioni, avvio, download, dati e aggiornamenti.
- Importazione di preferiti e cronologia da profili Chromium/Firefox riconosciuti o da una cartella scelta dall'utente. Password, cookie e sessioni non vengono importati.
- Configurazione del browser predefinito delegata alle Impostazioni di Windows.
- Discord Activity facoltativa e aggiornamenti applicazione.

## Aree da verificare con particolare attenzione

In passato l'autore ha segnalato o richiesto verifiche su questi flussi. Non presumere che siano ancora presenti o completamente risolti: esamina l'implementazione attuale e indica come riprodurli.

1. **Menu contestuale delle pagine**: clic destro su immagini, link, selezioni e campi editabili; controlla che il menu compaia e che ogni azione operi sull'elemento giusto.
2. **Scorciatoie della nuova scheda**: verifica aggiunta, modifica e rimozione delle scorciatoie e i relativi menu contestuali.
3. **Accesso Google in Claude**: è stato segnalato un problema dopo la conferma dell'account Google. Il processo principale consente un popup HTTPS da `accounts.google.com` con la sessione della scheda; verifica il flusso OAuth completo e che questa eccezione resti limitata e sicura.
4. **Impostazioni e personalizzazione**: sono stati segnalati spazi vuoti e problemi visivi; verifica layout, navigazione tra sezioni, salvataggio/persistenza delle preferenze e anteprima delle modifiche.
5. **Schede e sessioni private**: verifica chiusura/sospensione/riattivazione, isolamento dei dati privati e persistenza coerente delle sole schede normali.
6. **Aggiornamento e installazione Windows**: verifica che il controllo aggiornamenti, i link di rilascio, installer NSIS e portable siano coerenti con la versione e con gli asset pubblicati.

Questi punti sono priorità di test, non bug già confermati.

## Comandi disponibili

Richiede Node.js `>=22.12.0` e npm `>=10`.

```bash
npm ci
npm test
npm run typecheck
npm run build
```

Per avviare in sviluppo: `npm run dev`. La creazione degli installer Windows x64 è configurata con `npm run dist` e produce gli artefatti in `release/`.

La suite automatizzata copre alcune unità di logica (tra cui navigazione, preferiti, importazione browser, menu contestuale, sospensione schede, impostazioni e aggiornamenti). `electron/bookmarks.test.ts` verifica in particolare il parsing dei preferiti HTML, la decodifica delle entità e il comportamento per titoli mancanti. Non sostituisce test manuali su Windows per OAuth, estensioni, installer, browser predefinito e interfaccia.

## Formato richiesto per il rapporto

1. Esegui i test e il typecheck disponibili; riporta comando, risultato ed eventuali limiti ambientali.
2. Riporta prima i problemi, ordinati per gravità: **critico**, **alto**, **medio**, **basso**.
3. Per ogni problema includi:
   - file e posizione precisa;
   - scenario/istruzioni di riproduzione;
   - comportamento atteso e comportamento osservato o dedotto;
   - prova nel codice o nel test;
   - impatto e correzione minima consigliata;
   - test da aggiungere o eseguire per confermare la correzione.
4. Separa i bug verificati dai possibili miglioramenti e dalle ipotesi che richiedono test manuali.
5. Evidenzia eventuali rischi di regressione o di sicurezza solo se supportati da evidenze concrete; non tentare exploit su sistemi o servizi esterni.
6. Concludi con una lista breve e prioritaria di cosa modificare e cosa può aspettare.

**Per questa prima revisione non modificare il progetto.** Presenta i risultati e attendi l'approvazione prima di applicare correzioni.
