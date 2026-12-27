# Lydbøker og e-bøker

Skjold Musikk har en egen del for bøker: **Bøker** i menyen (web, Mac, Android) og under **Bibliotek → Bøker** på
iPhone og iPad. Der ligger **Lydbøker** og **E-bøker**, med «Fortsett å lytte» og «Fortsett å lese» øverst.

Hvor langt du har kommet, lagres på serveren per bruker. Starter du en lydbok på telefonen, fortsetter du der du
slapp på Mac-en eller i nettleseren, og det samme gjelder plassen i en e-bok.

## Kilder

### Mapper på serveren

| Variabel | Standard i Docker-imaget | Hva |
|---|---|---|
| `KLANG_LYDBOK_DIR` | `/boker/lyd` | Lydbøkene. Én mappe per bok, eller én `.m4b`-fil per bok rett i mappa. |
| `KLANG_EBOK_DIR` | `/boker/ebok` | E-bøkene: `.epub`, `.pdf` og `.cbz` (tegneserier). |

I Docker trenger du bare å koble mappene dine til `/boker/lyd` og `/boker/ebok` (bare lesetilgang). En mappe som
ikke finnes, regnes som «ikke satt opp». Utenfor Docker setter du variablene selv.

Unraid: malen `deploy/unraid/skjold-musikk.xml` har feltene **Lydbøker** og **E-bøker**. Docker Compose: fjern `#`
foran linjene under `volumes` i `docker-compose.yml`.

Serveren leter etter nye bøker 20 sekunder etter oppstart og så hver 6. time. Admin kan også trykke på
**Let etter nye bøker** under Bøker eller under Innstillinger → Bøker. Filer som ikke er endret, leses ikke på nytt.

I Skjold OS settes ingen variabler. Der skal mappene velges i oppsettet av Musikk og kobles til `/boker/lyd` og
`/boker/ebok`. Serveren sier fra til appen at den kjører der (`skjoldOs` i `/api/books`), så teksten viser til
oppsettet. Legg bøkene utenfor musikkmappa, ellers viser Navidrome lydbøkene som musikk.

**Lydbøker.** Slik bør mappa se ut:

```
Lydbøker/
  Forfatter/
    Serie/
      1 - Tittel/        ← én bok: .m4b, eller én fil per kapittel (.mp3, .m4a, .flac, .ogg)
        cover.jpg        ← valgfritt (ellers brukes bildet i taggene)
        reader.txt       ← valgfritt: opplesers navn
        desc.txt         ← valgfritt: omtale
    Tittel/
      CD 1/ CD 2/        ← undermapper som «CD 1» og «Disk 2» hører til boka over
  Enkeltbok.m4b          ← filer rett i roten er én bok hver
```

Det meste leses fra taggene (med [music-metadata](https://github.com/Borewit/music-metadata)):

| Felt | Hentes fra |
|---|---|
| Tittel | album, ellers tittel (én fil), ellers mappenavnet |
| Forfatter | albumartist eller artist, ellers mappa over («Forfatter/…») |
| Oppleser | taggen «narrator», ellers komponist, ellers `reader.txt` |
| Serie og nummer | taggene «series»/«series-part» (eller MVNM/MVIN), gruppering, ellers mappa («Forfatter/Serie/Tittel»). «Serie #2» blir serie 2. |
| Kapitler | kapitlene i `.m4b`/`.m4a` (og ID3-kapitler i mp3), ellers én fil per kapittel |
| Omslag | `cover.jpg`/`folder.jpg` i mappa, ellers bildet i taggene |
| Varighet | lydfilene |

**E-bøker.** For EPUB leses tittel, forfatter, språk, serie (Calibre-feltene og `belongs-to-collection`) og omslag
fra OPF-fila. CBZ: sidene i arkivet (første side er omslaget), og `ComicInfo.xml` hvis den finnes. PDF: navnet på
fila («Forfatter - Tittel.pdf»).

### Audiobookshelf (valgfritt)

Bygger på [Audiobookshelf](https://www.audiobookshelf.org): har du allerede bøkene der, kan Skjold Musikk hente dem
derfra, på samme måte som musikken hentes fra Navidrome, Jellyfin og Plex. Lyd, omslag og e-bøker går via Skjold
Musikk-serveren, så API-tokenet aldri sendes til appene.

Sett opp under **Innstillinger → Bøker** (adresse og API-token), eller med miljøvariablene `AUDIOBOOKSHELF_URL` og
`AUDIOBOOKSHELF_TOKEN`. Tokenet finner du i Audiobookshelf under Innstillinger → Brukere.

Fremdriften lagres i Skjold Musikk, ikke tilbake i Audiobookshelf.

## I appen

**Lydbøker**

- Bibliotek med omslag, sortert på nylig lyttet, forfatter, serie eller tittel.
- Bokside med forfatter, oppleser, serie, omtale og kapitler. Trykk på et kapittel for å starte der.
- Spilleren: hastighet 0,75–3× (huskes på enheten), 15 s tilbake og 30 s frem, forrige/neste kapittel,
  kapittellisten og sovetimer (minutter eller slutten av kapitlet).
- Låseskjerm, Kontrollsenter og Android-varselet viser boka med 15/30 s-knapper, som for podkaster.
- Nedlasting for å lytte uten nett (iPhone, iPad og Android), som for musikk.
- Skjold-høyttalerne: velg høyttaleren i spilleren som for musikk. Lyrion henter lyden fra serveren.
  Hastigheten gjelder ikke på høyttalerne.

**E-bøker**

- Bibliotek med omslag og «Fortsett å lese».
- Leseren for EPUB (bygger på [epub.js](https://github.com/futurepress/epub.js)): sider, skriftstørrelse, tema (lys,
  sepia, mørk), innholdsfortegnelse og fremdrift i prosent. Plassen (CFI) lagres på serveren.
  På web åpnes leseren i appen; på iPhone, iPad og Android i nettleservinduet i appen.
- CBZ vises side for side. PDF åpnes i nettleseren (plassen i PDF-er huskes ikke).
- **Last ned** gir deg selve fila.

## API

Alt krever innlogging: `Authorization: Bearer <token>`, eller `?t=<token>` i adressen for lyd, bilder og leseren.
Filer sendes med Range-støtte. Bare filer under de to mappene kan leses: stier med `..`, absolutte stier og
symbolske lenker ut av mappene avvises.

| Metode | Sti | |
|---|---|---|
| GET | `/api/books` | `{ configured, scanning, scannedAt, audiobooks, ebooks, progress }` (uten kapitler) |
| POST | `/api/books/scan` | let etter nye bøker (admin) → `{ audiobooks, ebooks, errors }` |
| GET/PUT | `/api/books/settings` | mappene og Audiobookshelf `{ absUrl, absToken }` (admin; tokenet sendes aldri ut) |
| GET | `/api/books/audio/:id` | lydbok med `parts` (filene), `chapters` og `progress` |
| GET | `/api/books/audio/:id/part/:n` | lyden i del `n` (Range). `?dl=1` gir nedlasting |
| GET | `/api/stream/bok:<id>:<n>` | samme lyd, i samme form som sanger (brukes av spilleren, Lyrion og Chromecast) |
| GET | `/api/books/ebook/:id` | e-bok med `progress` |
| GET | `/api/books/ebook/:id/file` | fila (Range). `?dl=1` gir nedlasting |
| GET | `/api/books/ebook/:id/page/:n` | side `n` i en tegneserie (CBZ) |
| GET | `/api/books/ebook/:id/read` | leseren (HTML) for EPUB og CBZ |
| GET | `/api/books/:id/cover` | omslaget |
| PUT | `/api/books/:id/progress` | `{ positionSec, durationSec }` for lydbøker, `{ cfi, percent }` for e-bøker, eller `{ completed }` |
| DELETE | `/api/books/:id/progress` | nullstill (marker som ikke hørt/lest) |

Fremdrift: `{ positionSec?, durationSec?, cfi?, percent (0–1), completed, updatedAt }`. `positionSec` er sekunder
fra starten av hele boka, også når boka er delt i flere filer (`parts[n].startSec` sier hvor hver fil begynner).
En lydbok regnes som ferdig når det er under 30 sekunder igjen.

## Ikke med ennå

- Fremdrift synkes ikke tilbake til Audiobookshelf.
- Leseren ligger i nettleservinduet på iPhone og Android (ikke en egen visning i appen).
- Ingen nedlasting av e-bøker inne i appen for lesing uten nett (fila kan lastes ned og åpnes i en annen app).
