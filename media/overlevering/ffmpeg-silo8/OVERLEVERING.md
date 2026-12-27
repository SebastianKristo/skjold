# Oppgrader Silo FFmpeg til 8.1.3-silo8, runde 1

SebastianKristo/skjold · chatgpt/media-ffmpeg-silo8 · PR #1088 · kode ecb7988 · 27.12.2026 · Siste dokumentasjonscommit er grenens HEAD.

## Hva som er endret

Serveren er endret. iPhone, iPad, Mac, Apple TV, Android-telefon, nettbrett, Fold, Android TV og nettklienten er alle uendret.

## Endrede filer

- `media/Dockerfile` oppdaterer versjonen og begge SHA-256-verdiene samlet. Eksisterende kontroll av bibliotekene og silo_tonemap er beholdt.
- `media/CHANGELOG.md` har én linje under 27.12.2026.
- `media/overlevering/ffmpeg-silo8/` inneholder denne rapporten og PROMPT-TIL-CLAUDE.md.

## Endret oppførsel

Skjolds omkoding og nedlastinger får silo8. Jellyfin beholder sin egen FFmpeg. Ingen innstillinger, porter, datamapper eller innloggingsvalg er endret.

## Serveren

Ingen nye API-kall, felt, databasesteg eller innstillinger. Ingen endring i Jellyfin-rutene. Bare byggesteget for Skjolds FFmpeg er endret.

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

Tilbakestill kodecommit ecb7988 og bygg forrige bilde på nytt. Ingen databaseendring. Behold andre linjer i endringsloggen.

## Hvordan det er prøvd

- Lastet ned arkivene fra https://github.com/Silo-Server/silo-ffmpeg/releases/tag/v8.1.3-silo8 og beregnet `shasum -a 256`. Begge stemte med utgivelsen.
  - amd64 `94006c913565b6f87836387e0344d86fafdd1eac85d9cf74a84d057ff0121ea1`
  - arm64 `bb49450970dbd0fb478d955cf240e0c568033694ee16c1cb502b4bc1e1f60149`
- `docker build` av hele ARM64-bildet besto. `docker build --platform linux/amd64 --target siloffmpeg` besto. FFmpeg rapporterte silo8 og filtrene silo_tonemap, silo_tonemap_opencl og silo_tonemap_cuda på ARM64.
- Laget tre sekunder HEVC 10-bit i ARM64-bildet og dekodet og omkodet til H.264 med libx264 uten GPU. x265 varslet om prosessortilknytning i containeren. Begge kommandoer fullførte.
- Prøvde også seks sekunder syntetisk HEVC Main 10 merket BT.2020/PQ med ett sekund uten lydpakker. silo_tonemap på CPU ga H.264 med BT.709. Fra fire sekunder målte volumedetect −21,1 dB. Denne prøven bekrefter lyd etter oppholdet i akkurat dette klippet.
- Første prøver på Mac og i kjøremiljøet hadde miljøavhengige feil med /proc, tidsfrister, installert cloudflared og størrelsen på et komprimert TV-opptak.
- Linux ARM64, Node 22, to kjerner og OpenSSL. `npm run typecheck` og `npm test`. 640 av 640 besto, 0 feilet og 0 ble hoppet over.
- GitHub Actions på kodecommitten besto Media-kontrollene for server og nett, samt AMD64-røyktesten med HDR10 til SDR. Den emulerte ARM64-jobben på GitHub var fortsatt i gang da rapporten ble skrevet.
- Den eksisterende testen for opptakskomprimering oversteg 900 MB/time i et tidligere miljø med flere tilgjengelige kjerner. Den besto med to kjerner på begge grener uten endringer i test eller kode.

## Ikke prøvd

Maskinvarekoding, HDR på Intel/AMD, NVIDIA-beskjæring og full lokal AMD64-kjøring. Ingen fysisk klient, ekte Skjold OS eller ekte Jellyfin. Ingen utrulling.

## Kjente feil og åpne spørsmål

Innstillinger › Biblioteker er kjent på main og håndteres i skjold-os. Begge utkast legger til samme dato i endringsloggen. Samle linjene under én overskrift.

## Det Claude bør se særlig på

Prøv HEVC, lydhull og HDR med maskinvarekoding på en fysisk server. Kontroller at innloggingen fungerer både alene og bak porten.
