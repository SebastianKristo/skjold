<p align="center">
<img src="img/huske-ikon.png" width="96" alt="Skjold Huske-ikonet"><br>
<sub><code>NY</code></sub>
</p>

<h1 align="center">Skjold Huske</h1>

<p align="center">
<a href="#dette-kan-den">Funksjoner</a> ·
<a href="#kom-i-gang">Kom i gang</a> ·
<a href="#flytt-fra-skjoldlab">Flytt fra Skjoldlab</a> ·
<a href="../../huske/docs/KONTRAKT.md">API-kontrakten</a> ·
<a href="../../huske/">Koden</a>
</p>

<p align="center"><img src="img/huske.png" width="900" alt="Skjold Huske med listene, oppgavene i Hjemme og detaljene for Tannlege"></p>

**Skjold Huske** er påminnelser og huskelister for deg og familien. Skriv det du vil huske slik du ville sagt det:
«tannlege fredag kl 10». Huske forstår dato, tid og gjentakelse mens du skriver, og minner deg på det i nettleseren, i
appene og i Home Assistant.

> **Vår egen kode (MIT).** Huske er en egen tjeneste med egen container (`ghcr.io/sebastiankristo/skjold/huske`, port 8383),
> egne brukere og «Logg inn med Skjold». Den trenger ingen KI: tolkeren er norsk og kjører på serveren.
> Huske finnes også fortsatt i Skjoldlab (`/huske/`), med de samme listene som Gjøremål der.

## Dette kan den

| | |
|---|---|
| **Skriv som du snakker** | Ett felt for alt. «ring mamma hver mandag kl 18 @Ingrid» blir en oppgave hver mandag kl 18, gitt til Ingrid. Du ser hva Huske forsto før du lagrer |
| **Faste lister** | Nå, Fremover, Merket, Til meg, Alt og Gjort, i tillegg til dine egne lister |
| **Grupper** | Samle lister i grupper, for eksempel «Familien» og «Bare meg». Dra listene dit du vil |
| **Egen rekkefølge** | Dra oppgavene i den rekkefølgen du vil ha dem, også over i en annen liste |
| **Utsett og Ferdig** | Rett fra varselet: 10 min, 1 time, i kveld eller i morgen |
| **Steder** | «Når jeg kommer hjem» og «når jeg drar hjemmefra». Lagre stedene dine med radius (stedsvarslene kommer i appene) |
| **Delte lister** | Del en liste med familien. Alle ser endringene med en gang, og du ser hvem som gjør hva |
| **Hengemerket** | Merk det viktige med gullbåndet. Stolpemåleren ved listenavnet viser hvor mye som er gjort |
| **Varsler** | Nettleseren (Web Push), appene og Home Assistant. Du velger selv hvor |
| **Home Assistant** | Listene synkes med Home Assistant To-do, og påminnelser kan komme som HA-varsel med Utsett og Ferdig |
| **Google Tasks** | Koble Google-kontoen din, så synkes listene begge veier: tittel, notat, dato, ferdig, rekkefølge og underoppgaver. [Oppsett](../../huske/docs/google-tasks.md) |
| **Påminnelser** | Apple-appen synker med Påminnelser på iPhone, iPad og Mac, begge veier |
| **App på telefonen** | Legg den til på hjemskjermen (PWA). Én, to eller tre kolonner etter skjermen, lyst og mørkt |
| **Skjold-familien** | Appvelgeren og profilen øverst til høyre, som i de andre tjenestene. «Logg inn med Skjold» og Skjold-adressen huske.skjold-lab.com |
| **Flere brukere** | Familien logger inn med Skjold (del Huske med dem i Skjold Cloud), eller med passord du lager til dem |

<table>
<tr>
<td width="50%"><img src="img/huske-telefon.png" alt="Huske på telefonen: de faste listene og gruppene"></td>
<td width="50%"><img src="img/huske-tolker.png" alt="Skriv som du snakker: Huske viser hva den forsto"></td>
</tr>
</table>

## Kom i gang

**Unraid:** hent malen og legg til containeren (Docker → Add Container → `skjold-huske`):

```bash
D=/boot/config/plugins/dockerMan/templates-user; mkdir -p $D
curl -fsSL -o $D/my-skjold-huske.xml https://raw.githubusercontent.com/SebastianKristo/skjold/main/install/unraid/skjold-huske.xml
```

Eller rett i terminalen (samme herding som malen):

```bash
docker network create skjold 2>/dev/null; docker pull ghcr.io/sebastiankristo/skjold/huske:latest
docker run -d --name skjold-huske --network skjold -p 8383:8383 \
  -v /mnt/user/appdata/skjold-huske:/data -e PUID=99 -e PGID=100 -e TZ=Europe/Oslo \
  --restart unless-stopped --security-opt no-new-privileges=true --cap-drop ALL \
  --cap-add CHOWN --cap-add DAC_OVERRIDE --cap-add FOWNER --cap-add SETGID --cap-add SETUID \
  --pids-limit 256 --memory 512m ghcr.io/sebastiankristo/skjold/huske:latest
```

**Docker og Portainer:** [`docker-compose.huske.yml`](../../install/compose/docker-compose.huske.yml) (Huske og
nattkopien), med valgene i [`.env.huske.example`](../../install/compose/.env.huske.example).

Åpne `http://192.168.1.20:8383` og trykk **Sett opp med Skjold**. Godkjenn koden på hjem.skjold-lab.com/koble, så er du
administrator med Skjold-kontoen din, og Huske får adressen `https://huske.skjold-lab.com`. Ingen nøkkel å lime inn.
Uten Skjold: **Lag konto med passord**. `SKJOLD_CLOUD_KEY` er valgfri (da kobler Huske seg til av seg selv).

Trykk på profilbildet → **Innstillinger for Huske** for å slå på varsler i nettleseren, velge Home Assistant-tjeneste,
lagre stedene dine, legge til brukere og koble til Home Assistant.

Snarveier på tastaturet: `/` søk, `n` ny oppgave, `↑` `↓` velg, `x` ferdig, `m` merk, `Esc` lukk.

## Flytt fra Skjoldlab

Innstillinger for Huske → **Flytt fra Skjoldlab**: skriv adressen til Skjoldlab og et app-token (eller brukernavn og
passord), og trykk **Hent fra Skjoldlab**. Huske henter listene, oppgavene (også ferdige, ikke arkiverte), rekkefølgen,
gruppene, stedene og valgene for påminnelser. Lister med samme navn slås sammen, og en ny henting lager ikke dubletter.
Skjoldlab endres ikke: Gjøremål og `/huske/` der virker som før. Delte lister må deles på nytt i Huske.

Du kan også **Last ned eksport** og **Les inn fil** (formatet `skjold-huske`), for eksempel for å flytte mellom to
Huske-servere.

## Appene

Android-appen og Apple-appene (iPhone, iPad og Mac) bruker den samme kontrakten:
[huske/docs/KONTRAKT.md](../../huske/docs/KONTRAKT.md). Skriv adressen til Huske-serveren
(`https://huske.skjold-lab.com` eller `http://192.168.1.20:8383`), og logg inn med Skjold eller passord.
Appene virker også mot Skjoldlab, som før.
