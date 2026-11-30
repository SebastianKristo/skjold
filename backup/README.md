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
- Verifisering med sjekksummer, varsler via Unraid
- Ingen avhengigheter: Node 22.15+ (zstd i zlib), ssh, tar, rsync, tailscale (valgfritt)
- **Lokal kilde** («Denne serveren»): i Docker kan jobber og speil lese en montert mappe direkte, uten SSH
- **Speil:** vanlige filkopier (rsync over SSH) av en mappe til dette stedet, f.eks. musikkbiblioteket, så filene kan brukes direkte (Navidrome). Hvert 5. min til daglig, med eller uten speiling av slettinger, og «Send tilbake» for filer som er nye her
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
- Passord, tofaktor, passkeys, QR via Skjold Musikk, widgeten i Skjold Stack og nøkkelen til Skjold Musikk (`x-hytte-key`)
  virker som før. «Logg inn med Skjold» hopper over tofaktor; Skjold-kontoen har sin egen sikkerhet.

## Skjold-tjenestene finnes av seg selv

Når Backup er koblet til Skjold Cloud, trengs ingen adresser eller nøkler til de andre tjenestene:

- **Funnet:** Backup spør Skjold Cloud om serverne på samme konto (`naboer`) og viser dem under
  **Innstillinger → Skjold-tjenester** (Musikk, Drive, Bilder, Notat, Skriv, Media, Stack) med status (svarer på
  `/api/health` over Tailscale, hjemmenettet eller Skjold-adressen) og maskinen de kjører på.
- **Forslag, alle merket:** Nattkopi-mappa per tjeneste (`appdata/…/hytte/`, databasekopiene fra hver natt; én jobb når
  flere deler mappe), musikkspeilet når Musikk kjører på en annen maskin, og reserven (Drive, Skriv, Notat, Bilder,
  Stack) når tjenesten kjører på en annen maskin. **Sett opp** lager dem. Det samme står i veiviseren (steg 5).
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

Ved første start (etter passord eller «Logg inn med Skjold») kommer en veiviser. Den kan åpnes igjen under
**Innstillinger → Oppsett**. Installasjoner som allerede har jobber, får den ikke av seg selv.

1. **Navn og rolle:** navnet på backupstedet (f.eks. «Hjemme» eller «Hytta») og om det skal ta backup av denne serveren, hente
   fra andre maskiner eller begge deler.
2. **Skjold Cloud:** lim inn koblingsnøkkelen eller koble med kode. Viser Skjold-adressen når den er klar.
3. **Tailscale:** om klienten finnes, om socketen fra verten er montert (Docker) eller `tailscaled` kjører (LXC), om maskinen er
   logget inn, tailnet og IP. I LXC kan Backup kjøre `tailscale up` og vise innloggingslenken, eller ta imot en auth-nøkkel.
   I Docker forklarer den Tailscale-pluginen og feltet `/var/run/tailscale`. Når den er koblet, velger du maskinene her.
4. **Maskiner:** SSH-nøkkelen med «Kopier», én ferdig kommando som legger den i `authorized_keys`, og «Test tilkobling»
   (ssh + tar) med grønn eller rød status og forklaring av vanlige feil. Maskiner uten Tailscale legges til med vertsnavn eller
   IP. En annen Skjold Backup legges til som maskin; flere backupsteder som synker kommer i neste versjon.
5. **Første jobber:** først **Skjold-tjenester** (funnet via Skjold Cloud, alle forslag merket, «Sett opp»), så forslag ut fra det som finnes i `/kilde` (`appdata/skjold*`, musikk-, bilde- og Drive-sharen), daglig etter
   03:15 og hvor lenge versjonene beholdes. Lag jobbene med ett trykk.
6. **Varsler og ferdig:** varsler via Unraid (og e-post, hvis det er satt opp i Unraid) og en oppsummering.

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

### Proxmox-LXC (på hytta)

På Proxmox-verten (CT 103 = backup-containeren med `/mnt/unraid` montert):

```bash
CTID=103 bash -c "$(curl -fsSL https://raw.githubusercontent.com/SebastianKristo/skjold/main/backup/install.sh)"
```

Åpne `http://<CT-IP>:8090`, velg passord og følg oppsettsveiviseren.

Med Skjold Cloud: `CLOUDFLARED=1` installerer cloudflared (fast versjon, sjekket med SHA-256), og `SKJOLD_CLOUD_KEY=skk_…`
lagrer nøkkelen i `/opt/backup-gui/data/cloud.env` (lest av systemd med `EnvironmentFile`):

```bash
CTID=103 SKJOLD_CLOUD_KEY=skk_… bash -c "$(curl -fsSL …/install.sh)"
```

Uten disse kjører Skjold Backup som før, uten Skjold-adresse. Selvoppdateringen (`update-backup-gui`) endrer ikke tjenesten.

## Lagring

`DEST_ROOT/.hytte-store/blocks/xx/<sha256>`: komprimerte blokker. `snaps/<jobb>/<id>.json.zst`: manifester.

## Tester

```bash
node --test tests/*.test.js   # lokal kilde (backup, gjenoppretting, speil), Skjold Cloud (falsk Cloud: 200/401/503, kode,
                              # «Logg inn med Skjold», QR med Skjold-kontoen, passord) og oppsettsveiviseren
python3 tests/layout.py        # skjermbilder på flere bredder (krever Playwright og en kjørende Skjold Backup)
```

## Reserve på hytta

Siden **Reserve** (`reserve.js`, valget av leder i `reserve-leder.js`): kopi av Skjold-tjenestene hjemme, «Ta over nå»,
«Gi tilbake», «Test overtakelse» og vakten `/api/reserve/vakt` som tjenestene spør ved oppstart. Se
[docs/reserve.md](../docs/reserve.md).

## Neste versjon

Flere backupsteder med leder, kvorum og replikering mellom seg (Backupsteder & Synk).
