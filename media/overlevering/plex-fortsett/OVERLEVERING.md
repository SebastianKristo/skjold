# Fortsett fra Plex i Skjold, runde 1

28.12.2026 · chatgpt/media-plex-fortsett · PR #1094 · kode 95623a87

## Hva som er endret

Web oppdaterer Hjem ved fokus. Web og Mac forklarer synktidspunktet i innstillingene. Ingen layoutendringer.
iPhone, iPad, Apple TV, Android telefon, nettbrett, Fold og Android TV har uendret klientkode. Alle klienter får delt serveroppførsel ved henting av Hjem.

## Endrede filer i media

- DELT server/src/plex/sync.ts – les nylige stoppunkter per profil, oppdater Hjem og verifiser svar fra Plex.
- DELT server/src/plex/match.ts – skill gjensyn fra fullført avspilling.
- DELT server/src/engine/jellyfin/browse.ts – sjekk Plex før mellomlagret Hjem.
- DELT server/src/engine/jellyfin/playback.ts – varsle om pause én gang ved vellykket fremdriftsmelding.
- server/test/plex-sync.test.ts og server/test/engine-playback.test.ts – profilskille, gjensyn, synkretning og pauser.
- web/src/pages/HomePage.tsx – hent på nytt ved fokus med Jellyfin.
- web/src/pages/settings/PlexSyncPage.tsx og apps/apple/Shared/Mac/MacServerStatusPlex.swift – oppdatert hjelpetekst.
- CHANGELOG.md, docs/API.md, docs/PLEX-SYNK.md og docs/showcase/skjold-apper.html – beskriv virkemåte og oppsett.

## Endret oppførsel og serveren

Kategori C. Bruk Innstillinger › Server › Tillegg › Plex-synk, koble riktige profiler og velg Synk automatisk og Begge veier. Vent til første matching er ferdig. GET /api/home henter opptil 20 nylige og 20 tidligere stoppunkter. Hjem kan vente opptil 900 ms, deretter kan det kreves ny åpning. POST /api/playback/progress varsler om pause etter ti sekunder av filmen før den regnes som ferdig. Synk bruker eksisterende konflikthåndtering og en toleranse på ti sekunder. Ingen nye felt, databasesteg eller innstillinger. Bare Jellyfin-motoren. Egen motor og separate Jellyfin-kontoer er utenfor denne koblingen.

## Koblingen til Skjold OS

Ingen endring i porten, innloggingen eller tilpasningspunktene. Resultat av python3 ~/Downloads/skjold-os-sjekk.py media fra repoet

```
OK    merket i server/src/index.ts finnes nøyaktig én gang
OK    token-linjen i web/src/api/client.ts finnes nøyaktig én gang
OK    typekontroll med tilpasningen
OK    /api/health svarer uten portens headere
OK    uten portens headere: 403
OK    feil nøkkel: 403
OK    ugyldig bruker: 403
OK    administrator er logget inn
OK    vanlig bruker er en egen bruker
OK    samme bruker neste gang
OK    rolle som ikke stemmer: 403
OK    Hjem
OK    innstillinger lagres
OK    vanlig bruker får ikke serverinnstillingene
OK    administrator får serverinnstillingene
OK    bibliotek fra SKJOLD_LIBRARIES
FEIL  Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)  → (403, {'error': 'Skjold OS'})

1 feil.
```

Med serverrettelsen db5c7aa3 fra #1093 i separat testkopi besto alle 17. Importen i routes/library.ts ble tilpasset hovedgrenen i kopien. Hold denne rettelsen i egen PR.

## Slik angres endringen

Slå av Synk automatisk for å stoppe videre synk. Reverter 95623a87 og bygg på nytt for tidligere logikk. Ingen skjemaendringer. Allerede synkronisert historikk blir stående på begge servere.

## Hvordan det er prøvd

- Serverens node --import tsx --test test/plex-sync.test.ts test/engine-playback.test.ts besto 40/40. Simulert gjensyn fra 22:30, videre til 26:40, annen profil urørt.
- Linux i Docker med npm run typecheck og npm test ga godkjent typekontroll og 640/642. Søk besto ved isolert omkjøring. FFmpeg-testen for opptak målte 904 MB/time mot grense under 900, også feil på uendret ac819a6c med 907 MB/time.
- Web npm test besto 27/27 og npm run build besto.
- xcodegen generate og xcodebuild -scheme SkjoldMac CODE_SIGNING_ALLOWED=NO build besto på macOS arm64.

## Ikke prøvd og åpne spørsmål

Ingen ekte Plex- eller Jellyfin-servere og ingen manuell avspilling på web, Mac, iPhone, iPad, Apple TV, Android telefon, nettbrett, Fold eller TV. Bekreft faktisk motor og kontokobling. Test også pause på fysisk enhet og bytte tilbake til Plex. Ingen produksjonsendringer. Samordne med #1093 ved overlapp i avspilling, Hjem og dokumentasjon.
