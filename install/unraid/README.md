# Skjold på Unraid – i Docker-fanen

Hver tjeneste blir en vanlig container i **Docker**-fanen, med eget ikon, WebUI-lenke, logg og oppdatering. Malene i denne
mappa fyller inn alt; du setter bare passord og mapper.

| Container | Hva | Port | Mal |
|---|---|---|---|
| `navidrome` | Musikkbiblioteket | 4533 | `navidrome.xml` |
| `lyrion` | Multirom for Skjold-enhetene og Squeezebox | 9000 (host) | `lyrion.xml` |
| `skjold-musikk` | Skjold Musikk – musikk og podkaster i appene | 4747 | `skjold-musikk.xml` |
| `skjold-media` | Skjold Media – filmer og serier | 7979 | `skjold-media.xml` |
| `skjold-skriv` | Skjold Skriv – LaTeX-rapporter | 8080 | `skjold-skriv.xml` |
| `skjold-notat-db` | Databasen til Skjold Notat | – | `skjold-notat-db.xml` |
| `skjold-notat-api` | Skjold Notat – API | – | `skjold-notat-api.xml` |
| `skjold-notat` | Skjold Notat – notater, sider og databaser | 8081 | `skjold-notat.xml` |
| `skjold-notat-backup` | Skjold Notat – egen backup til NAS (valgfri) | – | `skjold-notat-backup.xml` |
| `skjold-stack` | Skjold Stack – dashbordet for homelabben (bygger på Glance) | 7575 | `skjold-stack.xml` |
| `skjold-bilder-db` | Databasen til Skjold Bilder | – | `skjold-bilder-db.xml` |
| `skjold-bilder-ml` | Skjold Bilder – ansikter, ting og smart søk | – | `skjold-bilder-ml.xml` |
| `skjold-bilder` | Skjold Bilder – bilder og video (basert på Immich) | 2283 | `skjold-bilder.xml` |
| `skjold-drive` | Skjold Drive – filene dine, deling, synk og WebDAV (vår egen kode) | 8484 | `skjold-drive.xml` |

Du trenger ikke alle. Velg det du vil ha; avhengighetene står i tabellen under «Rekkefølge».

## 1. Forbered Unraid (én gang)

1. **Settings → Docker** → slå Docker av (**Enable Docker: No**) → **Advanced View** → sett
   **Preserve user defined networks: Yes** → **Apply** → slå Docker på igjen. (Ellers forsvinner nettverket under når
   Docker startes på nytt.)
2. Åpne **Terminal** (`>_` øverst til høyre) og lag nettverket containerne snakker med hverandre på:
   ```bash
   docker network create skjold
   ```
3. Lag passord og nøkler du trenger (kjør én gang per passord, og lagre dem i passordbehandleren):
   ```bash
   openssl rand -hex 32
   ```

## 2. Hent malene

**I Unraid-terminalen:**

```bash
D=/boot/config/plugins/dockerMan/templates-user; mkdir -p $D
for m in navidrome lyrion skjold-musikk skjold-media skjold-stack skjold-skriv skjold-notat-db skjold-notat-api skjold-notat skjold-notat-backup skjold-bilder-db skjold-bilder-ml skjold-bilder skjold-drive; do
  curl -fsSL -o $D/my-$m.xml \
    https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/$m.xml && echo "✓ $m"
done
```

**Eller fra PC-en:** last ned repoet (Code → Download ZIP), og kopier filene i `install/unraid/*.xml` til
`\\TOWER\flash\config\plugins\dockerMan\templates-user\` (navngi dem `my-<navn>.xml`). Flash-delingen slås på under
**Main → Flash → SMB Security Settings → Export: Yes**.

## 3. Legg til containerne

**Docker → Add Container → Template** → velg malen under **User templates** → fyll inn → **Apply**.

### Rekkefølge og det du må fylle inn

| # | Mal | Fyll inn |
|---|---|---|
| 1 | `navidrome` | **Musikk**-mappa og **Admin-passord** (lager brukeren `admin` første gang) |
| 2 | `lyrion` | **Musikk**-mappa. Nettverket er `host` – ikke endre |
| 3 | `skjold-musikk` | **Admin-passord**. Under *Show more settings*: **Navidrome-passord** = passordet fra steg 1 |
| 4 | `skjold-media` | **Filmer og serier**-mappa (med `movies/` og `tv/`) og **Unraid-adressen** (`http://<unraid-ip>:7979`). Intel/AMD-grafikk: sett *Maskinvarekoding* = `vaapi` og *GPU* = `/dev/dri` |
| 5 | `skjold-skriv` | Ingenting påkrevd. Administratoren lages første gang du åpner den |
| 6 | `skjold-notat-db` | **Passord** (nytt, langt) |
| 7 | `skjold-notat-api` | **Database-adresse**: bytt `PASSORD` med passordet fra steg 6. **Hemmelig nøkkel**: ny, lang – ta vare på den |
| 8 | `skjold-notat` | Ingenting påkrevd. Første konto blir administrator |
| 9 | `skjold-notat-backup` | Samme database-adresse og nøkkel som i steg 7 (valgfri) |
| 10 | `skjold-stack` | Ingenting påkrevd. Åpne den og trykk **Rediger**; den finner containerne selv |
| 11 | `skjold-bilder-db` | **Passord** (nytt, langt) |
| 12 | `skjold-bilder-ml` | Ingenting påkrevd. Laster ned modellene første gang (ca. 1,7 GB) |
| 13 | `skjold-bilder` | **Bilder**-mappa og **Database-adresse** (bytt `PASSORD` med passordet fra steg 11). Har du Immich: velg mappen Immich lagrer bildene i (den Immich har som `/data`, «UPLOAD_LOCATION»), og importer under Administrasjon → Immich-import |
| 14 | `skjold-drive` | **Filer** (en share, f.eks. `/mnt/user/drive`) og **Data** (`/mnt/user/appdata/skjold-drive`). Første konto blir administrator. Containeren kjører som uid 1000: `chown -R 1000:100 /mnt/user/drive /mnt/user/appdata/skjold-drive` |

Alle unntatt `lyrion` ligger på nettverket `skjold`, så de finner hverandre på navn (`navidrome`, `skjold-notat-db` …).

## 4. Koble alt til Skjold Cloud (automatisk)

Lag **én** nøkkel på [hjem.skjold-lab.com/cloud](https://hjem.skjold-lab.com/cloud) → **Koble servere automatisk** →
**Lag nøkkel**. Lim den inn i feltet **Skjold Cloud-nøkkel** i `skjold-musikk`, `skjold-media`, `skjold-stack`,
`skjold-skriv`, `skjold-notat-api`, `skjold-bilder` og `skjold-drive`, og trykk **Apply**. Da kobler de seg til selv, med innlogging med
Skjold og egen Skjold-adresse. Mer på [Skjold Cloud-siden](../../docs/produkter/cloud.md#koble-alt-automatisk).

## 5. Koble det sammen

1. **Skjold Musikk** (`http://<unraid>:4747`): logg inn som `admin`. **Innstillinger → Avspillingsenheter** → Lyrion:
   `http://<unraid>:9000`. Navidrome er lagt til av seg selv.
2. **Skjold Media** (`:7979`): velg **Sett opp med Skjold** og skriv koden på hjem.skjold-lab.com/koble – innlogging med
   Skjold og fjerntilgang fylles inn av seg selv.
3. **Skjold Skriv** (`:8080`), **Skjold Notat** (`:8081`) og **Skjold Drive** (`:8484`): lag administratoren. I Drive:
   **Innstillinger → App-passord** for WebDAV (Finder, Utforsker, Filer-appen) på `http://<unraid>:8484/dav/`.
4. **Skjold Cloud** (hjem.skjold-lab.com/cloud): legg inn tjenestene (eller koble dem med kode), så ser du alt samlet.
5. Skjold-enhetene i huset finner Lyrion selv.

## 6. Backup: lokalt og til hytta

Alt unntatt filmene og seriene tas backup av: databasene, innstillingene, dokumentene, musikken, bildene og Drive-filene.

1. Installer **User Scripts** fra **Apps**.
2. **Settings → User Scripts → Add New Script** → navn `skjold-backup` → lim inn innholdet i
   [`skjold-backup.sh`](skjold-backup.sh). Sett `LOKAL` øverst til en mappe på en annen disk (eller `""` for ingen lokal
   kopi), `MUSIKK` til musikk-sharen og `DRIVE` til Drive-sharen → **Schedule: Custom** `15 3 * * *` (hver natt 03:15).
   Skriptet lager konsistente databasekopier i `appdata/skjold/hytte/`, `appdata/skjold-drive/hytte/` og
   `appdata/skjold-dokumenter/hytte/`, og speiler appdata, musikken og Drive-filene til `LOKAL`.
3. Installer **Tailscale** fra Apps. I Hytte Backup på hytta: én jobb hver for `/mnt/user/appdata/skjold`,
   `/mnt/user/appdata/skjold-dokumenter`, `/mnt/user/appdata/skjold-bilder`, `/mnt/user/appdata/skjold-drive`,
   musikk-sharen, bilde-sharen og Drive-sharen (daglig, etter 03:15). Drive-filene er vanlige filer, så de kan
   gjenopprettes uten Drive. `.skjold/` i Drive-sharen holder eldre versjoner og papirkurven.

Mer om hva som tas med og hvordan du gjenoppretter: [Backup](../../docs/produkter/backup.md).

## Oppdatere og feilsøke

- **Oppdatere:** Docker-fanen → **Check for Updates** → **apply update** per container.
- **Logg:** trykk ikonet → **Logs**.
- **«network skjold not found»:** kjør `docker network create skjold` igjen, og sjekk *Preserve user defined networks* (steg 1).
- **Skjold Musikk-imaget lastes ikke ned (`unauthorized` eller `denied`):** du har en gammel mal med
  `ghcr.io/sebastiankristo/skjold-musikk`. Hent malen på nytt (steg 2), eller bytt **Repository** til
  `ghcr.io/sebastiankristo/skjold/musikk:latest`.
- **`ENOTFOUND` eller rare vertsnavn i loggen til Skjold Bilder eller Notat-API:** passordet i database-adressen har
  `/`, `+` eller `=` (fra `openssl rand -base64`). Kod dem i adressen (`/` → `%2F`, `+` → `%2B`, `=` → `%3D`), eller lag
  passordene med `openssl rand -hex 32`, som bare gir bokstaver og tall.
- **`EACCES` i loggen til Skjold Bilder:** containeren kjører som uid 1000 og må kunne skrive i bildemappa:
  `chown -R 1000:100 /mnt/user/bilder/skjold`.
- **Skjold Notat viser feil mot API:** sjekk at `skjold-notat-db` og `skjold-notat-api` kjører, og at passordet i
  database-adressen er det samme som i databasen.

## Med Docker Compose i stedet

Foretrekker du stacker: installer **Docker Compose Manager** fra Apps, og bruk
[`../compose/docker-compose.yml`](../compose/docker-compose.yml) med [`skjold.env`](skjold.env) og
[`../compose/docker-compose.dokumenter.yml`](../compose/docker-compose.dokumenter.yml) med [`dokumenter.env`](dokumenter.env).
