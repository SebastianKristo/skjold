# Skjold Klang på Proxmox (media-containeren, CT 104)

Klang-serveren kjører i Docker i CT 104 og kobler seg til tjenestene du allerede har:

| Tjeneste | Hvor | Adresse |
|---|---|---|
| Navidrome | CT 112 (musikk) | `http://10.69.1.170:4533` |
| Jellyfin | CT 104 (media) | `http://<CT104-IP>:8096` |
| Plex | CT 104 (media) | `http://<CT104-IP>:32400` |
| yubal | CT 106 (arr, bak VPN) | `http://10.69.1.244:8010` |
| Cloudflare-tunnel | CT 112 | ny Public Hostname → `http://<CT104-IP>:4747` |

## 1. Finn adressene (på Proxmox-verten)

```bash
pct exec 104 -- hostname -I
pct exec 112 -- docker ps --format '{{.Names}}  {{.Ports}}' | grep -i navidrome
```

## 2. Hent koden (inne i CT 104)

```bash
pct enter 104
apt-get update && apt-get install -y git
git clone https://SebastianKristo@github.com/SebastianKristo/skjold-klang /opt/skjold-klang
cd /opt/skjold-klang
```

Repoet er privat. Git ber om passord: lim inn et GitHub-token (github.com → Settings → Developer settings →
Personal access tokens → Fine-grained, kun lesetilgang til `skjold-klang`).

## 3. Innstillinger

```bash
cat > .env <<'EOF'
KLANG_PASSWORD=bytt-meg
KLANG_PUBLIC_URL=https://klang.kristo.no
YUBAL_URL=http://10.69.1.244:8010
NAVIDROME_URL=http://10.69.1.170:4533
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

Første bygg tar 5–10 minutter (serveren og web-appen bygges). Gir bygget «killed» eller går tomt for minne,
gi CT 104 mer RAM midlertidig på verten: `pct set 104 -memory 6144`.

Sjekk at det virker: åpne `http://<CT104-IP>:4747` i nettleseren og logg inn med passordet.

## 5. Tilgang utenfor hjemmet (Cloudflare)

Tunnelen i CT 112 kan brukes. Cloudflare Zero Trust → **Networks → Tunnels** → tunnelen din → **Public Hostname → Add**:

- Subdomain: `klang`, domene: `kristo.no`
- Service: `HTTP`, URL: `<CT104-IP>:4747`

Ikke legg Cloudflare Access foran. Appen har egen innlogging og kan ikke logge inn gjennom Access.

## 6. Oppdatere

**Fra appen (anbefalt):** kjør dette én gang i CT 104. Det lager en deploy-nøkkel (så `git pull` ikke spør om passord)
og en systemd-tjeneste som oppdaterer når du trykker «Oppdater nå» under Innstillinger → Server:

```bash
cd /opt/skjold-klang && git pull && bash scripts/install-updater.sh
```

Tjenesten ser også etter nytt hver 6. time. Loggen ligger i `data/updater/update.log`.

**For hånd:**

```bash
cd /opt/skjold-klang && git pull && docker compose -f docker-compose.proxmox.yml up -d --build
```
