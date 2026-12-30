# Logg inn på TV med Skjold Media-appen

28.12.2026 · Runde 5 · chatgpt/media-webfunksjoner · #1093 · 098478fb

Android TV viser en QR-kode for Skjold Media-appen først. Velg Nettleser for å logge inn på nett. Sebastian godkjente begge TV-menyene. apps/android/tv/src/main/java/no/skjold/tv/screens/TvAuthScreens.kt styrer presentasjonen. Se også CHANGELOG.md og docs/showcase/skjold-apper.html. iPhone, iPad, Mac, Android telefon, nettbrett, Fold og web er uendret.

## Oppførsel og server

TV-en bruker den eksisterende mobiladressen skjold://link?code=… med seks tegn fra enhetskoden. QR-valget Nettleser bruker qrUrl med web=1. Samme økt og utløp ved bytte. Koden må godkjennes av brukeren på samme server. Ingen automatisk innlogging eller serverbytte. Passord, manuelt kodevalg og serverbytte er bevart. Ingen endringer i server, database, OS, autentiseringsprotokoll eller signering. OS-sjekken ble ikke kjørt på nytt for disse TV-filene. Forrige resultat står nedenfor. Angre kode- og dokumentasjonscommit for plattformen uten databasesteg.

## Kontroll

- xcodebuild SkjoldTV med generisk tvOS-simulator uten signering besto. Apple TV 4K 1080p tvOS 27.3, kode 811d17d4. Leste QR fra simulatoren med Core Image og bekreftet at den kun har forventet adresse og seks tegn. Skjermbildet i #1069 viser menyutsnitt uten aktiv kode.
- simctl openurl med fiktiv kode i iPhone 17 Pro-simulator åpnet Media etter systembekreftelse. Simulatoren ba om serveradresse.
- Gradle --offline :tv:compileDebugKotlin :app:compileDebugKotlin besto.
- Ikke prøvd med fysiske kameraer, innlogget mobil, Android-emulator, utløp eller nettleserbytte. Enkelte kameraer kan ignorere egendefinerte lenker. Bruk da Skjold-appens kodeskanner eller velg Nettleser. Kontroller særlig at valgt server stemmer før godkjenning.

---

# Innstillinger og mobilfjernkontroll

28.12.2026 · Runde 4 · chatgpt/media-webfunksjoner · #1093 · b88af46a

Web har egne sider for automatisk vedlikehold og avspillingsstatus. Web og Android har ny fjernkontroll med sveip og enhetsvalg. Slå på styring for samme profil på begge enheter. Åpne Mer › Fjernkontroll i web eller Innstillinger › Fjernkontroll på mobil. Sveip vannrett for å hoppe 15 sekunder. Trykk for spill eller pause. Bruk knappene som alternativ. TV-meny og volum styres fortsatt på TV-en.

## DELT kode og virkning

Apple i #1069, web og Android i #1093. RemoteDevices.swift og Remote.kt deler mottaker med henholdsvis Mac og Apple TV samt Android TV. Disse har samme skjermbilder som før. Alle mottakere rapporterer status raskere etter en kommando. Android telefon, nettbrett og Fold bruker PlaybackRemote. Innstillingsmenyen på web grupperer servervalg, holder søket synlig på stor skjerm og åpner gruppen med valgt side. Bibliotekhelse har filkontroll og snarveier til drift. Nye søketester sjekker administratorgrensen. Se også CHANGELOG.md og docs/showcase/skjold-apper.html.

media/apps/android/app/src/main/java/no/skjold/app/screens/settings/PlaybackRemote.kt
media/apps/android/app/src/main/java/no/skjold/app/screens/settings/SettingsScreen.kt
media/apps/android/player/src/main/java/no/skjold/player/Remote.kt
media/web/src/libraryTools/Automation.tsx
media/web/src/libraryTools/LibraryTools.tsx
media/web/src/libraryTools/tools.css
media/web/src/pages/settings/SettingsPage.tsx
media/web/src/pages/settings/nav.ts
media/web/src/player/Remote.tsx
media/web/src/player/remote.css
media/web/src/styles/settings.css
media/web/test/settings-menu.test.ts

## Server og angre

Ingen nye felter, motorendringer eller databasesteg. POST /api/me/remote gir devices og command, POST /api/me/remote/control bruker target, action, position og source. GET /api/admin/automation gir plan, status, inspection, gpu og sessions. PUT lagrer hele planen. Behold mottakeren i #1093 ved testing av Apple. Angre kodecommit og dokumentasjonscommit i hver gren. Lagrede valg beholdes. Ingen nye OS-tilpasninger.

## Kontroll og bilder 28.12.2026

- #1093 b88af46a. npm test 32/32 og npm run build besto. Gradle :app:compileDebugKotlin :tv:compileDebugKotlin besto. Chrome 1320 × 850, 390 × 844 og 420 × 860 med lokal testserver. Sjekket lagring ved omlasting, GPU-søk og filkontroll. To nettlesere med testfilm. Pause ved 27,20 s, sveip til 42,20 s og flytting med opprinnelig spiller på pause.
- #1069 16c0e14b. xcodebuild for SkjoldiOS og SkjoldTV i simulator uten signering besto. iPhone-bildet er en isolert SwiftUI-visning med fiktive enheter i simulatoren før siste justering av statusoppdatering og låsing av enhetsvalg.
- Ikke prøvd på fysisk utstyr, Android-emulator, iPad i delt skjerm eller med ekte GPU-data. Mac ikke bygget i denne runden. Kontroller raske kommandoer og profilbytte. Gjentatte sveip kan bruke samme sist rapporterte posisjon. Silo internal/playback/remote/control.go og move.go brukt som referanse. Egen kode.

## Skjold OS på #1093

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
OK    Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)

Koblingen til Skjold OS er hel.

---

# Fjernkontroll, undertekster og server, runde 3

28.12.2026 · #1093 · chatgpt/media-webfunksjoner · kode f6df653f. Følger opp Sebastians valg av funksjoner fra del 3–6. Samordne med #1069 for Apple-klientene, #1090 for undertekster og #1091 for migrering 5.

## Bruk

- Web har Mer › Fjernkontroll, Android telefon/nettbrett/Fold har Innstillinger › Fjernkontroll. Slå på mottak på begge enheter med samme profil. Android TV tar imot via Innstillinger. Web kan kreve et trykk på Spill. Ingen styring av Se sammen, opptak, direktesending eller frakoblede kopier er tilsiktet. Mottakerens posisjon kan avvike noen sekunder under flytting.
- I spilleren velges tekst for serien med språket samt tvungen tekst og hørselsstøtte. Slå av tekst og fjern serievalget for å gå tilbake. Tekststil gjelder denne enheten og vanlig tekst, ikke innbrent tekst. Android endrer stilen neste gang spilleren åpnes.
- Webadministrator finner analyse i Bibliotekverktøy › Undertekster › Vis spor. Tekstkontroll og synk er heuristikker. Lydanalysen gir et forslag ved tydelig samsvar, «Lagre» endrer felles forskyvning. Rensing krever bekreftelse. Originalen er tilgjengelig i redigeringen. Begrenset gjenkjenning for norsk, svensk, dansk, finsk og engelsk. Innebygd søk har bare OpenSubtitles. Parallelle leverandører krever Jellyfin og konfigurert OpenSubtitles.
- Bibliotekhelse › Automatisk vedlikehold har separate brytere. Ved import sjekkes opptil fem av de siste 100 nye titlene per minutt, bare hele treff på fil og språk hentes. Masseimport kan overskride dette. Nattjobben kontrollerer filer, og kan bestille én ny 720p-kopi fra administratorens mest sette titler siste 30 dager i Nedlastinger. Den velges ikke automatisk for andre profiler. Planen er frivillig. Overvåk plass og rydd kopiene. Vedlikeholdsvinduet styrer start, påbegynt kontroll kan fortsette.
- Automatiske databasekopier inkluderer Media-metadata og historikk. Med bildevalget kopieres bildebufferen ved siden av .db i .db.images. Ved gjenoppretting stans Media, bruk riktig .db og kopier bildemappene tilbake under cache/images. Manglende, ukachede og eksterne originalplakater samt Jellyfins database krever egen sikring. Ingen automatisk gjenoppretting eller sletting av filmfiler. Lagring og duplikater beregnes for kontrollert utvalg. GPU leses fra nvidia-smi eller Linux sysfs der mulig. Aktivitet viser motorens årsaker, ikke beregnet GPU-bruk per film.

## DELT kode

Se docs/API.md, CHANGELOG og visningssiden. Nye rutefiler håndterer fjernstyring og klipp, subtitles analyserer og lagrer serievalg, admin/automation styrer plan, kopier og maskinvare. Begge motorene bruker samme preferanser. Ingen nye databaseversjoner denne runden. Ingen endring i OS, innlogging, port, sky eller sertifikater.

- apps/android/app/src/main/java/no/skjold/app/nav/SkjoldApp.kt
- apps/android/app/src/main/java/no/skjold/app/screens/player/PlayerSheets.kt
- apps/android/app/src/main/java/no/skjold/app/screens/settings/SettingsScreen.kt
- apps/android/core/src/main/java/no/skjold/core/api/Peer.kt
- apps/android/core/src/main/java/no/skjold/core/api/SkjoldApi.kt
- apps/android/core/src/main/java/no/skjold/core/model/Models.kt
- apps/android/player/src/main/java/no/skjold/player/CaptionOptions.kt
- apps/android/player/src/main/java/no/skjold/player/PlayerController.kt
- apps/android/player/src/main/java/no/skjold/player/PlayerSurface.kt
- apps/android/player/src/main/java/no/skjold/player/Remote.kt
- apps/android/tv/src/main/java/no/skjold/tv/TvApp.kt
- apps/android/tv/src/main/java/no/skjold/tv/screens/TvMainScreen.kt
- apps/android/tv/src/main/java/no/skjold/tv/screens/TvPlayerScreen.kt
- server/src/admin/automation.ts
- server/src/admin/maintenance.ts
- server/src/engine/jellyfin/downloads.ts
- server/src/engine/jellyfin/playback.ts
- server/src/engine/jellyfin/subtitles.ts
- server/src/routes/adminExtra.ts
- server/src/routes/devicesLive.ts
- server/src/routes/personal.ts
- server/src/routes/playback.ts
- server/src/routes/previews.ts
- server/src/routes/subtitles.ts
- server/src/subtitles/analysis.ts
- server/src/subtitles/night.ts
- server/src/subtitles/series.ts
- server/test/preferences.test.ts
- web/src/App.tsx
- web/src/api/types.ts
- web/src/components/AppShell.tsx
- web/src/libraryTools/Automation.tsx
- web/src/libraryTools/LibraryTools.tsx
- web/src/libraryTools/TextJobs.tsx
- web/src/player/PlaybackSettings.tsx
- web/src/player/PlayerPage.tsx
- web/src/player/Remote.tsx
- web/src/utils/webPrefs.ts

## Kontrollert

Linux Docker fire kjerner, npm run typecheck og npm test 655/655. Web npm run build og npm test 30/30, advarsel om pakkestørrelse. Gradle --offline :app:compileDebugKotlin :tv:compileDebugKotlin besto med prosjektets eksisterende sdk/android-login. Chrome med midlertidig profil og generert testvideo. Fikk 12 s H.264 uten lyd. Målt +2000 ms ved innlagt +2000 ms. Én reklamelinje fjernet. Pause, fortsett og flytting fra PC-fane til mobilbredde (kilden pauset ved 35,3 s, mottaker spilte ved 37,6 s etter overføringen).

Bygg f6df653f, Chrome 1320 × 850 og 420 × 860, 28.12.2026. [fjernkontroll](bilder/web-fjernkontroll-2026-12-28.png) · [automatikk](bilder/web-automatikk-2026-12-28.png) · [lydsynk](bilder/web-lydsynk-2026-12-28.png)

## Skjold OS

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
OK    Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)

Koblingen til Skjold OS er hel.
```

## Ikke prøvd og tilbakeføring

Ingen ekte OS-installasjon, faktisk Jellyfin, ekstern leverandør, GPU, fysisk Android, nattkjøring over tid, full gjenoppretting eller flytting mellom fysiske enheter. Test særlig profilbytte og store kataloger. Slå av jobbene og reverser f6df653f med tilhørende dokumentasjon. Lagrede preferanser og innstillinger ignoreres av gammel kode. Nedlastinger, sikkerhetskopier og tekstredigeringer består. Ikke gi ut uten godkjenning.

---

# Biblioteker bak Skjold OS-porten, runde 2

28.12.2026 · chatgpt/media-webfunksjoner · utkast #1093 · kode db5c7aa3. Denne kontrollen erstatter 403-resultatet fra runde 1.

På Sebastians uttrykkelige forespørsel er feilen rettet i Media. Ingen endringer i skjold-os, porten, innlogging, profiler, database, API-kontrakt eller klienter. Ingen visuell endring. Se CHANGELOG og visningssiden.

## DELT server

- server/src/routes/adminExtra.ts henter bibliotekene direkte for administratoren. Den tidligere interne forespørselen mistet portens headere. Også Jellyfin-mappene i serveroversikten bruker direkte oppslag.
- server/src/library/list.ts og server/src/routes/library.ts deler den innebygde motorens oppslag.
- server/src/engine/jellyfin/browse.ts bruker samme bruker-ID ved direkte oppslag og via API. server/src/engine/router.ts deler kontrollen som gir 503 under oppstart.
- server/test/engine-extras.test.ts sjekker tomt token, bare ett kall, biblioteknavn, 503 ved oppstart og 403 uten administratorrolle.

## Kontroller

Linux i Docker med fire kjerner og Node 22 besto npm run typecheck og npm test (648 av 648). Alle sju tester i engine-extras.test.ts besto med etterlignet Jellyfin. Uendret skjold-os-sjekk.py med innebygd motor og etterlignet port ga følgende resultat.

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
OK    Innstillinger › Biblioteker (kjent feil på main før Claudes rettelse er inne)

Koblingen til Skjold OS er hel.
```

Prøv i ekte OS med ekte Jellyfin før utgivelse. Samordne med rettelsen som ifølge oppdragsbeskrivelsen allerede finnes i OS-kopien. For å angre, reverser db5c7aa3 og dokumentasjonen for denne runden. Ingen data må flyttes.

---

# Bibliotekverktøy og avspilling, runde 1

28.12.2026 · chatgpt/media-webfunksjoner · #1093 · kode 4868fee0. Dokumentasjonen følger i egen commit.

## Bruk og avgrensning

Mer › Bibliotekverktøy i eksisterende webklient. Lagre regelbaserte søk, finn film etter varighet og sjanger, se månedshistorikk og år, eller søk etter manglende tekst. Administrator kan hente, laste opp og justere tekst, undersøke filer og gjøre masseendringer. Nattjobben må slås på, sjekker inntil 50 titler og stopper etter tre feil. Whisper krever eget oppsett, se S1. Ingen oversettelse. Ekstra WebVTT-spor, nattlyd og positiv lydforsinkelse i spilleren. TV har egne kanaler, favoritter og grupper, påminnelse mens siden er åpen, fire ruter og Fra start hvis programstart er i spolevinduet. Se sammen viser kø og bufring.

iPhone, iPad, Mac-app, Android mobil, nettbrett, Fold og TV er uendret. Apple TV har separat #1069. Ingen ny webdesign fra #1092.

## Server og filer

DELT server og web-API. Se docs/API.md for rettigheter, lokale og Jellyfin-kall og svar. Både innfødt motor og Jellyfin har tekstsøk. Eldre klienter får 403 ved skriving uten administrator. Oppdater web og server sammen. Nattplanen lagres i settings, profilvalg per bruker og romkø i minnet. Samordne tekst og filkontroll med #1090 (reservespråk og øvrige klienter ligger der), personlige kanaler og migrering 5 med #1091 og nettgrensesnitt med #1074. Ingen endring i auth, port eller OS. Sammenlign også CHANGELOG og visningssiden, ikke publiser.

- server/src/admin/maintenance.ts
- server/src/db.ts
- server/src/engine/jellyfin/browse.ts
- server/src/engine/jellyfin/subtitles.ts
- server/src/library/integrity.ts
- server/src/library/probe.ts
- server/src/party/rooms.ts
- server/src/preferences.ts
- server/src/routes/adminExtra.ts
- server/src/routes/library.ts
- server/src/routes/party.ts
- server/src/routes/personal.ts
- server/src/routes/subtitles.ts
- server/src/subtitles/manager.ts
- server/src/subtitles/night.ts
- server/src/subtitles/opensubtitles.ts
- server/src/subtitles/transcribe.ts
- server/test/engine-extras.test.ts
- server/test/party.test.ts
- server/test/personal.test.ts
- server/test/preferences.test.ts
- web/src/App.tsx
- web/src/api/admin.ts
- web/src/api/endpoints.ts
- web/src/api/party.ts
- web/src/api/types.ts
- web/src/components/AppShell.tsx
- web/src/components/Personal.tsx
- web/src/components/SubtitleTools.tsx
- web/src/libraryTools/LibraryTools.tsx
- web/src/libraryTools/TextJobs.tsx
- web/src/libraryTools/filter.ts
- web/src/libraryTools/tools.css
- web/src/pages/HomePage.tsx
- web/src/pages/LibraryPage.tsx
- web/src/pages/LiveTvPage.tsx
- web/src/pages/PartyPage.tsx
- web/src/pages/SearchPage.tsx
- web/src/pages/settings/LibrariesPage.tsx
- web/src/party/PartyChip.tsx
- web/src/party/usePartySync.ts
- web/src/player/LivePlayer.tsx
- web/src/player/MultiTV.tsx
- web/src/player/PlayerHost.tsx
- web/src/player/PlayerPage.tsx
- web/src/player/useSound.tsx
- web/src/styles/personal.css
- web/test/library-tools.test.ts

## Kontroller

Linux, Node 22 og fire kjerner i Docker. npm run typecheck og npm test besto, 647/647 inkludert etterlignet Jellyfin. På Mac feilet en Linux-avhengig test og én ble hoppet over. Web npm test 30/30, npm run build besto med varsel om store filer. Chrome med lokal testserver, SRT-opplasting, lagret søk og to aktive tekstspor. Bygg 4868fee0, 1320 × 850, 28.12.2026.

[tekst](bilder/web-tekst-2026-12-28.png) · [sok](bilder/web-sok-2026-12-28.png) · [filmkveld](bilder/web-filmkveld-2026-12-28.png) · [historikk](bilder/web-historikk-2026-12-28.png) · [helse](bilder/web-helse-2026-12-28.png) · [flervisning](bilder/web-flervisning-2026-12-28.png)

## Skjold OS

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

## Usikkerhet og tilbakeføring

Test med leverandør, ekte Jellyfin, nattjobb, stort bibliotek, Whisper, flere romdeltakere, fire aktive TV-kanaler og tidsforskyvning. Katalogen hentes sidevis inn i nettleseren og kan bli tung. Mulige duplikater varsles uten automatisk sammenslåing. Ingen fri språkmodell eller full personstatistikk. Fra start estimeres fra sendeskjema og siste søkbare tidsrom.

Slå av nattjobben før tilbakeføring. Reverser kode og dokumentasjon sammen. Migrering 5 legger til personal_channels. Ta sikkerhetskopi før oppgradering og gjenopprett den ved behov for gammel skjemaversjon. Ikke slett delte tabeller. Tilbakeføring av kode angrer ikke masseendringer eller tekstfiler som allerede er lagret.
