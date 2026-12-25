# Skjold Bilder – serveren

API-et og bakgrunnsjobbene for Skjold Bilder: tidslinje, album, personer, ting og steder, kart, smart søk, minner,
deling, opplasting fra telefonen, eksterne biblioteker og import fra Immich. Serveren viser også web-appen.
Funksjonene og oppsettet er inspirert av [Immich](https://github.com/immich-app/immich), men koden i serveren er
skrevet på nytt (ingen filer er kopiert fra Immich). Hele API-et står i [`../docs/KONTRAKT.md`](../docs/KONTRAKT.md).

Node 22, TypeScript, Fastify, Postgres 16 med pgvector, sharp, exiftool og ffmpeg. Port **2283**.

## Kom i gang

```sh
npm ci
npm test          # testene (trenger ffmpeg og perl; Postgres kjører i minnet med PGlite)
npm run build     # tsc → dist/
DATABASE_URL=postgres://bilder:passord@localhost:5432/bilder UPLOAD_DIR=./upload npm start
```

Uten `DATABASE_URL` bruker serveren en midlertidig database i minnet (PGlite). Det er bare for utvikling: alt
forsvinner ved omstart.

Første gang: åpne serveren og lag administratoren (`POST /api/setup`), eller sett `ADMIN_EMAIL` og `ADMIN_PASSWORD`.

## Miljøvariabler

| Variabel | Standard | Hva |
|---|---|---|
| `DATABASE_URL` | (tom) | Postgres 16 med pgvector, f.eks. `postgres://bilder:passord@192.168.1.20:5432/bilder`. Tom = PGlite i minnet. I Docker-imaget (`bilder/Dockerfile`) setter start-skriptet den til Postgres inne i containeren, hvis den ikke er satt |
| `UPLOAD_DIR` | `./upload` (`/data/upload` i Docker) | Opplastinger, miniatyrer og videoer |
| `ML_URL` | `http://bilder-ml:3003` | ML-tjenesten (`bilder/ml`). Tom slår av ansikter, ting og smart søk. I Docker-imaget: den innebygde på `http://127.0.0.1:3003`, eller tom med `BILDER_ML=av` |
| `PUBLIC_URL` | (tom) | Den offentlige adressen, f.eks. `https://bilder.eksempel.no`. Brukes i delelenker og som redirect-URI for Skjold |
| `WEB_DIR` | (tom, `/srv/web` i Docker) | Mappen med web-appen (`bilder/app` eksportert). Mangler den, vises en plassholder |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | (tom) | Lager administratoren ved første oppstart, hvis det ikke finnes brukere |
| `PORT`, `HOST` | `2283`, `0.0.0.0` | |
| `OIDC_ISSUER` | (tom) | Utstederen for «Logg inn med Skjold», f.eks. `https://hjem.example.org`. Tom: `SKJOLD_CLOUD_URL` brukes |
| `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | (tom) | OIDC-klienten. Trengs ikke hvis serveren er koblet til Skjold Cloud (da kommer klienten derfra) |
| `OIDC_AUTO_REGISTER` | `false` | `true` lager nye brukere første gang noen logger inn med Skjold. Ellers må de finnes fra før (synket fra Skjold Cloud eller laget av admin) |
| `OIDC_APP_REDIRECT_URI` | `skjoldbilder://auth` | Redirect-URI-en appene bruker. Meldes til Skjold Cloud ved kobling |
| `SKJOLD_CLOUD_URL` | samme som `OIDC_ISSUER` | Skjold Cloud. `CLOUD_URL` virker også |
| `SKJOLD_CLOUD_KEY` | (tom) | Koblingsnøkkelen fra Skjold Cloud. Med den kobler serveren seg til selv ved oppstart. Kan også legges inn i appen |
| `SKJOLD_CLOUD_REMOTE` | (tom) | Navnet på Skjold-adressen (tunnelen), eller `false` for ingen. Tom: Skjold Cloud bestemmer |
| `SKJOLD_LOCAL_URL` | adressen serveren åpnes på hjemme | Adressen på hjemmenettet, f.eks. `http://192.168.1.20:2283` (flere med komma). Appene bruker den når telefonen er hjemme, og den meldes til Skjold Cloud. Uten den husker serveren de siste adressene på hjemmenettet den er åpnet på (privat IP eller `*.local`) |
| `IMMICH_DB_URL` | (tom) | Immich sin Postgres (bare lesing), for import av alle Immich-brukerne uten API-nøkler |
| `GAMMEL_ROOT` | `/gammel` | Mappen fra en tidligere Skjold Bilder, montert skrivebeskyttet (se «Tidligere Skjold Bilder») |
| `IMMICH_ROOTS` | `/external,/bibliotek` | Flere mapper Immich-filene kan ligge i, i tillegg til `/immich` (`IMMICH_ROOT`) |
| `IMMICH_PATH_MAP` | (tom) | Stioversettelse for Immich-import i `link`-modus, f.eks. `/usr/src/app/upload=/immich` (flere med komma) |
| `JOB_CONCURRENCY` | `2` | Antall jobber som kjører samtidig |
| `MAX_UPLOAD_MB` | `20000` | Største fil ved opplasting |
| `SLETTET_DAGER` | `7` | Bilder brukeren sletter for godt, ligger så mange dager i `UPLOAD_DIR/.slettet/` før de fjernes. Bare administratoren kan hente dem tilbake. `0` slår det av |
| `GEODATA_FILE` | (innebygd) | Egen fil for stedsnavn, f.eks. GeoNames `cities1000.txt` |
| `SECRET` | (lages selv) | Hemmelighet for passordbeskyttede delelenker. Lages og lagres i databasen hvis den mangler |
| `EXIFTOOL_PATH` | (den som følger med) | Bruk exiftool fra systemet |
| `START_WORKER` | `true` | `false` slår av jobbkøen i denne prosessen |

## Hvordan det virker

**Lagring.** Opplastinger lagres som `UPLOAD_DIR/<bruker-id>/<år>/<måned>/<filnavn>` (datoen fra EXIF). Miniatyrer i
`thumbs/`, videoer i `encoded-video/`. Samme fil to ganger hos samme bruker blir ikke lagret på nytt (sha1-sjekksum).

**Jobbkøen** ligger i Postgres (`jobs`, med `FOR UPDATE SKIP LOCKED`). Flyten for en ny fil:
`metadata` (EXIF, GPS og sted) → `thumbnail` (250 px og 1440 px webp og thumbhash) eller `video` (stillbilde og
h264-mp4) → `faces`, `objects` og `clip` (via ML-tjenesten). En jobb som feiler prøves igjen senere, høyst fem ganger.
I admin kan hver jobbtype kjøres for de som mangler, eller for alle.

**Levende bilder.** Apple Live Photos kobles på `ContentIdentifier` (bildet og MOV-en i hvilken som helst rekkefølge).
Google og Samsung Motion Photos har en MP4 inne i bildet: `metadata` henter den ut til
`encoded-video/…/<bilde-id>-live.mp4` (originalen røres ikke), og den blir en skjult video-asset koblet med
`live_photo_video_id`. Jobben `live` («Levende bilder») gjør det for bilder som finnes fra før. Se `docs/KONTRAKT.md`.

**Steder** finnes uten nett: `data/cities.tsv.gz` er et utdrag fra [GeoNames](https://www.geonames.org/) (CC BY 4.0) med
byer over 5000 innbyggere, og alle steder over 500 innbyggere i Norden. Navn på land er på norsk.

**Personer.** Ansiktene grupperes i serveren: et nytt ansikt får personen til nærmeste lignende ansikt
(cosinusavstand under 0,5). Har ingen av naboene en person, lages en ny når det er minst tre like ansikter.
Navngitte personer beholdes når klyngene lages på nytt (`face-cluster` med `all`).

**Smart søk.** Serveren kombinerer navn, objekter, farger og CLIP-likhet. Se [søk med navn, motiv og farge](../docs/motivsok.md) for søkeeksempler og oppgradering av eksisterende biblioteker.

**Eksterne biblioteker** er mapper på serveren som leses, men aldri endres. De skannes når de legges til, når du ber
om det, og etter `scan_cron` (f.eks. `0 3 * * *`). Filer som er borte, merkes og skjules.

**Tidligere Skjold Bilder** (`src/gammel.ts`, `src/gammelFlett.ts`, `../docker/gammel.sh`). Monter mappen fra den gamle
installasjonen skrivebeskyttet på `/gammel` (eller flere som undermapper), og velg den under Administrasjon › Import.
Den kan være hele datamappen eller bare opplastingsmappen. Serveren leter noen nivåer ned etter:

- databasemappen (`db/`, Postgres 16), eller nyeste nattkopi (`hytte/bilder-ÅÅÅÅ-MM-DD.sql.zst`) hvis den gamle databasen
  er i bruk. Den kopieres til en midlertidig Postgres i `/data/.gammel-db` (slettes etterpå) og flettes inn. Da følger
  album, personer, ansikter, favoritter, datoer, stikkord, stabler og låste mapper med.
- opplastingsmappen (`<bruker-id>/<år>/…`). Uten database legges den inn som eksterne biblioteker og leses på nytt.

Admin må velge hvem hver gammel bruker skal bli til (samme Skjold-konto eller e-post foreslås), eller hoppe over den.
Den gamle mappen endres aldri, og originalene leses der de ligger. Monteringen må derfor bli stående, og mappen må
sikkerhetskopieres for seg. Papirkurven, passord, delte lenker, gjester og delingsregler følger ikke med. Importen kan
kjøres igjen: bilder kjennes igjen på sjekksummen. Hentingen av databasen krever den innebygde Postgres-en i containeren.

| Rute (admin) | |
| --- | --- |
| `GET /api/admin/gammel` | `{rot, finnes, mapper: [{sti, navn}], status}` |
| `POST /api/admin/gammel/les` | `{mappe, stoppet?, bare_filer?}` → 202. Endrer ingenting i biblioteket |
| `POST /api/admin/gammel/importer` | `{brukere: [{fra, til: <bruker-id> eller null}]}` → 202 |
| `DELETE /api/admin/gammel` | Slipper mappen. Det som er importert, beholdes |

`status.tilstand` er `tom`, `leser`, `klar`, `importerer`, `ferdig` eller `feil`.

**HEIC og RAW.** sharp kan ikke lese HEIC fra iPhone. Serveren bruker da `heif-convert` (libheif), forhåndsvisningen
inne i filen (exiftool), eller ffmpeg.

## Logg inn med Skjold og Skjold Cloud

Se «Logg inn med Skjold» og «Koble en server med kode» i [`skjold/sky/README.md`](../../skjold/sky/README.md).

- **Koble til med nøkkel (automatisk):** lag en koblingsnøkkel i Skjold Cloud og sett `SKJOLD_CLOUD_KEY`, eller lim
  den inn under Admin → Skjold Cloud (`PUT /api/admin/cloud/key {key}`). Er serveren ikke koblet, kaller den
  `POST <SKJOLD_CLOUD_URL>/api/cloud/pair/auto` med `Authorization: Bearer <nøkkel>` og en `instance_id` (32 tegn, laget
  én gang). Svaret lagres som ved kobling med kode. 401: feilen vises, og serveren prøver ikke igjen før nøkkelen
  byttes. 429 og 5xx: nytt forsøk etter 30 s, 1 min, 2 min … høyst 30 min. Er serveren koblet, melder den i stedet
  navn, versjon og adresser med `PUT /api/cloud/servers/<id>` (Basic) ved hver oppstart.
- **Skjold-adressen:** gir koblingen en tunnel (`remote.tunnel_token`), kjører serveren
  `cloudflared tunnel --no-autoupdate run` med tokenet i miljøvariabelen `TUNNEL_TOKEN` (aldri som argument), og
  starter den igjen etter 1, 2, 4 … høyst 60 s hvis den stopper. `remote.url` brukes i delte lenker når `PUBLIC_URL`
  ikke er satt. cloudflared følger med i imaget (`bilder/Dockerfile`).
- `GET /api/admin/cloud` viser status (uten hemmeligheter), `DELETE /api/admin/cloud` kobler fra.
- **Koble til med kode:** Admin → Skjold Cloud → Koble til (`POST /api/admin/cloud/pair`). Serveren viser en kode (og
  `verification_uri_complete` for QR). Godkjenn på `/koble`. Serveren får sin nøkkel og en OIDC-klient (kind
  `skjold-bilder`), og synker brukerne fra Skjold Cloud straks og så hver time. Medlemmer som fjernes, sperres.
- **Uten kobling** kan du lage en klient selv på kontosiden (Tilkoblede apper) og sette `OIDC_CLIENT_ID` og
  `OIDC_CLIENT_SECRET`. Redirect-URI: `<PUBLIC_URL>/api/auth/skjold/callback`.
- Web: `GET /api/auth/skjold/login` (PKCE S256, state og nonce). Appene gjør innloggingen selv og sender koden til
  `POST /api/auth/skjold/app`.

## Søk i hele Skjold

Skjold OS spør Bilder når brukeren søker i søkeboksen: `GET /api/skjold/search?q=&limit=` (standard 6 treff, høyst 20).
Svaret er `{"items":[{"title","sub","why","url"}]}`. `why` er `navn`, `tekst`, `dato`, `sted` eller `person`, og `url` er
en sti i web-appen. Adressen krever innlogging som resten av `/api/`, og gir bare det brukeren selv kan åpne: egne
bilder i biblioteket, egne personer, og album brukeren eier eller er medlem av. Den søker i det som alt er lagret
(filnavn, beskrivelse, stikkord, tekst som alt er lest ut av bilder, dato, sted, personnavn og albumnavn), uten ny
analyse. Søkeordet logges ikke.

## Import fra Immich

Hele Immich-biblioteket kan importeres, til **alle brukerne**: hver Immich-bruker kobles til en Bilder-bruker og får sine
egne bilder, album, favoritter, arkiv, personer med navn, ansikter og stikkord. Delte album i Immich blir delte album
mellom de samme brukerne. Partnerdeling har ikke noe tilsvarende i Bilder ennå; den telles, men importeres ikke (del et
album i stedet).

1. **Kilden.** Under Administrasjon → Immich-import:
   - **Immich sin database** (anbefalt for flere brukere): `postgres://…/immich`, eller `IMMICH_DB_URL`. Bare lesing.
     Alle brukerne og alt innholdet leses uten API-nøkler.
   - **API-et**: adresse og API-nøkkel (`POST /api/admin/immich {url, api_key}`). Er nøkkelen fra en Immich-admin, vises alle
     brukerne, men Immich gir bare ut bildene til den som eier nøkkelen. Andre brukere trenger sin egen nøkkel
     («Legg inn API-nøkkel» i tabellen).
2. **Koblingstabellen** viser alle Immich-brukerne med antall bilder. Samme e-post som en Bilder-bruker foreslås
   automatisk. Medlemmer i Skjold Cloud som ikke finnes her ennå, kan opprettes fra tabellen; de logger inn med
   «Logg inn med Skjold» og får bildene sine. «Hopp over» tar ikke med brukeren.
3. **Importer** starter alle de valgte på én gang. Fremdriften vises per bruker.

Det samme kan gjøres per bruker under Administrasjon → Brukere: «Ny bruker» (og redigering) har «Skjold Cloud-konto» og
«Immich-bruker». Velges en Immich-bruker, importeres bildene, albumene og personene dens inn i brukeren. Det bruker den
samme koblingen som tabellen.

- **`link`** (anbefalt når Immich kjører på samme maskin): monter Immichs bibliotek skrivebeskyttet, f.eks.
  `- /mnt/immich/upload:/immich:ro`, og eventuelle eksterne biblioteker som `/external`. Filene finnes av seg selv: stien fra
  Immich prøves mot `/immich`, `/external` og `/bibliotek` (`IMMICH_ROOTS`), med og uten `library/` og `upload/`, også
  `library/<bruker-uuid>/…`. Oversettelser som virker, huskes. `IMMICH_PATH_MAP=/usr/src/app/upload=/immich` (eller
  `path_map`) kan settes selv. Originalene slettes aldri herfra. `copy_missing: true` laster ned filer som ikke finnes.
- **`copy`**: originalene lastes ned fra Immich til `UPLOAD_DIR` (krever API-nøkkel for brukeren).

Miniatyrene og forhåndsvisningene Immich allerede har laget (`thumbs/…-thumbnail.webp` og `-preview.jpeg`, også
stillbildet av videoer) tas med, så bildene og videoene vises med en gang. Køen lager dem da ikke på nytt, men går rett
videre til ansikter, ting, smart søk og omkoding av video.

Papirkurven og låste bilder hoppes over. Videodelen av et Live Photo (også `encoded-video/…-MP.mp4` som Immich har hentet
ut av bildet) importeres bare sammen med bildet. Immich gir ikke ut ansiktsinnebyggingene, så de lages av ML-tjenesten
etterpå; ansiktene beholder personen fra Immich. En ny import lager ingen duplikater (`immich_id`), og nye bilder kommer med.

**Filer som ikke finnes.** Er originalen borte (f.eks. etter at monteringen er endret), prøver jobben å finne den igjen og
oppdaterer stien. Finnes den ikke, merkes bildet som offline med en grunn, og admin ser «N filer finnes ikke – sjekk
monteringen av Immich-mappa» med eksempler og knappen «Søk etter filene igjen» (`POST /api/admin/offline/rescan`).

## Docker

```sh
docker build -t skjold-bilder bilder/server
docker run -p 2283:2283 -e DATABASE_URL=… -v /mnt/bilder:/data/upload -v ./web:/srv/web:ro skjold-bilder
```

Imaget har ffmpeg, exiftool, libheif og sharp. Helsesjekk: `GET /api/health`. Postgres må ha pgvector
(f.eks. imaget `pgvector/pgvector:pg16`).

## Tester

`npm test` kjører alle testene med PGlite (Postgres i WebAssembly), falske tjenester for ML, Immich og Skjold, og
ekte sharp, exiftool og ffmpeg. Mot en ekte Postgres: `TEST_DATABASE_URL=postgres://… npm test` (tabellene tømmes).

## Kontroller sikkerhetskopien

«Bekreftet» på telefonen betyr at serveren kunne lese filen og bekrefte innholdet.
En uavhengig kopi krever både en databasekopi og alle originalmappene.
Bruk [veiledningen for nattkopi og gjenoppretting](../docs/sikkerhetskopi.md).

## Skybackup

[Oppsett av ekstra kopi til Proton Drive, Google Drive eller OneDrive](../docs/skybackup.md)
