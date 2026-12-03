# Integrazione di Umbrella nelle impostazioni di Chromium

`umbrella-settings.patch` aggiunge alla pagina **Privacy e sicurezza** di
`chrome://settings` una sezione **Umbrella** con:

- i controlli del blocco annunci e tracker (la pagina `?embed=privacy` servita
  dalla shell);
- il pannello VPN WireGuard e il collegamento alle impostazioni VPN di Windows
  (la pagina `?embed=vpn`).

La patch è scritta contro il tag Chromium **158.0.8127.88** (lo stesso del
motore `ungoogled-chromium_158.0.8127.88-1.1`) e tocca due file:

| File | Modifica |
| --- | --- |
| `chrome/browser/resources/settings/privacy_page/privacy_page.html` | aggiunge la sezione con i due iframe |
| `chrome/browser/ui/webui/settings/settings_ui.cc` | autorizza `frame-src` verso `http://127.0.0.1:47821` |

La shell rimuove `X-Frame-Options` e cambia `frame-ancestors` **solo** per le
pagine aperte con `?embed=`, e solo per un ancestor `chrome://` (in pratica
`chrome://settings`). Le altre pagine UI restano non incorporabili.

## Perché un iframe

Le impostazioni di Chromium sono WebUI compilate: non esiste un punto di
estensione runtime per aggiungere controlli a `chrome://settings`. Con un build
del sorgente la via più corta e mantenibile è inserire nella pagina nativa una
sezione che carica la UI Umbrella già esistente. I controlli restano quelli
della 0.4.11 (blocco annunci, eccezioni per sito, VPN WireGuard), ma vivono
dentro le impostazioni del browser.

La porta UI è fissa (**47821**) proprio perché l'URL dell'iframe è noto al
build di Chromium. La shell la usa per impostazione predefinita; se è occupata
si ferma con un messaggio esplicito. `UMBRELLA_UI_PORT=0` serve solo a test e
sviluppo e rende la sezione Chromium non collegata.

## Applicare la patch a ungoogled-chromium-windows

I passi dipendono dalla struttura del tuo checkout; con il repository
standard:

1. Prepara il build di `ungoogled-chromium-windows` per la revisione
   `158.0.8127.88` come fai normalmente.
2. Copia la patch tra le patch Windows:

   ```bash
   cp chromium/umbrella-settings.patch <build>/patches/
   echo "umbrella-settings.patch" >> <build>/patches/series
   ```

   La patch viene applicata dopo quelle di ungoogled-chromium e prima della
   compilazione. Se il tuo `build.py` usa un percorso diverso per le patch,
   aggiungila nella stessa serie.

3. Compila con la procedura abituale.

Se il sorgente è già estratto e patchato, applicala a mano:

```bash
cd <build>/src
git apply --check ../../chromium/umbrella-settings.patch
git apply ../../chromium/umbrella-settings.patch
# poi la tua solita ninja/autoninja
```

Se `git apply` rifiuta per contesto cambiato da una patch di ungoogled, apri i
due file e applica le due modifiche a mano: sono indipendenti dal resto.

## Dopo la build

1. Avvia Umbrella con `npm start` (o il pacchetto `dist/`).
2. Apri `chrome://settings/privacy`.
3. Scorri fino alla sezione **Umbrella**.

Se gli iframe restano vuoti:

- verifica che la shell sia in ascolto su `http://127.0.0.1:47821/ui/` e che
  l'altra istanza non occupi la porta;
- apri direttamente
  `http://127.0.0.1:47821/ui/panel.html?embed=privacy` in una scheda: se
  funziona, il problema è nel CSP di `chrome://settings` o nella build non
  aggiornata;
- controlla la console di `chrome://settings` (DevTools) per errori
  `frame-src` / `frame-ancestors`.

## Limiti

- La patch è stata scritta sui file esatti della 158.0.8127.88, ma **non è
  stata compilata in questo ambiente**: la compilazione e la verifica visiva
  vanno fatte sulla macchina che esegue il build.
- L'iframe mostra la UI Umbrella, non controlli nativi Chromium: è
  un'integrazione visiva e funzionale, non un nuovo tipo di pref.
- Per cambiare la porta bisogna modificare sia `DEFAULT_UI_PORT` in
  `runtime/ipc.ts` sia i due URL nella patch, poi ricompilare Chromium.
- Le stringhe della sezione sono in italiano e non passano dal sistema di
  localizzazione di Chromium.
