# Stato build — Umbrella 0.4.11 (ungoogled-chromium)

Versione di riferimento: **0.4.11** (`package.json`, `extension/manifest.json`,
`runtime/paths.ts`). Il progetto non usa più Electron.

## Cosa è stato verificato in questo ambiente (Windows 11, Node 24.19)

| Comando | Esito |
| --- | --- |
| `npm run typecheck` | superato (runtime + pagine + tool) |
| `npm test` | 84 test superati, 0 falliti |
| `npm run build` | pagine `newtab` e `panel` compilate in `extension/pages` |
| `npm run adblock:build` | 15.000 regole DNR da EasyList (2,0 MB) + EasyPrivacy (1,5 MB) |
| `npm run engine:install` | ungoogled-chromium 158.0.8127.88 portable scaricato ed estratto |
| `npm run verify:engine` | 12/12 controlli end-to-end superati |

`verify:engine` avvia la shell con `--headless` e una cartella dati temporanea,
quindi non tocca il profilo dell'utente. Controlla, contro il motore reale:

1. individuazione di `chrome.exe` nel build ungoogled-chromium;
2. shell in ascolto solo su `127.0.0.1`, con token di sessione;
3. rifiuto (`401`) di una RPC con token errato;
4. versione shell 0.4.11 e versione del motore (`Browser.getVersion`);
5. caricamento dell'estensione companion con l'ID atteso
   (`chrome-extension://ofgfjpdnapmjnabiecnnhiplgfljcljp/background.js`);
6. rendering della nuova scheda (`Nuova scheda — Umbrella`);
7. rendering del pannello e presenza dell'API `chrome.sidePanel`;
8. apertura di una scheda via shell (`openTab`);
9. navigazione tracciata dal controller (`https://example.com/`);
10. sospensione di una scheda con `Page.setWebLifecycleState` (`frozen=true`);
11. chiusura pulita del motore e della shell (`exit 0`).

## Verifiche che restano manuali

- Caricamento in una finestra normale (non headless) e uso del pannello
  laterale di Chromium sul PC di destinazione.
- Importazione da profili browser reali (Chrome, Edge, Firefox, Brave, Opera,
  Vivaldi): i test coprono profili simulati Chromium e Gecko.
- VPN con WireGuard installato e un file `.conf` reale: la connessione richiede
  l'autorizzazione amministrativa di Windows.
- Selezione effettiva di Umbrella per HTTP/HTTPS nella pagina App predefinite e
  verifica tramite `UserChoice`.
- Estensioni di terze parti dal Chrome Web Store oltre a quella companion.

## Note

- Il repository non include il motore: va installato con `npm run engine:install`
  o indicato con `UMBRELLA_CHROMIUM`.
- Il build scaricato è `ungoogled-chromium 158.0.8127.88-1.1` (x64, portable).
- La cartella dati usata dai test è temporanea (`UMBRELLA_DATA_DIR`); i dati
  reali restano in `%LOCALAPPDATA%\Umbrella`.
