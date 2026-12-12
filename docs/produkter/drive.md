<p align="center"><img src="img/drive.png" width="900" alt="Skjold Drive"></p>

<p align="center">
<img src="../../drive/merke/skjold-drive-ikon.svg" width="72" alt="Skjold Drive-ikonet"><br>
<sub><code>NY</code></sub>
</p>

**Skjold Drive** er filene dine, på din egen server. Mapper og filer, opplasting med dra-og-slipp, forhåndsvisning,
deling med lenke og med andre i familien, eldre versjoner, papirkurv og søk. Synkprogrammet holder en «Skjold Drive»-mappe
på Mac og Windows oppdatert, og appene for iPhone, iPad og Android har filene med seg, også uten nett.

> **Vår egen kode (MIT).** Skjold Drive bygger ikke på et annet prosjekt.

Filene lagres som **vanlige filer** i en mappe per bruker, med samme navn og mapper som i appen. Du kan åpne dem over SMB,
ta backup av dem som en vanlig mappe, og gjenopprette dem uten Drive.

## Dette kan den

| | |
|---|---|
| **Mapper og filer** | Rutenett eller liste, sortering, høyreklikkmeny, flytt med dra-og-slipp |
| **Opplasting** | Dra filer og hele mapper inn i nettleseren, med fremdrift. Store filer går i biter og fortsetter etter brudd |
| **Forhåndsvisning** | Bilder, video, lyd, PDF og tekst. Miniatyrer av bilder, videoer og PDF-er |
| **Deling** | Lenke (med passord, utløpsdato og opplasting) eller med andre brukere på serveren (kan se / kan redigere) |
| **Versjoner** | Den gamle filen tas vare på når den endres: 30 versjoner i 90 dager. Gjenopprett med ett trykk |
| **Papirkurv** | Slettet ligger i 30 dager og kan gjenopprettes |
| **Søk, nylige og stjernemerket** | Finn filer på navn og type |
| **Synk** | Skrivebordsprogrammet for Mac og Windows og «tilgjengelig offline» i appene bruker endringsloggen (`/api/changes`) |
| **WebDAV** | Finder (Gå → Koble til tjener), Windows Utforsker (Tilordne nettverksstasjon) og Filer-appen på iPhone og iPad, med app-passord |
| **Endringer utenfra** | Legger du filer rett i mappa (f.eks. over SMB), finner Drive dem selv |
| **Import fra nettverksdeling** | «Ny → Importer fra nettverksdeling (SMB)»: hent mapper og filer fra en Windows-deling, Unraid, TrueNAS eller en NAS. Velg mapper og filer, og hvor de skal. Mappene og datoene beholdes, like filer hoppes over, og delingen kan lagres så du senere bare henter det som er nytt |
| **Dokument, Regneark og Presentasjon** | Med [Skjold Kontor](skjold-kontor.md): åpne og lag .docx, .xlsx og .pptx i nettleseren og appen, skriv sammen med andre, del med lenke (se, kommentere, redigere) |
| **Ekstern disk** | Har du en egen maskin med en disk, f.eks. TrueNAS? Installer [Skjold Drive Lager](../../drive/lager/README.md) der, så vises disken i Drive-en din. Filene blir hjemme hos deg og teller ikke i kvoten. Ingen porter å åpne. Kan tas med i eierens Skjold Backup med én bryter |
| **Logg inn med Skjold** | Én konto for alle Skjold-tjenestene. Brukerne følger medlemmene i Skjold Cloud |

## Appene

- **Web** (i nettleseren, på `http://<server>:8484`): sidestolpe med Min Drive, Delt med meg, Nylige, Stjernemerket,
  Papirkurv og lagringsmåler. Mørkt og lyst.
- **iPhone, iPad og Android** (`drive/app`): bla, søk, forhåndsvis, last opp fra bilder, kamera og filer, del-lenker og
  filer tilgjengelig offline.
- **Mac og Windows** (`drive/desktop`): synkprogram i menylinjen / systemstatusfeltet med en «Skjold Drive»-mappe,
  toveis synk, pause og valgfrie mapper.
- **Finder på Mac** (`drive/mac`): Skjold Drive under Steder i Finder, som iCloud Drive. Filene lastes ned når du åpner
  dem, og du kan lagre rett i Skjold Drive fra alle programmer. Se [drive/mac/README.md](../../drive/mac/README.md).

## Installer

Skjold Drive har sin egen stack:

| Container | Hva | Port |
|---|---|---|
| `skjold-drive` | Serveren, web-appen og WebDAV | 8484 |
| `skjold-nattkopi-drive` | Kopi av databasen hver natt og lokal kopi av filene. Se [Backup](backup.md) | – |

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold-drive && cd skjold-drive
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.drive.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.drive.example -o .env
nano .env    # DRIVE_DIR
docker compose -f docker-compose.drive.yml up -d
```

| Variabel | | |
|---|---|---|
| `DRIVE_DIR` | påkrevd | Filene. Hver bruker får en mappe her. Eldre versjoner og papirkurven ligger i `.skjold/` |
| `DRIVE_DATA` | `./data` | Databasen (`drive.db`) og miniatyrene |
| `PUBLIC_URL` | | Adressen i delte lenker, f.eks. `https://drive.eksempel.no`. Uten den brukes Skjold-adressen |
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkel fra Skjold Cloud, så kobler serveren seg til selv |
| `LOKAL_BACKUP_DIR` | `./lokal-backup` | Lokal backup |

Containeren gir mappene riktig eier selv og kjører som `PUID:PGID` (standard 1000:1000, på Unraid 99:100).
</details>

<details>
<summary><b>Unraid</b>: container i Docker-fanen</summary>

Malen `skjold-drive`. Steg for steg i [install/unraid](../../install/unraid/README.md).
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Drive** i menyen. Den havner i samme Docker-container som Skjold Musikk, med filene i en egen mappe på verten
(standard `/mnt/drive`):

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Første gang

1. Åpne `http://<server>:8484` og lag den første kontoen. Den blir administrator. Eller koble serveren til
   [Skjold Cloud](cloud.md): sett `SKJOLD_CLOUD_KEY`, lim inn nøkkelen under Innstillinger → Skjold Cloud, eller bruk en kode.
2. Legg til brukere under Innstillinger → Brukere (med kvote om du vil), eller la dem komme fra Skjold Cloud.
3. **WebDAV:** Innstillinger → App-passord → lag et passord, og koble til `http://<server>:8484/dav/` med brukernavnet
   og app-passordet.
4. Last ned appen eller synkprogrammet og logg inn med serveradressen, eller med «Logg inn med Skjold».

## Backup

Skjold Nattkopi (`skjold-nattkopi`) tar en kopi av `drive.db` hver natt (i `hytte/` i data-mappa) og speiler filene til `LOKAL_BACKUP_DIR`.
Lag to jobber i Skjold Backup: én for data-mappa og én for fil-mappa. Miniatyrene (`cache/`) tas ikke med; de lages på
nytt. Se [Backup](backup.md).

## For utviklere

| Mappe | Hva |
|---|---|
| [`drive/server`](../../drive/server) | Node 22, TypeScript, Fastify, `node:sqlite`, sharp, ffmpeg og pdftoppm |
| [`drive/web`](../../drive/web) | Vite + Preact |
| [`drive/app`](../../drive/app) | Expo (React Native) |
| [`drive/desktop`](../../drive/desktop) | Tauri 2 |
| [`drive/merke`](../../drive/merke/) | Logoen og generatoren |

Arkitekturen og API-et: [drive/docs/KONTRAKT.md](../../drive/docs/KONTRAKT.md).

---

<p align="center"><sub>← <a href="bilder.md">Skjold Bilder</a> · <a href="README.md">Alle produktene</a> · <a href="skriv.md">Skjold Skriv</a> →</sub></p>
