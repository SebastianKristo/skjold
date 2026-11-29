# Installere Skjold

Det finnes tre deler, og du velger det du trenger:

| Del | Hva | Hvor den kjører |
|---|---|---|
| **Skjold-enhetene** (S1, Node, Touch, Core på Pi) | Spiller lyden i rommet | Raspberry Pi (SD-kort med [Skjold Flasher](../README.md#kom-i-gang-med-en-skjold-enhet)) |
| **Skjold Core på server** | Lyd ut fra serverens eget lydkort, HDMI eller USB-DAC | Proxmox-LXC |
| **Skjold Musikk** med Navidrome og Lyrion | Musikkbiblioteket, appene og multirom | Docker (Proxmox, Portainer, Unraid, TrueNAS, vanlig Linux) |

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
- **Skjold Musikk**: lager en Docker-LXC med Skjold Musikk (port 4747), og etter valg Navidrome (4533), Lyrion (9000),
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
| `SKJOLD_VALG` | `core musikk navidrome lyrion` | Hva som installeres: `core`, `musikk`, `navidrome`, `lyrion`, `portainer`, `yubal` |
| `SKJOLD_MUSIC_DIR` | `/mnt/musikk` | Musikkmappa på verten |
| `SKJOLD_BRIDGE` | `vmbr0` | Nettverksbroen (samme nett som telefonene og høyttalerne) |
| `SKJOLD_STORAGE` | første aktive | Lagring for containerne |
| `SKJOLD_MUSIKK_CTID` | neste ledige | Container-ID for Skjold Musikk |
| `KLANG_PASSWORD` | tilfeldig | Admin-passordet i Skjold Musikk og Navidrome |
| `SKJOLD_CARD`, `SKJOLD_PCM`, `SKJOLD_NAME`, `SKJOLD_CTID` | | Skjold Core, se [`pi/proxmox/skjold-lxc.sh`](../pi/proxmox/skjold-lxc.sh) |

**Merk:** Musikk-containeren er uprivilegert. Navidrome og Lyrion leser musikken uten problemer. Yubal må kunne
skrive i mappa: gi mappa på verten skrivetilgang for uid 101000 (`chown -R 101000:101000 /mnt/musikk`), eller la Yubal
skrive til en egen undermappe.

## Portainer, Unraid, TrueNAS eller vanlig Docker

Stacken er [`compose/docker-compose.yml`](compose/docker-compose.yml): Skjold Musikk, Navidrome og Lyrion, og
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

**Unraid:** bruk malen i [`musikk/deploy/unraid/`](../musikk/deploy/unraid/) for Skjold Musikk, og de vanlige
Community Apps-malene for Navidrome og Lyrion. **TrueNAS SCALE:** Apps → Discover → ⋮ → Install via YAML med
stack-fila (sett verdiene rett inn, TrueNAS leser ikke `.env`).

### Etter installasjonen

1. Åpne Skjold Musikk på `http://<server>:4747` og logg inn som `admin`. Navidrome i stacken er allerede lagt til.
2. Under **Innstillinger → Avspillingsenheter**: Lyrion-adressen er `http://<server>:9000` (Proxmox-menyen gjør dette
   for deg).
3. Legg musikken i musikkmappa. Navidrome skanner hver time (eller trykk *Scan* i Navidrome).
4. I Skjold-appen: kilden **Skjold Musikk** → logg inn med samme adresse og passord.

## Oppdatere

- **Proxmox / Docker:** `cd /opt/skjold && docker compose pull && docker compose up -d` (i Musikk-containeren).
- **Portainer:** Stacks → skjold → *Update the stack* med «Re-pull image».
- **Skjold Core og enhetene:** Innstillinger → Oppdatering i appen.

## Feilsøking

| Problem | Løsning |
|---|---|
| Skjold Musikk-imaget lastes ikke ned (`denied`) | Imaget er privat til prosjektet publiseres: se [musikk/docs/installasjon.md](../musikk/docs/installasjon.md#før-du-starter-tilgang-til-imaget) |
| Squeezebox / Skjold-enhet finner ikke Lyrion | Lyrion må kjøre med vertens nettverk (stacken gjør det) og på samme nett som spillerne |
| Ingen lyd fra Skjold Core | Se [docs/PROXMOX.md](../docs/PROXMOX.md) |
| Docker starter ikke i LXC-en | Containeren trenger `nesting=1,keyctl=1` (menyen setter det) |
