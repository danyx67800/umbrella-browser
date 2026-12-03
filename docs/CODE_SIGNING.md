# Firma del codice e aggiornamenti firmati

Oggi gli installer di Umbrella **non sono firmati**: Windows SmartScreen mostra
"Autore sconosciuto" a ogni installazione e `electron-updater` installa
comunque l'aggiornamento, ma solo dopo che l'utente ha superato l'avviso.

La firma non può essere attivata da codice: serve un certificato intestato a te
(o alla tua azienda). Una volta ottenuto, `electron-builder` firma da solo, senza
modifiche al progetto.

## Opzione 1 — certificato .pfx (più semplice)

`electron-builder` legge già queste variabili d'ambiente, quindi `npm run dist`
produce installer firmati senza toccare `package.json`:

```fish
set -x CSC_LINK "C:\certificati\umbrella.pfx"   # oppure base64 del .pfx
set -x CSC_KEY_PASSWORD "<password del certificato>"
npm run dist
```

Verifica:

```powershell
Get-AuthenticodeSignature "release\Umbrella Setup <versione>.exe" | Format-List Status, SignerCertificate
```

`Status` deve essere `Valid`.

## Opzione 2 — Azure Trusted Signing (nessun file .pfx da custodire)

Con un account Azure Trusted Signing si firma in CI con un'identità gestita.
Aggiungi il blocco in `package.json` → `build.win`:

```json
"azureSignOptions": {
  "publisherName": "Nome esatto del profilo di firma",
  "endpoint": "https://weu.codesigning.azure.net/",
  "codeSigningAccountName": "nome-account",
  "certificateProfileName": "nome-profilo"
}
```

e installa il relativo pacchetto di firma (`npm i -D @electron/azure-trusted-signing`
secondo la documentazione electron-builder). Il resto della pipeline non cambia.

## Aggiornamenti

`electron-updater` verifica la firma dell'installer scaricato su Windows quando
`publish` è configurato (è già così: provider GitHub, repo
`perosss03-spec/umbrella-browser`). Con gli installer firmati l'aggiornamento
diventa silenzioso e SmartScreen non interrompe l'utente.

## Cosa non risolve la firma

- La reputazione SmartScreen si costruisce nel tempo: con un certificato EV o
  con Azure Trusted Signing è immediata, con un certificato standard può servire
  qualche giorno/installazione.
- La firma non cambia il comportamento dell'app: nessuna modifica a
  `electron/main.ts` è necessaria.
