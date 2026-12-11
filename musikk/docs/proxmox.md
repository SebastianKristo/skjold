# Skjold Musikk på Proxmox (i en LXC-container med Docker)

Skjold Musikk-serveren kjører i Docker i en container (her CT 104) og kobler seg til tjenestene du allerede har.
Adressene under er eksempler:

| Tjeneste | Hvor | Adresse |
|---|---|---|
| Navidrome | CT 112 (musikk) | `http://192.168.1.20:4533` |
| Jellyfin | CT 104 (media) | `http://<CT104-IP>:8096` |
| Plex | CT 104 (media) | `http://<CT104-IP>:32400` |
| yubal | CT 106 (arr, bak VPN) | `http://192.168.1.21:8010` |
| Cloudflare-tunnel | CT 112 | ny Public Hostname → `http://<CT104-IP>:4747` |

Koden ligger i repoet [skjold](https://github.com/SebastianKristo/skjold), i mappa `musikk/`. Repoet er offentlig, så
det trengs ingen GitHub-token.

> **Enklest:** bruk det ferdige Docker-imaget `ghcr.io/sebastiankristo/skjold/musikk:latest` (se
> [installasjon.md](installasjon.md#vanlig-docker)). Da trenger du ikke git eller bygging i containeren, og du oppdaterer
> med Skjold Oppdaterer eller `docker compose pull`. Resten av denne siden er for deg som bygger fra kildekoden.

## 1. Finn adressene (på Proxmox-verten)

```bash
pct exec 104 -- hostname -I
pct exec 112 -- docker ps --format '{{.Names}}  {{.Ports}}' | grep -i navidrome
```

## 2. Hent koden (inne i CT 104)

```bash
pct enter 104
apt-get update && apt-get install -y git
git clone --filter=blob:none --sparse https://github.com/SebastianKristo/skjold /opt/skjold
cd /opt/skjold && git sparse-checkout set musikk
cd /opt/skjold/musikk
```

Bare mappa `musikk/` hentes. Resten av repoet blir ikke lastet ned.

## 3. Innstillinger

```bash
cat > .env <<'EOF'
KLANG_PASSWORD=bytt-meg
KLANG_PUBLIC_URL=https://musikk.eksempel.no
YUBAL_URL=http://192.168.1.21:8010
NAVIDROME_URL=http://192.168.1.20:4533
NAVIDROME_USER=
NAVIDROME_PASSWORD=
JELLYFIN_URL=http://CT104-IP:8096
JELLYFIN_USER=
JELLYFIN_PASSWORD=
PLEX_URL=http://CT104-IP:32400
PLEX_TOKEN=
EOF
sed -i "s/CT104-IP/$(hostname -I | awk '{print $1}')/" .env
sed -i "s/^KLANG_PASSWORD=.*/KLANG_PASSWORD=$(openssl rand -base64 24 | tr -d '/+=')/" .env
nano .env    # fyll inn brukernavn og passord til Navidrome og Jellyfin, og Plex-token
grep KLANG_PASSWORD .env    # dette er passordet du logger inn med i appen
```

Kildene kan også legges til eller endres senere i appen under **Kilder**. Miljøvariablene brukes bare første gang.

**Plex-token:** åpne Plex Web, velg et album → ⋯ → **Get Info → View XML**. Tokenet står bakerst i adressen
etter `X-Plex-Token=`.

## 4. Start

```bash
docker compose -f docker-compose.proxmox.yml up -d --build
docker logs -f skjold-klang      # Ctrl+C for å gå ut
```

Containeren heter fortsatt `skjold-klang`, så eldre oppsett og skript virker som før.

Første bygg tar 5–10 minutter (serveren og web-appen bygges). Gir bygget «killed» eller går tomt for minne,
gi CT 104 mer RAM midlertidig på verten: `pct set 104 -memory 6144`.

Sjekk at det virker: åpne `http://<CT104-IP>:4747` i nettleseren og logg inn med passordet.

## 5. Tilgang utenfor hjemmet (Cloudflare)

Tunnelen i CT 112 kan brukes. Cloudflare Zero Trust → **Networks → Tunnels** → tunnelen din → **Public Hostname → Add**:

- Subdomain: `musikk`, domene: `eksempel.no`
- Service: `HTTP`, URL: `<CT104-IP>:4747`

Ikke legg Cloudflare Access foran. Appen har egen innlogging og kan ikke logge inn gjennom Access.

## 6. Oppdatere

**Fra appen (anbefalt):** kjør dette én gang i CT 104. Det lager en systemd-tjeneste som oppdaterer når du trykker
«Oppdater nå» under Innstillinger → Server:

```bash
cd /opt/skjold/musikk && git pull && bash scripts/install-updater.sh
```

Tjenesten ser også etter nytt hver 6. time. Bare endringer i `musikk/` teller. Loggen ligger i `data/updater/update.log`.

**For hånd:**

```bash
cd /opt/skjold/musikk && git pull && docker compose -f docker-compose.proxmox.yml up -d --build
```

## Flytte en eldre installasjon

Før 11.12.2026 lå Skjold Musikk i det private repoet `skjold-klang`, og koden ble klonet til `/opt/skjold-klang`. Det
repoet får ikke flere oppdateringer. Flytt slik (inne i containeren). Dataene og `.env` blir med:

```bash
git clone --filter=blob:none --sparse https://github.com/SebastianKristo/skjold /opt/skjold
cd /opt/skjold && git sparse-checkout set musikk
cd /opt/skjold-klang && docker compose -f docker-compose.proxmox.yml down    # reserve: docker-compose.reserve.yml
mv /opt/skjold-klang/.env /opt/skjold-klang/data /opt/skjold/musikk/
# Reserve-server: flytt også navidrome/ (og yubal-config/ hvis du har den).
cd /opt/skjold/musikk && docker compose -f docker-compose.proxmox.yml up -d --build
```

Kjør så oppsettet for oppdateringer på nytt fra den nye mappa, så systemd peker dit:

```bash
bash scripts/install-updater.sh                                              # oppdatering fra appen
bash deploy/auto-oppdatering.sh installer docker-compose.proxmox.yml 0       # hvis du bruker reserve-servere (reserve: … reserve.yml 2)
```

Når alt virker, kan `/opt/skjold-klang` slettes. Deploy-nøkkelen for `skjold-klang` (i `~/.ssh/skjold_klang_deploy`)
trengs ikke lenger.
