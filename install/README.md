# Installere Skjold

Det finnes tre deler, og du velger det du trenger:

| Del | Hva | Hvor den kjører |
|---|---|---|
| **Skjold-enhetene** (S1, Node, Touch, Core på Pi) | Spiller lyden i rommet | Raspberry Pi (SD-kort med [Skjold Flasher](../README.md#kom-i-gang-med-en-skjold-enhet)) |
| **Skjold Core på server** | Lyd ut fra serverens eget lydkort, HDMI eller USB-DAC | Proxmox-LXC |
| **Skjold Musikk** (med Navidrome inni), **Skjold Media** og Lyrion | Musikk, filmer og serier, appene og multirom | Docker (Proxmox, Portainer, Unraid, TrueNAS, vanlig Linux) |
| **Skjold Skriv og Skjold Notat** | LaTeX-rapporter og notater, med backup til hytta | Docker, egen stack |
| **Skjold Bilder** | Bilder og video med personer, steder og kart (basert på Immich) | Docker, egen stack |
| **Skjold Drive** | Filene dine: deling, versjoner, synk med Mac og Windows, WebDAV (vår egen kode) | Docker, egen stack |
| **Skjold Glimt** | KI-chat med dine egne modeller, på din egen Ollama (vår egen kode) | Docker, egen stack |
| **Skjold Torden** | Været for stedene dine, med data fra MET Norway (vår egen kode) | Docker, egen stack |

Lyrion er «limet»: alle Skjold-enhetene, Squeezebox og piCorePlayer spiller gjennom den, og Skjold Musikk og
Skjold-appen kan sende musikk til hvilken som helst av dem.

## Proxmox (anbefalt)

Kjør på Proxmox-verten (Shell som root):

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```

Menyen spør hva du vil ha:

- **Skjold Core**: lager en LXC som spiller på serverens lydkort (velg kort og utgang i menyen). AirPlay 2, Spotify
  Connect, Lyrion-spiller og web-UI på port 8765.
- **Skjold Musikk**: lager en Docker-LXC med Skjold Musikk (port 4747), og etter valg Skjold Media (7979), Navidrome inni Skjold Musikk (4533), Lyrion (9000),
  Portainer (9443) og Yubal (8000). Musikkmappa på verten monteres i containeren som `/musikk`.

Når du velger både Skjold Musikk og Lyrion, kobles de sammen automatisk. Passordet skrives ut til slutt, og står også i
`/opt/skjold/.env` i Musikk-containeren.

Uten meny (alt kan settes på forhånd):

```bash
SKJOLD_VALG="musikk navidrome lyrion" SKJOLD_MUSIC_DIR=/mnt/musikk SKJOLD_BRIDGE=vmbr0 SKJOLD_YES=1 \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```

| Variabel | Standard | |
|---|---|---|
| `SKJOLD_VALG` | `core musikk navidrome lyrion` | Hva som installeres: `core`, `musikk`, `navidrome`, `lyrion`, `media`, `stack`, `bilder`, `drive`, `glimt`, `portainer`, `yubal`, `skriv`, `notat` |
| `SKJOLD_MUSIC_DIR` | `/mnt/musikk` | Musikkmappa på verten |
| `SKJOLD_BRIDGE` | `vmbr0` | Nettverksbroen (samme nett som telefonene og høyttalerne) |
| `SKJOLD_STORAGE` | første aktive | Lagring for containerne |
| `SKJOLD_MUSIKK_CTID` | neste ledige | Container-ID for Skjold Musikk |
| `SKJOLD_OLLAMA_URL` | `http://192.168.1.20:11434` | Ollama-adressen for Skjold Glimt (flere skilles med komma) |
| `KLANG_PASSWORD` | tilfeldig | Admin-passordet i Skjold Musikk og Navidrome |
| `SKJOLD_CARD`, `SKJOLD_PCM`, `SKJOLD_NAME`, `SKJOLD_CTID` | | Skjold Core, se [`pi/proxmox/skjold-lxc.sh`](../pi/proxmox/skjold-lxc.sh) |

**Merk:** Musikk-containeren er uprivilegert. Lyrion leser musikken uten problemer. Navidrome kjører som brukeren
`node` inne i Skjold Musikk (uid 101000 på verten): musikken må være lesbar for alle (vanlig, `chmod -R a+rX`). Yubal må kunne
skrive i mappa: gi mappa på verten skrivetilgang for uid 101000 (`chown -R 101000:101000 /mnt/musikk`), eller la Yubal
skrive til en egen undermappe.

## Portainer, Unraid, TrueNAS eller vanlig Docker

Stacken er [`compose/docker-compose.yml`](compose/docker-compose.yml): Skjold Musikk (med Navidrome inni), Skjold Media (port 7979) og Lyrion, og
Yubal og Cloudflare Tunnel som valg.

**Portainer:** Stacks → Add stack → Web editor → lim inn fila. Under *Environment variables*: `KLANG_PASSWORD`
(langt og tilfeldig) og `MUSIC_DIR` (mappa med musikk). Deploy.

**Docker:**

```bash
mkdir skjold && cd skjold
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.example -o .env
nano .env        # KLANG_PASSWORD og MUSIC_DIR
docker compose up -d
```

**Unraid:** se [unraid/README.md](unraid/README.md) – Docker Compose Manager med begge stackene, eller maler for
hver tjeneste. **TrueNAS SCALE:** Apps → Discover → ⋮ → Install via YAML med
stack-fila (sett verdiene rett inn, TrueNAS leser ikke `.env`).

### Etter installasjonen

1. Åpne Skjold Musikk på `http://<server>:4747` og logg inn som `admin`. Navidrome (inni Skjold Musikk) er allerede lagt til.
2. Under **Innstillinger → Avspillingsenheter**: Lyrion-adressen er `http://<server>:9000` (Proxmox-menyen gjør dette
   for deg).
3. Legg musikken i musikkmappa. Navidrome skanner hver time (eller trykk *Scan* i Navidrome).
4. I Skjold-appen: kilden **Skjold Musikk** → logg inn med samme adresse og passord.

### Fra to containere til én

Hver tjeneste er nå én container. For Skjold Musikk betyr det at Navidrome kjører **inni** `skjold-musikk`
(med tini og en liten prosessvakt), i stedet for i en egen `navidrome`-container. Navidrome bruker den samme mappa som
før (`data/navidrome`), så brukere, spillelister, favoritter og avspillinger blir med. Ingenting slettes.

Hadde du stacken fra før (Proxmox-LXC-en eller Docker):

```bash
cd /opt/skjold                       # mappa med docker-compose.yml og .env
cp docker-compose.yml docker-compose.yml.før-en-container
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.yml
docker compose pull skjold-musikk
docker stop navidrome && docker rm navidrome   # bare containeren; data/navidrome blir liggende
docker compose up -d
docker logs skjold-musikk | grep Navidrome     # «starter Navidrome (data i /navidrome …)»
```

- Adressen `http://navidrome:4533` som Skjold Musikk har lagret (også i `.env` og i klyngen på hytta), virker videre:
  den peker nå inn i containeren. Du trenger ikke endre noe i appen.
- Så lenge den gamle `navidrome`-containeren finnes, bruker Skjold Musikk den som før og starter ikke sin egen, så
  det aldri går to Navidrome på de samme dataene.
- Navidrome svarer fortsatt på port 4533 (Skjold-enhetene og Subsonic-apper kan bruke den direkte). Trenger ingen det:
  `NAVIDROME_UTE=false` i `.env`, og fjern porten 4533 i compose-fila.
- Egen Navidrome et annet sted, eller bare Jellyfin/Plex: sett `NAVIDROME_URL` til den adressen (eller
  `NAVIDROME_INNEBYGD=false`), så startes ikke den innebygde. Kildene i appen virker som før.
- Unraid: se [unraid/README.md](unraid/README.md#fra-navidrome-til-navidrome-inni-skjold-musikk). Hytta: se
  [docs/reserve.md](../docs/reserve.md).
- Angre: `docker compose down`, legg tilbake `docker-compose.yml.før-en-container` og `docker compose up -d`.

## Skjold Skriv og Skjold Notat (dokumentstacken)

Skjold Skriv (LaTeX-rapporter med kretsskjema, tidligere Kobling) og Skjold Notat (notater, databaser og kalender,
tidligere Marg) kjører i en egen stack: [`compose/docker-compose.dokumenter.yml`](compose/docker-compose.dokumenter.yml).

- **Proxmox:** velg «Skjold Skriv» og/eller «Skjold Notat» i menyen. De får en egen container (`skjold-dokumenter`), og
  dokumentene ligger i en mappe på Proxmox-verten (standard `/mnt/skjold-dokumenter`).
- **Portainer / Docker:** lim inn stack-fila og sett `NOTAT_HEMMELIGHET` (se
  [`compose/.env.dokumenter.example`](compose/.env.dokumenter.example)). Skriv er på port 8080, Notat på 8081.
- **Skjold Notat er én container** (`skjold-notat`): databasen (Postgres med pgvector), API-et, web-appen og
  sikkerhetskopien er i samme container. Hadde du de fire gamle (`skjold-notat-db`, `-api`, `-backup` og `skjold-notat`),
  se [overgangen](../docs/produkter/notat.md#overgang-til-én-container).

**Samarbeid:** alle som redigerer samme dokument, jobber mot den samme serveren, og endringene flettes i sanntid. Det er
altså én felles kopi, ikke filer som synkes mellom maskinene. Koble serverne til Skjold Cloud, så finner alle dem der.

### Backup: lokalt og til hytta

Alt unntatt filmene og seriene tas backup av, både lokalt og med Skjold Backup over Tailscale. Tjenesten
Skjold Nattkopi (`skjold-nattkopi`) i stackene lager databasekopier hver natt i `hytte/` i data-mappa, og speiler data-mappa og
musikken til `LOKAL_BACKUP_DIR`. Oppsett, hva som tas med og gjenoppretting: **[Backup](../docs/produkter/backup.md)**.

**Ta vare på `NOTAT_HEMMELIGHET`**: uten den kan ikke lagrede API-nøkler og krypterte sikkerhetskopier i Notat leses.

## Skjold Bilder (bildestacken)

Egen stack: [`compose/docker-compose.bilder.yml`](compose/docker-compose.bilder.yml) med én container for hele tjenesten
(serveren på port 2283, databasen og maskinlæringen inni) og nattkopien. Sett `BILDER_DIR` (se
[`compose/.env.bilder.example`](compose/.env.bilder.example)); ingen databasepassord. Maskinlæringen trenger ca. 2,5 GB
minne, og kan slås av med `BILDER_ML=av`. Har du det gamle oppsettet med tre containere: se
[Gå over til én container](../docs/produkter/bilder.md#gå-over-til-én-container). I Proxmox-menyen heter den **Skjold Bilder**. Mer på
[produktsiden](../docs/produkter/bilder.md).

## Skjold Drive (filstacken)

Egen stack: [`compose/docker-compose.drive.yml`](compose/docker-compose.drive.yml) med serveren (port 8484) og backup.
Sett `DRIVE_DIR` (se [`compose/.env.drive.example`](compose/.env.drive.example)). Filene lagres som vanlige filer i
`DRIVE_DIR/<brukernavn>/`. I Proxmox-menyen heter den **Skjold Drive**. Mer på
[produktsiden](../docs/produkter/drive.md).

## Skjold Glimt (KI-chat)

Egen stack: [`compose/docker-compose.glimt.yml`](compose/docker-compose.glimt.yml) med serveren (port 8686) og backup.
Ollama er ikke med: sett `OLLAMA_URL` til Ollama-serveren, f.eks. `http://192.168.1.20:11434` (se
[`compose/.env.glimt.example`](compose/.env.glimt.example)). Flere adresser skilles med komma, og Ollama må lytte på
nettet (`OLLAMA_HOST=0.0.0.0`). **Eier Skjoldlab Ollama, gå via Skjoldlab:** `OLLAMA_URL=http://192.168.1.20:3000/api/ai/ollama`
og `OLLAMA_NOKKEL` = en tjenestenøkkel fra Skjoldlab. Da står Glimt i Skjoldlabs kø, og Skjoldlab får modellen først.
Første konto blir administrator. I Proxmox-menyen heter den **Skjold Glimt**. Mer på
[produktsiden](../docs/produkter/glimt.md).

## Skjold Torden (været)

Egen stack: [`compose/docker-compose.torden.yml`](compose/docker-compose.torden.yml) med serveren (port 8282) og backup.
Ingen nøkler trengs. Valgfritt: `FROST_CLIENT_ID` (gratis fra frost.met.no) for observasjoner fra nærmeste målestasjon
(se [`compose/.env.torden.example`](compose/.env.torden.example)). Storm i sammenligningen krever avtale med StormGeo.
Første konto blir administrator. Mer på [produktsiden](../docs/produkter/torden.md).

## Skjold Huske (påminnelser og huskelister)

Egen stack: [`compose/docker-compose.huske.yml`](compose/docker-compose.huske.yml) med serveren (port 8383) og backup.
Ingen nøkler trengs: åpne `http://192.168.1.20:8383` og trykk **Sett opp med Skjold** (eller lag en konto med passord).
Valgfritt: `HA_URL` og `HA_TOKEN` for varsler og synk med Home Assistant, og `PUBLIC_URL` (se
[`compose/.env.huske.example`](compose/.env.huske.example)). Har du oppgavene i Skjoldlab: Innstillinger →
**Flytt fra Skjoldlab**. Appene (Android, iPhone, iPad og Mac) bruker den nye adressen. Mer på
[produktsiden](../docs/produkter/huske.md).

## Backup-mål: en ny backup-PC (og hytta)

Gjør en Proxmox-PC til et backupsted: Proxmox Backup Server (PBS) for VM-ene og LXC-ene hjemme, Tailscale, og Skjold
Backup for filene og databasene. Velg **Backup-mål** i menyen, eller kjør skriptet direkte på den nye PC-en:

```bash
SKJOLD_STED=backup2 SKJOLD_PBS_ROLLE=primær SKJOLD_PBS_SYNK_TIL=hytta \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/backup-maal.sh)"
```

På hytta det samme med `SKJOLD_STED=hytta SKJOLD_PBS_ROLLE=kopi` og adressen og fingeravtrykket som `backup2` skrev ut.
Hytta **henter** da en kopi fra `backup2` hver natt. Hele veiledningen, med tidsplan, varsler og test av gjenoppretting:
**[Backup til flere steder](../docs/backup.md)**.

| Variabel | Standard | |
|---|---|---|
| `SKJOLD_STED` | `backup2` | Navnet på stedet. PBS-verten blir `pbs-<sted>` i Tailscale, Skjold Backup `<sted>` |
| `SKJOLD_PBS_ROLLE` | `primær` | `primær` tar imot fra Proxmox hjemme, `kopi` henter fra en annen PBS |
| `SKJOLD_PBS_SYNK_TIL` | `hytta` (primær) | Steder som får et lese-token for å hente herfra |
| `SKJOLD_PBS_KILDE`, `…_FINGERAVTRYKK`, `…_HEMMELIGHET` | | Kopi: hvor det hentes fra |
| `SKJOLD_PBS_SYNK_TID` | `03:00` | Kopi: når det hentes |
| `SKJOLD_PBS_DATASETT` | `<pool>/pbs-skjold` | ZFS-datasettet for datastoren |
| `SKJOLD_PBS_SNAP` | `daily=14 weekly=4` | ZFS-snapshots av datastoren (tom = ingen) |
| `SKJOLD_PBS_EPOST` | | E-post til `root@pam` for varsler fra PBS |
| `SKJOLD_PBS_MAKS_TIMER` | `36` | Varsel når nyeste VM-backup er eldre enn dette |
| `SKJOLD_PBS_VARSEL_URL`, `SKJOLD_PBS_PING_URL` | | ntfy/webhook for varselet, og helse-ping (Uptime Kuma, Healthchecks) |
| `SKJOLD_SKJOLD_BACKUP` | `1` | `0` = ikke installer Skjold Backup-LXC-en |
| `TS_AUTHKEY`, `TS_AUTHKEY_BACKUP` | | Tailscale uten nettleser (verten, og LXC-en) |

## Reserve på hytta

På Proxmox-verten på hytta, der Skjold Backup allerede kjører (CT 103):

```bash
SKJOLD_VALG=reserve bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```

- Slår på `nesting` (og `keyctl` i en uprivilegert LXC) i Skjold Backup-LXC-en, og starter den på nytt én gang.
- Installerer Docker der, legger [`docker-compose.reserve.yml`](compose/docker-compose.reserve.yml) og en `.env`
  (passord, reservenøkkelen fra Skjold Backup) i `/opt/skjold-reserve`, og henter imagene. **Ingenting startes**:
  Skjold Backup starter containerne når hytta tar over.
- Spør om `NOTAT_HEMMELIGHET` (må være den samme som hjemme) og om Skjold Musikk skal være med (klyngenøkkelen,
  Tailscale-IP-en hjemme og Navidrome-passordet). Skjold Musikk (med Navidrome inni) kjører hele tiden som reserve i klyngen.
- Så: Skjold Backup → **Reserve**: velg hjem-noden, slå på tjenestene og «Reserve på», og trykk **Test overtakelse**.

| Variabel | Standard | |
|---|---|---|
| `SKJOLD_RESERVE_CTID` | `103` | Skjold Backup-LXC-en |
| `SKJOLD_RESERVE_DIR` | `/mnt/unraid/reserve` | Kopiene (DEST_ROOT/reserve i Skjold Backup) |
| `NOTAT_HEMMELIGHET` | spørres | MARG_SECRET hjemme |
| `KLANG_CLUSTER_KEY`, `KLANG_CLUSTER_PEERS`, `SKJOLD_HJEM_TS`, `NAVIDROME_PASSWORD` | spørres | Skjold Musikk (tom nøkkel = uten Musikk) |

Alt om hvordan det virker: [docs/reserve.md](../docs/reserve.md).

## Sikkerhet (herding)

Hele bildet: **[docs/SIKKERHET.md](../docs/SIKKERHET.md)**. Kort:

- **Cloudflare:** [`cloudflare/herd.sh`](cloudflare/herd.sh) blokkerer skannere og kjente angrepsverktøy, legger en
  grense på innlogging og slår på HTTPS/HSTS/TLS 1.2+ for alle `*.skjold-lab.com`. Se [cloudflare/README.md](cloudflare/README.md).
- **Docker:** stackene og Unraid-malene har `no-new-privileges`, færre rettigheter, grenser på prosesser og minne,
  databasene på et internt nettverk uten vei ut, og ingen tjeneste med den rå Docker-socketen (Stack og Oppdaterer
  går gjennom en proxy som bare slipper gjennom det de trenger).
- **Tailscale:** [`tailscale/acl.hujson`](tailscale/acl.hujson): hytta henter fra Unraid, Unraid når ikke backupene.
- **Hytta:** `SKJOLD_VALG=brannmur` i Proxmox-menyen setter Proxmox-brannmuren foran Skjold Backup-LXC-en:

  ```bash
  SKJOLD_VALG=brannmur bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
  ```

  | Variabel | Standard | |
  |---|---|---|
  | `SKJOLD_BRANNMUR_CTID` | `103` | Skjold Backup-LXC-en |
  | `SKJOLD_BRANNMUR_LAN` | `192.168.1.0/24` | Hjemmenettet på hytta som får åpne nettsiden (8090) og reservetjenestene |
  | `SKJOLD_BRANNMUR_UT_LAN` | `tillat` | `blokker`: LXC-en når bare ruteren og internett, ikke andre maskiner på nettet |
  | `SKJOLD_BRANNMUR_DATASENTER` | spørres (`0`) | `1`: slå på brannmuren for datasenteret (trengs for at reglene virker) |

- **Sjekk:** [`sjekk-sikkerhet.sh`](sjekk-sikkerhet.sh) på Unraid viser hva som gjenstår (leser bare).

## Oppdatere

- **Proxmox / Docker:** `cd /opt/skjold && docker compose pull && docker compose up -d` (i Musikk-containeren).
- **Portainer:** Stacks → skjold → *Update the stack* med «Re-pull image».
- **`skjold-backup` heter nå `skjold-nattkopi`:** den gamle tjenesten virker videre (skriptet den henter, kjører det nye).
  Vil du ha det nye navnet: hent compose-fila på nytt fra `install/compose/` og kjør `docker compose up -d --remove-orphans`.
  **Skjold Backup** er nå navnet på backupprogrammet med versjoner (tidligere Hytte Backup).
- **Skjold Core og enhetene:** Innstillinger → Oppdatering i appen.

## Feilsøking

| Problem | Løsning |
|---|---|
| Skjold Musikk-imaget lastes ikke ned (`denied`) | Imaget er privat til prosjektet publiseres: se [musikk/docs/installasjon.md](../musikk/docs/installasjon.md#før-du-starter-tilgang-til-imaget) |
| Squeezebox / Skjold-enhet finner ikke Lyrion | Lyrion må kjøre med vertens nettverk (stacken gjør det) og på samme nett som spillerne |
| Ingen lyd fra Skjold Core | Se [docs/PROXMOX.md](../docs/PROXMOX.md) |
| Docker starter ikke i LXC-en | Containeren trenger `nesting=1,keyctl=1` (menyen setter det) |
