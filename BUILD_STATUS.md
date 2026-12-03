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
| `npm run verify:engine` | 20/20 controlli end-to-end superati |

`verify:engine` avvia la shell con `--headless` e una cartella dati temporanea,
quindi non tocca il profilo dell'utente. Controlla, contro il motore reale:

1. individuazione di `chrome.exe` nel build ungoogled-chromium;
2. interfaccia compilata presente in `ui/`;
3. motore di filtri presente in `data/adblock-engine.bin`;
4. shell in ascolto solo su `127.0.0.1`, con token di sessione;
5. rifiuto (`401`) di una RPC con token errato;
6. `/ui/config.json` leggibile in same-origin e negato (`403`) a un'altra origine;
7. versione shell 0.4.11 e versione del motore (`Browser.getVersion`);
8. nuova scheda di Chromium servita da Umbrella (`/ui/newtab.html`);
9. nessuna estensione Umbrella tra i target del browser;
10. reindirizzamento di una nuova scheda `chrome://newtab` alla pagina Umbrella;
11. rendering della nuova scheda (`Nuova scheda — Umbrella`);
12. apertura del pannello via RPC (`/ui/panel.html#settings`);
13. rendering del pannello con i dati della shell (`Preferiti`, `Cronologia`, …);
14. apertura di una scheda via shell (`openTab`);
15. navigazione tracciata dal controller (`https://example.com/`);
16. blocco di una richiesta pubblicitaria nel processo del browser
    (`pagead2.googlesyndication.com`, 1 bloccata su 1);
17. permesso per sito impostato da Chromium (`geolocation=deny` su `https://example.com`);
18. sospensione di una scheda con `Page.setWebLifecycleState` (`frozen=true`);
19. chiusura pulita del motore e della shell (`exit 0`).

## Verifiche che restano manuali

- Caricamento in una finestra normale (non headless) e aspetto della nuova
  scheda e del pannello sul PC di destinazione.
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
  o indicato con `UMBRELLA_CHROMIUM`.
- Il build scaricato è `ungoogled-chromium 158.0.8127.88-1.1` (x64, portable).
- La cartella dati usata dai test è temporanea (`UMBRELLA_DATA_DIR`); i dati
  reali restano in `%LOCALAPPDATA%\Umbrella`.
- Chromium carica alcune estensioni componente proprie: la verifica controlla
  che tra i target non ci sia l'interfaccia Umbrella, non che il browser non
  abbia estensioni interne.
