<p align="center"><img src="../../install/unraid/hytte-backup.png" width="96" alt="Hytte Backup"></p>

<h1 align="center">Hytte Backup</h1>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#lokal-kilde-og-ssh-noder">Lokal kilde og SSH</a> ·
<a href="backup.md">Hva som tas med</a> ·
<a href="../../hytte/">Koden</a>
</p>

**Hytte Backup** tar versjonerte backuper av mappene dine. Filene deles i blokker, dedupliseres og komprimeres med zstd,
og du kan bla i hvert snapshot og hente ut én fil eller en hel mappe i nettleseren, uten å pakke ut noe. Vår egen kode
(MIT). Den kjører to steder:

| | Hvor | Henter fra | Lagrer til |
|---|---|---|---|
| **Hjemme** | Docker-container på Unraid | Mappene på samme server (lokal kilde, uten SSH) | En annen disk eller share |
| **På hytta** | Debian-LXC på Proxmox | Hjemmeserveren og andre maskiner over SSH og Tailscale | Disken på hytta |

Sammen gir det to kopier i tillegg til originalen: én på en annen disk hjemme, og én et annet sted.

## Dette kan den

| | |
|---|---|
| **Versjoner** | Ett snapshot per kjøring. Behold i 7, 30, 90 eller 365 dager. Opprydding frigjør blokker ingen snapshot bruker |
| **Dedup og zstd** | 4 MiB-blokker, deduplisert på tvers av jobber. Uendrede filer gjenbrukes fra forrige snapshot |
| **Filutforsker** | Bla i arkivet, forhåndsvis tekst og bilder, last ned, eller gjenopprett til valgfri node og mappe |
| **Verifisering** | Sjekksummer på et utvalg filer etter hver kjøring |
| **Speil** | Vanlige filkopier (rsync) av en mappe, f.eks. musikken til Navidrome på hytta |
| **Tailnet** | Oversikt over nodene med ping og direkte/DERP, fra `tailscale status` |
| **Innlogging** | Passord, tofaktor (TOTP), passkeys og QR-kode fra Skjold Musikk-appen |
| **Varsler** | Via Unraid sitt varslingssystem. Uten Unraid havner de i loggen i Hytte |
| **Skjold Stack** | Widget med status, siste kjøring og plass spart |

## Installer

### Hjemme: Unraid (Docker)

Malen ligger i [`install/unraid/hytte-backup.xml`](../../install/unraid/hytte-backup.xml). Se
[Hytte Backup hjemme](../../install/unraid/README.md#hytte-backup-hjemme) for steg for steg.

| Felt | I containeren | Eksempel |
|---|---|---|
| Port | `PORT` | `8090` |
| Data | `/data` | `/mnt/user/appdata/hytte-backup` |
| Arkiv | `/arkiv` | `/mnt/user/backup/hytte` (en annen disk eller share) |
| Kilde | `/kilde` (skrivebeskyttet) | `/mnt/user` |
| Tailscale (valgfri) | `/var/run/tailscale` | `/var/run/tailscale` |

Imaget er `ghcr.io/sebastiankristo/skjold/hytte:latest` (Intel/AMD og ARM).

**Valg vi har tatt:**

- **Host-nettverk.** Tailscale kjører som plugin på Unraid. Med host-nettverk når Hytte tailnetet gjennom verten, uten
  egen Tailscale i containeren. Imaget har bare `tailscale`-klienten. Monteres `/var/run/tailscale` inn, snakker den med
  vertens `tailscaled` og viser tailnet-oversikten og ping. Uten den virker backup over SSH likevel.
- **Root.** Containeren kjører som root, fordi Hytte må kunne lese alle filene den tar backup av, uansett eier.
  Kilden er montert skrivebeskyttet, så Hytte kan ikke endre originalene.
- **Ingen selvoppdatering.** I Docker oppdaterer du imaget i Unraid (**Check for Updates**). Knappen i Hytte viser det.

Med Docker Compose:

```yaml
services:
  hytte-backup:
    image: ghcr.io/sebastiankristo/skjold/hytte:latest
    container_name: hytte-backup
    network_mode: host
    restart: unless-stopped
    environment: { PORT: "8090", TZ: Europe/Oslo }
    volumes:
      - /srv/hytte/data:/data
      - /mnt/backup/hytte:/arkiv
      - /srv:/kilde:ro
      - /var/run/tailscale:/var/run/tailscale   # valgfri
```

### På hytta: Proxmox (LXC)

På Proxmox-verten, med containeren som har backupdisken montert:

```bash
CTID=103 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/glass-dash/backup-gui/extras/backup-gui/install.sh)"
```

Under overgangen til samle-repoet oppdaterer LXC-en seg fortsatt fra `glass-dash` (knappen **Oppdater nå** i
Innstillinger). Se [`hytte/README.md`](../../hytte/README.md).

## Lokal kilde og SSH-noder

- **Denne serveren** er en egen node i Hytte når `/kilde` er montert inn. Jobber og speil leser rett fra disken, uten
  SSH. Mappevelgeren holder seg under `/kilde`. Gjenoppretting går til en mappe under `/arkiv` (standard
  `/arkiv/gjenopprettet/<jobb>/…`), fordi kilden er skrivebeskyttet. Flytt filene på plass etterpå.
- **Andre maskiner** hentes over SSH: kopier SSH-nøkkelen fra **Innstillinger → SSH-nøkkel** og legg den i
  `~/.ssh/authorized_keys` på maskinen. Maskiner på tailnetet dukker opp av seg selv. Andre legges til med
  **Annen vert** (f.eks. `192.168.1.20`).
- **Varsler i Docker:** Unraid sitt varslingsskript finnes ikke i containeren. Legg til Unraid-verten selv som vert
  med SSH-nøkkelen, og velg den under **Send varsler via Unraid på**. Ellers skrives varslene i loggen i Hytte.

## Lagring

`/arkiv/.hytte-store/blocks/xx/<sha256>` er de komprimerte blokkene, og `snaps/<jobb>/<id>.json.zst` er manifestene.
Speilene ligger i `/arkiv/speil/<navn>`. Innstillingene, SSH-nøkkelen og loggen ligger i `/data`. Ta vare på begge.

**Låst ute (tofaktor)?** Slå den av fra Unraid-terminalen:

```bash
docker exec hytte-backup node -e 'const f="/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && docker restart hytte-backup
```

---

<p align="center"><sub><a href="backup.md">Backup</a> · <a href="README.md">Alle produktene</a></sub></p>
