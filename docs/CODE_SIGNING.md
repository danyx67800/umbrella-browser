# Firma del codice

Umbrella 0.4.11 (ungoogled-chromium) viene distribuito come cartella portable:
`Umbrella.cmd`, la shell `runtime/`, l'interfaccia compilata `ui/`, il motore di
filtri `data/` e il motore ungoogled-chromium installato accanto.

Non esiste più un installer NSIS prodotto da `electron-builder`, quindi non
esiste una firma automatica dell'installer. Restano due punti da conoscere.

1. **SmartScreen e PowerShell.** `Umbrella.cmd` richiede Node.js 24 e avvia
   `runtime/cli.ts`. Se distribuisci un eseguibile wrapper (per esempio
   compilato con `bun build --compile`), Windows mostrerà "Autore sconosciuto"
   finché quel file non è firmato con un certificato di code signing.
2. **Finestre native di Windows.** Le finestre di dialogo (scegli wallpaper,
   importa `.conf`, esporta backup) sono aperte con PowerShell `-STA`. Un
   antivirus può chiedere conferma la prima volta: l'operazione è locale e non
   scarica nulla.

## Se vuoi firmare

Serve un certificato di code signing intestato a te o alla tua azienda
(EV o standard). Con `signtool.exe`:

```bat
signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /f certificato.pfx /p PASSWORD Umbrella.exe
```

La firma va applicata all'eseguibile che gli utenti avviano davvero. La shell
Node, le pagine in `ui/` e il motore di filtri non sono firmabili separatamente:
la loro integrità dipende dalla cartella distribuita.
