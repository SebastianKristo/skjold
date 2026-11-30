<p align="center"><img src="img/stack.png" width="900" alt="Skjold Stack"></p>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#for-utviklere">For utviklere</a> ·
<a href="../../stack/">Koden</a>
</p>

**Skjold Stack** er dashbordet for homelabben. Alle tjenestene og serverne dine ligger samlet på én side, med live
status og widgets. Du setter det opp i nettleseren i stedet for i konfigurasjonsfiler. Skjold Stack het tidligere Labdeck.

> **Bygger på [Glance](https://github.com/glanceapp/glance).** Utseendet, widgetene og `custom-api`-oppsettene (Plex,
> Media Releases, qBittorrent, Prowlarr, Cloudflare-tunneler med flere) er hentet fra Glance og fellesskapets widgets.
> Forskjellen er at Skjold Stack redigeres i nettleseren, uten YAML.

<p align="center"><img src="../../stack/docs/dashboard.png" width="820" alt="Dashbordet"></p>

## Dette kan den

| | |
|---|---|
| **Redigeres i nettleseren** | Dra og slipp tjenester og widgets, lag faner og bytt tema. Ingen YAML |
| **Finner tjenestene selv** | Spør Proxmox, Unraid og Docker/Portainer, og foreslår nye fliser med riktig adresse og ikon |
| **Live status** | Hver tjeneste pinges hvert minutt, med responstid |
| **Widgets** | Serverstatistikk, DNS-blokkering, Cloudflare-tunneler, Plex, Immich, Skjold Backup, kalender, vær og mer |
| **Nøklene blir på serveren** | API-nøkler skrives som `${NAVN}` og fylles inn av serveren. Nettleseren ser dem aldri |
| **Skjold Cloud** | Kobler seg til av seg selv med `SKJOLD_CLOUD_KEY`, og får en Skjold-adresse via tunnel |
| **Søk** | Trykk `S` eller `/`: søk i tjenestene, åpne en adresse, eller `!yt`, `!gh`, `!w` |
| **Mobil** | Én kolonne på små skjermer |

<table>
<tr>
<td width="50%"><img src="../../stack/docs/edit-mode.png" alt="Redigering"><p align="center"><sub>Dra og slipp</sub></p></td>
<td width="50%"><img src="../../stack/docs/secrets.png" alt="Secrets"><p align="center"><sub>Nøklene, maskert og lagret på serveren</sub></p></td>
</tr>
</table>

## Installer

Skjold Stack er med i **Skjold-stacken** (port 7575), og kan også kjøres alene.

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

Den er med i [`docker-compose.yml`](../../install/compose/docker-compose.yml). Bare Skjold Stack:

```bash
docker run -d --name skjold-stack --restart unless-stopped -p 7575:7575 \
  -v ./data/stack:/app/data -v /var/run/docker.sock:/var/run/docker.sock:ro \
  ghcr.io/sebastiankristo/skjold/stack:latest
```

Docker-socketen (bare lesing) lar den finne containerne selv. Ta den bort om du ikke vil det.
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Malen `skjold-stack`. Steg for steg i [install/unraid](../../install/unraid/README.md).
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Stack** i menyen:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Første gang

Åpne `http://<server>:7575` og trykk **Rediger**. Under **Finn tjenester** kan du koble til Proxmox, Unraid og
Portainer, så kommer tjenestene inn av seg selv.

### Skjold Cloud

Lag en koblingsnøkkel (`skk_…`) i [Skjold Cloud](cloud.md) og sett den som `SKJOLD_CLOUD_KEY` på containeren, eller lim
den inn under ☰ → **Secrets** → **Skjold Cloud**. Da kobler Stack seg til av seg selv og får en Skjold-adresse.
Hemmelighetene ligger bare på serveren (`/app/data/cloud.json`). Der ser du også konto og adresse, kan bytte nøkkel og
koble fra. Når Stack er koblet, foreslår den en flis for Skjold Cloud.

> På hjemmenettet er Stack åpen som før. Skjold-adressen (`stack.skjold-lab.com`) krever **Logg inn med Skjold**, og bare
> du og dem du deler Stack med i Skjold Cloud slipper inn. Vil du ikke ha den på nett, sett `SKJOLD_CLOUD_REMOTE=av`.
> Flere valg i [stack/README.md](../../stack/README.md#skjold-cloud).

## For utviklere

| Mappe | Hva |
|---|---|
| [`stack/server.js`](../../stack/server.js) | Serveren: Node 22 uten avhengigheter |
| [`stack/cloud.js`](../../stack/cloud.js) | Automatisk kobling til Skjold Cloud og tunnelen (cloudflared) |
| [`stack/public`](../../stack/public) | Grensesnittet: én HTML-side |
| [`stack/test`](../../stack/test) | Tester: `cd stack && node --test test/*.test.js` |

Mer i [stack/README.md](../../stack/README.md). Imaget bygges herfra: `ghcr.io/sebastiankristo/skjold/stack`.

---

<p align="center"><sub>← <a href="notat.md">Skjold Notat</a> · <a href="README.md">Alle produktene</a> · <a href="cloud.md">Skjold Cloud</a> →</sub></p>
