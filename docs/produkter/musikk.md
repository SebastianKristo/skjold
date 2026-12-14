<p align="center"><img src="img/musikk.png" width="900" alt="Skjold Musikk"></p>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#appene">Appene</a> ·
<a href="#for-utviklere">For utviklere</a> ·
<a href="../../musikk/">Koden</a>
</p>

**Skjold Musikk** er musikkappen og -serveren din. Den samler Navidrome, Jellyfin og Plex i ett bibliotek, har podkaster
og årsoppsummering, og spiller hvor du vil: på telefonen, på PC-en, i ørepluggene eller i rommene med Skjold-enhetene.

> **Bruker [Navidrome](https://www.navidrome.org) i bakgrunnen.** Navidrome leser musikkmappa og holder biblioteket.
> Skjold Musikk er appen og laget over: podkaster, Recap, avspilling i rommene og flere kilder. Navidrome (GPL-3.0) er
> bygget inn i Skjold Musikk-containeren, så du trenger bare én container.

<p align="center">
<img src="../../musikk/docs/images/mac-hjem.png" width="62%" alt="Skjold Musikk på Mac">
<img src="../../musikk/docs/images/iphone-hjem.png" width="20%" alt="Skjold Musikk på iPhone">
</p>

## Dette kan den

| | |
|---|---|
| **Ett bibliotek** | Navidrome, Jellyfin og Plex samlet. Søk, album, artister, spillelister og favoritter på tvers. |
| **Podkaster** | Apple Podcasts, NRK og Podme. Abonner, last ned og fortsett der du slapp. |
| **Lydbøker og e-bøker** | Fra mapper på serveren, og valgfritt fra Audiobookshelf (bygger da på [Audiobookshelf](https://www.audiobookshelf.org)). Kapitler, hastighet, sovetimer og EPUB-leser. Plassen følger deg mellom enhetene. Se [musikk/docs/boker.md](../../musikk/docs/boker.md). |
| **Recap** | Hva du har hørt mest på, per måned og år. |
| **Spill i rommene** | Send musikk til Lyrion-spillerne: Skjold-enhetene, Squeezebox og piCorePlayer. Grupper og synk. Alle Lyrion-serverne på hjemmenettet legges til av seg selv. |
| **DLNA-spillere** | Cast til TV-er, forsterkere og høyttalere med DLNA/UPnP: køen, spoling, volum og neste sang uten pause når spilleren kan. Finnes av seg selv med Skjold-finner (se under), eller legg dem til for hånd. Se [musikk/docs/finner.md](../../musikk/docs/finner.md). |
| **Hent det som mangler** | Med Yubal kan du legge til album du ikke har, rett fra appen. |
| **Reserveservere** | Har du flere servere, bytter appen selv når én er nede. |
| **Logg inn med Skjold** | Én konto for alle Skjold-tjenestene (valgfritt). |

## Appene

| Plattform | Hvor |
|---|---|
| iPhone, iPad, Apple Watch | TestFlight (App Store kommer) |
| Android | `.apk` fra utgivelsene |
| Mac og nettleser | Web-appen på `http://<server>:4747` |
| Skjold-appen | Velg kilden «Skjold Musikk», så får du samme bibliotek og spiller i rommene |

<p align="center">
<img src="../../musikk/docs/images/ipad-album.png" width="48%" alt="Album på iPad">
<img src="../../musikk/docs/images/ipad-podkaster.png" width="48%" alt="Podkaster på iPad">
</p>

## Installer

Skjold Musikk (med Navidrome inni) er med i **Skjold-stacken** sammen med Lyrion.

<details open>
<summary><b>Proxmox</b>: én kommando, med meny</summary>

Kjør på Proxmox-verten og velg **Skjold Musikk**, **Navidrome** og **Lyrion** i menyen:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```

Menyen kobler Skjold Musikk til Lyrion, og skriver ut passordet til slutt. Navidrome kjører inni Skjold Musikk.
</details>

<details>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold && cd skjold
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.example -o .env
nano .env    # KLANG_PASSWORD og MUSIC_DIR
docker compose up -d
```

I Portainer: **Stacks → Add stack**, lim inn [`docker-compose.yml`](../../install/compose/docker-compose.yml) og sett
`KLANG_PASSWORD` og `MUSIC_DIR` under *Environment variables*.
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Bruk malene `skjold-musikk` (med Navidrome inni) og `lyrion`. Malen `navidrome` er utgått. Steg for steg i [install/unraid](../../install/unraid/README.md).

For DLNA-spillere og flere Lyrion-servere: installer også `skjold-finner`. Den kjører med vertens nettverk, gjør bare søket
og gir funnene til Skjold Musikk, som blir på nettverket `skjold`. Ingenting å fylle inn. Uten den kan du legge til
DLNA-spillere for hånd, og Musikk gjør et forsiktig søk i hjemmenettet selv.
</details>

### Første gang

1. Åpne `http://<server>:4747` og logg inn som `admin`.
2. **Innstillinger → Avspillingsenheter**: legg inn Lyrion (`http://<server>:9000`) hvis menyen ikke har gjort det.
3. Last ned appen og skriv inn serveradressen.

| Variabel | | |
|---|---|---|
| `KLANG_PASSWORD` | påkrevd | Admin-passordet (også i Navidrome inni Skjold Musikk) |
| `MUSIC_DIR` | `/mnt/musikk` | Musikkmappa |
| `KLANG_HOST_PORT` | `4747` | Porten |
| `NAVIDROME_URL` | tom | Tom = Navidrome inni containeren. En adresse = egen Navidrome et annet sted (da startes ikke den innebygde) |
| `NAVIDROME_UTE` | `true` | Navidrome svarer på port 4533 (Skjold-enhetene, Subsonic-apper). `false` = bare inne i containeren |

## For utviklere

| Mappe | Hva |
|---|---|
| [`musikk/server`](../../musikk/server) | Fastify og SQLite, TypeScript |
| [`musikk/app`](../../musikk/app) | Expo (React Native) for iOS, Android, web og Apple Watch |

```bash
cd musikk/server && npm ci && npm test
```

Mer i [musikk/README.md](../../musikk/README.md) og [musikk/docs](../../musikk/docs). Internt heter serveren fortsatt
«Klang» mange steder (`KLANG_*`, `KlangAPI`).

---

<p align="center"><sub>← <a href="lyd.md">Skjold Lyd</a> · <a href="README.md">Alle produktene</a> · <a href="media.md">Skjold Media</a> →</sub></p>
