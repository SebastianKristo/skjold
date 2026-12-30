# Skjold Media for Windows x64

Pakk ut hele ZIP-filen og åpne **Skjold Media.exe**. Dette er en usignert, portabel testversjon. Angi adressen til Media-serveren, inkludert eventuell port. Bruk HTTPS utenfor lokalnettet. Du kan bruke en frittstående Media-server eller en server satt opp med Skjold OS. Med Skjold OS vises innloggingssiden og grensesnittet fra serveren, og Windows må stole på sertifikatet til serveren.

Appen husker serveradressen lokalt i server.txt under brukerens appdata. Bytt med Ctrl+Shift+S, last på nytt med Ctrl+R og bytt til fullskjerm med F11.

## Bygg fra roten av repoet

```sh
cd media/web
npm ci
npm run build
cd ../apps/windows
npm ci --ignore-scripts
npm test
npm run build
node smoke.cjs
```

På Windows kjører testen den pakkede appen i dist/Skjold Media-win32-x64. Den kontrollerer at servervalg og manuelt oppsett åpnes med en lokal testserver. På Mac kreves npm ci med installasjonsskript for å kjøre testen med lokal Electron.

Electron inkluderer webklienten fra dette bygget. Serveren leverer data og video. Med Skjold OS kommer også grensesnittet fra serveren. Avspilling og nedlastinger følger webklientens støtte. Casting til Chromecast og passnøkler er ikke tilgjengelig i Electron. Mac-appen bruker SwiftUI og Apples egne avspillingskomponenter.
