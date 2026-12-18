# Huske for mobil

Selvstendig Expo-app med dagsplan, kalender, lister, søk og lokale engangsvarsler.
Den har en egen app-ID og kan installeres ved siden av de eksisterende appene.
Denne versjonen bruker ingen konto, server eller skysynkronisering.

Bruk Node 22.24 eller nyere og npm. Kjør kommandoene i denne mappen.

```sh
npm ci
npm test
npm run typecheck
npx expo export --platform all
```

Bruk `npm run ios` med Xcode eller `npm run android` med Android SDK.
Med `npm run web` lagres oppgavene i nettleseren. Telefonvarsler krever mobilappen.
Eksemplene kan fjernes under Lister. De utløser ingen varsler.

## Før distribusjon

Prøv lagring, avvist varslingstillatelse, endring, fullføring, sletting og utsettelse på begge plattformer.
Test i bakgrunnen og etter omstart. Kontroller også skjermleser, stor skrift og tidsendringer.
Varslene skjuler oppgaveteksten. Appen planlegger de neste 60 varslene ved åpning og endringer.
Telefonens strømsparing kan forsinke levering. Datoer og tider følger lokal tid.
Lagringen er en lokal JSON-fil med forrige versjon i appens dokumentmappe.
Ingen synkronisering med Huske-serveren, gjentakelser eller deling i denne første utgaven.
