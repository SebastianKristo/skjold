<p align="center">
<img src="../../glimt/merke/skjold-glimt-ikon.svg" width="96" alt="Skjold Glimt-ikonet"><br>
<sub><code>NY</code></sub>
</p>

<h1 align="center">Skjold Glimt</h1>

<p align="center"><img src="../../glimt/skjermbilder/2-samtale-med-kode.png" width="900" alt="Skjold Glimt med en samtale om Python-kode"></p>

**Skjold Glimt** er KI-chat med dine egne modeller. Den kobler seg til Ollama hjemme hos deg, så samtalene, filene og
modellene blir hos deg. Ingen konto hos noen andre, ingen abonnement.

> **Vår egen kode (MIT).** Glimt bygger ikke på et annet prosjekt. Modellene kjøres av [Ollama](https://ollama.com),
> som du installerer selv.

## Dette kan den

| | |
|---|---|
| **Samtaler** | Sidestolpe med samtalene etter dato (i dag, i går, forrige 7 og 30 dager, eldre). Ny, gi nytt navn, fest, søk og slett. Modellen gir samtalen en tittel selv |
| **Svar mens de skrives** | Teksten kommer fortløpende. Stopp, lag på nytt, rediger og send på nytt, kopier |
| **Pent svar** | Markdown med fargelagt kode (med «Kopier»), tabeller og matte (KaTeX) |
| **Modellvelger** | Alle modellene på Ollama, med størrelse, parametre og om de kan se bilder eller tenke |
| **Tenking** | Modeller som tenker (f.eks. qwen3 og deepseek-r1) viser tenkingen i en egen del du kan åpne og lukke |
| **Vedlegg** | Bilder (til modeller med syn), tekstfiler og kode, og PDF (teksten leses ut) |
| **Instrukser og personligheter** | «Om deg» og «Slik vil du ha svar» for hele kontoen, egne personligheter, og egne instrukser, temperatur og kontekstlengde per samtale |
| **Tydelige feil** | «Får ikke kontakt med Ollama på …» med «Prøv igjen», og status for hver Ollama-server |
| **Flere brukere** | Hver bruker har sine egne samtaler. Admin setter Ollama-adressene og standardmodellen |
| **Logg inn med Skjold** | Én konto for alle Skjold-tjenestene, og appvelgeren øverst til høyre |
| **App på telefonen** | Legg den til på hjemskjermen (PWA). Mørk, med Sora og IBM Plex Mono |
| **Tjeneste-API** | `POST /api/v1/chat` og OpenAI-kompatibelt `/v1/chat/completions`, så Skjold Notat og de andre tjenestene kan bruke modellene dine |

<table>
<tr>
<td width="50%"><img src="../../glimt/skjermbilder/1-tom-side.png" alt="Ny samtale"></td>
<td width="50%"><img src="../../glimt/skjermbilder/3-modellvelger.png" alt="Modellvelgeren"></td>
</tr>
<tr>
<td><img src="../../glimt/skjermbilder/5-innstillinger-ollama.png" alt="Innstillinger for Ollama"></td>
<td><img src="../../glimt/skjermbilder/6-ingen-kontakt-med-ollama.png" alt="Feilmelding når Ollama ikke svarer"></td>
</tr>
</table>

## Før du starter: Ollama

Glimt trenger en Ollama-server på nettet ditt, gjerne på en maskin med grafikkort.

1. Installer Ollama (ollama.com) og hent en modell: `ollama pull llama3.2` (liten og rask) eller `ollama pull qwen3:8b`
   (tenker). Med syn: `ollama pull gemma3`.
2. La Ollama lytte på nettet, ikke bare på maskinen selv: sett `OLLAMA_HOST=0.0.0.0`.
3. Adressen blir da `http://<maskinen>:11434`, f.eks. `http://192.168.1.20:11434`.

Har du flere maskiner med Ollama, skriv alle adressene med komma mellom. Svarer ikke den første, prøves neste.

### Anbefalt: via Skjoldlab

Eier Skjoldlab Ollama-en i huset, skal Glimt gå via Skjoldlab, ikke rett til Ollama. Skjoldlab har én kø for alle AI-kall:
én modell om gangen, og Skjoldlabs egne kall (brief, kvitteringer, Glimt i Skjoldlab) går alltid foran. Snakker Glimt rett med
Ollama, kan den laste inn en annen modell midt i Skjoldlabs jobber.

1. I Skjoldlab: **Innstillinger → Glimt og AI → AI → Tjenester → Skjold-tjenester** → **+ Ny tjenestenøkkel** («Skjold Glimt»).
   Kopier nøkkelen (`skl_…`). Den vises bare én gang.
2. I Glimt: `OLLAMA_URL=http://192.168.1.20:3000/api/ai/ollama` og `OLLAMA_NOKKEL=skl_…` (eller Innstillinger → Ollama).
3. **Innstillinger → Ollama** i Glimt viser «Via Skjoldlab». Bruker Skjoldlab modellen akkurat nå, viser chatten
   «Venter på tur hos Skjoldlab …» til det er Glimts tur.

Skjoldlab må være nåbar fra Glimt (hjemmenettet, `BIND_ADDR=0.0.0.0` i Skjoldlab). Ollama selv trenger da ikke lytte på nettet.

## Installer

| Container | Hva | Port |
|---|---|---|
| `skjold-glimt` | Serveren og web-appen | 8686 |
| `skjold-nattkopi-glimt` | Kopi av databasen hver natt. Se [Backup](backup.md) | – |

<details open>
<summary><b>Docker</b> og <b>Portainer</b></summary>

```bash
mkdir skjold-glimt && cd skjold-glimt
curl -fsSLO https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/docker-compose.glimt.yml
curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/compose/.env.glimt.example -o .env
nano .env    # OLLAMA_URL og OLLAMA_NOKKEL
docker compose -f docker-compose.glimt.yml up -d
```

| Variabel | | |
|---|---|---|
| `OLLAMA_URL` | påkrevd | Ollama-adressen: via Skjoldlab `http://192.168.1.20:3000/api/ai/ollama` (anbefalt), eller rett til Ollama `http://192.168.1.20:11434`. Flere skilles med komma |
| `OLLAMA_NOKKEL` | | Tjenestenøkkelen fra Skjoldlab (`skl_…`). Tom rett mot Ollama |
| `OLLAMA_MODELL` | | Standardmodellen, f.eks. `llama3.2`. Tom: den første Ollama har |
| `GLIMT_TITTELMODELL` | | En liten, rask modell for titlene |
| `OLLAMA_KEEP_ALIVE` | | Hvor lenge modellen holdes i minnet, f.eks. `30m` |
| `GLIMT_DATA` | `./data` | Databasen (`glimt.db`) |
| `SKJOLD_CLOUD_KEY` | | Koblingsnøkkel fra Skjold Cloud, så kobler serveren seg til selv |
| `LOKAL_BACKUP_DIR` | `./lokal-backup` | Lokal backup |

Kjører Ollama på samme maskin som Docker, bruk `http://host.docker.internal:11434`. Containeren gir data-mappa riktig
eier selv og kjører som `PUID:PGID` (standard 1000:1000, på Unraid 99:100).
</details>

<details>
<summary><b>Unraid</b>: container i Docker-fanen</summary>

Malen `skjold-glimt`: fyll inn **Ollama-adresse**, **Nøkkel til Ollama** (via Skjoldlab) og eventuelt **Skjold Cloud-nøkkel**. Steg for steg i
[install/unraid](../../install/unraid/README.md).
</details>

<details>
<summary><b>Proxmox</b></summary>

Velg **Skjold Glimt** i menyen. Den havner i samme Docker-container som Skjold Musikk, og menyen spør etter
Ollama-adressen:

```bash
bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/proxmox.sh)"
```
</details>

### Første gang

1. Åpne `http://<server>:8686` og lag den første kontoen. Den blir administrator. Eller koble serveren til
   [Skjold Cloud](cloud.md) og bruk «Logg inn med Skjold».
2. **Innstillinger → Ollama** viser om Glimt når Ollama, og om den går via Skjoldlab eller rett til Ollama. Her kan du også
   endre adressene og nøkkelen og velge standardmodellen.
3. Legg til brukere under **Innstillinger → Brukere**, eller la dem logge inn med Skjold.
4. Skal Skjold Notat eller en annen tjeneste bruke modellene: **Innstillinger → Tjenestenøkler → Ny nøkkel**.

## Backup

Skjold Nattkopi tar en kopi av `glimt.db` hver natt (i `hytte/` i data-mappa). Legg data-mappa inn som en jobb i
Skjold Backup. Modellene ligger hos Ollama og er ikke med; de kan hentes på nytt med `ollama pull`.

## For utviklere

| Mappe | Hva |
|---|---|
| [`glimt/src`](../../glimt/src) | Serveren: Node 22 uten avhengigheter (`node:http`, `node:sqlite`) |
| [`glimt/public`](../../glimt/public) | Web-appen: moduler uten byggesteg, egen Markdown og kodefarger, KaTeX for matte |
| [`glimt/test`](../../glimt/test) | Testene mot en falsk Ollama, og skriptet for skjermbildene |
| [`glimt/merke`](../../glimt/merke/) | Logoen og generatoren |

API-et og arkitekturen: [glimt/docs/KONTRAKT.md](../../glimt/docs/KONTRAKT.md).

---

<p align="center"><sub>← <a href="drive.md">Skjold Drive</a> · <a href="README.md">Alle produktene</a> · <a href="skriv.md">Skjold Skriv</a> →</sub></p>
