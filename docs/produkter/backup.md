<h1 align="center">Backup</h1>

<p align="center">Alt i Skjold tas backup av to steder: <b>lokalt</b> på en annen disk, og <b>på hytta</b> med <a href="skjold-backup.md">Skjold Backup</a> over Tailscale.<br>
Bare filmene og seriene i Skjold Media er holdt utenfor. De er store, og kan hentes på nytt.</p>

```mermaid
flowchart LR
  subgraph Server["Hjemmeserveren"]
    Data["data-mappene<br/>Musikk · Media · Stack · Navidrome · Lyrion<br/>Skriv · Notat · Bilder · Drive · Skjoldlab"]
    Bib["bibliotekene<br/>musikk · bilder · drive"]
    B["Skjold Nattkopi<br/>hver natt 03:15"]
    Data --> B
    B -- databasekopier --> Data
  end
  B -- speiling --> Lokal["💽 Lokal backup<br/>annen disk eller server"]
  Bib --> B
  Data --> HH["🏠 Skjold Backup hjemme<br/>Docker · lokal kilde"]
  Bib --> HH
  HH --> Lokal
  Data -. Tailscale .-> Hytta["🏔️ Skjold Backup på hytta<br/>versjoner · dedup · zstd"]
  Bib -. Tailscale .-> Hytta
```

> **Flere backupsteder:** skal du ha en backup-PC til i tillegg til hytta, eller ta backup av hele VM-er og LXC-er med
> Proxmox Backup Server, følg **[Backup til flere steder](../backup.md)**. Den har tidsplanen, varslene og testen av
> gjenoppretting.

## Hva som tas med

| | Lokalt | Hytta |
|---|:-:|:-:|
| Databasene (Musikk, Navidrome, Media, Skriv, Notat, Bilder, Drive) | ✓ | ✓ |
| Skjoldlab og Skjold Kalender: databasen og de opplastede filene (kvitteringer, bilder, bakgrunner) | ✓¹ | ✓ |
| Innstillinger, spillelister, dashbordet i Skjold Stack | ✓ | ✓ |
| Dokumentene, vedleggene og PDF-ene i Skriv og Notat | ✓ | ✓ |
| Musikkbiblioteket | ✓ | ✓ |
| Bildene i Skjold Bilder | ✓ | ✓ |
| Filene i Skjold Drive (med eldre versjoner og papirkurven i `.skjold/`) | ✓ | ✓ |
| Filmer og serier i Skjold Media | – | – |
| Mellomlager (plakater, miniatyrer, transkoding) | – | ✓ |

¹ Skjoldlab er ikke med i Skjold Nattkopi. Lokalt tar den sin egen backup med restic (Nordlys, se
[`lab/docs/backup-oppdatering-51.md`](../../lab/docs/backup-oppdatering-51.md)), eller Skjold Backup hjemme tar den.
Til hytta går den med Skjold Backup, som de andre.

## Slik virker det

To deler med hver sin jobb:

- **Skjold Nattkopi** (`skjold-nattkopi`) tar databasekopier hver natt, og speiler alt til en lokal mappe.
- **[Skjold Backup](skjold-backup.md)** (tidligere Hytte Backup) tar versjonerte backuper med dedup, hjemme og på hytta.

Tjenesten **`skjold-nattkopi`** ligger i alle Docker-stackene. Den kjører
[`install/backup/skjold-nattkopi.sh`](../../install/backup/skjold-nattkopi.sh) hver natt (`BACKUP_TID`, standard 03:15):

1. **Databasekopier.** Alle SQLite-databasene i data-mappa kopieres med `sqlite3 .backup`, og Postgres med
   `pg_dump` fra eldre oppsett. Skjold Notat og Skjold Bilder er én container hver og lager sin egen kopi kl. 03:00 i den samme mappa. Kopiene havner i `hytte/` i data-mappa, pakket med zstd, og beholdes i 14 dager (`BACKUP_DAGER`). Nye
   tjenester kommer med av seg selv.
2. **Lokal kopi.** Data-mappa speiles til `LOKAL_BACKUP_DIR`. Bibliotekene (musikken, bildene og Drive-filene) kopieres uten sletting, så noe du
   sletter ved et uhell, finnes fortsatt i kopien. En fil som endres eller slettes, flyttes først til `.papirkurv/<dato>/`
   i kopien og beholdes i 30 dager (`NATTKOPI_PAPIRKURV_DAGER`). **Vakten** stopper kopien når uvanlig mange filer er
   endret eller borte (40 %, `NATTKOPI_VAKT_PROSENT`) eller det dukker opp løsepengebrev. Da står `VAKT-STOPPET.txt` i
   kopien og i `hytte/`. Er endringene dine, lag en tom fil `.godkjenn` i kopien, så går den neste natt.
   Databasekopiene i `hytte/` slettes bare når det finnes en ny kopi av den samme databasen.
3. **Skjold Backup hjemme** (valgfri, anbefalt på Unraid): en container på samme server tar versjonerte backuper av de
   samme mappene til en annen disk, uten SSH. Se [Skjold Backup hjemme og på hytta](#skjold-backup-hjemme-og-på-hytta).
4. **Hytta.** Skjold Backup på hytta henter data-mappene og bibliotekene over Tailscale, med versjoner, dedup og zstd.

**Skjoldlab** lager databasekopiene selv, uten `skjold-nattkopi`: hver natt kl. 02:20 legges en konsistent kopi av hver
database (`VACUUM INTO`, uten innloggingsøktene) i `hytte/db/` i data-mappa. `NATTKOPI=0` slår det av.

Alt går fint uten nett: Skjold Backup henter neste gang den når serveren.

## Sett det opp

| | Lokalt | Hytta |
|---|---|---|
| **Docker / Portainer** | Sett `LOKAL_BACKUP_DIR` (f.eks. `/mnt/backup`) i alle stackene | Jobber for `SKJOLD_DATA`, `DOK_DATA`, `BILDER_DATA`, `DRIVE_DATA`, `MUSIC_DIR`, `BILDER_DIR` og `DRIVE_DIR` |
| **Proxmox** | Menyen spør etter en mappe på verten (standard `/mnt/skjold-backup`) | Jobber for `/mnt/skjold-data`, `/mnt/skjold-dokumenter`, musikkmappa, `/mnt/bilder` og `/mnt/drive` |
| **Unraid** | User Script [`skjold-nattkopi.sh`](../../install/unraid/skjold-nattkopi.sh), `LOKAL` øverst | Jobber for `appdata/skjold`, `appdata/skjold-dokumenter`, `appdata/skjold-bilder`, `appdata/skjold-drive`, musikk-, bilde- og Drive-sharen |

**Skjold Backup:** sørg for at serveren er med i Tailscale. Åpne Skjold Backup på hytta → **Ny jobb** → velg serveren og
mappa → plan **daglig, etter 03:15**. Én jobb per mappe i tabellen over.

## Skjold Backup hjemme og på hytta

Samme program, to roller:

- **Hjemme** kjører Skjold Backup som Docker-container på Unraid ([malen](../../install/unraid/skjold-backup.xml)).
  `/mnt/user` er montert inn skrivebeskyttet som `/kilde`, og vises som noden **Denne serveren**. Jobbene leser rett
  fra disken og lagrer i **Arkiv**, som skal ligge på **en annen disk** enn det du tar backup av. På Unraid: lag en
  share (f.eks. `backup`) med *Included disk(s)* satt til én bestemt disk, og bruk `/mnt/user/backup/arkiv`. Paritet er
  ikke backup: sletter du noe ved et uhell, er det borte på alle diskene.
- **På hytta** kjører Skjold Backup i en LXC på Proxmox og henter de samme mappene over SSH og Tailscale. Det er kopien
  som overlever brann, innbrudd og lyn.

Med Skjold Backup hjemme kan du sette `LOKAL=""` i `skjold-nattkopi` (bare databasekopiene), eller beholde begge: speilet
gir vanlige filer du kan åpne direkte, Skjold Backup gir versjoner bakover i tid.

### Anbefalt oppsett

Stiene er slik de ser ut på Unraid. Hjemme velger du dem under **Denne serveren** (`/kilde/…`), på hytta under
hjemmeserveren (`/mnt/user/…`). Alle jobbene kjører **daglig etter 03:15**, når Skjold Nattkopi har laget databasekopiene.

| Mappe | Plan | Behold | Hopp over | Merk |
|---|---|---|---|---|
| `appdata/skjold` | daglig 04:00 | 90 d | `cache/` | Musikk, Media, Stack, Navidrome, Lyrion. Databasekopiene ligger i `hytte/` |
| `appdata/skjold-dokumenter` | daglig 04:00 | 90 d | | Skriv og Notat |
| `appdata/skjold-bilder` | daglig 04:00 | 90 d | `thumbs/`, `encoded-video/` | Databasen til Bilder |
| `appdata/skjold-drive` | daglig 04:00 | 90 d | | Databasen til Drive |
| `appdata/homelab-os` | daglig 04:00 | 90 d | de levende databasene (`/*.db`, `/*.db-wal`, `/*.db-shm`, `/*.sqlite*`), `/system-backups/`, `/update/`, `/.ops51-*/`, `/cache/`, `/img-cache/`, `/tts-cache/` | Skjoldlab og Skjold Kalender. Databasekopiene ligger i `hytte/db/`, kvitteringene i `receipts/`. **Sett opp** under Skjold-tjenester legger inn unntakene selv |
| `appdata/skjold-backup` | ukentlig | 365 d | | Innstillingene og SSH-nøkkelen til Skjold Backup hjemme (bare på hytta) |
| musikk-sharen | daglig 04:30 | 30 d | | Endres sjelden, så dedup gjør den billig |
| bilde-sharen | daglig 04:30 | 365 d | `thumbs/`, `encoded-video/` | Bildene i Skjold Bilder |
| Drive-sharen | daglig 04:30 | 90 d | | Med `.skjold/` (eldre versjoner og papirkurven) |

Ikke ta med filmene og seriene, eller selve **Arkiv**-sharen (da tar Skjold Backup backup av seg selv).

**Sjekk at det virker:** `hytte/sist-ok` i data-mappa og `sist-ok` i den lokale mappa skal ha dagens tidspunkt. Loggen:
`docker logs skjold-nattkopi`, `skjold-nattkopi-dokumenter`, `skjold-nattkopi-bilder` og `skjold-nattkopi-drive`.

**Nytt navn (fra `skjold-backup`):** hjelpetjenesten het `skjold-backup` før. Hent den nye compose-fila og kjør
`docker compose up -d --remove-orphans`, så erstattes den gamle containeren. Til da kjører den gamle videre:
`install/backup/skjold-backup.sh` er et tynt skall som henter og kjører `skjold-nattkopi.sh`. Mappa `hytte/` i
data-mappa har samme navn som før (Skjold Backup på hytta henter den).

## Reserve på hytta

Skjold Backup på hytta kan også holde en **reserve** av tjenestene hjemme: Drive, Skriv, Notat, Bilder og Stack
(databasene hvert 5. minutt, filene hvert 15. minutt), og Skjold Musikk med sin egen klynge. Går hovedserveren ned, trykker du
**Ta over nå** på siden **Reserve**, og tjenestene kjører videre på hytta med de samme Skjold-adressene. **Gi tilbake**
sender endringene hjem når hjem er oppe igjen. Hytta tar bare over når flertallet av tre stemmer (hytta når hjem,
Tailscale, Skjold-adressene) sier at hjem er borte, så to steder skriver aldri samtidig. Alt om oppsett og
feilsituasjoner: [Reserve på hytta](../reserve.md).

## Gjenopprette

Stopp tjenesten, hent tilbake filen og pakk den ut:

| | |
|---|---|
| **SQLite** (Musikk, Navidrome, Media, Skriv) | `zstd -d hytte/musikk-klang-<dato>.db.zst -o musikk/klang.db` |
| **Skjold Notat** | Tom database først: `docker exec skjold-notat sh -c 'dropdb -U marg --force marg && createdb -U marg marg'`. Så `zstd -dc hytte/notat-<dato>.sql.zst \| docker exec -i skjold-notat psql -U marg marg` og `docker restart skjold-notat` |
| **Skjold Bilder** | Uten å stoppe: `docker exec skjold-bilder skjold-db-gjenopprett bilder bilder /data/hytte/bilder-<dato>.sql.zst` (serveren står på pause mens databasen byttes) |
| **Skjoldlab** | Stopp containeren, hent data-mappa tilbake, og kopier `hytte/db/*.db` til data-mappa (over de gamle `.db`-filene; slett `-wal` og `-shm`) |
| **Alt annet** | Kopier mappa tilbake fra den lokale kopien, eller fra filutforskeren i Skjold Backup |

**Ta vare på `NOTAT_HEMMELIGHET`.** Uten den kan ikke krypterte API-nøkler og sikkerhetskopier i Notat leses.
For Skjoldlab gjelder det samme `SESSION_SECRET` (eller fila `session-secret` i data-mappa, som er med i backupen).

---

<p align="center"><sub><a href="README.md">Alle produktene</a></sub></p>
