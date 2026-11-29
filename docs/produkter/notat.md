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

Skjold Notat er i **dokumentstacken** sammen med Skjold Skriv (port 8081). Den har fire containere: database
(Postgres med pgvector), API, web og backup.

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold-dokumenter && cd skjold-dokumenter
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.dokumenter.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.dokumenter.example -o .env
nano .env    # NOTAT_DB_PASSORD og NOTAT_HEMMELIGHET (lag dem med: openssl rand -base64 32)
docker compose -f docker-compose.dokumenter.yml up -d
```

| Variabel | | |
|---|---|---|
| `NOTAT_DB_PASSORD` | påkrevd | Passordet til databasen |
| `NOTAT_HEMMELIGHET` | påkrevd | Nøkkelen som krypterer private sider. Ta vare på den |
| `NOTAT_PORT` | `8081` | Porten |
| `NOTAT_APEN_REGISTRERING` | `false` | La andre lage konto selv |
| `OLLAMA_URL` | | Ollama for lokal AI, f.eks. `http://192.168.1.20:11434` |
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Malene `skjold-notat-db` → `skjold-notat-api` → `skjold-notat` (og `skjold-notat-backup`). Steg for steg i
[install/unraid](../../install/unraid/README.md).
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

## Backup

Hver natt lager stacken en kopi av databasen (`pg_dump`) i `data/hytte/`, og speiler alt til en lokal backupmappe.
Filene ligger i `data/notat/filer/`. [Hytte Backup](https://skjold-lab.com/software/) henter data-mappa til hytta over
Tailscale. Se [Backup](backup.md).

## For utviklere

| Mappe | Hva |
|---|---|
| [`notat/src`](../../notat/src) | Web-appen (React og Vite) |
| [`notat/server`](../../notat/server) | Node og Postgres, med Caddy foran |
| [`notat/electron`](../../notat/electron) | Mac-appen |

Mer i [notat/README.md](../../notat/README.md).

---

<p align="center"><sub>← <a href="skriv.md">Skjold Skriv</a> · <a href="README.md">Alle produktene</a> · <a href="stack.md">Skjold Stack</a> →</sub></p>
