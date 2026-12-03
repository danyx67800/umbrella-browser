# Sicurezza — Umbrella 0.4.11 (ungoogled-chromium)

## Superfici

Il fork ha tre processi distinti:

1. **shell Node** (`runtime/`) — nessuna finestra, nessun contenuto web. Avvia e
   supervisiona il browser, gestisce i file locali e i servizi (VPN, Discord).
2. **ungoogled-chromium** — il browser vero e proprio, con la sua sandbox.
3. **estensione companion** (`extension/`) — pagine `chrome-extension://` per
   nuova scheda, pannello e impostazioni.

La shell non è un server pubblico: ascolta su `127.0.0.1`, su una porta casuale,
e richiede il token scritto in `%LOCALAPPDATA%\Umbrella\runtime\ipc.json` a ogni
avvio. L'unico `Origin` accettato è quello dell'estensione, il cui ID è fissato
dalla chiave pubblica nel manifest (`ofgfjpdnapmjnabiecnnhiplgfljcljp`). Le
richieste da altre origini ricevono `403`; un token errato `401`.

## Dati locali

| Percorso | Contenuto | Note |
| --- | --- | --- |
| `%LOCALAPPDATA%\Umbrella\data\browser-data.json` | preferiti, cronologia, impostazioni, sessione | scrittura atomica (file temporaneo + rename) |
| `%LOCALAPPDATA%\Umbrella\data\vpn\profiles\*.conf` | configurazioni WireGuard | permessi `0600` |
| `%LOCALAPPDATA%\Umbrella\profile` | profilo Chromium | cookie, cache, estensioni |
| `%LOCALAPPDATA%\Umbrella\runtime\ipc.json` | porta e token della sessione | solo per l'utente corrente |

Nessun dato di navigazione lascia il dispositivo. Il controllo aggiornamenti
contatta l'API pubblica di GitHub con la sola versione corrente; Discord Activity
invia esclusivamente lo stato "Naviga con Umbrella", senza URL o titoli.

## Cosa è cambiato rispetto alla 0.4.11 Electron

- Le pagine web non hanno più un preload Node: girano nel browser, con la
  sandbox di Chromium, e non possono chiamare la shell.
- Il blocco annunci non intercetta più le richieste in-process: usa le regole
  `declarativeNetRequest` di Chromium, applicate dal browser stesso.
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
