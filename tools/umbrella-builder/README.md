# Umbrella Builder

Applicazione Windows (WinForms, .NET Framework 4.8) per compilare un sorgente
Chromium con la patch Umbrella, senza passare dalla riga di comando.

## Cosa fa

1. Valida la cartella `src` di Chromium.
2. Applica `chromium/umbrella-settings.patch` se non è già presente, usando
   `git apply` e, se serve, `patch -p1`.
3. Se `out\Default\args.gn` manca, lo crea con i valori del campo **Argomenti GN**.
4. Se `out\Default\build.ninja` manca, esegue `gn gen`.
5. Lancia `autoninja -C <out> chrome` (o `ninja` se `autoninja` non c'è) e mostra
   log, percentuale e tempo trascorso.
6. A fine build verifica `out\Default\chrome.exe` e abilita **Apri output**.

Non scarica il sorgente, non esegue `gclient sync` e non crea un pacchetto:
il sorgente deve essere già sincronizzato e configurato per il build.

## Requisiti

- Windows 10/11 x64 con **.NET Framework 4.8** (già presente).
- Sorgente Chromium 158.0.8127.88 già scaricato con `gclient` (cartella `src`).
- **Visual Studio** con workload C++ e Windows SDK.
- **depot_tools** nel PATH oppure indicata nell'app.
- **Python 3** nel PATH (serve a `gn`/`autoninja`).
- Spazio libero: almeno 20 GB, meglio 100+ GB.

## Compilare l'app

Doppio clic su `build.cmd` (oppure eseguilo da terminale). Produce
`UmbrellaBuilder.exe` nella stessa cartella. Non serve Visual Studio per
compilare questa piccola app: usa il compilatore C# incluso in .NET Framework.

## Usarla

1. Apri `UmbrellaBuilder.exe`.
2. **Sorgente Chromium**: seleziona la cartella `src` (quella con `chrome/`,
   `build/` e `BUILD.gn`). Puoi selezionare anche la cartella padre: l'app
   riconosce `src` e `build\src`.
3. **depot_tools**: facoltativa se è nel PATH.
4. **Patch Umbrella**: precompilata sul file del repository.
5. **Cartella build**: `out\Default` rispetto al sorgente, oppure un percorso
   assoluto.
6. **Argomenti GN**: usati solo quando crea `args.gn`.
7. **Verifica** controlla sorgente, patch, strumenti, Visual Studio e spazio.
8. **Avvia build**. La build può durare ore: lascia l'app aperta. **Annulla**
   termina l'albero di processi con `taskkill`.

Il log viene mostrato e salvato in
`%LOCALAPPDATA%\UmbrellaBuilder\build-AAAAMMGG-HHMMSS.log`; le impostazioni in
`%LOCALAPPDATA%\UmbrellaBuilder\settings.json`.

## Errore comune: "Sorgente non valido"

Se hai selezionato `CM-Umbrella\src`, quella è la UI React di Umbrella, non
Chromium. La verifica cerca `chrome/`, `build/` e `BUILD.gn`; il percorso
giusto è la cartella `src` del checkout Chromium, di solito:

```text
...\ungoogled-chromium-windows\build\src
```

Non basta correggere il percorso: per compilare servono anche `depot_tools`
(che fornisce `autoninja` e `gn`), Visual Studio con C++ e il sorgente già
sincronizzato con `gclient`. Se la verifica dice "Non trovo autoninja ... né
ninja.exe", `depot_tools` non è nel PATH: aggiungilo e riapri l'app.

Questa app **non scarica** Chromium e non compila il progetto Umbrella: compila
solo un albero Chromium già pronto.

## Controlli da riga di comando

L'app può essere verificata senza aprire la finestra:

```bat
UmbrellaBuilder.exe --check   "C:\chromium\src" "%TEMP%\check.txt"
UmbrellaBuilder.exe --dry-run "C:\chromium\src" "%TEMP%\dry.txt"
UmbrellaBuilder.exe --apply-patch "C:\chromium\src" "%TEMP%\patch.txt"
```

- `--check` scrive nel file un report su sorgente, patch, strumenti e
  prerequisiti; esce con `0` se non ci sono errori.
- `--dry-run` aggiunge i comandi che eseguirebbe, senza toccare nulla.
- `--apply-patch` applica la patch e riporta l'esito.

## Limiti

- La patch è per Chromium **158.0.8127.88**; su un albero ungoogled già
  patchato il contesto può differire. In quel caso applica a mano
  `chromium/umbrella-settings.patch` e lascia disattivata l'applicazione
  automatica.
- Se `args.gn` esiste già, l'app non lo modifica: usa la configurazione
  esistente. Se manca `build.ninja`, esegue `gn gen` con quegli argomenti.
- L'exe non è firmato: SmartScreen può chiedere conferma al primo avvio.
- Non è stato provato un build Chromium completo su questa macchina: testati
  compilazione dell'app, rilevamento, patch e comandi previsti.
