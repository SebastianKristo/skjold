<p align="center"><img src="img/notat.png" width="900" alt="Skjold Notat"></p>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#backup">Backup</a> ·
<a href="#for-utviklere">For utviklere</a> ·
<a href="../../notat/">Koden</a>
</p>

**Skjold Notat** er notater, sider og databaser som i Notion, men på din egen server. Med kalender, innboks,
møtenotater og AI som kan kjøre lokalt, så notatene ikke forlater huset. Skjold Notat het tidligere Marg.

<p align="center">
<img src="../../skjold/nettside/assets/img/sw/skjold-notat-side.jpg" width="70%" alt="En side">
<img src="../../skjold/nettside/assets/img/sw/skjold-notat-mobil.jpg" width="21%" alt="På mobil">
</p>

## Dette kan den

| | |
|---|---|
| **Blokkeditor** | Skriv «/» for å velge blokk: overskrifter, gjøremål, tabeller, bilder, kode og mer |
| **Databaser og kalender** | Tabeller med egne felt, kalender med ICS-abonnement og en innboks for det som kommer inn |
| **AI på egen maskin** | Spør notatene dine med Ollama lokalt, eller Gemini og Claude med budsjett. Private sider holdes lokalt |
| **Møtenotater** | Ta opp møtet, få det transkribert og et sammendrag |
| **Del og publiser** | Del sider med andre, eller publiser dem på nett |
| **Importer** | Fra Notion og Obsidian |
| **Overalt** | Nettleser, Mac (Electron), iPhone og Android (Capacitor) |

## Installer

Skjold Notat er i **dokumentstacken** sammen med Skjold Skriv (port 8081). Notat er **én container**
(`skjold-notat`, imaget `ghcr.io/sebastiankristo/skjold/notat`): databasen (Postgres 16 med pgvector), API-et,
web-appen og backupen til NAS er i samme container. Databasen lytter bare inne i containeren. Ingen Redis.

> **Nytt imagenavn (12.12.2026):** Notat lages nå i skjold-repoet. Bruker du det gamle imaget
> `ghcr.io/sebastiankristo/skjold-notat:latest`, bytt til `ghcr.io/sebastiankristo/skjold/notat:latest` (samme container og
> samme mapper). Da kan også Skjold Oppdaterer oppdatere Notat fra appen.

**Appene:** Mac ([SkjoldNotat.dmg](https://github.com/SebastianKristo/skjold/releases/tag/notat-mac-latest), Apple Silicon
og Intel, usignert: høyreklikk → Åpne første gang), Android
([SkjoldNotat.apk](https://github.com/SebastianKristo/skjold/releases/tag/notat-android-latest)) og iPhone/iPad (TestFlight).

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold-dokumenter && cd skjold-dokumenter
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.dokumenter.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.dokumenter.example -o .env
nano .env    # NOTAT_HEMMELIGHET (lag den med: openssl rand -hex 32)
docker compose -f docker-compose.dokumenter.yml up -d
```

| Variabel | | |
|---|---|---|
| `NOTAT_HEMMELIGHET` | påkrevd | Nøkkelen som krypterer private sider. Ta vare på den |
| `NOTAT_DB_PASSORD` | valgfri | Passordet til databasen. Trengs ikke lenger, fordi databasen bare er inne i containeren |
| `NOTAT_PORT` | `8081` | Porten |
| `NOTAT_APEN_REGISTRERING` | `false` | La andre lage konto selv |
| `OLLAMA_URL` | | Ollama for lokal AI, f.eks. `http://192.168.1.20:11434` |
| `NOTAT_DOMENE` | | Eget domene med HTTPS fra Caddy (da må port 80 og 443 nås utenfra) |
| `NOTAT_KOPI_TID` | `03:00` | Når databasekopien lages i `data/hytte/` |
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Malen `skjold-notat` (én container). Steg for steg i [install/unraid](../../install/unraid/README.md).
De gamle malene `skjold-notat-db`, `skjold-notat-api` og `skjold-notat-backup` er fjernet; se overgangen under.
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Notat** i menyen. Den havner i samme dokument-LXC som Skjold Skriv:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Første gang

Åpne `http://<server>:8081`. Første konto blir administrator.

### Overgang til én container

Før var Notat fire containere: `skjold-notat-db` (Postgres), `skjold-notat-api`, `skjold-notat` (web) og
`skjold-notat-backup`. Den nye containeren bruker **de samme mappene**, så ingenting må flyttes eller kopieres.
Databasen er den samme Postgres 16 med pgvector, og datamappa monteres rett inn. Ingenting slettes automatisk.

1. **Ta en ekstra kopi av databasen først** (for sikkerhets skyld):
   `docker exec skjold-notat-db pg_dump -U marg -Fc marg > notat-før-overgang.pgdump`
2. **Stopp de fire:** `docker stop skjold-notat skjold-notat-api skjold-notat-backup skjold-notat-db`
   (i Unraid: Docker-fanen → **Stop** på hver).
3. **Start den nye med de samme mappene:**
   - *Docker Compose / Portainer:* hent den nye `docker-compose.dokumenter.yml`, fjern den gamle web-containeren (den
     har ingen data, og navnet trengs): `docker rm skjold-notat`, og kjør
     `docker compose -f docker-compose.dokumenter.yml up -d --remove-orphans`. `--remove-orphans` fjerner bare de
     gamle *containerne* (notat-db, notat-api, notat-backup), ikke mappene i `DOK_DATA`. `NOTAT_DB_PASSORD` og
     `NOTAT_HEMMELIGHET` i `.env` kan stå som før.
   - *Unraid:* fjern den gamle `skjold-notat`-containeren (web-appen) med **Remove**, så navnet blir ledig. Mappene i
     appdata blir liggende. Hent malen `skjold-notat.xml` på nytt (steg 2 i
     [install/unraid](../../install/unraid/README.md)), og fyll inn: **Hemmelig nøkkel** = `MARG_SECRET` fra
     `skjold-notat-api`, **Database** = mappa fra `skjold-notat-db` (standard
     `/mnt/user/appdata/skjold-dokumenter/notat/db`), **Filer** som før, og **Skjold Cloud-nøkkel** som før.
4. **Sjekk:** åpne Notat, og se at sidene dine er der. Loggen til `skjold-notat` skal si «Bruker databasen i …» og
   «Skjold Notat starter».
5. **Rydd når alt virker** (gjerne etter noen dager): fjern containerne `skjold-notat-db`, `skjold-notat-api` og
   `skjold-notat-backup`. Mappene (`notat/db`, `notat/filer`, `notat/caddy`) brukes av den nye containeren. Slett dem
   aldri.

**Gå tilbake:** stopp den nye `skjold-notat` og start de gamle igjen. De bruker de samme mappene. Den gamle
compose-fila og de gamle Unraid-malene finnes i historikken i repoet, og de gamle imagene bygges fortsatt en stund.

**Reserven på hytta:** hent den nye `docker-compose.reserve.yml` til `/opt/skjold-reserve` og oppdater Skjold Backup.
Reserven bruker nå `skjold-notat` både hjemme og på hytta. Kjører du fortsatt de fire gamle hjemme, sett
«database-container» for Notat til `skjold-notat-db` i Reserve-innstillingene til du har gått over.

**Nattkopien:** `skjold-notat` lager selv `notat-<dato>.sql.zst` i `hytte/` hver natt kl. 03:00 (montert som `/hytte`).
`skjold-nattkopi` trenger ikke lenger Postgres-variablene.

## Backup

Hver natt lager `skjold-notat` en kopi av databasen (`pg_dump`, `notat-<dato>.sql.zst`, bare lesbar for root) i
`data/hytte/`, og `skjold-nattkopi` speiler alt til en lokal backupmappe. For hånd: `docker exec skjold-notat notat-nattkopi`.
Backupen til NAS (SMB) styres i Notat under **Innstillinger → Sikkerhetskopi**, og kjører i den samme containeren.
Filene ligger i `data/notat/filer/`. [Skjold Backup](https://skjold-lab.com/software/) henter data-mappa til hytta over
Tailscale. Se [Backup](backup.md).

## For utviklere

| Mappe | Hva |
|---|---|
| [`notat/src`](../../notat/src) | Web-appen (React og Vite) |
| [`notat/server`](../../notat/server) | Node og Postgres, med Caddy foran. `notat/Dockerfile` og `notat/server/docker/` lager containeren |
| [`notat/electron`](../../notat/electron) | Mac-appen (skjult tittellinje, sidestolpe med vibrancy, faner og norsk meny) |

Mer i [notat/README.md](../../notat/README.md). Notat lages i dette repoet (flyttet fra `notat-program` 12.12.2026).
Byggene: `notat-mac.yml`, `notat-android.yml`, `notat-testflight.yml`, `notat-royktest.yml` og `docker.yml`.

---

<p align="center"><sub>← <a href="skriv.md">Skjold Skriv</a> · <a href="README.md">Alle produktene</a> · <a href="stack.md">Skjold Stack</a> →</sub></p>
