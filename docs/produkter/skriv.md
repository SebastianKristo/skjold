<p align="center"><img src="img/skriv.png" width="900" alt="Skjold Skriv"></p>

<p align="center">
<a href="#installer">Installer</a> ·
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#backup">Backup</a> ·
<a href="#for-utviklere">For utviklere</a> ·
<a href="../../skriv/">Koden</a>
</p>

**Skjold Skriv** lar deg skrive LaTeX-rapporter uten å kunne LaTeX. Du skriver i en visuell editor med ekte PDF ved siden
av, og tegner kretsskjema som blir CircuiTikZ. Den er laget for tekniske rapporter i elektrofag, men passer for alle som
skriver LaTeX. Skjold Skriv het tidligere Kobling.

<p align="center">
<img src="../../skjold/nettside/assets/img/sw/skjold-skriv-editor.jpg" width="70%" alt="Editoren">
<img src="../../skjold/nettside/assets/img/sw/skjold-skriv-mobil.jpg" width="21%" alt="På mobil">
</p>

## Dette kan den

| | |
|---|---|
| **Visuell editor og ekte PDF** | Skriv i blokker (seksjoner, lister, figurer og ligninger) og se PDF-en fra latexmk ved siden av. Koden kan også redigeres direkte |
| **Kretsskjema** | Tegn kretsen med komponentene, og få ferdig CircuiTikZ-kode |
| **Enheter og feilsjekk** | Enhetsvelger for `\qty{}{}`, og feilsjekk mens du skriver, med forklaring på norsk |
| **Del med Skjold-adressen** | Koble Skriv til [Skjold Cloud](cloud.md) med kode, så får delingslenkene adressen `https://skriv-<navn>.skjold-lab.com`, uten åpne porter og uten DuckDNS |
| **Sammen i sanntid** | Flere skriver samtidig, med kommentarer og versjonshistorikk |
| **Overalt** | Nettleser, Mac, Windows og Linux (Tauri), og mobil (Capacitor) |

## Installer

Skjold Skriv er i **dokumentstacken** sammen med Skjold Notat (port 8080).

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold-dokumenter && cd skjold-dokumenter
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.dokumenter.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.dokumenter.example -o .env
nano .env    # NOTAT_DB_PASSORD og NOTAT_HEMMELIGHET (påkrevd for stacken)
docker compose -f docker-compose.dokumenter.yml up -d
```

Vil du bare ha Skjold Skriv: `docker compose -f docker-compose.dokumenter.yml up -d skriv`.
</details>

<details>
<summary><b>Unraid</b>: containere i Docker-fanen</summary>

Malen `skjold-skriv`. Steg for steg i [install/unraid](../../install/unraid/README.md).
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Skriv** i menyen. Den lager en egen dokument-LXC med data i `/mnt/skjold-dokumenter` på verten:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Første gang

Åpne `http://<server>:8080`. Administratoren lages første gang du åpner den.

**Del utenfor hjemmet:** Administrasjon → **Skjold Cloud** → **Koble til** → skriv koden på hjem.skjold-lab.com/koble og
slå på fjerntilgang. Delingslenker og invitasjoner bruker da `https://skriv-<navn>.skjold-lab.com`. DuckDNS trengs ikke.

## Backup

Hver natt lager stacken en konsistent kopi av databasen i `data/hytte/`, og speiler alt til en lokal backupmappe.
[Skjold Backup](https://skjold-lab.com/software/) henter data-mappa til hytta over Tailscale. Se [Backup](backup.md).

## For utviklere

| Mappe | Hva |
|---|---|
| [`skriv/apps/web`](../../skriv/apps/web) | Klienten (React) |
| [`skriv/apps/server`](../../skriv/apps/server) | Node 22, Fastify og SQLite, med TeX Live og latexmk |
| [`skriv/apps/desktop`](../../skriv/apps/desktop), [`skriv/apps/mobile`](../../skriv/apps/mobile) | Tauri og Capacitor |
| [`skriv/packages/core`](../../skriv/packages/core) | Delt logikk |

Mer i [skriv/README.md](../../skriv/README.md). Internt heter den fortsatt Kobling noen steder (`KOBLING_*`, imaget
`kobling-server`).

---

<p align="center"><sub>← <a href="bilder.md">Skjold Bilder</a> · <a href="README.md">Alle produktene</a> · <a href="notat.md">Skjold Notat</a> →</sub></p>
