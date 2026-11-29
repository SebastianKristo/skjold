<p align="center"><img src="img/media.png" width="900" alt="Skjold Media"></p>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#appene">Appene</a> ·
<a href="#for-utviklere">For utviklere</a>
</p>

**Skjold Media** er din egen medieserver for filmer og serier. Den finner filmene i mappene dine, henter plakater og
beskrivelser på norsk, og spiller på TV-en, telefonen og i nettleseren, hjemme og borte.

> **Basert på Silo og [Jellyfin](https://jellyfin.org).** Oppsettet og funksjonene følger Jellyfin (navngiving av mapper,
> transkoding, hopp over intro med lyd-fingeravtrykk). Utseendet tar inspirasjon fra Silo. Koden og designet er Skjolds egne.

## Dette kan den

| | |
|---|---|
| **Bibliotek** | Skanner mapper med Plex/Jellyfin-navngiving. Metadata fra TMDB på norsk: plakat, bakgrunn, skuespillere og trailer |
| **Fiks treff** | Søk på tittel eller lim inn en TMDB- eller IMDb-lenke. Rediger metadata selv, så låses feltene |
| **Oppdag** | Fortsett å se, neste episode, nylig lagt til, «Fordi du så …», sjangre og favoritter |
| **Avspilling** | Spiller direkte når enheten kan, ellers HLS med søking hvor som helst. HDR til SDR og maskinvarekoding |
| **Hopp over intro** | Introen og rulleteksten finnes av seg selv ved å sammenligne lyden mellom episodene |
| **Undertekster** | Innebygde og eksterne, nedlasting fra OpenSubtitles, og juster tid og tekst i en egen editor |
| **Offline** | Last ned filmer og hele sesonger til mobil, nettbrett og Mac |
| **Fjerntilgang** | Cloudflare Tunnel uten åpne porter. Med Skjold Cloud settes det opp av seg selv |
| **Flere brukere** | Egne lister og innstillinger, og «Logg inn med Skjold» |

## Appene

Web, iPhone, iPad, Mac og Apple TV (SwiftUI), og Android, nettbrett og Android TV (Compose).

## Installer

Skjold Media er med i **Skjold-stacken** (port 7979).

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

Bruk [`docker-compose.yml`](../../install/compose/docker-compose.yml), samme fil som Skjold Musikk. I `.env`:

```bash
MEDIA_DIR=/mnt/media        # med undermappene movies og tv
VERT_IP=192.168.1.20        # serverens IP, til Chromecast, AirPlay og Skjold Cloud
MEDIA_HWACCEL=vaapi         # valgfritt: Intel/AMD-grafikk (husk /dev/dri i compose-fila)
```

```bash
docker compose up -d skjold-media
```
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Malen `skjold-media`. Fyll inn mappa med filmer og serier og Unraid-adressen. Steg for steg i
[install/unraid](../../install/unraid/README.md).
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Media** i menyen:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Første gang

1. Åpne `http://<server>:7979`.
2. Velg **Sett opp med Skjold** og skriv koden på [hjem.skjold-lab.com/koble](https://hjem.skjold-lab.com/koble).
   Da får du innlogging med Skjold og fjerntilgang på kjøpet. Eller lag en vanlig administratorkonto.
3. Biblioteket skannes av seg selv.

## For utviklere

Koden ligger i [skjold-media-server](https://github.com/SebastianKristo/skjold-media-server) og flyttes inn i `media/` i dette repoet. Server: Node, TypeScript, Fastify, SQLite og ffmpeg.
Web: React og Vite. Appene: SwiftUI og Kotlin/Compose.

---

<p align="center"><sub>← <a href="musikk.md">Skjold Musikk</a> · <a href="README.md">Alle produktene</a> · <a href="bilder.md">Skjold Bilder</a> →</sub></p>
