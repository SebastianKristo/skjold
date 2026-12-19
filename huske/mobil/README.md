# Huske for mobil

Selvstendig Expo-app med dagsplan, kalender, vaner, lister, søk og lokale engangsvarsler.
På iOS oppdaterer den eksisterende Huske. Den bruker egen lagring og importerer ikke gamle oppgaver.
Lab-widgetene følger ikke med. Android beholder sin egen app-ID.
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

Velg «Logg inn med Skjold» ved første start eller fra profilringen øverst til høyre.
Cloud finner Skjoldlab via /finn-tjeneste med tjeneste=lab og retur til skjoldhuskemobil://finn.
Ved flere servere velges riktig server hos Cloud. Skjoldlab står for Kalender-API-et og den registrerte OIDC-returen.
Avtaler hentes automatisk etter innlogging. Toveissynk krever eget samtykke. Under Avanserte valg kan
du oppgi egen HTTPS-adresse. «Bruk Huske lokalt» lagrer valget på telefonen uten å opprette en konto.
Navn og bilde kommer fra den tilknyttede Skjoldlab-brukeren via /api/me og /api/me/avatar.
Uten bilde vises initialer eller et profilsymbol.
Bruk et eget appbygg. Nettforhåndsvisning og Expo Go støtter ikke denne innloggingen.
Klienten følger Skjoldlabs eksisterende Huske-kontrakt med PKCE og retur til `huske://auth`.
Hvis begge Huske-appene er installert, kan telefonen åpne den gamle ved retur fra innlogging.
App-tokenet lagres i SecureStore. Koble fra for å fjerne det og forsøke å avslutte serverøkten.

### Automatisk toveissynk

Oppdater Skjoldlab først. Åpne Kalender → Skjold Kalender og slå på Automatisk toveissynk per konto på hver telefon.
Logg inn på nytt hvis appen mangler konto-ID. Nye oppgaver er forhåndsvalgt for synk, med en bryter for å holde dem lokale.
Eksisterende lokale påminnelser kan kobles enkeltvis. Dette oppretter en ny avtale, også om du tidligere har laget en manuell kopi.
Eksempler og andre lokale oppgaver overføres aldri samlet.

Huske viser private, lokale enkeltavtaler med klokkeslett som oppgaver. Nye avtaler fra Huske varer i 30 minutter.
Tid, tittel og sletting går begge veier. Ferdigstatus følger med til andre Huske-enheter via Kalender.
Notater, lister, merking og telefonvarsler forblir på enheten. Slå på varsler for importerte avtaler ved behov.
Heldagsavtaler, familie, gjentakelser, invitasjoner og eksterne kilder som Google vises separat via den vanlige kalenderoversikten.
Den manuelle kopieringen til Privat kan bruke Google når automatisk synk er slått av.

Endringer ligger i den lokale planen til serveren bekrefter dem. Appen prøver etter lagring, ved åpning, når den blir aktiv,
og hvert minutt i forgrunnen når redigering er lukket. Bakgrunnsjobben ber om minst 15 minutter mellom forsøk.
Systemet bestemmer om og når den får kjøre. Låst telefon kan hindre tilgang til nøkkelringen.
Når synk er pauset, venter også slettinger til den slås på igjen. Ved utlogging skjules kontotilknyttede oppgaver.
De er fortsatt lagret på enheten. Uten Skjoldlab fungerer de lokale funksjonene som før.

Ved konflikt beholder Kalender sin versjon. Avvikende lokale endringer eller gjenværende notater ved sletting
bevares i en merket kopi uten varsling. Avtaler med notat, sted eller kartpunkt må slettes i Kalender.
Bruk Oppdater for å prøve igjen. Se [API og testoppsett](../../lab/docs/huske-synk.md).

## Vaner

Lag en daglig vane og trykk på en dato for å registrere eller angre. Du kan rette tidligere uker
tilbake til startdatoen. En åpen dag i dag bryter ikke rekken fra i går. Trykk på navnet for å endre
eller slette vanen. Sletting fjerner også historikken etter bekreftelse.
Vaner er lokale på enheten, også etter utlogging. De sendes ikke til Kalender og har ikke egne varsler.

## Navigasjon

Expo Router NativeTabs bruker systemfaner på iOS og Android. På støttet iOS 26 styrer systemet Liquid Glass
i fanelinjen. Knappene bruker expo-glass-effect der det er tilgjengelig. Redigering bruker et systemark.
Android får fem vektorikoner fra withTabs.js ved prebuild. Bygg mobilappen på nytt etter oppgradering.
Test fanebytte, tilbakeknapp, innlogging og redusert bevegelse på begge plattformer.
Test også redusert gjennomsiktighet på iOS.

## Appikon og haptikk

Expo bruker assets/icon.png på iOS og som vanlig ikon. Android bruker også assets/adaptive.png på varm, lys bakgrunn med ekstra marg til ikonmasken.
Test at det nye ikonet vises etter en oppgradering. Kontroller fanevalg, datovalg, knapper og avkrysning
på fysiske telefoner med og uten systemhaptikk. Nettversjonen bruker ikke vibrasjon.
