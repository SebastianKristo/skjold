<p align="center"><img src="img/bilder.png" width="900" alt="Skjold Bilder"></p>

<p align="center">
<img src="../../bilder/merke/skjold-bilder-ikon.svg" width="72" alt="Skjold Bilder-ikonet"><br>
<sub><code>NY</code></sub>
</p>

**Skjold Bilder** er bildene og videoene dine, på din egen server. Den sorterer etter personer, steder og ting, viser
kart over hvor bildene er tatt, finner bilder når du skriver «hund på stranden», og tar backup fra telefonen.
Har du Immich i dag, kan Skjold Bilder lese inn biblioteket med personene og albumene du allerede har sortert.

> **Basert på [Immich](https://immich.app).** Funksjonene, oppsettet og maskinlæringen følger Immich, og modellfilene
> hentes fra Immichs samling. Designet er Skjolds eget.

## Dette kan den

| | |
|---|---|
| **Tidslinje** | Alle bildene etter dato, med rask rulling og «For ett år siden» |
| **Personer** | Ansiktsgjenkjenning. Gi navn én gang, så finnes personen i alle bildene |
| **Ting** | Objektgjenkjenning: hund, bil, båt, fjell … med norske navn |
| **Steder og kart** | Kart over hvor bildene er tatt, og bilder samlet per by |
| **Smart søk** | Søk med vanlige ord, også på norsk |
| **Album og deling** | Felles album og delte lenker med passord og utløpsdato |
| **Backup fra telefonen** | Velg album, last opp i bakgrunnen, bare på Wi-Fi |
| **Fra Immich** | Les inn assets, album, personer med navn, favoritter, arkiv og stikkord |
| **Logg inn med Skjold** | Én konto for alle Skjold-tjenestene, og kobling med kode i Skjold Cloud |

All maskinlæring kjører på serveren din. Ingen bilder sendes ut.

## Appene

iPhone, iPad og Android (Expo/React Native), og web-appen i nettleseren. Mørk modus og Skjold-design, med sidemeny på
nettbrett. Faner: Bilder, Utforsk, Kart, Album og Bibliotek.

## Installer

Skjold Bilder er **én container** med alt inni: serveren med web-appen, databasen (Postgres 16 med pgvector) og
maskinlæringen. Ingen egen database, ingen Redis og ikke noe databasepassord. Databasen lytter bare inne i containeren.

| Container | Hva | Port |
|---|---|---|
| `skjold-bilder` | Serveren, web-appen, databasen og maskinlæringen (ansikter, ting og smart søk). Laster ned ca. 1,7 GB modeller første gang, og bruker ca. 2,5 GB minne til dem | 2283 |
| `skjold-nattkopi-bilder` | Lokal kopi av data-mappa og bildene hver natt. Se [Backup](backup.md) | – |

Mappene: **data** (`/data`: `db/` er databasen, `ml-cache/` modellene og `hytte/` databasekopiene) og **bildene**
(`/data/upload`). Databasen eies av UID 999 (postgres), modellene og bildene av UID 1000 (node). Containeren gir mappene
riktig eier selv første gang, og rører ikke en mappe som allerede er riktig. Hver natt kl. 03:00 tar den en databasekopi
med `pg_dump` til `hytte/bilder-<dato>.sql.zst` (bare lesbar for root), og beholder dem i 14 dager.

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold-bilder && cd skjold-bilder
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.bilder.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.bilder.example -o .env
nano .env    # BILDER_DIR
docker compose -f docker-compose.bilder.yml up -d
```

| Variabel | | |
|---|---|---|
| `BILDER_DIR` | påkrevd | Hvor opplastede bilder lagres |
| `BILDER_DATA` | `./data` | Databasen, modellene og databasekopiene |
| `BILDER_ML` | `på` | `av` slår av maskinlæringen (ansikter, ting og smart søk) på svake maskiner. Alt annet virker |
| `BIBLIOTEK_DIR` | | En bildemappe du har fra før (bare lesing). Legg den til under Administrasjon → Biblioteker som `/bibliotek` |
| `IMMICH_DIR` | | Mappen Immich lagrer bildene i (den Immich har som `/data`, «UPLOAD_LOCATION»), bare lesing. Importen finner filene der selv og lenker til dem |
| `ML_DEVICE` | `cpu` | `cuda` (NVIDIA) eller `openvino` (Intel). Krever et image du bygger selv med `ORT_PAKKE`, se `bilder/Dockerfile` |
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Malen `skjold-bilder`: velg **Bilder** (share) og **Data** (`/mnt/user/appdata/skjold-bilder`). Steg for steg i
[install/unraid](../../install/unraid/README.md). Malene `skjold-bilder-db` og `skjold-bilder-ml` er utgått.
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Bilder** i menyen. Den havner i samme Docker-container som Skjold Musikk, med mer minne:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Gå over til én container

Har du det gamle oppsettet med tre containere (`skjold-bilder`, `skjold-bilder-ml` og `skjold-bilder-db`)? Den nye
containeren bruker de samme mappene. Databasen i `db/` er fra Postgres 16 med pgvector, som den nye har inni, så den
brukes som den er: ingen eksport eller import. Ingenting slettes av seg selv.

1. **Ta en kopi først** (for sikkerhets skyld): `docker exec skjold-bilder-db pg_dump -U bilder -Fc bilder > bilder-før.pgdump`
2. **Stopp alle tre.** To Postgres på samme mappe ødelegger databasen, så den gamle må være stoppet. (Den nye nekter
   å starte så lenge den gamle kjører.)
   - Docker: `docker compose -f docker-compose.bilder.yml down` med den **gamle** fila.
   - Unraid: stopp `skjold-bilder`, `skjold-bilder-ml` og `skjold-bilder-db` i Docker-fanen.
3. **Start den nye med de samme mappene.**
   - Docker: hent den nye `docker-compose.bilder.yml`, behold `.env` (`BILDER_DATA` og `BILDER_DIR` som før;
     `BILDER_DB_PASSORD` brukes ikke lenger), og kjør `docker compose -f docker-compose.bilder.yml up -d --remove-orphans`.
   - Unraid: **Edit** på `skjold-bilder` → legg til stien **Data**: `/data` → `/mnt/user/appdata/skjold-bilder` (mappa
     der `db/` og `ml-cache/` ligger). Tøm **DATABASE_URL** og **ML_URL** (Advanced View). Fjern
     `&& docker network connect skjold-db skjold-bilder` under **Post Arguments**, og bytt **Extra Parameters** med
     linja fra den nye malen (`install/unraid/skjold-bilder.xml`). **Apply**.
   - Proxmox: kjør menyen på nytt og velg Skjold Bilder. Den gjør det samme (og fjerner de gamle containerne, ikke dataene).
4. **Sjekk** at bildene, personene og albumene er der. I loggen (`docker logs skjold-bilder`) står det «Postgres kjører».
5. **Rydd** når alt virker: slett containerne `skjold-bilder-db` og `skjold-bilder-ml` (og malene på Unraid). Mappene
   `db/` og `ml-cache/` er i bruk av den nye, så de skal **ikke** slettes. Dumpen fra steg 1 kan du slette etter noen dager.

Glemmer du å tømme `DATABASE_URL` og `ML_URL`, virker alt som før med de gamle containerne: den nye bruker dem i stedet
for de innebygde.

### Første gang

1. Åpne `http://<server>:2283` og lag administratoren, eller koble serveren til [Skjold Cloud](cloud.md): sett `SKJOLD_CLOUD_KEY`, lim inn nøkkelen under Administrasjon → Skjold Cloud, eller bruk en kode.
2. **Har du Immich?** Administrasjon → Immich-import: skriv inn adressen og en API-nøkkel fra Immich, og velg hva som
   skal med (album, personer, favoritter, arkiv og stikkord).
3. Last ned appen og logg inn med serveradressen, eller med «Logg inn med Skjold».

**Status:** serveren (72 tester), maskinlæringen (52 tester, og testet med ekte modeller) og appen (testet i nettleseren)
er ferdige, men ikke prøvd på ekte telefoner ennå. Appene for iPhone og Android kommer på TestFlight og som `.apk`.

## Bygg appene selv

Til appene er ute på TestFlight og som `.apk`, kan du bygge dem selv fra `bilder/app`:

- **iPhone og iPad:** `./scripts/xcode.sh` på en Mac. Skriptet sjekker Node, Xcode og CocoaPods, lager prosjektet og
  åpner det i Xcode. Velg **Signing & Capabilities → Team** (din Apple-konto) første gang. Bundle-ID-en kan endres der.
- **Android:** `./scripts/android-studio.sh` åpner prosjektet i Android Studio, og `./scripts/android-studio.sh --apk`
  bygger en APK du kan installere.
- **Ferdige bygg fra GitHub:** arbeidsflyten «Bilder – app» lager en Android-APK og et usignert iOS-bygg hver gang appen
  endres på main, og når du starter den selv under Actions.

Se [bilder/app/README.md](../../bilder/app/README.md) for detaljer.

## For utviklere

| Mappe | Hva |
|---|---|
| [`bilder/server`](../../bilder/server) | Node 22, TypeScript, Fastify, Postgres og pgvector |
| [`bilder/ml`](../../bilder/ml) | Python, FastAPI og onnxruntime (InsightFace, YOLOX og flerspråklig CLIP) |
| [`bilder/app`](../../bilder/app) | Expo (React Native) |
| [`bilder/merke`](../../bilder/merke/) | Logoen («vifta») og generatoren |

Arkitekturen og API-et: [bilder/docs/KONTRAKT.md](../../bilder/docs/KONTRAKT.md).

`bilder/` har AGPL-3.0-lisens, som Immich, så kode fra Immich kan brukes. Ansiktsmodellen (InsightFace buffalo_l) er bare
til ikke-kommersiell bruk. Se `bilder/ml/NOTICE.md`.

---

<p align="center"><sub>← <a href="media.md">Skjold Media</a> · <a href="README.md">Alle produktene</a> · <a href="drive.md">Skjold Drive</a> →</sub></p>
