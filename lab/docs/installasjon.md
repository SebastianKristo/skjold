# <img src="assets/icons/docker.svg" width="32" align="top"> Installasjon

[← Til README](../README.md)

Skjoldlab OS er én Node-tjeneste med en SQLite-database i `data/`. Du kan kjøre den rett med Node, i Docker, som en ferdig Proxmox-LXC eller på Unraid.

- [Krav](#krav)
- [Lokalt (utvikling)](#lokalt-utvikling)
- [Proxmox: automatisk LXC](#proxmox-automatisk-lxc)
- [Docker Compose](#docker-compose)
- [Cloudflare Tunnel og Access](#cloudflare-tunnel-og-access)
- [Unraid](#unraid)
- [Første oppstart](#første-oppstart)
- [Oppdatering](#oppdatering)
- [Feilsøking](#feilsøking)

## Krav

| | Minimum | Anbefalt |
|---|---|---|
| CPU / RAM | 1 kjerne, 1 GB | 2 kjerner, 2 GB |
| Disk | 8 GB | 16 GB eller mer (imaget er rundt 2 GB, og oppdatering fra appen trenger 3 GB ledig) |
| Node | 22 | 22 LTS |
| AI (valgfritt) | Gemini-nøkkel | Ollama med `qwen2.5vl:7b` på en maskin med GPU |

## Lokalt (utvikling)

```bash
npm install
cp .env.example .env
npm run hash-password -- 'velg-et-godt-passord'   # skriver APP_PASSWORD_HASH=…, lim inn i .env
echo "SESSION_SECRET=$(openssl rand -hex 32)" >> .env
echo "COOKIE_SECURE=false" >> .env                 # kun uten HTTPS
MOCK_DATA=1 npm run dev                            # eksempeldata, ingen nøkler nødvendig
```

`npm run dev` starter på nytt når filer endres. Uten `MOCK_DATA=1` brukes ekte integrasjoner, og et kort uten oppsett viser hva som mangler.

## Proxmox: automatisk LXC

Kjør på **Proxmox-verten** som root, i *pve → Shell*, ikke inne i en container:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/lab/deploy/proxmox/install.sh)"
```

Skriptet gjør dette:
1. finner ledig CT-ID og lagring (`pvesm`), og laster ned en Debian 12-mal
2. lager en **uprivilegert** LXC med nesting (kreves av Docker)
3. installerer Docker og legger koden i `/opt/homelab-os`
4. spør om passord og eventuelt et Cloudflare Tunnel-token
5. skriver `.env` med ny `SESSION_SECRET` og starter tjenesten

Valgene kan overstyres med miljøvariabler foran kommandoen:

| Variabel | Standard | Betydning |
|---|---|---|
| `CTID` | neste ledige | Container-ID |
| `CT_HOSTNAME` | `homelab-os` | Navn på containeren (oppdateringsskriptet leter etter dette) |
| `STORAGE` | finnes automatisk | Lagring for rotdisken, f.eks. `local-zfs` |
| `TEMPLATE_STORAGE` | finnes automatisk | Lagring for malen |
| `DISK` / `RAM` / `CORES` | `16` / `2048` / `2` | Diskstørrelse (GB), minne (MB) og kjerner |
| `IP` / `GW` | `dhcp` / – | Fast adresse, f.eks. `IP=192.168.1.60/24 GW=192.168.1.1` |
| `BRIDGE` | `vmbr0` | Nettverksbro |
| `PORT` | `3000` | Port på LAN |
| `BRANCH` / `REPO` | `main` / dette repoet | Kilde for koden |
| `GITHUB_TOKEN` | – | Bare hvis repoet er privat |

Eksempel:
```bash
CTID=150 STORAGE=local-zfs IP=192.168.1.60/24 GW=192.168.1.1 \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/lab/deploy/proxmox/install.sh)"
```

Etterpå: `pct enter <ctid>` → `nano /opt/homelab-os/.env` → `docker compose up -d`.

## Docker Compose

```bash
# Bare lab/ fra skjold-repoet (Skjoldlab flyttet dit 11.12.2026)
mkdir -p /opt/homelab-os && curl -fsSL https://codeload.github.com/SebastianKristo/skjold/tar.gz/refs/heads/main \
  | tar -xz -C /opt/homelab-os --strip-components=2 --wildcards --no-wildcards-match-slash '*/lab' && cd /opt/homelab-os
cp .env.example .env    # fyll ut, se konfigurasjon.md
docker compose run --rm --entrypoint node os scripts/hash-password.js 'passord'   # lim inn i .env
docker compose up -d --build                     # bare appen, på 127.0.0.1:3000
docker compose --profile tunnel up -d --build    # med Cloudflare Tunnel
```

| Variabel i `.env` | Standard | Betydning |
|---|---|---|
| `BIND_ADDR` | `127.0.0.1` | Sett til `0.0.0.0` for å nå appen fra LAN |
| `HOST_PORT` | `3000` | Port på verten |
| `PUID` / `PGID` | `1000` / `1000` | Eier av `data/` (Unraid: `99` / `100`) |

Imaget inneholder `smbclient` for backup til SMB-share. Data ligger i `./data`, som monteres som `/data` i containeren.

## Cloudflare Tunnel og Access

Anbefalt oppsett er **ingen åpne porter**:

1. Cloudflare Zero Trust → **Networks → Tunnels → Create tunnel**. Kopier tokenet til `CLOUDFLARE_TUNNEL_TOKEN`.
2. Legg til en *public hostname*, for eksempel `os.dittdomene.no` → `http://os:3000`.
3. Start med `docker compose --profile tunnel up -d`.
4. Anbefalt: **Access → Applications**. Lag en app for `os.dittdomene.no` med en policy for e-posten din, og en *bypass*-policy for `/cv*` og `/assets/*` slik at CV-en er offentlig. Mobilappene trenger også en *bypass* (eller service token) for `/finans/api/*`, ellers stopper Access dem før de når innloggingen.

> [!WARNING]
> Ikke bruk portviderekobling i ruteren. Bak Docker kan trafikk utenfra se ut som en 172.x-adresse og bli regnet som lokal, og da gjelder «pålitelig enhet» feilaktig.

## Unraid

1. Kopier [`deploy/unraid/homelab-os.xml`](../deploy/unraid/homelab-os.xml) til `/boot/config/plugins/dockerMan/templates-user/`.
2. **Docker → Add Container** → velg malen `skjoldlab`.
3. Lag passord-hashen og lim den inn i `APP_PASSWORD_HASH`:
   ```bash
   docker run --rm ghcr.io/sebastiankristo/skjold/lab node scripts/hash-password.js 'passord'
   ```

Flytter du fra Proxmox, se [Flytt til Unraid](flytt-til-unraid.md).

Imaget `ghcr.io/sebastiankristo/skjold/lab` bygges av [`lab-docker.yml`](../../.github/workflows/lab-docker.yml) i skjold ved hver push til `main`, med taggene `latest` og versjonen fra CHANGELOG (f.eks. `:5.10.1`). Data havner i `/mnt/user/appdata/homelab-os`.

«Oppdater nå» i appen trenger Skjold Oppdaterer på Unraid. Se [Oppdatering](#oppdatering).

## Første oppstart

- **Innlogging:** brukernavnet er `USER_NAME` med små bokstaver (standard `sebastian`), og passordet er det du hashet. Eieren blir admin automatisk.
- **Tom FinansHub:** første gang du åpner `/finans/` med tom database, får du velge mellom å starte tomt, hente fra en SMB-share, laste opp en backupfil eller laste inn eksempeldata. Se [backup.md](backup.md).
- **Etter innlogging:** gå til **Innstillinger → Integrasjoner** for nøkler og **Innstillinger → Innlogging** for 2FA og flere brukere.

## Oppdatering

| Oppsett | Kommando |
|---|---|
| Proxmox | `bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/lab/deploy/proxmox/update.sh)"` (på verten, `CTID=<id>` foran om navnet er endret) |
| Docker (fra kildekoden) | `git pull && docker compose --profile tunnel up -d --build` |
| Unraid | Docker-fanen → **Check for updates** → **apply update** på `skjoldlab` |
| Unraid og Docker (ferdig image), «Oppdater nå» i appen | Skjold Oppdaterer, én gang (se under) |

**«Oppdater nå» med det ferdige imaget (Unraid og Docker).** Skjold Oppdaterer er en liten container med Docker-socketen.
Den henter nytt image og lager Skjoldlab-containeren på nytt med samme oppsett (miljø, mapper, porter, nett, restart),
sjekker at den svarer, og går tilbake til forrige versjon hvis ikke. Den har ingen porter, og image og container kommer bare
fra dens egne variabler, aldri fra appen. Kjør dette én gang i terminalen på Unraid (eller verten), med navnet på
Skjoldlab-containeren der det står `skjoldlab`:

```bash
docker run -d --name skjoldlab-oppdaterer --restart unless-stopped \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v "$(docker inspect -f '{{range .Mounts}}{{if eq .Destination "/data"}}{{.Source}}{{end}}{{end}}' skjoldlab)":/data \
  -e UPDATE_MODE=image -e TARGET_CONTAINER=skjoldlab \
  -e IMAGE=ghcr.io/sebastiankristo/skjold/lab:latest -e TZ=Europe/Oslo \
  ghcr.io/sebastiankristo/skjold/lab-oppdaterer:latest
```

På Unraid kan du i stedet bruke malen [`deploy/unraid/skjoldlab-oppdaterer.xml`](../deploy/unraid/skjoldlab-oppdaterer.xml).
`Data` må være samme mappe som i `skjoldlab`. Updateren sjekker det ved oppstart og stopper med en melding hvis ikke.
Tidligere versjoner hentes med versjonstaggen (`:5.10.0`) eller fra updaterens egen historikk. Selve oppdatereren oppdateres
med **Check for updates** på `skjoldlab-oppdaterer`.

Uten oppdatereren viser appen hvordan du oppdaterer i ditt oppsett (`INSTALL_MODE=unraid` i Unraid-malen).

Oppdateringsskriptet for Proxmox laster ned koden som en tarball (ingen git eller innlogging), bygger imaget på nytt og rører ikke `.env` eller `data/`. Databasen migreres automatisk ved oppstart.

### Flyttet til skjold (11.12.2026)

Skjoldlab bygges nå fra `lab/` i skjold-repoet. Imagene heter `ghcr.io/sebastiankristo/skjold/lab` og
`ghcr.io/sebastiankristo/skjold/lab-oppdaterer`, og utgivelsene har taggene `lab-vX.Y.Z`. De gamle imagene
(`ghcr.io/sebastiankristo/torskenes-verden` og `…/torskenes-verden-oppdaterer`) får ingen nye versjoner.

| Oppsett | Slik bytter du |
|---|---|
| Proxmox / Docker Compose fra kildekoden | Ingenting. Den siste oppdateringen fra torskenes-verden setter updateren til skjold (`UPDATE_REPO`). Har du satt `UPDATE_REPO` selv i `.env`, fjern linja eller sett den til `SebastianKristo/skjold`. |
| Unraid | Docker-fanen → **Edit** på `skjoldlab` → **Repository** = `ghcr.io/sebastiankristo/skjold/lab:latest` → **Apply**. Har du Skjold Oppdaterer: **Edit** → **Repository** = `ghcr.io/sebastiankristo/skjold/lab-oppdaterer:latest` og **IMAGE** = `ghcr.io/sebastiankristo/skjold/lab:latest`. Data og innstillinger beholdes. |
| Docker med ferdig image | Bytt imagenavnet i `docker run` eller compose-fila til `ghcr.io/sebastiankristo/skjold/lab:latest` (og `IMAGE` hos oppdatereren). |

Appene finner nye versjoner i skjold av seg selv. Til den første `lab-v`-utgivelsen finnes, viser de den siste fra torskenes-verden.

## Feilsøking

| Symptom | Årsak og løsning |
|---|---|
| Innlogging «virker», men du kastes ut igjen | Du bruker `http://` uten `COOKIE_SECURE=false`. |
| `storage 'local-lvm' does not exist` | Gammelt skript. Kjør det nye, som finner lagringen selv, eller sett `STORAGE=`. |
| `curl: (22) … 404` | Feil branch eller privat repo. Sjekk URL-en eller sett `GITHUB_TOKEN`. |
| Ber om brukernavn/passord for git | Gammelt oppdateringsskript. Det nye bruker ikke git. |
| Ser ingen endringer etter oppdatering | Hard reload (Ctrl+Shift+R). Service workeren i FinansHub henter alltid nytt fra nettet først. |
| Android-appen får ikke kontakt | Skriv `http://` foran lokal adresse, sjekk port, og at telefonen er på samme nett. Se [apps/README.md](../apps/README.md). |
| Glemt passord eller mistet 2FA | `docker compose exec -u 1000 os npm run reset-password -- sebastian` (bruk din PUID) setter nytt passord og slår av 2FA. |
| Helsesjekk | `curl http://localhost:3000/healthz` skal svare `ok`. |
