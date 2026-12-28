# Plex, Jellyfin og Skjolds egen motor, runde 2

28.12.2026 · chatgpt/media-plex-fortsett · PR #1094 · kode 774c3727 (inkluderer 95623a87)

## Hva som er endret

Web oppdaterer Hjem ved fokus. Web og Mac forklarer synktidspunktet i innstillingene. Web har fått oppsett av ekstern Jellyfin for egen motor. Se bilder/web-synk-2026-12-28.png. Oppsettet finnes bare på web.
iPhone, iPad, Apple TV, Android telefon, nettbrett, Fold og Android TV har uendret klientkode. Alle klienter får delt serveroppførsel ved henting av Hjem.

## Endrede filer i media

- DELT server/src/db.ts – migrering 5 med profillenker, privat API-nøkkel, synkstatus og siste motor.
- DELT server/src/plex/builtin.ts og compare.ts – les og skriv lokal historikk uten å endre favoritter, vis Plex-sammenligning.
- DELT server/src/plex/externalJellyfin.ts – separat klient, matching, kø, feilhåndtering og synk mot ekstern bruker.
- DELT server/src/routes/plex.ts – adminruter, status og oppstart. Ingen nye åpne ruter.
- DELT server/src/routes/library.ts og playback.ts, server/src/items.ts og watchEvents.ts – Hjem, fremdrift og settstatus, med videresending til den andre tjenesten.
- web/src/api/plex.ts og web/src/pages/settings/nav.ts – valgfrie svarfelt og meny for begge tjenester.
- DELT server/src/plex/sync.ts – les nylige stoppunkter per profil, oppdater Hjem og verifiser svar fra Plex.
- DELT server/src/plex/match.ts – skill gjensyn fra fullført avspilling.
- DELT server/src/engine/jellyfin/browse.ts – sjekk Plex før mellomlagret Hjem.
- DELT server/src/engine/jellyfin/playback.ts – varsle om pause én gang ved vellykket fremdriftsmelding.
- server/test/plex-sync.test.ts og server/test/engine-playback.test.ts – profilskille, gjensyn, synkretning og pauser.
- web/src/pages/HomePage.tsx – hent på nytt ved fokus med begge motorer.
- web/src/pages/settings/PlexSyncPage.tsx og apps/apple/Shared/Mac/MacServerStatusPlex.swift – oppdatert hjelpetekst.
- CHANGELOG.md, docs/API.md, docs/PLEX-SYNK.md og docs/showcase/skjold-apper.html – beskriv virkemåte og oppsett.

## Endret oppførsel og serveren

Kategori C. Bruk Innstillinger › Server › Tillegg › Plex-synk, koble riktige profiler og velg Synk automatisk og Begge veier. Vent til første matching er ferdig. GET /api/home henter opptil 20 nylige og 20 tidligere stoppunkter. Hjem kan vente opptil 900 ms, deretter kan det kreves ny åpning. POST /api/playback/progress varsler om pause etter ti sekunder av filmen før den regnes som ferdig. Synk bruker eksisterende konflikthåndtering og en toleranse på ti sekunder.
Med egen motor ligger valgene under Plex- og Jellyfin-synk. PUT /api/admin/jellyfin-sync kobler en profil, POST på /users under samme sti henter brukere. POST og DELETE på /:id starter full synk eller kobler fra. GET /api/admin/plex inkluderer builtin og externalJellyfin. Se docs/API.md. Migrering 5 legger til jf_sync_users, jf_sync_state og plex_sync_engine. Kontroller neste ledige migreringsnummer i OS-kopien. API-nøkkelen lagres i SQLite og må beskyttes også ved sikkerhetskopiering. Den returneres aldri til klienten.

Første synk kan endre begge bibliotekers historikk. Hjem henter inntil 30 nylige Jellyfin-titler og sjekker inntil 30 lokale posisjoner. Automatisk full gjennomgang av ekstern Jellyfin skjer hvert tiende minutt. Store bibliotek kan ta tid. Hver kobling avgjør konflikter separat. Unngå samtidig avspilling av samme tittel på flere servere. Koble riktig profil på begge tjenester. Ved bytte av motor matches Plex på nytt og separat Jellyfin settes på pause i Jellyfin-modus.

## Koblingen til Skjold OS

Ingen direkte endring i filene som er listet i del 2. Samordne særlig routes/library.ts med #1093. Ingen endring i porten, innloggingen eller tilpasningspunktene. Resultat av python3 ~/Downloads/skjold-os-sjekk.py media fra repoet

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

Koble fra Jellyfin og tilbakekall nøkkelen, slå av automatisk Plex-synk og reverser kodeendringene i 774c3727 og 95623a87. Nye tabeller kan stå ubrukt. Ingen automatisk nedgradering. Historikken som er overført beholdes. Ta sikkerhetskopi før første tilkobling.

## Hvordan det er prøvd

- node --import tsx --test test/plex-sync.test.ts test/engine-playback.test.ts besto 41/41 med begge motorene og simulerte servere. Fra Plex ved 22:30 til lokal Hjem og videre til ekstern Jellyfin, derfra ved 26:40 automatisk tilbake til Plex. Også prøvd feil ved lagring og nytt forsøk, sett/ikke sett, profilskille, adminvern, sammenligning og frakobling.
- Linux i Docker med npm run typecheck og npm test ga godkjent typekontroll og 640/643 før siste justering. Ny kjøring med --test-concurrency=4 besto 642/643 inkludert de to Theme Songs-testene. FFmpeg-testen for opptak målte 904 MB/time mot grense under 900. Samme feil på uendret ac819a6c med 907 MB/time i runde 1.
- Web npm test besto 27/27 og npm run build besto. Innstillinger kontrollert i lokal Chrome med demodata.
- xcodegen generate og xcodebuild -scheme SkjoldMac CODE_SIGNING_ALLOWED=NO build besto på macOS arm64.

## Ikke prøvd og åpne spørsmål

Ingen ekte Plex- eller Jellyfin-servere og ingen manuell avspilling på web, Mac, iPhone, iPad, Apple TV, Android telefon, nettbrett, Fold eller TV. Test pause på fysisk enhet og bytte tilbake til Plex. Ingen produksjonsendringer. Samordne med #1093 ved overlapp i avspilling, Hjem og dokumentasjon. Ikke publiser utstillingsmodellen uten avtale.
