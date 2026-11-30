<h1 align="center">Backup</h1>

<p align="center">Alt i Skjold tas backup av to steder: <b>lokalt</b> på en annen disk, og <b>på hytta</b> med <a href="hytte.md">Hytte Backup</a> over Tailscale.<br>
Bare filmene og seriene i Skjold Media er holdt utenfor. De er store, og kan hentes på nytt.</p>

```mermaid
flowchart LR
  subgraph Server["Hjemmeserveren"]
    Data["data-mappene<br/>Musikk · Media · Stack · Navidrome · Lyrion<br/>Skriv · Notat · Bilder · Drive"]
    Bib["bibliotekene<br/>musikk · bilder · drive"]
    B["skjold-backup<br/>hver natt 03:15"]
    Data --> B
    B -- databasekopier --> Data
  end
  B -- speiling --> Lokal["💽 Lokal backup<br/>annen disk eller server"]
  Bib --> B
  Data --> HH["🏠 Hytte Backup hjemme<br/>Docker · lokal kilde"]
  Bib --> HH
  HH --> Lokal
  Data -. Tailscale .-> Hytta["🏔️ Hytte Backup<br/>versjoner · dedup · zstd"]
  Bib -. Tailscale .-> Hytta
```

## Hva som tas med

| | Lokalt | Hytta |
|---|:-:|:-:|
| Databasene (Musikk, Navidrome, Media, Skriv, Notat, Bilder, Drive) | ✓ | ✓ |
| Innstillinger, spillelister, dashbordet i Skjold Stack | ✓ | ✓ |
| Dokumentene, vedleggene og PDF-ene i Skriv og Notat | ✓ | ✓ |
| Musikkbiblioteket | ✓ | ✓ |
| Bildene i Skjold Bilder | ✓ | ✓ |
| Filene i Skjold Drive (med eldre versjoner og papirkurven i `.skjold/`) | ✓ | ✓ |
| Filmer og serier i Skjold Media | – | – |
| Mellomlager (plakater, miniatyrer, transkoding) | – | ✓ |

## Slik virker det

Tjenesten **`skjold-backup`** ligger i alle Docker-stackene. Den kjører
[`install/backup/skjold-backup.sh`](../../install/backup/skjold-backup.sh) hver natt (`BACKUP_TID`, standard 03:15):

1. **Databasekopier.** Alle SQLite-databasene i data-mappa kopieres med `sqlite3 .backup`, og Postgres med
   `pg_dump` (Skjold Notat og Skjold Bilder). Kopiene havner i `hytte/` i data-mappa, pakket med zstd, og beholdes i 14 dager (`BACKUP_DAGER`). Nye
   tjenester kommer med av seg selv.
2. **Lokal kopi.** Data-mappa speiles til `LOKAL_BACKUP_DIR`. Bibliotekene (musikken, bildene og Drive-filene) kopieres uten sletting, så noe du
   sletter ved et uhell, finnes fortsatt i kopien.
3. **Hytte Backup hjemme** (valgfri, anbefalt på Unraid): en container på samme server tar versjonerte backuper av de
   samme mappene til en annen disk, uten SSH. Se [Hytte Backup hjemme og på hytta](#hytte-backup-hjemme-og-på-hytta).
4. **Hytta.** Hytte Backup på hytta henter data-mappene og bibliotekene over Tailscale, med versjoner, dedup og zstd.

Alt går fint uten nett: Hytte Backup henter neste gang den når serveren.

## Sett det opp

| | Lokalt | Hytta |
|---|---|---|
| **Docker / Portainer** | Sett `LOKAL_BACKUP_DIR` (f.eks. `/mnt/backup`) i alle stackene | Jobber for `SKJOLD_DATA`, `DOK_DATA`, `BILDER_DATA`, `DRIVE_DATA`, `MUSIC_DIR`, `BILDER_DIR` og `DRIVE_DIR` |
| **Proxmox** | Menyen spør etter en mappe på verten (standard `/mnt/skjold-backup`) | Jobber for `/mnt/skjold-data`, `/mnt/skjold-dokumenter`, musikkmappa, `/mnt/bilder` og `/mnt/drive` |
| **Unraid** | User Script [`skjold-backup.sh`](../../install/unraid/skjold-backup.sh), `LOKAL` øverst | Jobber for `appdata/skjold`, `appdata/skjold-dokumenter`, `appdata/skjold-bilder`, `appdata/skjold-drive`, musikk-, bilde- og Drive-sharen |

**Hytte Backup:** sørg for at serveren er med i Tailscale. Åpne Hytte Backup på hytta → **Ny jobb** → velg serveren og
mappa → plan **daglig, etter 03:15**. Én jobb per mappe i tabellen over.

## Hytte Backup hjemme og på hytta

Samme program, to roller:

- **Hjemme** kjører Hytte Backup som Docker-container på Unraid ([malen](../../install/unraid/hytte-backup.xml)).
  `/mnt/user` er montert inn skrivebeskyttet som `/kilde`, og vises som noden **Denne serveren**. Jobbene leser rett
  fra disken og lagrer i **Arkiv**, som skal ligge på **en annen disk** enn det du tar backup av. På Unraid: lag en
  share (f.eks. `backup`) med *Included disk(s)* satt til én bestemt disk, og bruk `/mnt/user/backup/hytte`. Paritet er
  ikke backup: sletter du noe ved et uhell, er det borte på alle diskene.
- **På hytta** kjører Hytte Backup i en LXC på Proxmox og henter de samme mappene over SSH og Tailscale. Det er kopien
  som overlever brann, innbrudd og lyn.

Med Hytte Backup hjemme kan du sette `LOKAL=""` i `skjold-backup` (bare databasekopiene), eller beholde begge: speilet
gir vanlige filer du kan åpne direkte, Hytte gir versjoner bakover i tid.

### Anbefalt oppsett

Stiene er slik de ser ut på Unraid. Hjemme velger du dem under **Denne serveren** (`/kilde/…`), på hytta under
hjemmeserveren (`/mnt/user/…`). Alle jobbene kjører **daglig etter 03:15**, når `skjold-backup` har laget databasekopiene.

| Mappe | Plan | Behold | Hopp over | Merk |
|---|---|---|---|---|
| `appdata/skjold` | daglig 04:00 | 90 d | `cache/` | Musikk, Media, Stack, Navidrome, Lyrion. Databasekopiene ligger i `hytte/` |
| `appdata/skjold-dokumenter` | daglig 04:00 | 90 d | | Skriv og Notat |
| `appdata/skjold-bilder` | daglig 04:00 | 90 d | `thumbs/`, `encoded-video/` | Databasen til Bilder |
| `appdata/skjold-drive` | daglig 04:00 | 90 d | | Databasen til Drive |
| `appdata/hytte-backup` | ukentlig | 365 d | | Innstillingene og SSH-nøkkelen til Hytte hjemme (bare på hytta) |
| musikk-sharen | daglig 04:30 | 30 d | | Endres sjelden, så dedup gjør den billig |
| bilde-sharen | daglig 04:30 | 365 d | `thumbs/`, `encoded-video/` | Bildene i Skjold Bilder |
| Drive-sharen | daglig 04:30 | 90 d | | Med `.skjold/` (eldre versjoner og papirkurven) |

Ikke ta med filmene og seriene, eller selve **Arkiv**-sharen (da tar Hytte backup av seg selv).

**Sjekk at det virker:** `hytte/sist-ok` i data-mappa og `sist-ok` i den lokale mappa skal ha dagens tidspunkt. Loggen:
`docker logs skjold-backup`, `skjold-backup-dokumenter`, `skjold-backup-bilder` og `skjold-backup-drive`.

## Gjenopprette

Stopp tjenesten, hent tilbake filen og pakk den ut:

| | |
|---|---|
| **SQLite** (Musikk, Navidrome, Media, Skriv) | `zstd -d hytte/musikk-klang-<dato>.db.zst -o musikk/klang.db` |
| **Skjold Notat** | `zstd -dc hytte/notat-<dato>.sql.zst \| docker exec -i skjold-notat-db psql -U marg marg` |
| **Alt annet** | Kopier mappa tilbake fra den lokale kopien, eller fra filutforskeren i Hytte Backup |

**Ta vare på `NOTAT_HEMMELIGHET`.** Uten den kan ikke krypterte API-nøkler og sikkerhetskopier i Notat leses.

---

<p align="center"><sub><a href="README.md">Alle produktene</a></sub></p>
