# Skjold Backup 3

> **Nytt navn:** het Hytte Backup før. Produktet heter nå **Skjold Backup**; «hytta» er fortsatt stedet backupen
> kjører på. Internt heter mye fortsatt `hytte` (lagringen `.hytte-store`, `HYTTE_*`-variablene, `KLANG_HYTTE_KEY`, `app: 'hytte'`
> i `/api/health`), så installasjonene som finnes virker som før.
>
> **Opphav:** flyttet hit fra grenen `backup-gui` i `glass-dash` (mappa `extras/backup-gui`, Hytte 3.5.0).
> LXC-en på hytta og Docker-imaget hentes nå begge herfra (skjold-repoet, mappa `backup/`). En LXC som ble installert
> fra `glass-dash`, flyttes hit ved å kjøre installasjonen under én gang til.

Selvhostet backup over Tailscale. Skjold Backup henter filer fra nodene dine over SSH, lagrer dem som
zstd-komprimerte og deduplisert 4 MiB-blokker, og lar deg bla i og gjenopprette fra hvert snapshot
uten å pakke ut arkivet.

- **Oversikt & Noder:** tailnet-topologi fra `tailscale status` med ping og direkte/DERP, jobber med plan, nivå, original/lagret/spart og status
- **Backupsteder & Synk:** dette backupstedet, kapasitet og koordineringslogg (live via SSE)
- **Komprimert Filutforsker:** arkiver per jobb, snapshots, filtre, forhåndsvisning, nedlasting og gjenoppretting til valgfri node
- Endrede filer hentes som én tar-strøm over SSH. Uendrede filer gjenbrukes fra forrige snapshot
- Oppbevaring 7/30/90/365 dager, opprydding frigjør blokker ingen snapshot bruker
- Verifisering med sjekksummer, varsler via Unraid, ntfy og Skjold Cloud
- **Friskhetsvakten:** varsel når en jobb ikke har fått en ny versjon på for lenge, og helse-ping til en ekstern overvåker
- **Flere backupsteder:** installer på hver Proxmox-PC som skal ta backup. Hvert sted henter selv. Se [docs/backup.md](../docs/backup.md)
- Ingen avhengigheter: Node 22.15+ (zstd i zlib), ssh, tar, rsync, tailscale (valgfritt)
- **Sikker mot løsepengevirus:** hytta henter og har bare lesetilgang hjemme, versjonene kan ikke endres eller slettes
  før låsen, snapshots på Proxmox-verten, vakten stopper jobber som ser krypterte ut. Se [SIKKERHET.md](SIKKERHET.md)
- **Lokal kilde** («Denne serveren»): i Docker kan jobber og speil lese en montert mappe direkte, uten SSH
- **Speil:** vanlige filkopier (rsync over SSH) av en mappe til dette stedet, f.eks. musikkbiblioteket, så filene kan brukes direkte (Navidrome). Hvert 5. min til daglig, med eller uten speiling av slettinger, og «Send tilbake» for filer som er nye her (bare med full tilgang hjemme; med lesetilgang henter hjem selv)
- **Skjold Musikk:** viser hvem som leder reserve-serverne, og sender musikk lastet ned her tilbake hjem når hjemmeserveren tar over igjen (se `docs/reserve-servere.md` i skjold-klang)
- **Skjold-tjenester:** med Skjold Cloud finner Backup de andre tjenestene på samme konto selv, og foreslår backup av dem (se under)

## Innlogging og sikkerhet

- **Tofaktor (TOTP):** Innstillinger → Sikkerhet → Sett opp. Skann QR-koden i en autentiseringsapp.
- **Passkeys:** krever https. Enklest over Skjold-adressen (se under). Ellers: kjør `tailscale serve --bg 8090` og åpne
  https-adressen den viser (f.eks. `https://skjold-backup.<tailnet>.ts.net`). Legg til under Innstillinger → Sikkerhet.
- **QR-kode fra Skjold Musikk-appen:** når Skjold Backup har funnet Skjold Musikk (via Skjold Cloud, eller for hånd under Innstillinger → Skjold-tjenester → Avansert), kan du
  skanne koden på innloggingssiden med telefonen og godkjenne i appen. Bare admin i Skjold Musikk slipper inn.
- **Låst ute i Docker?** `docker exec skjold-backup node -e 'const f="/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && docker restart skjold-backup`
- **Låst ute?** Slå av tofaktor fra Proxmox-verten:
  `pct exec 103 -- node -e 'const f="/opt/backup-gui/data/config.json",c=require(f);delete c.auth.totp;require("fs").writeFileSync(f,JSON.stringify(c,null,2))' && pct exec 103 -- systemctl restart backup-gui`

## Skjold Cloud, Skjold-adressen og innlogging

Skjold Backup kan kobles til **Skjold Cloud**, med samme konto som de andre Skjold-tjenestene. Da får den:

- **Skjold-adressen** `https://backup.skjold-lab.com` (en Cloudflare-tunnel med `cloudflared`, uten åpne porter hjemme).
- **«Logg inn med Skjold»** (OpenID Connect med PKCE S256) på innloggingssiden og ved førstegangsoppsettet. Bare eieren og dem
  eieren har delt serveren med i Skjold Cloud, slipper inn (medlemslisten hentes fra Skjold Cloud). Andre får «Ingen tilgang».

**Koble til**, på én av to måter:

1. **Med nøkkel (automatisk):** lag en koblingsnøkkel på hjem.skjold-lab.com/cloud → «Koble servere automatisk» og sett den som
   `SKJOLD_CLOUD_KEY` (feltet «Skjold Cloud-nøkkel» i Unraid-malen), eller lim den inn under **Innstillinger → Skjold Cloud**.
   Backup kobler seg til selv. En ugyldig nøkkel (401) prøves ikke igjen før nøkkelen er byttet. Er Skjold Cloud nede, prøver
   Backup igjen med økende ventetid (30 s til 30 min).
2. **Med kode:** **Innstillinger → Skjold Cloud → Koble med kode**, og godkjenn koden i Skjold Cloud.

Kortet i Innstillinger viser status, kontoen (med Skjold-ringen), Skjold-adressen, tunnelen og **Koble fra**. Hemmelighetene
(nøkkelen, serverens nøkkel og tunnel-tokenet) ligger bare i `<data>/cloud.json` (modus 600) og sendes aldri til nettleseren.
`instance_id` lagres der også, så samme installasjon blir samme server i Skjold Cloud.

| Miljøvariabel | | |
|---|---|---|
| `SKJOLD_CLOUD_KEY` | tom | Koblingsnøkkelen (`skk_…`) |
| `SKJOLD_CLOUD_REMOTE` | på | `av` slår av Skjold-adressen |
| `SKJOLD_CLOUD_REMOTE_NAME` | `backup` | Navnet i Skjold-adressen |
| `SKJOLD_LOCAL_URL` | `http://<IP>:8090` | Adressen på hjemmenettet som meldes til Skjold Cloud |
| `CLOUDFLARED_BIN` | `cloudflared` i PATH | Uten cloudflared kjører Backup som før, uten Skjold-adresse |

**Innlogging:**

- **Førstegangsoppsett:** med Skjold Cloud koblet kan den første «Logg inn med Skjold» gjøre oppsettet ferdig uten passord
  («Bruk passord i stedet» finnes). Passordet kan settes senere under Innstillinger. Over Skjold-adressen kan ingen velge
  passord: der gjøres oppsettet med Skjold. Uten passord og passkey kan Skjold Cloud ikke kobles fra (da kommer du ikke inn igjen).
- **Redirect-adresser:** Skjold-adressen, adressen på hjemmenettet og adressene nettleserne faktisk bruker (høyst 10). En ny
  adresse meldes til Skjold Cloud (PUT) før innloggingen starter.
- **Passkey** krever https. Over Skjold-adressen virker det alltid. På `http://<IP>:8090` forklarer innloggingssiden det.
- **QR-kode:** godkjennes med Skjold-kontoen (QR-koden åpner Skjold-adressen på telefonen, du logger inn med Skjold og
  bekrefter) eller i Skjold Musikk-appen som før.
- **Skjold-ringen** rundt profilbildet vises bare når økten er startet med «Logg inn med Skjold».

### Statussiden, varsler og «Oppdater» i Skjold Cloud

`skjold-cloud-status.js` (samme fil i `stack/` og `glimt/src/`):

- **Hjerteslag** hvert 3. minutt (`SKJOLD_CLOUD_HJERTESLAG_MS`), så statussiden ser at Backup er nede etter 10 minutter.
  Med `helse.disk` (arkivet og datamappen) og `helse.backup_sist` (siste vellykkede jobb).
- **Varsler** til varslingssenteret: backup feilet (advarsel), vakten stoppet en jobb (kritisk), gjenopprettingstesten
  feilet (kritisk) og disken er over 90 % (advarsel, kritisk over 97 %). Samme varsel sendes høyst hver 6. time, flere
  samtidig samles i ett, og høyst 6 i timen (kritiske alltid). Følger «Varsle ved feil» i innstillingene.
- **Oppdater og Rull tilbake** fra statussiden virker i LXC-en (samme oppdatering som knappen i GUI-et, `oppdater.js` og
  `--tilbake`). Versjonen er `3.7.0+2` når det finnes to nye commits. Kommandoen kjøres én gang (id-ene i
  `<data>/cloud-kommandoer.json`), og «ok» eller «feil» meldes etter omstarten. I Docker oppdateres imaget, så der vises
  ingen knapp, og en kommando får svaret «feil».
- **Felles utlogging** (back-channel og front-channel) avslutter øktene som er startet med «Logg inn med Skjold», og
  «Åpne» i Mine tjenester prøver stille innlogging (`prompt=none`) først.
- Passord, tofaktor, passkeys, QR via Skjold Musikk, widgeten i Skjold Stack og nøkkelen til Skjold Musikk (`x-hytte-key`)
  virker som før. «Logg inn med Skjold» hopper over tofaktor; Skjold-kontoen har sin egen sikkerhet.

## Skjold-tjenestene finnes av seg selv

Når Backup er koblet til Skjold Cloud, trengs ingen adresser eller nøkler til de andre tjenestene:

- **Funnet:** Backup spør Skjold Cloud om serverne på samme konto (`naboer`) og viser dem under
  **Innstillinger → Skjold-tjenester** (Musikk, Drive, Bilder, Notat, Skriv, Media, Stack, Glimt og Skjoldlab) med status (svarer på
  `/api/health` over Tailscale, hjemmenettet eller Skjold-adressen) og maskinen de kjører på.
- **Forslag, alle merket:** Nattkopi-mappa per tjeneste (`appdata/…/hytte/`, databasekopiene fra hver natt; én jobb når
  flere deler mappe), musikkspeilet når Musikk kjører på en annen maskin, og reserven (Drive, Skriv, Notat, Bilder,
  Stack) når tjenesten kjører på en annen maskin. **Sett opp** lager dem. Det samme står i veiviseren (steg 5).
- **Skjoldlab** (kind `skjold-lab`, med Skjold Kalender) har ikke Skjold Nattkopi. Den lager kopiene selv: hver natt kl. 02:20
  legges en konsistent kopi av hver database (`VACUUM INTO`, uten øktene) i `hytte/db/` i data-mappa. Forslaget er derfor
  hele data-mappa (`appdata/homelab-os`), med kvitteringene, bildene og de andre opplastingene, men uten de levende
  databasene (`/*.db`, `/*.db-wal` …), `system-backups/`, `update/` og mellomlagrene. Unntakene settes av seg selv.
  Et unntak som starter med `/` gjelder bare øverst i jobbmappa (som i `.gitignore`).
- **Maskinen:** «Denne serveren» når mappa finnes i den lokale kilden, ellers maskinen i tailnetet med samme
  Tailscale-adresse, en maskin lagt til for hånd med samme adresse, eller hjemmemaskinen til reserven. Ukjent maskin gir
  ingen forslag.
- **Skjold Musikk:** Backup henter et tjenestetoken (scope `backup.les`, 5 min) fra Skjold Cloud og spør Musikk om klyngen
  (`GET /api/skjold/klynge`). Klyngenøkkelen og adressen trengs ikke. Feltene for hånd ligger under **Avansert** i kortet,
  og vises bare når automatikken ikke virker, med grunnen. `KLANG_HYTTE_KEY` virker som før.
- **Disker i Skjold Drive:** har et medlem koblet en disk (f.eks. TrueNAS) til Drive med Skjold Drive Lager og slått på
  «Ta med i backup», blir disken et forslag («Disk: PC-disk (TrueNAS) (Ola)»). Jobben leser gjennom Drive med
  tjenestetoken (`backup.les`), så Backup trenger ikke nå TrueNAS, og medlemmet trenger ikke være i tailnetet. Hver natt kl.
  01:30, høyst 20 Mbit/s (`kilde.mbit` i jobben), deduplisert og versjonert som andre jobber, og fortsetter etter brudd
  (`<data>/delvis/`). Slår medlemmet av bryteren, feiler jobben med «ikke med i backup lenger», og snapshotene blir
  liggende til de går ut. Gjenoppretting: bla og last ned, eller gjenopprett til en mappe her; Backup skriver aldri til
  disken. Se «Ekstern disk» i [`drive/docs/KONTRAKT.md`](../drive/docs/KONTRAKT.md).
- Uten Skjold Cloud står det «Koble til Skjold Cloud for å finne tjenestene automatisk», med knappen for å koble til.

API (innlogget): `GET /api/tjenester[?oppdater]` → `{cloud, tjenester, forslag}`,
`POST /api/tjenester/sett-opp {valgt: [id…], time, retentionDays}`. Protokollen: [`docs/tjenestetoken.md`](../docs/tjenestetoken.md).

## Oppsettsveiviseren

Ved første start (etter passord eller «Logg inn med Skjold») kommer en veiviser med fem steg. Den kan åpnes igjen under
**Innstillinger → Oppsett**. Installasjoner som allerede har jobber, får den ikke av seg selv. Navnet tas fra Tailscale,
og rollen ut fra om det finnes en lokal kilde.

1. **Skjold Cloud:** lim inn koblingsnøkkelen eller koble med kode (hoppes over når `SKJOLD_CLOUD_KEY` alt har koblet).
2. **Tailscale:** status (klient, socket/`tailscaled`, innlogget, tailnet og IP). I LXC: «Koble til Tailscale» gir
   innloggingslenken, eller lim inn en auth-nøkkel. Velg maskinene du vil hente fra.
3. **Hva tas backup av:** Skjold-tjenestene (via Skjold Cloud) og mappene i `/kilde`, alt krysset av. For maskiner:
   **Kopier til Unraid** gir linjen til `authorized_keys` som bare gir lesetilgang ([SIKKERHET.md](SIKKERHET.md)),
   og «Test» viser om nøkkelen virker og om den er låst til lesing.
4. **Lagring:** hvor arkivet ligger og ledig plass, snapshots på verten, tidspunkt, hvor lenge versjonene beholdes,
   versjonslåsen og slette-PIN.
5. **Ferdig:** oppsummering og varsler (Unraid og ntfy). «Ferdig» lager jobbene som er krysset av.

## Installere

### Docker (hjemme på Unraid)

Imaget `ghcr.io/sebastiankristo/skjold/backup:latest` bygges fra denne mappa (`Dockerfile`). Unraid-malen er
[`install/unraid/skjold-backup.xml`](../install/unraid/skjold-backup.xml), og oppsettet står i
[Skjold Backup hjemme](../install/unraid/README.md#skjold-backup-hjemme).

> **Det gamle imaget `ghcr.io/sebastiankristo/skjold/hytte` oppdateres ikke lenger.** Har du installert det, bytt
> *Repository* til `ghcr.io/sebastiankristo/skjold/backup:latest` (eller bruk den nye malen med de samme mappene).
> Innstillingene og arkivet ligger utenfor containeren og blir med.

| Miljøvariabel | Standard i Docker | |
|---|---|---|
| `PORT` | `8090` | Porten web-grensesnittet lytter på |
| `DATA_DIR` | `/data` | Innstillingene, SSH-nøkkelen (`id_ed25519`), `known_hosts` og loggen |
| `DEST_ROOT` | `/arkiv` | Arkivet (`.hytte-store`), speilene (`speil/`) og gjenopprettede filer |
| `SOURCE_ROOT` | `/kilde` | Lokal kilde. Finnes mappa, vises noden «Denne serveren», og jobber og speil leser rett fra disken uten SSH |
| `HYTTE_DOCKER` | `1` | Slår av selvoppdateringen (oppdater imaget i stedet) |
| `HYTTE_NAME` | `hytte` | Navnet på backupstedet når Tailscale ikke svarer (navnet fra oppsettsveiviseren går foran) |
| `SKJOLD_CLOUD_KEY` | tom | Koblingsnøkkel til Skjold Cloud (se over) |

- **Nettverk:** host. Tailscale kjører på verten (Unraid-pluginen), og containeren når tailnetet gjennom den. Imaget har
  bare `tailscale`-klienten; monter inn `/var/run/tailscale` for tailnet-oversikt og ping.
- **Root:** containeren kjører som root for å kunne lese alle filene. Monter kilden skrivebeskyttet (`:ro`).
- **Gjenoppretting til «Denne serveren»** går til en mappe under `DEST_ROOT` eller `SOURCE_ROOT` (standard
  `DEST_ROOT/gjenopprettet/<jobb>/…`).
- **Unraid-varsler** sendes med `notify`-skriptet over SSH til valgt node. Finnes det ikke, skrives varselet i loggen.

### Proxmox (på hytta): én kommando

På Proxmox-verten (Datacenter → verten → Shell):

```bash
SKJOLD_CLOUD_KEY=skk_… bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/backup/install.sh)"
```

Den spør ikke om noe. Den finner LXC-en med Skjold Backup (eller lager en: Debian 12, uprivilegert, `/dev/net/tun`),
legger arkivet i et eget ZFS-datasett (`<pool>/skjold-backup` → `/mnt/unraid`), installerer Node 22, Skjold Backup fra
en kjent commit, cloudflared og Tailscale, kobler til Skjold Cloud, setter opp snapshots på verten (sanoid) og en
ukentlig kald kopi til USB, og skriver ✓ eller ✗ per steg (med hva du gjør ved ✗). Til slutt står adressen til
veiviseren. Uten `SKJOLD_CLOUD_KEY` er det adressen på hjemmenettet. Kjør den igjen for å oppdatere: ingenting går tapt.

Valgfritt: `CTID=103` (bruk denne LXC-en), `TS_AUTHKEY=tskey-auth-…` (Tailscale uten nettleser), `TS_NAVN=backup2`
(navnet i tailnetet, standard `skjold-backup`; gi hvert backupsted sitt), `DATASETT=…`,
`BEHOLD_SNAP="hourly=48 daily=30 weekly=8 monthly=6"`, `BRIDGE=`, `LAGRING=`. Loggen: `/var/log/skjold-backup-install.log`.

**Oppdatering:** knappen under Innstillinger, eller `update-backup-gui` i LXC-en. Begge kjører `oppdater.js`: finner
siste commit (GitHub-API, commit-feed eller git når API-et er sperret), henter fra den, starter på nytt og sjekker at
den nye versjonen svarer. Ellers rulles den tilbake (`update-backup-gui --tilbake` gjør det for hånd).

**Porter:** 8090 er nettsiden. 8091 er bare vakten, «Gi tilbake», Skjold Musikk og videresendingen for Skjold Media, for
maskinene hjemme (`VAKT_PORT`).

## Lagring

`DEST_ROOT/.hytte-store/blocks/xx/<sha256>`: komprimerte blokker (små filer pakket sammen i felles blokker).
`snaps/<jobb>/<id>.json.zst` og `.meta.json`: manifester, skrevet én gang og skrivebeskyttet. `<id>.vent.*`: versjoner
vakten har stoppet. Sikkerheten: [SIKKERHET.md](SIKKERHET.md).

## Gjenopprettingstest og kryss-kopi

- **Gjenopprettingstest** (`gjenopprettingstest.js`): hver uke (standard søndag 03:30) hentes tilfeldige filer fra den
  nyeste versjonen av hver jobb til en midlertidig mappe, kontrollsummen sjekkes mot versjonen og kilden, og filene
  slettes. «Sist testet» står ved hver jobb, med rødt merke og varsel når noe feiler. Synk → Gjenopprettingstest har
  «Test nå» og planen. API: `GET /api/gjenopprettingstest`, `POST /api/gjenopprettingstest/kjor {jobb?}`,
  `POST /api/gjenopprettingstest/innstillinger {på, dag, tid, antall}`. Historikken ligger i `DATA_DIR/gjenopprettingstest.json`.
- **Kryss-kopi** (`kryss.js`): Backup i én bolig sender en kryptert kopi til Backup i den andre (AES-256-GCM, nøkkelen
  bare hos eieren), med kvote per avsender og gjenoppretting tilbake. Mottatte kopier ligger i `DEST_ROOT/.skjold-kryss`.
  Oppsett: i boligen som skal ta imot, Synk → Kryss-kopi mottar → Ny avsender (gir et token). I boligen som sender:
  lag nøkkel, og Legg til mottaker med adressen og tokenet. Trusselmodellen: [SIKKERHET.md § 10](SIKKERHET.md).

## Friskhetsvakten og helse-ping

`friskhet.js` sjekker hvert 10. minutt at hver jobb har en ny versjon. En feilet jobb varsles allerede når den feiler.
Vakten tar det som ellers glipper: kilden har vært borte i dagevis, eller planen er slått av ved en feil.

- **Grensen** (Innstillinger → Sikkerhet, `maksAlderTimer`): Auto følger planen (hver time 7 t, hver 6. time 12 t, daglig
  36 t, ukentlig 252 t), eller 12, 26, 48 timer eller 7 dager. En ny jobb regnes fra den ble laget.
- **Varselet** går til Unraid/ntfy (samme vei som andre varsler) og Skjold Cloud (advarsel), høyst én gang i døgnet per
  jobb. Jobben får merket «Utdatert» i oversikten. Av, blokkert (vakten) og mottatte kryss-kopier sjekkes ikke.
- **Helse-ping** (`helsePingUrl`): en GET hvert 10. minutt når ingen jobb er utdatert, blokkert eller feilet sist. Lag en
  «push»-sjekk i Uptime Kuma eller Healthchecks med intervall 60 min. Stopper pingen, varsler den, også når Skjold Backup
  selv er nede.
- API: `POST /api/settings {maksAlderTimer, helsePingUrl}`. `utdatert: {timer, grense}` står på hver jobb i `/api/state`.

## Ytelse

Jobbmotoren (`jobb.js`): uendrede filer (samme størrelse og mtime) leses ikke. Små filer (under 64 KiB) pakkes i felles
blokker, komprimeringen går i flere tråder, data som ikke lar seg komprimere får raskeste zstd-nivå, og filhashen
regnes én gang. ssh bruker `aes128-gcm`/`chacha20`, komprimering bare over internett (DERP eller uten Tailscale), rsync
`-W` på hjemmenettet og `-z` over internett, aldri `--inplace`. Mål selv: `node tests/ytelse.js`.

## Tester

```bash
node --test tests/*.test.js   # friskhetsvakten, lokal kilde (backup, gjenoppretting, speil), Skjold Cloud (falsk Cloud: 200/401/503, kode,
                              # «Logg inn med Skjold», QR med Skjold-kontoen, passord), oppsettsveiviseren, lesetilgangen
                              # (falsk ssh som kjører command= slik sshd gjør), vakten, låsen, bekreftelsen, oppdateringen
                              # og videresendingen (token, tillatte og avviste verter, omdirigeringer, strømming),
                              # gjenopprettingstesten (falskt lager) og kryss-kopien (kryptering, nøkler, kvote, lås, gjenoppretting)
node tests/ytelse.js           # måling av jobbmotoren (20 000 små filer, store filer, endringer)
python3 tests/layout.py        # skjermbilder på flere bredder (krever Playwright og en kjørende Skjold Backup)
```

## Reserve på hytta

Siden **Reserve** (`reserve.js`, valget av leder i `reserve-leder.js`): kopi av Skjold-tjenestene hjemme, «Ta over nå»,
«Gi tilbake», «Test overtakelse» og vakten `/api/reserve/vakt` som tjenestene spør ved oppstart. Se
[docs/reserve.md](../docs/reserve.md).

## Videresending for Skjold Media

`videresend.js`: Skjold Media hjemme kan hente TV-kanaler gjennom denne noden – f.eks. SVT når Skjold Backup står på hytta
i Sverige («Utgang via en annen Skjold-node», se [media/docs/DIREKTE-TV.md](../media/docs/DIREKTE-TV.md)).

- **Innstillinger › Videresending for Skjold Media**: på/av, adressen og tokenet å kopiere til Skjold Media, «Nytt token»,
  tillatte verter (med forslag for SVT, DR og Pluto TV), «Bare over Tailscale», vertene som ble avvist nylig (trykk for å
  tillate) og de siste forespørslene (vert, sti, status, størrelse, tid).
- `GET /api/videresend?u=<https-adresse>` med `Authorization: Bearer <token>` (port 8091 og 8090): svaret strømmes rett
  videre (`Range`/206 med), med `x-skjold-videresend: ok` og `x-skjold-url` (adressen etter omdirigeringer). Nodens egne
  feil har `x-skjold-videresend: feil` og `{ error }`: 401 feil token, 403 vert ikke tillatt / ikke Tailscale, 503 av.
- `GET /api/videresend/status` (samme token): `{ ok, navn, versjon, land, landNavn, på, verter }`. Landet kommer fra
  Cloudflares `cdn-cgi/trace` (reserve: `api.country.is`), bufret 10 min.
- **Ingen åpen proxy:** av som standard; delt token (sammenlignet i konstant tid); bare fra Tailscale (100.64.0.0/10,
  fd7a:115c:a1e0::/48) og maskinen selv, aldri gjennom Skjold-adressen (tunnelen), med mindre det slås av; bare HTTPS GET på port 443; bare tillatte vertsnavn
  (`svt.se` gir også `api.svt.se`), aldri IP-adresser og aldri vertsnavn som peker til private adresser; omdirigeringer
  sjekkes på hvert steg; bare `Range`, `Origin`, `Referer`, `User-Agent` og `Accept` sendes videre (og kildens egen
  `Authorization` fra `X-Skjold-Authorization`, for Plutos API). Høyst 64 samtidige forespørsler.
- **Ingen DRM-omgåelse:** noden henter bare bytes. Skjold Media spiller ikke Widevine/FairPlay/SAMPLE-AES.
- Innstillingene ligger i `config.json` (`videresend: { på, token, verter, bareTailscale }`).

## Neste versjon

Flere backupsteder med leder, kvorum og replikering mellom seg (Backupsteder & Synk). Til da: hvert sted er en egen
installasjon som henter selv ([docs/backup.md](../docs/backup.md)).
