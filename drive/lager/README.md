# Skjold Drive Lager

Gjør en mappe på din egen maskin til en disk i Skjold Drive. Laget for TrueNAS SCALE, men virker på alt som kjører
Docker (Unraid, Synology, en Linux-maskin). Filene blir der de er. Drive leser og skriver gjennom Lager.

- **Ingen porter å åpne.** Lager kobler seg *ut* til Drive og spør etter oppgaver. Det virker bak ruteren hjemme,
  uten portviderekobling, VPN eller Tailscale.
- **Bare din Drive, bare deg.** Lager kobles til med en kode du lager i *din* Drive, og disken vises bare for deg.
  Lager får en egen nøkkel som bare gjelder disken. Den gir ikke innlogging i Drive.
- **Bare mappa.** Drive kommer aldri utenfor mappa du velger (ingen `..`, symbolske lenker ut av mappa følges ikke).
- **Teller ikke i kvoten** på Drive-serveren.
- Ingen avhengigheter utenom Node 22. Vår egen kode (MIT).

## Slik kobler du til (TrueNAS SCALE)

1. **I Drive:** Lagring (eller Innstillinger) → **Koble til en disk**. Gi disken et navn, f.eks. «PC-disk (TrueNAS)», og
   trykk **Lag koblingskode**. Du får en kode (`ABCD-EFGH`, gjelder i 10 minutter) og et ferdig oppsett å kopiere.
2. **Rettigheter på TrueNAS:** Datasets → velg datasettet → **Edit Permissions**. Gi brukeren `apps` (uid 568) lese- og
   skrivetilgang (eller bare lesing, se `LESEBESKYTTET`). Vil du bruke en annen bruker, sett `PUID`/`PGID` til den.
3. **Installer:** Apps → **Discover Apps** → de tre prikkene (⋮) ved «Custom App» → **Install via YAML**.
   Navn: `skjold-drive-lager`. Lim inn oppsettet fra Drive (eller [`truenas/docker-compose.yml`](truenas/docker-compose.yml)
   med adressen og koden byttet ut). Bytt `/mnt/tank/filer` med stien til datasettet. Trykk **Save**.
4. **Ferdig:** Etter noen sekunder står disken i sidestolpen i Drive med grønn prikk. I appen ligger den øverst i
   Min Drive.

Koden brukes bare første gang. Lager lagrer nøkkelen i volumet `lager-config` (`/config/lager.json`), så den
kobler seg til igjen av seg selv etter omstart og oppdatering. Du kan fjerne koden fra oppsettet etterpå.

**Fungerte det ikke?** Se loggen: Apps → Installed → skjold-drive-lager → Logs. Typiske meldinger:

| Melding | Hva du gjør |
|---|---|
| «Drive godtok ikke koden» | Koden er brukt eller utløpt. Lag en ny i Drive, bytt `SKJOLD_DRIVE_KODE` og lagre. |
| «Får ikke kontakt med Drive» | Sjekk `SKJOLD_DRIVE_URL` (adressen står i dialogen i Drive). |
| «Lager har ikke tilgang …» | Gi `apps` (eller PUID/PGID) tilgang til datasettet. |
| «Drive kjenner ikke disken lenger» | Disken er koblet fra i Drive. Lag en ny kode. |

## Andre maskiner

`docker run` (Synology, Linux):

```sh
docker run -d --name skjold-drive-lager --restart unless-stopped \
  -e SKJOLD_DRIVE_URL="https://drive.eksempel.no" \
  -e SKJOLD_DRIVE_KODE="ABCD-EFGH" \
  -e DISK_NAVN="PC-disk" \
  -e PUID=1000 -e PGID=1000 \
  -v /sti/til/mappa:/disk \
  -v skjold-drive-lager:/config \
  ghcr.io/sebastiankristo/skjold/drive-lager:latest
```

Unraid: malen [`install/unraid/skjold-drive-lager.xml`](../../install/unraid/skjold-drive-lager.xml) (PUID 99, PGID 100).

## Innstillinger

| Variabel | Standard | Hva |
|---|---|---|
| `SKJOLD_DRIVE_URL` | (påkrevd) | Adressen til Drive, f.eks. `https://drive.eksempel.no`. Bruk https over internett. |
| `SKJOLD_DRIVE_KODE` | | Koblingskoden fra Drive. Trengs bare første gang. |
| `DISK_NAVN` | navnet fra Drive | Navnet disken får i Drive. Kan endres i Drive senere. |
| `PUID` / `PGID` | `568` / `568` | Brukeren og gruppen filene leses og skrives som (`apps` på TrueNAS). |
| `LESEBESKYTTET` | `false` | `true`: Drive kan bare lese (ingen opplasting, sletting eller flytting). |
| `PAPIRKURV_DAGER` | `30` | Det du sletter i Drive, legges i `.skjold-papirkurv` på disken og slettes for godt etter så mange dager. |
| `DISK_MAPPE` | `/disk` | Mappa i containeren som deles. |
| `CONFIG_DIR` | `/config` | Der nøkkelen lagres. |

## Backup

I Drive kan du slå på **Ta med i backup** for disken (tannhjulet på disken). Da kan Skjold Backup hos eieren av
Drive-serveren (f.eks. på hytta) ta versjonerte kopier av disken om natten, med fartsgrense. Backup leser gjennom
Drive, så TrueNAS trenger ingen åpning for det heller. Backup kan bare lese. Slår du bryteren av, stopper det med en gang.
Se «Ekstern disk» i [`drive/docs/KONTRAKT.md`](../docs/KONTRAKT.md).

## Slik virker det

```
 TrueNAS (bak NAT)                       Skjold Drive (hos eieren)                 Nettleser / app / Backup
 Skjold Drive Lager ── POST /api/lager/poll ──►  venter på oppgaver  ◄── GET /api/disks/<id>/… ──
                    ◄── {jobs:[{op:"read",…}]} ──
                    ── POST /api/lager/jobs/<id> (svaret, strømmet) ──►  sendes videre ──►
```

Lager spør Drive i en lang forespørsel (opptil 25 s). Når noen åpner en fil, får Lager en oppgave (`list`, `stat`,
`read` med område, `write` i biter, `mkdir`, `move`, `delete`, `search`, `tree`) og sender svaret tilbake som en
egen forespørsel. Store filer leses i biter på 16 MB, så det holder seg under grensen til Cloudflare-tunnelen.
Protokollen står i [`drive/docs/KONTRAKT.md`](../docs/KONTRAKT.md) under «Ekstern disk».

## Utvikling

```sh
cd drive/lager && npm test        # filoperasjonene
cd drive/server && npx vitest run test/disker.test.ts   # den ekte Lager mot den ekte Drive-serveren
```
