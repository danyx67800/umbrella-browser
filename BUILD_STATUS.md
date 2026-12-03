# Stato build — Umbrella 0.4.11 (ungoogled-chromium)

Versione di riferimento: **0.4.11** (`package.json`, `runtime/paths.ts`).
Il progetto non usa più Electron e non usa un'estensione.

## Cosa è stato verificato in questo ambiente (Windows 11, Node 24.19)

| Comando | Esito |
| --- | --- |
| `npm run typecheck` | superato (runtime + pagine + tool) |
| `npm test` | 77 test superati, 0 falliti |
| `npm run build` | pagine `newtab` e `panel` compilate in `ui/` |
| `npm run adblock:build` | 137.069 righe da EasyList (2,0 MB) + EasyPrivacy (1,5 MB), 5,2 MB serializzati |
| `npm run engine:install` | ungoogled-chromium 158.0.8127.88 portable scaricato ed estratto |
| `npm run verify:engine` | 21/21 controlli end-to-end superati |
| `chromium/umbrella-settings.patch` | scritta sui sorgenti 158.0.8127.88, **non compilata qui** |

`verify:engine` avvia la shell con `--headless` e una cartella dati temporanea,
quindi non tocca il profilo dell'utente. Controlla, contro il motore reale:

1. individuazione di `chrome.exe` nel build ungoogled-chromium;
2. interfaccia compilata presente in `ui/`;
3. motore di filtri presente in `data/adblock-engine.bin`;
4. shell in ascolto solo su `127.0.0.1`, con token di sessione;
5. rifiuto (`401`) di una RPC con token errato;
6. `/ui/config.json` leggibile in same-origin;
7. `/ui/config.json` negato (`403`) a un'altra origine;
8. versione shell 0.4.11;
9. motore avviato dal controller (`Browser.getVersion`);
10. porta DevTools stantia ignorata: il profilo di prova contiene un
    `DevToolsActivePort` con una porta morta e l'avvio usa comunque la nuova;
11. nessuna estensione Umbrella tra i target del browser;
12. reindirizzamento di una nuova scheda `chrome://newtab` alla pagina Umbrella;
13. rendering della nuova scheda (`Nuova scheda — Umbrella`);
14. apertura del pannello via RPC (`/ui/panel.html#settings`);
15. rendering del pannello con i dati della shell (`Preferiti`, `Cronologia`, …);
16. apertura di una scheda via shell (`openTab`);
17. blocco di una richiesta pubblicitaria nel processo del browser
    (`pagead2.googlesyndication.com`, 1 bloccata su 1);
18. pagina `?embed=privacy` servita a `chrome://settings` con
    `frame-ancestors 'self' chrome:` e senza `X-Frame-Options`;
19. sezione privacy incorporata renderizzata (card `Blocco annunci`);
20. sospensione di una scheda con `Page.setWebLifecycleState` (`frozen=true`);
21. chiusura pulita del motore e della shell (`exit 0`).

## Integrazione in chrome://settings

`chromium/umbrella-settings.patch` aggiunge alla pagina Privacy e sicurezza una
sezione Umbrella con due iframe verso la shell (blocco annunci e VPN). La patch
tocca `privacy_page.html` e `settings_ui.cc` e va applicata al sorgente
Chromium 158.0.8127.88 prima della compilazione. I passi sono in
[chromium/README.md](chromium/README.md).

Quella parte **non è stata compilata né vista in esecuzione** in questo
ambiente: la verifica copre il lato shell (pagine embed, header, rendering,
porta fissa), non il build di Chromium. La conferma visiva dentro
`chrome://settings` va fatta dopo la compilazione.

## Avvio e diagnosi

- `DevToolsActivePort` lasciato dalla sessione precedente viene cancellato
  prima di ogni avvio: era la causa dell'errore `fetch failed` sulla porta
  vecchia.
- Se la shell non riesce a collegarsi, chiude il processo Chromium appena
  avviato (niente browser orfano che blocca il profilo).
- L'output di Chromium viene aggiunto a
  `%LOCALAPPDATA%\Umbrella\runtime\engine.log`; le ultime righe compaiono
  nell'errore della shell.
- Le schede ripristinate che puntano ancora alle vecchie pagine
  `chrome-extension://…` vengono portate sulle pagine `ui/` servite da Umbrella.
- La shell usa la porta UI fissa **47821** per farsi incorporare da
  `chrome://settings`. Se è occupata si ferma con un errore esplicito;
  `UMBRELLA_UI_PORT=0` è riservato a test e sviluppo.

## Verifiche che restano manuali

- Compilazione della patch Chromium e resa della sezione Umbrella dentro
  `chrome://settings/privacy` (iframe, CSP, tema chiaro/scuro).
- Aspetto della nuova scheda e del pannello in una finestra normale sul PC di
  destinazione (la shell e il rendering sono stati provati anche in modalità
  finestra con un profilo temporaneo).
- Comportamento del blocco annunci su pagine reali e molto pesanti: la latenza
  dell'intercettazione non è stata misurata.
- Importazione da profili browser reali (Chrome, Edge, Firefox, Brave, Opera,
  Vivaldi): i test coprono profili simulati Chromium e Gecko.
- VPN con WireGuard installato e un file `.conf` reale: la connessione richiede
  l'autorizzazione amministrativa di Windows.
- Selezione effettiva di Umbrella per HTTP/HTTPS nella pagina App predefinite e
  verifica tramite `UserChoice`.
- Estensioni di terze parti dal Chrome Web Store (Umbrella non ne richiede una).

## Note

- Il repository non include il motore: va installato con `npm run engine:install`
  o indicato con `UMBRELLA_CHROMIUM`. Per la sezione in `chrome://settings`
  serve il motore compilato con la patch.
- Il build scaricato è `ungoogled-chromium 158.0.8127.88-1.1` (x64, portable).
- La cartella dati usata dai test è temporanea (`UMBRELLA_DATA_DIR`); i dati
  reali restano in `%LOCALAPPDATA%\Umbrella`.
- Chromium carica alcune estensioni componente proprie: la verifica controlla
  che tra i target non ci sia l'interfaccia Umbrella, non che il browser non
  abbia estensioni interne.
