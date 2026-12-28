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
