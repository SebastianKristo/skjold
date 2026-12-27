# Overlevering av «Lagre nøkkelbilder etter skanning og bruk IDR for HLS på NVIDIA», runde 2

SebastianKristo/skjold · chatgpt/media-hls-nokkelbilder · PR #1087 · kode 5d7d725 · 28.12.2026. Dokumentasjonscommit er grenens HEAD. Grunnlag ffd726d.

## Hva som er endret

Ingen klientendringer. Skjold bygger en varig nøkkelbildeindeks etter skanning og ber om IDR ved HLS-omkoding med NVENC.

## Endrede filer

- media/CHANGELOG.md – brukersynlig endring
- media/docs/API.md – API eller visningsmodell
- media/docs/showcase/skjold-apper.html – API eller visningsmodell
- media/server/src/db.ts – ny migrering
- media/server/src/library/scanner.ts – bibliotekskanning
- media/server/src/playback/hls.ts – segmentplan og omkoding
- media/server/src/playback/keyframes.ts – segmentplan og omkoding
- media/server/src/playback/profiles.ts – segmentplan og omkoding
- media/server/src/routes/playback.ts – segmentplan og omkoding
- media/server/test/hls-keyframes.test.ts – regresjonstester
- media/server/test/silo-tonemap.test.ts – regresjonstester

## Endret oppførsel og serveren

Bare innebygd motor. SQLite får hls_index med automatisk opprydding når kilden slettes. Én bakgrunnsjobb om gangen. En fil som leses langsomt kan bruke inntil 30 minutter. Fire sekunders ventetid før voksende spilleliste. En stor førstegangsskanning kan gi betydelig diskaktivitet.

## Nøkkelbilder (28.12.2026)

Ingen endring i kallene. Den innebygde motoren lagrer segmentplanen per kilde etter skanning og sjekker filsti, størrelse, endringstid og varighet ved avspilling. Etter fire sekunder uten svar starter en voksende EVENT-liste mens analysen fortsetter.

## Koblingen til Skjold OS

Ingen overlapp med filene med egne OS-rettelser i del 2. Ingen endring av innlogging, port eller OS. Hele resultatet fra skjold-os-sjekk.py med maskert lokal sti følger.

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

Ta sikkerhetskopi før innføring. Rull tilbake koden og behold brukerdata. Ikke senk skjemaversjonen eller slett tabeller manuelt. Gjenopprett ved behov en konsistent sikkerhetskopi med tilhørende programversjon.

## Hvordan det er prøvd

Typekontroll og 643 av 643 servertester bestått i isolert Linux-miljø. Videreføring av #1087. Prøvd med to minutters opptak og 2 og 10 sekunders nøkkelbildeavstand. TS og fMP4, spoling, endret fil og sletting av indeks. 12 og 20 segmenter som forventet. Test av NVENC-argumentene. Silo FFmpeg med libx264 og 24000/1001 og 30000/1001 ga 20 segmenter hver. GitHub-kontrollene var ikke ferdige ved overlevering.


## Ikke prøvd

Fysisk NVIDIA, Intel og AMD, lang film på NAS, Jellyfin, Cast og native spillere. Ekte Skjold OS og Jellyfin er ikke prøvd.

## Kjente feil og åpne spørsmål

Kjent 403 fra main. **#1087 og #1091 har hver sin nye migrering etter steg 4 på main.** Ikke veksle mellom disse grenene på samme database. Ved samlet innføring må begge legges etter hverandre som separate steg, først hls_index og så personal_channels på en ren main-base. Test oppgradering fra kopi av faktisk database. Behold alle bidrag i endringslogg, API og visningsmodell. Modellen er ikke publisert.

## Det Claude bør se særlig på

Overlapp med #1090 i skanning og avspilling. Pass på at begge rettelsene blir med.

---

# Riktig HLS-liste ved videokopi, runde 1

SebastianKristo/skjold · chatgpt/media-hls-nokkelbilder · PR #1087 · kode e098e63 · 27.12.2026 · Siste dokumentasjonscommit er grenens HEAD.

## Hva som er endret

Serveren er endret. iPhone, iPad, Mac, Apple TV, Android-telefon, nettbrett, Fold, Android TV og nettklienten er alle uendret.

## Endrede filer

- `media/server/src/playback/keyframes.ts` leser tidspunkter med ffprobe, deler pågående oppslag og mellomlagrer inntil 32 planer etter fil, størrelse, endringstid og varighet.
- `media/server/src/playback/hls.ts` bruker samme tidslinje for VOD-listen, FFmpeg, omstart og struping. Hvis lesing mislykkes, brukes FFmpegs egen voksende liste.
- `media/server/src/playback/castHls.ts` bruker segmentets start ved lagring av posisjon.
- `media/server/src/routes/playback.ts` henter planen bare ved kopiering til HLS og melder Cast-posisjon først etter vellykket segmentoppslag.
- `media/server/test/hls-keyframes.test.ts` dekker både VOD og reserveveien med ekte FFmpeg.
- `media/CHANGELOG.md` har én linje under 27.12.2026.
- `media/overlevering/hls-nokkelbilder/` inneholder denne rapporten og PROMPT-TIL-CLAUDE.md.

## Endret oppførsel

Med nøkkelbilder hvert tiende sekund oppgir listen 12 segmenter på 120 sekunder. Når alle sekssekundersgrensene treffer nøkkelbilder, beholdes seks sekunder. Ellers klipper FFmpeg ved hvert nøkkelbilde for å holde samme inndeling etter spoling. Dette kan gi flere små filer. WebVTT er fortsatt ett segment med hele filmens varighet.

Ved første oppslag kan ffprobe lese hele filen. Etter fire sekunder, ved mer enn 16 MiB utdata eller ved feil viser en EVENT-liste bare ferdige segmenter. Da kan brukeren bare spole i ferdig materiale. Prøv særlig gjenopptak langt ute i store filmer på treg nettverksdisk.

## Serveren

Ingen nye API-kall, felt, databasesteg eller innstillinger. Ingen endring i Jellyfin-rutene. POST /api/items/:id/playback oppretter økten. GET /api/hls/:sid/index.m3u8 leverer listen.

## Koblingen til Skjold OS

Ingen overlapp med filene som har egne tilpasninger i del 2. Kjørte npm ci og skjold-os-sjekk.py med en simulert port. Lokal loggsti er utelatt.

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

## Slik angres endringen

Tilbakestill kodecommit e098e63 og bygg forrige bilde på nytt. Ingen databaseendring. Behold andre linjer i endringsloggen.

## Hvordan det er prøvd

- Lokalt med silo8 på Mac, 120 sekunder H.264 med AAC ved 24 bilder/s. Før rettelsen ga den faste beregningen 20 segmenter mot 12 filer ved ti sekunders avstand. Nå stemmer 12/12 og 20/20 ved henholdsvis ti og to sekunder.
- `node --import tsx --test test/hls-keyframes.test.ts` besto. TS og fMP4 ble dekodet med FFmpeg. I en separat kontroll av Skjolds lister med ffprobe ga også ujevn avstand riktig antall videobilder. Alle tre intervallmønstre i to formater ga 2880 bilder fra start og 1440 fra 60 sekunder.
- Jellyfin er dekket av testdobler. Koden i Jellyfin-motoren er urørt.
- Linux ARM64, Node 22, to kjerner og OpenSSL. `npm run typecheck` og `npm test`. 643 av 643 besto, 0 feilet og 0 ble hoppet over.
- GitHub Actions på kodecommitten besto Media-kontrollene for server og nett, samt AMD64-røyktesten med HDR10 til SDR. Den emulerte ARM64-jobben på GitHub var fortsatt i gang da rapporten ble skrevet.
- Den eksisterende testen for opptakskomprimering oversteg 900 MB/time i et tidligere miljø med flere tilgjengelige kjerner. Den besto med to kjerner på begge grener uten endringer i test eller kode.

## Ikke prøvd

Ekte spillere, fjernkontroller, fysisk Cast-mottaker og en stor film på treg nettverksdisk. Ingen fysisk klient, ekte Skjold OS eller ekte Jellyfin. Ingen utrulling.

## Kjente feil og åpne spørsmål

Innstillinger › Biblioteker er kjent på main og håndteres i skjold-os. Begge utkast legger til samme dato i endringsloggen. Samle linjene under én overskrift.

## Det Claude bør se særlig på

Sjekk gjenopptak med EVENT-listen og ujevne nøkkelbilder på lange filmer. Kontroller at innloggingen fungerer både alene og bak porten.
