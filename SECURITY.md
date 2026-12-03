# Sicurezza — Umbrella 0.4.11 (ungoogled-chromium)

## Superfici

Il fork ha due processi distinti:

1. **shell Node** (`runtime/`) — nessuna finestra del sistema operativo, ma
   anche il server delle pagine Umbrella. Avvia e supervisiona il browser,
   gestisce i file locali, i filtri e i servizi (VPN, Discord).
2. **ungoogled-chromium** — il browser vero e proprio, con la sua sandbox.

Non esiste un'estensione companion. Le pagine Umbrella (nuova scheda, pannello,
impostazioni) sono normali pagine HTTP servite dalla shell su `127.0.0.1` e
aperte dal browser; girano quindi nel processo di rendering di Chromium, senza
privilegi Node.

## Server loopback

La shell ascolta su `127.0.0.1`, su una porta casuale, e richiede il token
scritto in `%LOCALAPPDATA%\Umbrella\runtime\ipc.json` a ogni avvio.

| Percorso | Accesso |
| --- | --- |
| `GET /ui/*` | solo richieste same-origin; CSP e `X-Frame-Options: DENY`. Le pagine `?embed=` accettano come ancestor solo pagine `chrome://` (`frame-ancestors 'self' chrome:`) e non inviano `X-Frame-Options` |
| `GET /ui/config.json` | solo same-origin: nega (`403`) se `Sec-Fetch-Site` è cross-site o se l'`Origin` non è quello della shell |
| `POST /rpc` | token obbligatorio (`401` se errato); `Origin` assente o uguale all'origin loopback (`403` altrimenti) |

Il token non compare nell'URL delle pagine: il bridge lo legge da
`/ui/config.json` e lo invia nell'header `x-umbrella-token`. Una pagina web non
può leggere quel JSON (CORS e `Sec-Fetch-Site`) né indovinare token e porta.

## Dati locali

| Percorso | Contenuto | Note |
| --- | --- | --- |
| `%LOCALAPPDATA%\Umbrella\data\browser-data.json` | preferiti, cronologia, impostazioni, sessione | scrittura atomica (file temporaneo + rename) |
| `%LOCALAPPDATA%\Umbrella\data\vpn\profiles\*.conf` | configurazioni WireGuard | permessi `0600` |
| `%LOCALAPPDATA%\Umbrella\profile` | profilo Chromium | cookie, cache, estensioni |
| `%LOCALAPPDATA%\Umbrella\runtime\ipc.json` | porta e token della sessione | solo per l'utente corrente |
| `data\adblock-engine.bin` | filtri compilati | nessun dato personale |

Nessun dato di navigazione lascia il dispositivo. Il controllo aggiornamenti
contatta l'API pubblica di GitHub con la sola versione corrente; Discord Activity
invia esclusivamente lo stato "Naviga con Umbrella", senza URL o titoli.

## Cosa è cambiato rispetto alla 0.4.11 Electron

- Le pagine web non hanno più un preload Node: girano nel browser, con la
  sandbox di Chromium, e non possono chiamare la shell.
- Il blocco annunci non usa un'estensione né `declarativeNetRequest`: il motore
  Ghostery gira nella shell e decide su ogni richiesta HTTP(S) intercettata via
  `Fetch.requestPaused`. Le liste sono compilate in locale e non vengono
  scaricate a runtime.
- I permessi per sito sono quelli nativi di Chromium (`Browser.setPermission`),
  applicati per origine.
- Il backup non è più cifrato con DPAPI: è un JSON con envelope base64, quindi
  va trattato come un file sensibile (contiene cronologia e preferiti).
- Le finestre native sono aperte dalla shell con PowerShell; il renderer non
  riceve percorsi arbitrari.
- L'importazione continua a leggere una copia temporanea dei database dei
  browser e non modifica i profili originali.

## Segnalazioni

Apri una issue privata o scrivi al maintainer del fork indicando versione
(`0.4.11`), motore (`npm start -- --diagnose`) e passi per riprodurre. Non
allegare database personali né file `.conf` WireGuard: contengono chiavi private.
