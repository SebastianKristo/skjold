<p align="center"><img src="../../install/unraid/skjold-backup.png" width="96" alt="Skjold Backup"></p>

<h1 align="center">Skjold Backup</h1>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#lokal-kilde-og-ssh-noder">Lokal kilde og SSH</a> ·
<a href="backup.md">Hva som tas med</a> ·
<a href="../../backup/">Koden</a>
</p>

**Skjold Backup** (tidligere Hytte Backup) tar versjonerte backuper av mappene dine. Filene deles i blokker, dedupliseres og komprimeres med zstd,
og du kan bla i hvert snapshot og hente ut én fil eller en hel mappe i nettleseren, uten å pakke ut noe. Vår egen kode
(MIT). Den kjører to steder:

| | Hvor | Henter fra | Lagrer til |
|---|---|---|---|
| **Hjemme** | Docker-container på Unraid | Mappene på samme server (lokal kilde, uten SSH) | En annen disk eller share |
| **På hytta** | Debian-LXC på Proxmox | Hjemmeserveren og andre maskiner over SSH og Tailscale | Disken på hytta |

Sammen gir det to kopier i tillegg til originalen: én på en annen disk hjemme, og én et annet sted.

**Flere backupsteder:** Skjold Backup kan kjøre på så mange steder du vil (hytta, en ny backup-PC …). Hvert sted henter
selv fra hjemme, med sin egen nøkkel som bare kan lese. Oppsettet: [Backup til flere steder](../backup.md).

Ikke det samme som **Skjold Nattkopi** (`skjold-nattkopi`), hjelpetjenesten i Docker-stackene som lager databasekopiene
hver natt. Skjold Backup tar så med seg de kopiene. Se [Backup](backup.md).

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
| **Varsler** | Via Unraid, ntfy/webhook og Skjold Cloud. Også når en jobb ikke har fått en ny versjon på for lenge (friskhetsvakten), og helse-ping til Uptime Kuma eller Healthchecks |
| **Skjold Stack** | Widget med status, siste kjøring og plass spart |

## Installer

### Hjemme: Unraid (Docker)

Malen ligger i [`install/unraid/skjold-backup.xml`](../../install/unraid/skjold-backup.xml). Se
[Skjold Backup hjemme](../../install/unraid/README.md#skjold-backup-hjemme) for steg for steg.

| Felt | I containeren | Eksempel |
|---|---|---|
| Port | `PORT` | `8090` |
| Data | `/data` | `/mnt/user/appdata/skjold-backup` |
| Arkiv | `/arkiv` | `/mnt/user/backup/arkiv` (en annen disk eller share) |
| Kilde | `/kilde` (skrivebeskyttet) | `/mnt/user` |
| Tailscale (valgfri) | `/var/run/tailscale` | `/var/run/tailscale` |
| Skjold Cloud-nøkkel (valgfri) | `SKJOLD_CLOUD_KEY` | `skk_…` fra hjem.skjold-lab.com/cloud |

Imaget er `ghcr.io/sebastiankristo/skjold/backup:latest` (Intel/AMD og ARM). Det gamle imaget
`ghcr.io/sebastiankristo/skjold/hytte` oppdateres ikke lenger: bytt *Repository* til det nye, og behold mappene.

**Valg vi har tatt:**

- **Host-nettverk.** Tailscale kjører som plugin på Unraid. Med host-nettverk når Skjold Backup tailnetet gjennom verten, uten
  egen Tailscale i containeren. Imaget har bare `tailscale`-klienten. Monteres `/var/run/tailscale` inn, snakker den med
  vertens `tailscaled` og viser tailnet-oversikten og ping. Uten den virker backup over SSH likevel.
- **Root.** Containeren kjører som root, fordi Skjold Backup må kunne lese alle filene den tar backup av, uansett eier.
  Kilden er montert skrivebeskyttet, så Skjold Backup kan ikke endre originalene.
- **Ingen selvoppdatering.** I Docker oppdaterer du imaget i Unraid (**Check for Updates**). Knappen i Skjold Backup viser det.

Med Docker Compose:

```yaml
services:
  skjold-backup:
    image: ghcr.io/sebastiankristo/skjold/backup:latest
    container_name: skjold-backup
    network_mode: host
    restart: unless-stopped
    environment: { PORT: "8090", TZ: Europe/Oslo, SKJOLD_CLOUD_KEY: "" }   # nøkkelen er valgfri
    volumes:
      - /srv/skjold-backup/data:/data
      - /mnt/backup/arkiv:/arkiv
      - /srv:/kilde:ro
      - /var/run/tailscale:/var/run/tailscale   # valgfri
```

### På hytta: Proxmox (LXC)

På Proxmox-verten, med containeren som har backupdisken montert:

```bash
CTID=103 SKJOLD_CLOUD_KEY=skk_… bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/backup/install.sh)"
```

`SKJOLD_CLOUD_KEY` er valgfri: med den kobler Skjold Backup seg til Skjold Cloud av seg selv og får en egen
Skjold-adresse. LXC-en oppdaterer seg fra skjold-repoet (knappen **Oppdater nå** i Innstillinger). En LXC som ble
installert fra `glass-dash`, flyttes hit ved å kjøre kommandoen over én gang til. Se [`backup/README.md`](../../backup/README.md).

## Reserve på hytta

Siden **Reserve** gjør Skjold Backup på hytta til reserve for Skjold-tjenestene hjemme (Drive, Skriv, Notat, Bilder, Stack,
og Musikk med sin egen klynge). Den viser stemmene (hytta når hjem · Tailscale · Skjold-adressene), status per tjeneste
(sist kopiert, størrelse, hvem som leder) og knappene **Ta over nå**, **Gi tilbake** og **Test overtakelse**. Automatisk
overtakelse er av som standard. Reservecontainerne ligger i `install/compose/docker-compose.reserve.yml` og styres med
Docker i samme LXC. Se [Reserve på hytta](../reserve.md).

**Bytt sted:** kapselen oppe til høyre er en liste over alle Skjold Backup-stedene (de som svarer i tailnetet, de som er
lagt inn i `config.json` som `steder`, og de Skjold Cloud kjenner). Velg et sted for å åpne det; du logger inn der.
**Tailscale-visningen** viser bare nodene Backup bruker. «Vis alle i tailnetet» viser resten.

## Skjold Cloud og innlogging

- **Skjold-adressen:** med en Skjold Cloud-nøkkel (eller kobling med kode under **Innstillinger → Skjold Cloud**) får Skjold
  Backup adressen `https://backup.skjold-lab.com`, gjennom en Cloudflare-tunnel. `cloudflared` følger med i Docker-imaget. I
  LXC installeres den med `CLOUDFLARED=1` (eller `SKJOLD_CLOUD_KEY=…`) til installeren. Uten den virker alt som før.
- **Logg inn med Skjold:** bare eieren og dem eieren har delt serveren med i Skjold Cloud, slipper inn. Den første
  innloggingen kan gjøre oppsettet ferdig uten passord. Passord, tofaktor og passkeys virker som før.
- **Passkey** krever https: bruk Skjold-adressen. **QR-kode** kan godkjennes med Skjold-kontoen på telefonen eller i
  Skjold Musikk-appen.
- **Oppsettsveiviseren** kommer ved første start og under **Innstillinger → Oppsett**: navn og rolle, Skjold Cloud,
  Tailscale, maskiner (SSH-nøkkel, ferdig kommando og «Test tilkobling»), de første jobbene og varsler.

Mer i [`backup/README.md`](../../backup/README.md#skjold-cloud-skjold-adressen-og-innlogging).

## Lokal kilde og SSH-noder

- **Denne serveren** er en egen node i Skjold Backup når `/kilde` er montert inn. Jobber og speil leser rett fra disken, uten
  SSH. Mappevelgeren holder seg under `/kilde`. Gjenoppretting går til en mappe under `/arkiv` (standard
  `/arkiv/gjenopprettet/<jobb>/…`), fordi kilden er skrivebeskyttet. Flytt filene på plass etterpå.
- **Andre maskiner** hentes over SSH: kopier SSH-nøkkelen fra **Innstillinger → SSH-nøkkel** og legg den i
  `~/.ssh/authorized_keys` på maskinen. Maskiner på tailnetet dukker opp av seg selv. Andre legges til med
  **Annen vert** (f.eks. `192.168.1.20`).
- **Varsler i Docker:** Unraid sitt varslingsskript finnes ikke i containeren. Legg til Unraid-verten selv som vert
  med SSH-nøkkelen, og velg den under **Send varsler via Unraid på**. Ellers skrives varslene i loggen i Skjold Backup.

## Lagring

`/arkiv/.hytte-store/blocks/xx/<sha256>` er de komprimerte blokkene (navnet `.hytte-store` er beholdt, så arkiver som finnes virker), og `snaps/<jobb>/<id>.json.zst` er manifestene.
Speilene ligger i `/arkiv/speil/<navn>`. Innstillingene, SSH-nøkkelen og loggen ligger i `/data`. Ta vare på begge.

**Låst ute (tofaktor)?** Slå den av fra Unraid-terminalen:

```bash
docker exec skjold-backup node -e 'const f="/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && docker restart skjold-backup
```

---

<p align="center"><sub><a href="backup.md">Backup</a> · <a href="README.md">Alle produktene</a></sub></p>
