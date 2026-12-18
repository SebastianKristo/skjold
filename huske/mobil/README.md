# Huske for mobil

Selvstendig Expo-app med dagsplan, kalender, lister, søk og lokale engangsvarsler.
Den har en egen app-ID og kan installeres ved siden av de eksisterende appene.
Lokale påminnelser fungerer uten konto. Mobilappene har valgfri tilkobling til Skjold Kalender.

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

## Skjold Kalender

Åpne Kalender → Skjold Kalender. Oppgi HTTPS-adressen til egen Skjoldlab og velg «Logg inn med Skjold».
Bruk et eget appbygg. Nettforhåndsvisning og Expo Go støtter ikke denne innloggingen.
Klienten følger Skjoldlabs eksisterende Huske-kontrakt med PKCE og retur til `huske://auth`.
Hvis begge Huske-appene er installert, kan telefonen åpne den gamle ved retur fra innlogging.
App-tokenet lagres i SecureStore. Koble fra for å fjerne det og forsøke å avslutte serverøkten.

Appen leser `GET /api/kalender?from=…&to=…` for synlig periode ved tilkobling, månedsskifte,
manuell oppdatering og når appen blir aktiv. Avtalene holdes i minnet. Trykk på en avtale for å
lage en selvstendig lokal påminnelse. Heldagsavtaler får kl. 09 som forslag.
Åpne en lagret påminnelse og velg «Legg i Skjold Kalender» for å sende en kopi av tittel og tid til
`POST /api/kalender/events`. Avtalen varer i 30 minutter i Privat. Serverens kalender kan bruke Google.
Endringer og sletting overføres ikke til kopien. Sjekk kalenderen før du prøver igjen ved nettfeil.

## iOS

På støttet iOS 26 bruker verktøylinjen og knappene Apples UIGlassEffect og UIGlassContainerEffect
via expo-glass-effect. Redigering bruker et systemark. Test på iOS med og uten redusert gjennomsiktighet.
Android og eldre iOS bruker vanlige knapper og paneler.
