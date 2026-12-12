<p align="center">
  <img src="public/icon.png" width="96" alt="Skjold Stack-ikon">
</p>

<p align="center"><img src="public/icons/skjold-stack.svg" width="96" alt="Skjold Stack"></p>
<h1 align="center">Skjold Stack</h1>
<p align="center"><b>av Skjold Lab</b> · tidligere Labdeck</p>

<p align="center">
  Et selvhostet homelab-dashboard med <b>GUI-editor</b> – dra og slipp widgets, ingen YAML.<br>
  Én Docker-container for <b>Unraid</b>, <b>TrueNAS</b>, <b>Portainer</b> og <b>Proxmox</b>.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/docker-ghcr.io%2Fsebastiankristo%2Fskjold%2Fstack-e8c46a?logo=docker&logoColor=white" alt="Docker">
  <img src="https://img.shields.io/badge/port-7575-8a877f" alt="Port 7575">
  <img src="https://img.shields.io/badge/node-22-55544f?logo=node.js&logoColor=white" alt="Node 22">
</p>

<p align="center">
  <img src="docs/dashboard.png" alt="Skjold Stack-dashbordet" width="900">
</p>

> **Inspirert av [Glance](https://github.com/glanceapp/glance).** Utseendet, widgetene og `custom-api`-oppsettene
> (Plex-historikk, Media Releases, qBittorrent, Prowlarr, Cloudflared tunnels m.fl.) er hentet fra Glance og
> fellesskapets widgets. Forskjellen er at Skjold Stack konfigureres i nettleseren i stedet for i en YAML-fil.
> Takk til Glance-prosjektet og alle som har delt widgets!

---

## Innhold

- [Funksjoner](#funksjoner)
- [Installasjon](#installasjon)
  - [Unraid (Docker-fanen)](#unraid-docker-fanen)
  - [Portainer](#portainer)
  - [TrueNAS SCALE](#truenas-scale)
  - [Proxmox (LXC)](#proxmox-lxc)
  - [Docker Compose](#docker-compose)
- [Kom i gang](#kom-i-gang)
- [Secrets](#secrets)
- [Widgets](#widgets)
- [Finn tjenester automatisk](#finn-tjenester-automatisk)
- [Helsesjekk](#helsesjekk)
- [Oppdatere](#oppdatere)
- [Hvordan det fungerer](#hvordan-det-fungerer)
- [Feilsøking](#feilsøking)
- [Sikkerhet](#sikkerhet)

---

## Funksjoner

| | |
|---|---|
| 🖱️ **GUI-editor** | Dra widgets og tjenester dit du vil. Legg til, endre og slett alt fra nettleseren. |
| 🗂️ **Faner** | Lag egne faner (f.eks. *Hjem*, *Hytta*, *Skole*), gi dem nytt navn eller slett dem. |
| 🟢 **Status-sjekk** | Hver tjeneste pinges hvert minutt: `OK · 31ms`, `ERROR` eller `Timed Out`. |
| 🔐 **Secrets på serveren** | API-nøkler skrives som `${NAVN}` og fylles inn av backend – nettleseren ser dem aldri. |
| 🎨 **5 temaer** | Amber, Frost, Moss, Rose og Paper (lyst). |
| 📱 **Mobilvisning** | Én kolonne på små skjermer. |
| 🧭 **Finn tjenester** | Henter CT-er og VM-er fra Proxmox og containere fra Portainer, og lager fliser med riktig adresse og ikon. Kan legge til nye automatisk. |
| 🩺 **Helsesjekk** | Sjekker disk, sertifikater, tjenester, Docker, minne og backup, og gir forslag. Merke i toppfeltet ved advarsler. |
| 🔎 **Søk** | Trykk `S` eller `/`. Søker i tjenestene dine, åpner URL/IP direkte, støtter `!yt !gh !r !w`. |

<table>
  <tr>
    <td width="50%"><img src="docs/edit-mode.png" alt="Edit mode"><p align="center"><sub>Edit mode – dra og slipp</sub></p></td>
    <td width="50%"><img src="docs/secrets.png" alt="Secrets-siden"><p align="center"><sub>Secrets – maskert, lagres på serveren</sub></p></td>
  </tr>
</table>

---

## Installasjon

Imaget bygges automatisk av GitHub Actions og ligger på
`ghcr.io/sebastiankristo/skjold/stack:latest` (amd64 og arm64).

Skjold Stack trenger bare to ting:

| Hva | Verdi | Forklaring |
|---|---|---|
| **Port** | `7575` | Nettsiden. |
| **Mappe** | `/app/data` | Her lagres oppsettet og secrets. **Må** mappes til en mappe på disken, ellers mister du alt ved oppdatering. |

### Unraid (Docker-fanen)

#### Alternativ 1 – med template (anbefalt)

Templaten fyller inn alt automatisk, inkludert ikon og felt for alle secrets.

1. Åpne terminalen i Unraid (`>_` øverst til høyre) og kjør:
   ```bash
   wget -O /boot/config/plugins/dockerMan/templates-user/my-labdeck.xml \
     https://raw.githubusercontent.com/SebastianKristo/skjold/main/stack/unraid/labdeck.xml
   ```
2. Gå til **Docker → Add Container**.
3. Velg **labdeck** i *Template*-lista.
4. Klikk **Show more settings …** og fyll inn secrets du vil bruke. Tomme felt kan stå tomme.
5. Trykk **Apply** og åpne via **WebUI** i Docker-fanen.

#### Alternativ 2 – manuelt

Gå til **Docker → Add Container** og fyll inn:

| Felt | Verdi |
|---|---|
| **Name** | `Labdeck` |
| **Repository** | `ghcr.io/sebastiankristo/skjold/stack:latest` |
| **Network Type** | `Bridge` *(enklest)* eller `Custom: br0` *(egen IP)* |
| **Fixed IP** | Kun ved br0, f.eks. `192.168.1.50` |
| **Icon URL** *(Show more settings)* | `https://raw.githubusercontent.com/SebastianKristo/skjold/main/stack/public/icon.png` |

Klikk så **Add another Path, Port, Variable, Label or Device** og legg til:

| Type | Container | Host / verdi |
|---|---|---|
| **Path** | `/app/data` | `/mnt/user/appdata/labdeck` |
| **Port** *(kun Bridge)* | `7575` | `7575` |
| **Variable** *(valgfritt)* | f.eks. `PLEX_TOKEN` | tokenet ditt |

Trykk **Apply**.

> **Bridge eller br0?**
> - **Bridge:** containeren deler IP med Unraid. Dashbordet ligger på `http://<unraid-ip>:7575`.
> - **br0:** containeren får sin egen IP på nettverket. Dashbordet ligger på `http://<fast-ip>:7575`. Port-mapping brukes ikke her.

### Portainer

#### Fra Git-repoet (bygges på din server)

1. **Stacks → Add stack → Repository**
2. **Repository URL:** `https://github.com/SebastianKristo/skjold`
3. **Reference:** `refs/heads/main`
4. **Compose path:** `stack/docker-compose.build.yml`
5. *(Valgfritt)* **Environment variables → Load variables from .env file** for secrets.
6. **Deploy the stack.**

Tips: Skru på **GitOps updates → Polling** så henter Portainer nye versjoner selv.

#### Fra ferdig image

**Stacks → Add stack → Web editor**, lim inn innholdet fra [`docker-compose.yml`](docker-compose.yml) og trykk **Deploy**.

### TrueNAS SCALE

Gjelder **TrueNAS SCALE 24.10 (Electric Eel) og nyere**, som bruker Docker for apper.

#### 1. Lag en mappe til data
1. **Datasets** → velg poolen (f.eks. `tank`) → **Add Dataset**.
2. Navn: `apps/labdeck` (lag `apps` først hvis den ikke finnes). Preset: **Apps**.
3. **Save**. Stien blir `/mnt/tank/apps/labdeck`.

#### 2a. Installer via YAML (raskest)
1. **Apps → Discover Apps** → klikk **⋮** øverst til høyre → **Install via YAML**.
2. **Name:** `labdeck`
3. Lim inn innholdet fra [`truenas/docker-compose.yml`](truenas/docker-compose.yml) og bytt `tank` med navnet på poolen din.
4. **Save**. Åpne `http://<truenas-ip>:7575`.

#### 2b. Eller via skjemaet (Custom App)
**Apps → Discover Apps → Custom App** og fyll inn:

| Felt | Verdi |
|---|---|
| **Application Name** | `labdeck` |
| **Image → Repository** | `ghcr.io/sebastiankristo/skjold/stack` |
| **Image → Tag** | `latest` |
| **Restart Policy** | `Unless Stopped` |
| **Ports** | Container `7575` → Host `7575`, TCP |
| **Storage → Host Path** | Host path `/mnt/tank/apps/labdeck` → Mount path `/app/data` |
| **Environment Variables** *(valgfritt)* | f.eks. `PLEX_TOKEN` = tokenet ditt |
| **Portal** *(valgfritt)* | Port `7575` – gir en *Web UI*-knapp i Apps |

Trykk **Install**.

> **Port opptatt?** TrueNAS bruker selv 80/443. 7575 er normalt ledig, men bytt host-porten (f.eks. `7576:7575`) om du får feil.

**Oppdatere på TrueNAS:** **Apps** → velg `labdeck` → **Update** når den vises, eller **⋮ → Pull Image** og så **Restart**.

> Eldre TrueNAS SCALE (23.10 *Cobia* / 24.04 *Dragonfish*) bruker Kubernetes. Bruk da **Custom App**-skjemaet over – feltene er de samme. *TrueNAS CORE* har ikke Docker; kjør Skjold Stack i en VM eller på en annen maskin.

### Proxmox (LXC)

Et skript lager en liten Debian 12-container og installerer Skjold Stack direkte (Node.js og cloudflared, uten Docker).
Koden hentes fra mappa `stack/` i dette repoet.

1. Åpne **Shell** på Proxmox-noden (ikke inne i en VM/LXC).
2. Kjør:
   ```bash
   bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/stack/proxmox/labdeck-lxc.sh)"
   ```
3. Svar på spørsmålene (Enter = standard):

   | Spørsmål | Standard | Forklaring |
   |---|---|---|
   | Container-ID | neste ledige | f.eks. `150` |
   | Hostname | `labdeck` | |
   | Disk-lagring | første aktive | lagring som støtter containere, f.eks. `local-zfs` eller `local` |
   | Nettverksbro | `vmbr0` | |
   | IP | `dhcp` | eller fast, f.eks. `192.168.1.50/24` (spør da om gateway) |
   | Port | `80` | 80 gir adresse uten port. `7575` gir gammel oppførsel |
   | Skjold Cloud-nøkkel | tom | Koblingsnøkkelen (`skk_…`) fra hjem.skjold-lab.com/cloud. Vises ikke når du skriver |
   | Navnet på boligen | tom | F.eks. `Hytta`. Hver bolig har sin egen Stack på samme Skjold-konto |
   | Navnet i Skjold-adressen | `stack` | F.eks. `stack-hytta`, så den ikke kolliderer med Stack hjemme |

4. Når scriptet er ferdig, åpner du **`http://labdeck.local`** (hostname + `.local`). IP-adressen virker også.

Containeren får 1 kjerne, 512 MB RAM og 4 GB disk, og starter automatisk med Proxmox. Scriptet installerer `avahi-daemon`, som annonserer `<hostname>.local` på lokalnettet (mDNS/Bonjour), så ett bokmerke holder selv om IP-en endrer seg.

> **`.local` virker ikke?** Mac, iPhone, iPad, Windows 10/11 og Linux støtter `.local` direkte. Android og enheter på et annet VLAN/subnett gjør det ofte ikke. Bruk da IP-en, eller lag en DNS-oppføring i AdGuard Home / Pi-hole (f.eks. `labdeck.lan` → containerens IP) og gi containeren fast IP eller DHCP-reservasjon.

**Uten spørsmål** (alt via variabler):
```bash
UNATTENDED=1 CTID=150 STORAGE=local-zfs NET=192.168.1.50/24 GATEWAY=192.168.1.1 PORT=80 MDNS=1 \
  bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/stack/proxmox/labdeck-lxc.sh)"
```

| Hva | Hvor |
|---|---|
| Oppdatere | `pct exec <ID> -- update-stack` (fra Proxmox-shell). Henter siste `stack/` fra main og starter på nytt |
| Data | `/opt/labdeck-data` i containeren |
| Secrets som variabler *(valgfritt)* | `/opt/labdeck-data/labdeck.env` (`NAVN=verdi` per linje), så `systemctl restart labdeck` |
| Logg | `pct exec <ID> -- journalctl -u labdeck -f` |

**Installert fra `glass-dash`?** Det repoet oppdateres ikke lenger, så `update-labdeck` henter ingenting nytt. Kjør
skriptet én gang til med container-ID-en. Det lager ingen ny container: det bytter koden til dette repoet, legger inn
cloudflared og beholder oppsettet i `/opt/labdeck-data`:

```bash
CTID=104 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/stack/proxmox/labdeck-lxc.sh)"
```

Vil du koble til Skjold Cloud samtidig, sett `SKJOLD_CLOUD_KEY=skk_…` (og gjerne `STACK_BOLIG=Hytta`
`SKJOLD_CLOUD_REMOTE_NAME=stack-hytta`) foran kommandoen.

**Eldre installasjon på port 7575?** Kjør dette i Proxmox-shell (bytt `104` med container-ID-en) for å få `http://labdeck.local` uten å installere på nytt:
```bash
CT=104
pct exec $CT -- bash -c '
apt-get update -qq && apt-get install -y -qq avahi-daemon >/dev/null
sed -i "s/^rlimit-nproc/#rlimit-nproc/" /etc/avahi/avahi-daemon.conf
mkdir -p /etc/systemd/system/labdeck.service.d
printf "[Service]\nEnvironment=PORT=80\nAmbientCapabilities=CAP_NET_BIND_SERVICE\n" > /etc/systemd/system/labdeck.service.d/port80.conf
sed -i "/^PORT=/d" /opt/labdeck-data/labdeck.env 2>/dev/null || true
systemctl daemon-reload && systemctl restart labdeck
systemctl enable --now avahi-daemon && systemctl restart avahi-daemon
'
```

> Vil du heller kjøre Docker i Proxmox, bruk [Docker Compose](#docker-compose) i en VM eller LXC med Docker.

### Docker Compose

```yaml
services:
  labdeck:
    image: ghcr.io/sebastiankristo/skjold/stack:latest
    container_name: labdeck
    ports:
      - "7575:7575"
    volumes:
      - /mnt/user/appdata/labdeck:/app/data   # Proxmox/annet: ./data
    restart: unless-stopped
```

```bash
docker compose up -d
```

---

## Kom i gang

1. Åpne `http://<ip>:7575`.
2. Klikk **☰ → ✎ Rediger** for å gå i edit mode.
3. Bruk knappene øverst:
   - **+ ny seksjon** – ny gruppe med tjenester (f.eks. *Media*).
   - **+ venstre / midt / høyre** – åpner widget-biblioteket for den kolonnen.
   - **+ ny fane / gi fanen nytt navn / slett fane** – administrer faner.
   - **reset** – tilbakestiller *bare* fanen du står i.
4. Dra widgets og tjenester med musa. **⚙** åpner innstillinger, **✕** sletter.
5. Klikk på en tjeneste for å endre navn, URL, ikon og status.
6. Trykk **lagre** øverst.

**Tjeneste-status**

| Valg | Betydning |
|---|---|
| `auto` | Serveren sjekker URL-en hvert minutt (timeout 6 s). |
| `up` / `down` | Tving status manuelt. |
| `off` | Ingen statusprikk. |

**Ikoner** hentes automatisk fra [homarr-labs/dashboard-icons](https://github.com/homarr-labs/dashboard-icons)
basert på navnet. Du kan også lime inn en egen URL eller laste opp PNG/SVG.

---

## Secrets

Secrets er API-nøkler, tokens, passord og adresser. I widget-innstillingene skriver du
**navnet** i stedet for verdien, f.eks. `${PLEX_TOKEN}`. Serveren bytter inn den ekte verdien når den henter data.

Du kan legge dem inn på to måter:

1. **I dashbordet:** **☰ → Secrets** → fyll inn → **lagre**.
2. **Som miljøvariabler** på containeren (Unraid *Variable*, Portainer *Environment variables* eller en `.env`-fil).

Verdier i dashbordet går foran miljøvariabler.

<details>
<summary><b>Alle secret-navn</b> (klikk for å vise)</summary>

| Navn | Brukes av | Eksempel |
|---|---|---|
| `PLEX_URL` | Media Server, History | `http://192.168.1.126:32400` |
| `PLEX_TOKEN` | Media Server, History | Plex-token |
| `SONARR_URL` / `SONARR_API_URL` | Calendar, Media Releases | `http://192.168.1.126:8989` |
| `SONARR_KEY` | Calendar, Media Releases | Settings → General |
| `RADARR_URL` / `RADARR_API_URL` | Calendar | `http://192.168.1.126:7878` |
| `RADARR_KEY` | Calendar | Settings → General |
| `PROWLARR_URL` / `PROWLARR_API_URL` | Prowlarr Indexers | `http://192.168.1.126:9696` |
| `PROWLARR_KEY` | Prowlarr Indexers | Settings → General |
| `PROWLARR_COLLAPSE_AFTER` | Prowlarr Indexers | `5` |
| `QBITTORRENT_IP` | qBittorrent | `192.168.1.126:8080` |
| `SPEEDTEST_URL` | Internet Speed | `http://192.168.1.202` |
| `SPEEDTEST_TRACKER_API_TOKEN` | Internet Speed | API-token |
| `IMMICH_URL` / `IMMICH_API_KEY` | Immich stats | `http://192.168.1.126:2283` |
| `NRK_URL` / `NRK_TOKEN` | NRK-opptak | `http://192.168.1.244:8020` og `NRK_API_TOKEN` fra nedlasteren |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflared Tunnels | Account ID |
| `CLOUDFLARE_TUNNEL_ID` | Cloudflared Tunnels | Tunnel ID |
| `CLOUDFLARE_API_KEY` | Cloudflared Tunnels | Token med *Cloudflare Tunnel: Read* |
| `MINECRAFT_HOST` | Minecraft | `192.168.1.126:25565` |
| `MINECRAFT_CONSOLE_URL` | Minecraft (lenke) | `http://192.168.1.126:8222` |
| `DNS_URL` | DNS stats | `http://192.168.1.x:3000` |
| `PIHOLE_URL` / `PIHOLE_PASSWORD` | DNS stats (begge) | `http://10.68.2.243` / Pi-hole-passord eller app-passord |
| `ADGUARD_PASSWORD` | DNS stats | AdGuard-passord |
| `PORTAINER_URL` / `PORTAINER_ENDPOINT_ID` / `PORTAINER_API_KEY` | Portainer | |
| `GLANCES_URL` | Server stats | `http://192.168.1.126:61208` |
| `PROXMOX_URL` / `PROXMOX_TOKEN` | Server stats | `user@pam!id=secret` |

</details>

---

## Widgets

| Widget | Kilde | Merknad |
|---|---|---|
| **Calendar** | Sonarr + Radarr | Klikk en dag for å se hva som kommer. |
| **Internet Speed** | Speedtest Tracker | Ned/opp/ping med endring mot snitt. |
| **Weather** | Open-Meteo | Ingen nøkkel. Hold over en time for detaljer. |
| **Server stats** | Glances eller Proxmox | CPU, RAM, disk, oppetid. |
| **DNS stats** | AdGuard Home, Pi-hole (v6) eller begge samlet | Spørringer, blokkert %, 24-timers graf, topp blokkert. Velg `adguard + pihole` i ⚙ for å summere begge. |
| **Media Server** | Plex, Jellyfin, Emby, Tautulli | Hva som spilles nå. |
| **Media Server History** | Plex, Jellyfin, Emby, Tautulli | Karusell med sist sett. |
| **Media Releases** | Sonarr, Radarr, Lidarr | Kommende, nylige eller manglende. |
| **qBittorrent** | qBittorrent Web UI | Krever *Bypass authentication for clients on localhost/whitelist*. |
| **Prowlarr Indexers** | Prowlarr | Privacy-merke og status. |
| **Cloudflared Tunnels** | Cloudflare API | Hostname → tjeneste. |
| **Minecraft Java server** | Server List Ping (direkte TCP) | Online/offline, spillere, versjon, MOTD, spillerhoder. Lenke til binhex web-konsoll. |
| **Immich stats** | Immich | Bilder, videoer, lagring. |
| **NRK-opptak** | [NRK-nedlasteren](https://github.com/SebastianKristo/skjold-proxmox-media/blob/nrk-nedlaster/docs/09-nrk.md) | Det som tas opp eller komprimeres nå (bilde, prosent, fart), kø, serier du følger, opptak siste 7 dager, ledig plass, siste opptak og om VPN-en er i Norge. Finn tjenester kjenner den igjen på port 8020 og gir den NRK-opptak-logoen. |
| **Portainer** | Portainer API | Containere og status. |
| **Day progress** | Lokalt | Dag, måned eller år. |
| **Random fact / Bible verse** | Offentlige API-er | |
| **Search** | DuckDuckGo, Google, Bing, Startpage | Søkemotor velges i ☰-menyen. |

Uten secrets viser API-widgetene **demo-data**, merket *«Demo-data · sett secrets for å koble til»*.

---

## Finn tjenester automatisk

I edit mode finner du **⌕ finn nye tjenester**. Skjold Stack spør da Proxmox, Unraid og Portainer og viser alt som ennå ikke er på dashbordet, med adresse og ikon. Huk av det du vil ha, velg gruppe og trykk **Legg til valgte**.

Nederst i panelet kan du slå på **Legg til nye automatisk**. Da sjekker Skjold Stack hvert 5. minutt (mens dashbordet er åpent), og nye CT-er, VM-er og containere havner i gruppen *Nye tjenester* på første fane. Fliser som ble lagt til automatisk, forsvinner når CT-en eller containeren slettes. Fliser du har lagt til selv, røres aldri. Er en kilde nede, fjernes ingenting fra den.

**Begge veier:** Kjører Skjold Stack på Unraid, legger du inn Proxmox-token så den også finner CT-er og VM-er der. Kjører den på Proxmox, legger du inn Unraid-adresse og API-nøkkel så den finner containerne og VM-ene på Unraid.

**Oppsett** (under Secrets):

| Secret | Eksempel |
|---|---|
| `PROXMOX_URL` | `https://10.68.2.245:8006` |
| `PROXMOX_TOKEN` | `labdeck@pve!dash=xxxxxxxx-xxxx-…` |
| `UNRAID_URL` | `http://192.168.1.126` |
| `UNRAID_API_KEY` | Unraid → *Settings → Management Access → API Keys* (rolle **Viewer**) |
| `PORTAINER_URL` | `https://10.68.2.50:9443` |
| `PORTAINER_API_KEY` | `ptr_…` (Portainer → *My account* → *Access tokens*) |

Du trenger bare de kildene du har. Selvsignerte sertifikater godtas.

**Unraid:**
- **Skjold Stack på Unraid:** Templaten monterer `/var/run/docker.sock` (kun lesing), så containerne på samme server finnes uten oppsett. Fyll inn `UNRAID_URL` + `UNRAID_API_KEY` for å få med VM-ene også.
- **Skjold Stack et annet sted (f.eks. Proxmox):** Fyll inn `UNRAID_URL` + `UNRAID_API_KEY`. Krever Unraid 7.2 eller nyere (innebygd API).
- VM-er på Unraid har ingen IP i API-et. De vises i listen, men adressen må legges inn selv.

**Docker inne i en Proxmox-CT/VM:** Proxmox ser bare selve CT-en, ikke containerne i den. Kjør en skrivebeskyttet socket-proxy i CT-en:
```bash
docker run -d --name dockerproxy --restart unless-stopped -p 2375:2375 \
  -v /var/run/docker.sock:/var/run/docker.sock:ro -e CONTAINERS=1 \
  ghcr.io/tecnativa/docker-socket-proxy:latest
```
og legg CT-ens IP i `DOCKER_HOSTS` (flere med komma, valgfritt navn foran): `media=192.168.1.60, 192.168.1.61`.

**Proxmox-LXC-scriptet** lager Proxmox-tokenet selv og spør om Unraid-adresse og API-nøkkel underveis.

Lag et Proxmox-token som **bare kan lese** (i Proxmox-shell):
```bash
pveum user add labdeck@pve
pveum aclmod / -user labdeck@pve -role PVEAuditor
pveum user token add labdeck@pve dash --privsep 0
```
`PROXMOX_TOKEN` blir `labdeck@pve!dash=` etterfulgt av `value` fra siste kommando.

**Slik finner den adressen:**
- **CT-er:** IP fra Proxmox. Porten hentes fra en liste over kjente tjenester (Home Assistant → 8123, Jellyfin → 8096 osv.). Ellers prøver den vanlige web-porter (80, 443, 8080, 3000 …).
- **VM-er:** krever `qemu-guest-agent` i VM-en for å få IP-en.
- **Docker (Unraid):** publiserte porter. Containere på `br0` (egen IP) nås direkte på IP-en.
- **Docker:** publiserte porter fra Portainer. Containere bak Gluetun får porten fra Gluetun-containeren. Databaser, Redis, Gluetun, Watchtower o.l. skjules.

**Overstyre:**

| Hvor | Tag / label | Virkning |
|---|---|---|
| Proxmox (Tags på CT/VM) | `port-8080` / `https-8443` | Bruk denne porten |
| Proxmox | `nodash` | Ikke vis |
| Docker-label | `labdeck.url=https://app.lan` | Bruk denne adressen (`homepage.href` virker også) |
| Docker-label | `labdeck.name=Min app` / `labdeck.icon=https://…` | Navn og ikon |
| Docker-label | `labdeck.hide=true` | Ikke vis |
| Portainer-miljø | *Public IP* | Adressen til Docker-verten (trengs for Edge-agenter) |

---

## Skjold Cloud

Skjold Stack kobler seg til [Skjold Cloud](../docs/produkter/cloud.md) av seg selv. Du trenger ingen kode.

1. Lag en **koblingsnøkkel** (`skk_…`) i Skjold Cloud.
2. Sett den som miljøvariabelen `SKJOLD_CLOUD_KEY` på containeren (i Unraid: «Skjold Cloud-nøkkel»), eller lim den inn
   under ☰ → **Secrets** → **Skjold Cloud**.
3. Stack kobler seg til ved oppstart. Under **Skjold Cloud** ser du konto og Skjold-adresse.

| Variabel | Standard | Hva |
|---|---|---|
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkelen. Valgfri |
| `SKJOLD_CLOUD_URL` | `https://hjem.skjold-lab.com` | Adressen til Skjold Cloud |
| `SKJOLD_CLOUD_NAME` | `Skjold Stack` | Navnet i Skjold Cloud |
| `SKJOLD_CLOUD_REMOTE_NAME` | `stack` | Ønsket navn i Skjold-adressen |
| `SKJOLD_CLOUD_REMOTE` | på | Sett til `av` for ingen Skjold-adresse (tunnel). Adressen krever «Logg inn med Skjold» |
| `SKJOLD_LOCAL_URL` | | Adressen hjemme, f.eks. `http://192.168.1.20:7575`. Ellers brukes `DOCKER_HOST_IP` eller containerens IP |

- **Hemmelighetene blir på serveren.** Svaret fra Skjold Cloud (serverens nøkkel og tunnel-tokenet) og nøkkelen du limer
  inn lagres i `/app/data/cloud.json` (bare lesbar for eieren). Nettleseren får bare status, konto og adresse.
- **Skjold-adressen:** gir Skjold Cloud et tunnel-token, starter Stack `cloudflared` (ligger i imaget). Tokenet sendes
  i miljøvariabelen `TUNNEL_TOKEN`. Stopper tunnelen, startes den igjen etter 1, 2, 4 … 60 s.
- **Feil:** en ugyldig nøkkel (401) vises under Skjold Cloud, og Stack prøver ikke igjen før du bytter nøkkelen. Svarer
  Skjold Cloud ikke (429 eller 5xx), prøver Stack igjen etter 30 s, 1 min, 2 min … maks 30 min.
- **Allerede koblet:** Stack kobler ikke til på nytt ved omstart. Den melder bare fra om navn, versjon og adresser.
- **Koble fra** fjerner Stack i Skjold Cloud, stopper tunnelen og sletter hemmelighetene. Etterpå kobler ikke
  `SKJOLD_CLOUD_KEY` til igjen av seg selv. Trykk **koble til** eller lim inn en ny nøkkel.
- **Flis:** når Stack er koblet, foreslås en flis for Skjold Cloud under **finn nye tjenester**, eller med
  **+ flis for Skjold Cloud**.

> **Innlogging:** på hjemmenettet er Stack åpen som før. Alt som kommer via Skjold-adressen, krever «Logg inn med Skjold»
> (`skjold-login.js`). Bare eieren og dem eieren har delt Stack med i Skjold Cloud slipper inn. Økten varer i 30 dager.

### Statussiden, varsler og felles utlogging

`skjold-cloud-status.js` (samme fil i `backup/` og `glimt/src/`) kobler Stack til statussiden og varslingssenteret i Skjold Cloud.

- **Hjerteslaget** (hvert 5. minutt) har `helse.disk` (diskene fra helsesjekken, eller datamappen før første runde) og
  `oppdatering: {kan_oppdatere: false}`: Stack oppdateres med Docker, ikke fra Skjold Cloud.
- **Varsler:** nye kritiske funn fra helsesjekken går til varslingssenteret i Skjold Cloud, høyst én gang per døgn per funn
  og samlet når flere kommer samtidig. Ikke i reserve-modus.
- **Felles utlogging:** Stack melder `backchannel_logout_uri` og `frontchannel_logout_uri` (`/api/auth/skjold/…-logout`).
  Logger du ut i Skjold Cloud, avsluttes Skjold-økten i Stack. `logout_token` sjekkes mot nøkkelen i Skjold Cloud (ES256).
- **«Åpne» i Mine tjenester** (`initiate_login_uri`) prøver stille innlogging (`prompt=none`) først, og viser vanlig
  innlogging når du ikke er logget inn i Skjold Cloud.

### Én Stack per bolig

Har du flere boliger (leiligheten, hytta, foreldrene …), kan hver ha sin egen Skjold Stack på samme Skjold-konto.
Skjold Cloud åpner Stack-en i boligen du er i (`https://hjem.skjold-lab.com/stack`).

- **Navn og nett:** ☰ → **Secrets** → **Bolig**. Navnet kan også settes med `STACK_BOLIG`. Uten navn brukes
  `SKJOLD_RESERVE_STED` (`hjem` → «Hjemme», `hytta` → «Hytta»). De lokale nettene skrives som CIDR
  (`192.168.1.0/24`). Tomt felt: Stack bruker nettene på maskinens nettverkskort og rundt `DOCKER_HOST_IP`
  (ikke Docker-nett, Tailscale og localhost). `STACK_BOLIG_NETT` (kommaseparert) virker også.
- **Hjerteslag:** hvert 5. minutt melder Stack navn, nett og adresser til Skjold Cloud (vanlig `PUT` med servernøkkelen).
  Cloud ser boligens offentlige IP fra hjerteslaget, og svarer med boligens id (`bol_…`). Ikke i reserve-modus.
- **`GET /api/bolig/ping`** svarer `{ok, bolig, navn}` og ingenting annet. Den ligger foran innloggingen, men svarer bare
  på forespørsler fra private adresser eller boligens egne nett, og aldri via tunnelen (ellers 404). CORS bare for
  Skjold Cloud (`https://hjem.skjold-lab.com`, `SKJOLD_CLOUD_URL` og `STACK_BOLIG_OPPHAV`). `OPTIONS` svarer med
  `Access-Control-Allow-Private-Network: true`, så nettleseren lar mellomsiden spørre Stack på hjemmenettet.
- **«Bytt bolig»** øverst viser boligens navn og de andre Stack-ene på kontoen («Her nå» / «sett for 5 min siden»).
  Lenkene går til mellomsiden (`/stack?bolig=<id>`). Stack henter lista med `GET /api/stack/boliger`.
- **Videre til riktig bolig:** åpner du Stack via Skjold-adressen mens du er hjemme i en annen bolig (Cloud kjenner deg
  igjen på IP-en), sendes du til den boligens Stack. Ikke på hjemmenettet, ikke hvis du selv valgte denne boligen, og
  bare én gang per kvarter (cookien `skjold_stack_videre`). Legg til `?bli=1` for å bli.

| Variabel | Standard | Hva |
|---|---|---|
| `STACK_BOLIG` | | Boligens navn, f.eks. `Hytta`. Navnet i innstillingene går foran |
| `STACK_BOLIG_NETT` | (finnes selv) | Lokale nett, f.eks. `192.168.1.0/24, fd00::/64` |
| `STACK_BOLIG_OPPHAV` | | Flere opphav som får spørre `/api/bolig/ping` (kommaseparert) |

### Flere brukere og deling

Alle med en Skjold-konto kan logge inn på Stack og få **sine egne sider**. Ingen endringer i miljøvariablene trengs.

1. Personen åpner Stack på adressen og porten på hjemmenettet (for eksempel `http://192.168.1.20:7575`).
2. Knappen øverst til høyre → **Logg inn**. Stack melder adressen til Skjold Cloud selv første gang.
3. Personen får en egen side, **Hjem**, som bare hen ser. Via Skjold-adressen må personen være delt med i Skjold Cloud.

Deling, fra samme knapp:

- **Del «fane»…** deler fanen du står på. Velg *Kan se* eller *Kan endre* for hver person, eller skriv inn en e-post.
- **Ny delt side…** lager en ny tom fane hos deg og deler den med en gang.
- Delte faner vises hos mottakeren som «Fane · Navn». Med *Kan se* blir endringer der ikke lagret.

Detaljer:

- Uten innlogging på hjemmenettet er du **eieren** (kontoen Stack er koblet til Skjold Cloud med), som før.
  Eieren kan slå på **Krev innlogging på hjemmenettet** i samme meny. Da må alle logge inn.
- Hemmelighetene (nøkler og adresser) er eierens. Andre kan bare bruke dem i widgeter i faner eieren har delt med dem.
  Bare eieren kan endre dem, bruke **finn nye tjenester** og koble Stack til Skjold Cloud.
- Sidene til andre ligger i `<data>/brukere/`, delingene i `<data>/deling.json` (`brukere.js`).

---

## Helsesjekk

Stack sjekker jevnlig serveren den kjører på og tjenestene på flisene. Hvert funn har alvorlighet (advarsel eller kritisk),
en kort tekst, et forslag og ofte en knapp. Ved advarsler får toppfeltet et merke med antallet. Trykk på det (eller åpne
`#helse`) for Helse-siden. Bare eieren ser den.

| Sjekk | Hvor ofte | Advarsel | Kritisk |
|---|---|---|---|
| Disk (hver disk og volum Stack ser) | 15 min | over 85 % | over 95 % |
| Tjenestene på flisene (samme ping som statusen) | 15 min | treg (over 3 s) eller ett bom | nede to ganger på rad |
| Docker (når socketen er montert) | 15 min | unhealthy | starter på nytt i en løkke |
| Minne og last | 15 min | 90 % minne, last 2 per kjerne | 97 % minne, last 4 per kjerne |
| Skjold Backup (`HYTTE_URL` + `HYTTE_API_KEY`, som widgeten) | 15 min | siste backup over 26 t, jobb feilet | over 72 t |
| TLS-sertifikater (https-adressene) | daglig | under 14 dager | under 5 dager |
| Nytt Docker-image i registeret | daglig | (info) | |

- **Full disk:** Stack skanner kjente datamapper på disken (datamappen, `/mnt/user/appdata`, `/var/lib/docker/volumes`,
  `/srv`, `/opt`, `/home` og `HELSE_MAPPER`) i høyst 4 sekunder og viser de tre største. Aldri hele disken, og høyst én gang per døgn.
- **Knapper:** «Start på nytt» (Docker-containeren, via socketen), «Åpne tjenesten», «Kopier stien». Hvert funn kan
  **utsettes 1 dag** eller **ignoreres**. Blir funnet verre (advarsel → kritisk), vises det igjen.
- **Varsel:** nye kritiske funn sendes til ntfy eller en webhook (adressen settes på Helse-siden, eller `HELSE_VARSEL_URL`).
  Samme funn varsles høyst én gang per døgn. Når Stack er koblet, går de også til varslingssenteret i Skjold Cloud.
- Valgene ligger i `<data>/helse.json` (`helse.js`).

| Variabel | Hva |
|---|---|
| `HELSE=av` | Slår av helsesjekken |
| `HELSE_MIN` | Minutter mellom rundene (standard 15) |
| `HELSE_VARSEL_URL` | ntfy/webhook for kritiske funn (Helse-siden går foran) |
| `HELSE_MAPPER` | Ekstra datamapper å skanne ved full disk (kommaseparert) |
| `HELSE_DISKER` | Ekstra stier å måle (kommaseparert), f.eks. et volum montert inn i containeren |
| `HELSE_HANDLINGER=av` | Slår av «Start på nytt» |

> Docker-socketen er montert «kun lesing» i malene, men det hindrer ikke Docker-API-et i å starte containere på nytt.
> Vil du ikke at Stack skal kunne det, sett `HELSE_HANDLINGER=av`.

---

## Oppdatere

| Hvor | Slik gjør du |
|---|---|
| **Unraid** | Docker-fanen → klikk Skjold Stack-ikonet → **Force update** |
| **Proxmox LXC** | `pct exec <ID> -- update-stack` |
| **TrueNAS** | Apps → labdeck → **Update** (eller **⋮ → Pull Image** + Restart) |
| **Portainer (Git)** | Stacks → labdeck → **Pull and redeploy** |
| **Portainer (image)** | Stacks → labdeck → **Update the stack** med *Re-pull image* |
| **Compose** | `docker compose pull && docker compose up -d` |

Gjør en hard refresh i nettleseren etterpå (`Ctrl+Shift+R` / `Cmd+Shift+R`).
Oppsettet ditt i `/app/data` beholdes.

---

## Hvordan det fungerer

```
 Nettleser ──► Labdeck (Node, port 7575) ──► Plex / Sonarr / AdGuard / Cloudflare …
   │                  │
   │  ${PLEX_TOKEN}   │  bytter inn ekte verdi, henter data, cacher 10 s
   ◄──────────────────┘
```

- **Frontend:** Prototypen fra Claude Design (React), servert som statiske filer. React og Babel ligger i imaget, så siden virker uten internett.
- **Backend:** [`server.js`](server.js) – en liten Node-server uten avhengigheter. Den lagrer oppsett, holder secrets og videresender alle API-kall. Det løser CORS-problemer og holder nøklene unna nettleseren.
- **Forhåndslasting:** Serveren husker alle kall widgetene gjør og oppdaterer dem i bakgrunnen (API-er hvert 30. sekund, status-ping hvert minutt). Når du åpner siden, får du siste svar umiddelbart i stedet for å vente på hver tjeneste. Lista lagres i `/app/data/warm.json`, så cachen varmes opp igjen etter omstart. Kan justeres med `CACHE_TTL` og `PING_TTL` (millisekunder).
- **Rask oppstart:** Oppsettet bakes inn i siden, fonten (JetBrains Mono, OFL) ligger lokalt, filene komprimeres (gzip) og React/fonter caches i nettleseren. Ikoner fra CDN lastes ned én gang og lagres i `/app/data/img-cache`.
- **Lagring:**
  - `/app/data/config.json` – faner, widgets, tema.
  - `/app/data/secrets.json` – secrets.
  - `/app/data/cloud.json` – koblingen til Skjold Cloud (hemmeligheter, bare på serveren).

---

## Feilsøking

| Problem | Løsning |
|---|---|
| Widget viser **ERROR … HTTP 401** | Feil API-nøkkel. Sjekk secret-verdien (lett å forveksle `l`/`I`/`1` og `O`/`0`). |
| Widget viser **Demo-data** | Secret mangler eller er tom. Se ☰ → Secrets. |
| Alle tjenester **Timed Out** | Containeren når ikke LAN-et. Med br0: sjekk IP/subnet. Med Bridge: sjekk at Unraid når tjenestene. |
| **Fant ikke stedet** (Weather) | Skriv stedet som `By, Land`, f.eks. `Oslo, Norway`. |
| Ikoner mangler | Nettleseren må nå `cdn.jsdelivr.net`. Ellers: lim inn egen ikon-URL eller last opp fil. |
| Endringer vises ikke etter oppdatering | Hard refresh (`Ctrl+Shift+R`). |
| Ikon vises ikke i Unraid | Sett **Icon URL** under *Show more settings* (se over). |

---

## Sikkerhet

- **Ikke eksponer port 7575 direkte mot internett.** Backend kan nå alt containeren når i LAN-et ditt. Legg Authelia, Cloudflare Access eller lignende foran hvis du vil nå den utenfra.
- Secrets sendes aldri til nettleseren – den ser bare `${NAVN}`.
- Ikke legg secrets i Git. Bruk Secrets-siden eller miljøvariabler.
- Skjold-adressen (tunnelen via Skjold Cloud) gjør dashbordet tilgjengelig utenfra. Se [Skjold Cloud](#skjold-cloud).

### Tester

```bash
cd stack && node --test test/*.test.js
```

Testene bruker en falsk Skjold Cloud og en falsk `cloudflared`. De kjører i `sjekk.yml`.

---

<p align="center">
  <sub>Design laget med Claude Design · Inspirert av <a href="https://github.com/glanceapp/glance">Glance</a> · Ikoner fra <a href="https://github.com/homarr-labs/dashboard-icons">dashboard-icons</a></sub>
</p>

## Skjold Backup

<img src="public/icons/skjold-backup.svg" width="48" align="left" alt="Skjold Backup">

Skjold Stack kjenner igjen [Skjold Backup](../backup/) (tidligere Hytte Backup) automatisk (port 8090, `/api/health`) og viser den med egen logo. Legg til widgeten «Skjold Backup» for status, med URL og API-nøkkel fra Skjold Backup → Innstillinger. Widgeten virker som før: typen heter fortsatt `hytte`, og variablene `HYTTE_URL` og `HYTTE_API_KEY`.
