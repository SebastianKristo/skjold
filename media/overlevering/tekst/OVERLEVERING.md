# Overlevering av «Undertekster, filkontroll og raskere bibliotek», runde 1

SebastianKristo/skjold · chatgpt/media-tekst · PR #1090 · kode 205ab40 · 28.12.2026. Dokumentasjonscommit er grenens HEAD. Grunnlag ffd726d.

## Hva som er endret

Nett, iPhone, iPad, Mac, Apple TV, Android telefon, nettbrett, Fold og Android TV har søk og filter for manglende norsk tekst. Nett kan også filtrere på engelsk, svensk og dansk. Administrator kan laste opp via nett og filvelger der enheten støtter det. På Apple TV må filen legges til fra en annen klient.

## Endrede filer

- media/CHANGELOG.md – brukersynlig endring
- media/apps/android/app/src/main/java/no/skjold/app/screens/library/LibraryScreen.kt – tekstspor, filtrering eller språkvalg
- media/apps/android/app/src/main/java/no/skjold/app/screens/player/PlayerSheets.kt – tekstspor, filtrering eller språkvalg
- DELT media/apps/android/core/src/main/java/no/skjold/core/api/SkjoldApi.kt – tekstspor, filtrering eller språkvalg
- DELT media/apps/android/core/src/main/java/no/skjold/core/model/Models.kt – tekstspor, filtrering eller språkvalg
- DELT media/apps/android/core/src/main/java/no/skjold/core/repo/SkjoldRepository.kt – tekstspor, filtrering eller språkvalg
- DELT media/apps/android/player/build.gradle.kts – tekstspor, filtrering eller språkvalg
- DELT media/apps/android/player/src/main/java/no/skjold/player/SubtitlePicker.kt – tekstspor, filtrering eller språkvalg
- media/apps/android/tv/src/main/java/no/skjold/tv/screens/TvHomeScreen.kt – tekstspor, filtrering eller språkvalg
- media/apps/android/tv/src/main/java/no/skjold/tv/screens/TvLibraryScreen.kt – tekstspor, filtrering eller språkvalg
- media/apps/android/tv/src/main/java/no/skjold/tv/screens/TvPlayerScreen.kt – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Mac/MacAPI.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Mac/MacLibraryPage.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Mac/MacRouter.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Models/Models.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Networking/APIEndpoints.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Player/PlayerController.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Player/PlayerOverlays.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Player/TVPlayerChrome.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Screens/LibraryView.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Screens/PadLibrary.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Screens/PhoneScreens.swift – tekstspor, filtrering eller språkvalg
- DELT media/apps/apple/Shared/Screens/TVHome.swift – tekstspor, filtrering eller språkvalg
- media/docs/API.md – API eller visningsmodell
- media/docs/showcase/skjold-apper.html – API eller visningsmodell
- media/server/src/downloads.ts – kontroll og nye forsøk
- media/server/src/engine/jellyfin/browse.ts – tekstspor, filtrering eller språkvalg
- media/server/src/engine/jellyfin/downloads.ts – kontroll og nye forsøk
- media/server/src/engine/jellyfin/playback.ts – tekstspor, filtrering eller språkvalg
- media/server/src/engine/jellyfin/subtitles.ts – tekstspor, filtrering eller språkvalg
- media/server/src/images.ts – utsatte oppslag og atomisk lagring
- media/server/src/library/integrity.ts – lesbarhet og lengde
- media/server/src/library/probe.ts – velg videospor uten omslag
- media/server/src/library/scanner.ts – bibliotekskanning
- media/server/src/preferences.ts – tekstspor, filtrering eller språkvalg
- media/server/src/recommend.ts – mindre data per anbefaling
- media/server/src/routes/adminExtra.ts – administrativ kontroll
- media/server/src/routes/library.ts – tekstspor, filtrering eller språkvalg
- media/server/src/routes/playback.ts – tekstspor, filtrering eller språkvalg
- media/server/src/routes/subtitles.ts – tekstspor, filtrering eller språkvalg
- media/server/src/segments/detect.ts – gjenbruk av lydavtrykk
- media/server/src/subtitles/manager.ts – tekstspor, filtrering eller språkvalg
- media/server/src/subtitles/opensubtitles.ts – tekstspor, filtrering eller språkvalg
- media/server/test/engine-extras.test.ts – regresjonstester
- media/server/test/tekst-og-kontroll.test.ts – regresjonstester
- media/web/src/api/admin.ts – administrativ kontroll
- media/web/src/api/endpoints.ts – tekstspor, filtrering eller språkvalg
- media/web/src/api/types.ts – tekstspor, filtrering eller språkvalg
- media/web/src/components/SubtitleTools.tsx – tekstspor, filtrering eller språkvalg
- media/web/src/pages/LibraryPage.tsx – tekstspor, filtrering eller språkvalg
- media/web/src/pages/settings/LibrariesPage.tsx – kontroll av bibliotek
- media/web/src/pages/settings/WebPages.tsx – tekstspor, filtrering eller språkvalg
- media/web/src/player/PlayerPage.tsx – tekstspor, filtrering eller språkvalg

## Endret oppførsel og serveren

Søket normaliserer språk, prøver tittel ved tomt oppslag og bruker OpenSubtitles for manglende Jellyfin-språk når nøkkel finnes. Begge motorer bruker reservespråk satt på nett. Delte spor krever administrator ved opplasting og henting. Vanlige brukere kan søke. Nye omkodede filer kontrolleres før de merkes ferdige. Originalfiler og gamle nedlastinger kontrolleres ikke automatisk. Bibliotekkontrollen undersøker metadata og en videoramme ved slutten. Den er ingen full integritetstest. Ingen ny migrering.

## Undertekster og kontroll av medier (28.12.2026)

GET /api/items støtter missingText=nor|eng|swe|dan for type=movie eller episode. Tvungne spor teller ikke. Jellyfin leser spor sidevis. Ved flere treff er total et nedre anslag fram til siste side.
GET /api/items/:id/subtitles/search?language=nor,eng tar 1–10 språk. Ved tomt treff prøves tittelen hos OpenSubtitles. Mislykkede leverandørkall kan gi 502. Søket er åpent for innloggede. POST /api/items/:id/subtitles med {fileName,content,language} (tekst) og POST /api/items/:id/subtitles/download krever administrator siden spor deles. Eldre klienter får 403 uten denne rollen.
Profilfeltet subtitleFallbacks er en valgfri ordnet liste med opptil tre språk på tre bokstaver. Standard er tom liste.

GET /api/admin/media-check viser siste kontroll i minnet. POST samme sted med {} starter eller viser pågående kontroll. {stop:true} stanser etter gjeldende fil. Begge krever administrator og gir {running,checked,healthy,stopped,error,issues:[{id,title,reason}]}. De første 500 avvikene vises. Kontrollen endrer ingen filer og krever lokal lesetilgang også med Jellyfin.

## Koblingen til Skjold OS

routes/adminExtra.ts har bare tillegg for kontroll av media. Dette er en av filene med lokale OS-tilpasninger i del 2. Ingen endring av innlogging, port eller OS. Hele resultatet fra skjold-os-sjekk.py med maskert lokal sti følger.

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

1 feil. Serverloggen: [lokal sti skjult]
```

## Slik angres endringen

Ta sikkerhetskopi før innføring. Rull tilbake koden og behold brukerdata. Opplastede filer blir liggende.

## Hvordan det er prøvd

Typekontroll og 645 av 645 servertester bestått i isolert Linux-miljø. Bygd SkjoldiOS, SkjoldTV og SkjoldMac uten signering, Android app og tv i debug og nett i produksjonsmodus. Chrome med innebygd motor og generert film ga ett norsk mangeltreff før opplasting av SRT og null etter. Kontroll fant manglende metadata-ID. Simulert Jellyfin testet språk, tvungne spor, søk, leverandørfeil og avvist skriving. Simulert OpenSubtitles testet tomt treff, nytt oppslag og feil. Avkortet film ble avvist selv ved returkode null. Lokalt mot ffd726d, median av ni forsøk med 5 000 syntetiske filmer i SQLite, gikk similarTo fra 15,64 til 3,80 ms og 500 lokale plakatoppslag med eksisterende fil fra 5,63 til 0,76 ms. For 20 episoder uten treff falt antall lesinger av lydavtrykk fra 148 til 40. Skanneren frigjør listen tidligere, uten egen tidsmåling. GitHub-kontrollene var ikke ferdige ved overlevering.

Bilder i bilder/ er fra nettbygget 0.6.1, 205ab40 i Chrome på Mac, 1320 × 850, 28.12.2026. Syntetisk innhold.

## Ikke prøvd

Ekte OpenSubtitles-konto, fysisk fjernkontroll og filvelger, Fold, delt skjerm, store Jellyfin-bibliotek og NAS. Ingen garanti for treff eller at avkortet tekst uten lesefeil oppdages. Ekte Skjold OS og Jellyfin er ikke prøvd.

## Kjente feil og åpne spørsmål

Kjent 403 fra main. **#1087 og #1091 har hver sin nye migrering etter steg 4 på main.** Ikke veksle mellom disse grenene på samme database. Ved samlet innføring må begge legges etter hverandre som separate steg, først hls_index og så personal_channels på en ren main-base. Test oppgradering fra kopi av faktisk database. Behold alle bidrag i endringslogg, API og visningsmodell. Modellen er ikke publisert.

## Det Claude bør se særlig på

Ta vare på OS-tilpasningene i routes/adminExtra.ts. Samordne med #1060, #1069 og #1087. Vurder eldre klienters visning av 403 og test opplasting til Jellyfin med skrivebeskyttet bibliotek.
