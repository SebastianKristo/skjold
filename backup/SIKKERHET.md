# Skjold Backup: sikkerhet og løsepengevirus

Målet: **selv om noen kommer inn, kan de ikke slette backupene eller kryptere dem.** Det gjelder både den som tar
over Unraid hjemme, og den som tar over Skjold Backup på hytta.

Kort fortalt:

| Lag | Hva | Hvor |
|---|---|---|
| Bare henting | Hytta henter fra Unraid. Unraid har ingen nøkkel og ingen vei inn på hytta | `lesetilgang.js`, ACL |
| Bare lesing hjemme | Hyttas nøkkel på Unraid kan bare lese (tvungen kommando i `authorized_keys`) | `lesetilgang.js` |
| Uforanderlige versjoner | En versjon skrives én gang og kan ikke endres. Bare oppryddingen sletter, etter låsen | `store.js` |
| Snapshots på verten | ZFS-snapshots av arkivet tas av Proxmox-verten (sanoid). LXC-en kan ikke slette dem | `install.sh` |
| Vakten | En jobb som ser ut som løsepengevirus, lagres ikke som versjon. Den venter på deg | `utpressing.js`, `jobb.js` |
| Ekstra bekreftelse | Slette eller svekke versjonene krever slette-PIN, passkey eller passord | `bekreft.js` |
| Kald kopi | Ukentlig kopi til en USB-disk som bare er tilkoblet mens den kopieres | `install.sh` (verten) |
| Videresending | Av som standard. Med token, bare over Tailscale, bare HTTPS GET mot vertene eieren har tillatt; ingen private adresser (README § Videresending) | `videresend.js` |

## 1. Bare henting, og bare lesing hjemme

Skjold Backup på hytta **henter**. Unraid sender aldri noe til hytta og har ingen nøkkel dit.

Hyttas SSH-nøkkel legges inn på Unraid med denne formen (Innstillinger → Sikkerhet → **Kopier til Unraid**, eller
steget «Hva tas backup av» i veiviseren):

```text
restrict,no-pty,from="100.64.0.20,fd7a:115c:a1e0::20",command="set -f; R='/mnt/user'; …" ssh-ed25519 AAAA… hytte
```

- `restrict` og `no-pty`: ingen skall, ingen videresending (port, agent, X11).
- `from=`: bare hyttas Tailscale-adresser (IPv4 og IPv6). Linjen lages med adressene Tailscale har gitt hytta.
- `command=`: et lite sh-skript (se `lesetilgang.js`) som bare slipper gjennom lesing:

| Kommando | Hva |
|---|---|
| `: skjold-les info` / `ping` | «Test tilkobling» og om hjem lever |
| `: skjold-les liste <sti>` | filene i en mappe (`find`) |
| `: skjold-les mapper <sti>` | mappevelgeren |
| `: skjold-les tar <sti>` | tar-strøm av filene på stdin (relative, `..` og absolutte stier filtreres bort) |
| `: skjold-les sjekksum <sti>` | sha256 etter jobben |
| `: skjold-les varsel …` | Unraid-varsel |
| `: skjold-les sqlite <skjold-*> <fil>` | konsistent databasekopi for reserven (fast skript, bare `skjold-*`-containere) |
| `: skjold-les pgdump <skjold-*> <bruker> <db>` | `pg_dump` for reserven |
| `: skjold-les docker` | Docker-versjonen («Test overtakelse») |
| `rsync --server --sender …` | rsync som bare **sender** (speil og reserven). `-s`, `--remove-source-files` og andre lange valg avvises |

Stier og tekster kommer base64-kodet, og må ligge under røttene (standard `/mnt/user`, Innstillinger →
`leseRøtter`). Alt annet (`rm`, `docker stop`, `tar -x`, rsync som mottar) avvises med
«Hytta har bare lesetilgang her».

Kommandoene hytta sender, virker også med en gammel nøkkel uten `command=`: `: skjold-les liste <b64>; cd '/sti' && find …`.
Uten skriptet er `:` en tom kommando og resten kjøres som før. Med skriptet leses bare ordene før første `;`.

**Hva det koster:** hytta kan ikke skrive hjemme. Derfor:

- **Gjenoppretting til Unraid** avvises. Gjenopprett til en mappe på hytta, eller last ned mappa som tar
  (Filer → mappe → Last ned), og legg den på plass hjemme.
- **«Gi tilbake» i reserven** gjøres av hjem: hytta stopper tjenestene sine, lager kopiene og en plan, og gir en
  engangskode. Du kjører `install/backup/skjold-hent-tilbake.sh <adresse> <kode>` på Unraid. Skriptet tar ZFS-snapshot
  (hvis mappa er på ZFS) og kopierer det gamle til `appdata/skjold-reserve-sikring/<tid>` før noe endres, henter
  over Tailscale, legger på plass med `rsync --update --backup` (ingen sletting) og melder fra. Det godtar bare
  `skjold-*`-containere og stier under `/mnt/`.
- **Gjerdet** (`docker stop` hjemme mens hytta leder) går ikke. Tjenestene hjemme spør vakten på hytta før de starter
  (`SKJOLD_RESERVE_VAKT`), og venter mens hytta leder.
- **«Send tilbake» for musikkspeil** avvises. Skjold Musikk hjemme henter selv.

**Egen port for maskinene (8091):** vakten, «Gi tilbake» (`/api/reserve/tilbake/*`) og Skjold Musikk (`/api/skjold/*`)
finnes på en egen port, uten innloggingssiden og resten av Backup. Da kan Tailscale-ACL-en og brannmuren slippe hjem
inn bare på 8091. Rutene finnes også på 8090, så eldre oppsett virker til vakten er flyttet (`VAKT_PORT=0` slår av
den egne porten).

## 2. Uforanderlige versjoner

- En versjon (snapshot-manifest og meta) skrives én gang med en hard lenke: finnes den, feiler skrivingen. Filene er
  skrivebeskyttet (0444). Blokkene er innholdsadressert og skrives aldri over.
- To kjøringer i samme sekund får hver sin id. Ingen jobb kan overskrive en versjon.
- **Bare oppryddingen sletter**, og bare versjoner som er eldre enn både jobbens lagringstid og **versjonslåsen**
  (standard 7 dager, minst 1, Innstillinger → Sikkerhet). Den nyeste versjonen beholdes alltid. `store.dropSnap` sjekker
  låsen selv, så ingen annen kode kan slette en ung versjon.
- Speil og reservemappa kan ikke legges i arkivet (`.hytte-store`) eller rundt det.
- Tjenestene som startes ved overtakelse, monterer bare sine egne mapper under `RESERVE_DIR`, aldri arkivet.

## 3. Snapshots på Proxmox-verten

`backup/install.sh` (på verten) legger arkivet i et eget ZFS-datasett (`<pool>/skjold-backup`, montert inn som
`/mnt/unraid`) og setter opp **sanoid** på verten:

```text
[<pool>/skjold-backup]  hourly = 48, daily = 30, weekly = 8, monthly = 6   (BEHOLD_SNAP=…)
```

LXC-en er uprivilegert og har verken `/dev/zfs` eller `zfs`. Selv med root i LXC-en kan ingen slette snapshotene.
Skjold Backup viser antallet og det siste under Innstillinger → Sikkerhet (lest fra `.zfs/snapshot`).

Gjenopprette fra et snapshot på verten: `zfs rollback <pool>/skjold-backup@<snapshot>` (hele arkivet), eller kopier
fra `/<pool>/skjold-backup/.zfs/snapshot/<snapshot>/`.

## 4. Vakten mot løsepengevirus

Før en ny versjon lagres, sammenligner `utpressing.js` den med forrige versjon:

| Tegn | Standard terskel |
|---|---|
| Endelser som løsepengevirus bruker (`.locked`, `.encrypted`, `.crypt` …) | 3 filer |
| Løsepengebrev (`HOW_TO_DECRYPT.txt`, `README_RESTORE_FILES.html` …) | 3, eller 2 i forskjellige mapper |
| Andel av filene som er endret eller borte | 40 % og minst 50 filer |
| Filer med en ekstra endelse (`rapport.docx` → `rapport.docx.xyz`) | 10 |
| Filer som var tekst (lav entropi) og nå er tilfeldige bytes (entropi over 7,5) | 10, og 30 % av de endrede |
| Mange nye filer med én endelse som ikke fantes før | 20, og 30 % av de endrede |

Entropien måles på de første 64 KiB av hver endret fil mens den strømmer inn (ingen ekstra lesing), og lagres i
manifestet, så neste kjøring kan sammenligne.

Slår vakten til:

1. Versjonen lagres **til side** (`*.vent.json.zst`), ikke som vanlig versjon. Forrige versjon står urørt, og blokkene
   til den ventende versjonen ryddes ikke bort før du har bestemt deg.
2. Jobben får status **blokkert** og kjøres ikke igjen (verken planlagt eller manuelt).
3. Varsel: Unraid (via `: skjold-les varsel`), webhook/ntfy (Innstillinger → Sikkerhet), og loggen.
4. Skjold Backup viser et rødt kort med grunnene og eksempler. **Forkast** sletter den ventende versjonen (jobben går
   som før). **Godkjenn** gjør den til en vanlig versjon og krever bekreftelse (punkt 5).

Vakten kan slås av per jobb (krever bekreftelse). Oppryddingen hopper over blokkerte jobber.

## 5. Ekstra bekreftelse

En stjålet økt (informasjonskapsel) skal ikke kunne slette historikken. Disse krever en fersk bekreftelse med
**slette-PIN** (6–12 sifre, scrypt), **passkey** eller **passord**, gitt for akkurat den handlingen, gyldig i 5 min,
og brukt én gang:

| Handling | Når |
|---|---|
| `kortere-lagring` | lagringstiden for en jobb settes ned |
| `las` | versjonslåsen settes ned |
| `vakt-av` | vakten slås av for en jobb |
| `godkjenn` | en versjon vakten stoppet godkjennes |
| `pin` | slette-PIN-en byttes |

Finnes ingen av dem (bare «Logg inn med Skjold»), må en slette-PIN settes først. Fem feil på rad låser i 15 min.

## 6. Resten av koden

- **Innlogging:** 10 feil fra samme adresse (eller 50 totalt) på 15 min gir pause. Nytt passord krever det gamle og
  logger ut andre økter. QR-nøkler sammenlignes i konstant tid. «Logg inn med Skjold» sender bare tilbake til en
  sti her (ikke `//vert`, `/\vert` eller linjeskift), og bruker bare `Host` (ikke `X-Forwarded-Host`) for adressen som
  meldes til Skjold Cloud.
- **Andre sider:** POST/PUT/PATCH/DELETE med en `Origin` som ikke er Backup selv avvises (også en annen port på samme
  maskin). Informasjonskapselen er `SameSite=Strict`.
- **ssh-valg:** brukernavn, vert og port sjekkes (`-oProxyCommand=…` blir aldri et valg). Stier fra GUI-et må være
  absolutte og uten linjeskift.
- **Gjenoppretting:** ingen absolutte stier, `..` eller oppføringer under en symbolsk lenke pakkes ut.
- **Statiske filer:** bare under `public/`.
- **Adresser Backup henter fra** (varsel-webhook, helsesjekk, tjenesteadresser): bare http/https, uten
  brukernavn/passord, aldri metadata-tjenester (169.254.x.x osv.), og omdirigeringer følges ikke.
- **Loggen:** `tskey-…`, `skk_…`, `Bearer …`, passord i adresser og `?key=`/`?token=` vaskes bort.

## 7. Installasjon og oppdatering

- **Én kommando** på Proxmox-verten (`backup/install.sh`): finner eller lager LXC-en, ZFS-datasettet, sanoid, den
  kalde kopien, Node, Skjold Backup, cloudflared og Tailscale. Med `SKJOLD_CLOUD_KEY` spør den ikke om noe.
- **Oppdatering** (`oppdater.js`, knappen og `update-backup-gui`): finner commit-en via GitHub-API-et, commit-feeden
  (`.atom`) eller git-refs (når API-et er sperret), henter alltid fra sha-en (aldri `main`), sjekker filene, bytter,
  starter og sjekker at den nye versjonen svarer med riktig commit. Ellers rulles den tilbake. Skjold Backup skriver
  `update-backup-gui` på nytt selv, så det alltid peker på skjold-repoet.

## 8. Kald kopi

`/usr/local/sbin/skjold-kaldkopi` på verten (timer hver søndag 05:40): står en disk merket `SKJOLD-KALD` i
(`mkfs.ext4 -L SKJOLD-KALD /dev/sdX1`), monteres den, et nytt ZFS-snapshot kopieres med `rsync --ignore-existing`
(ingenting slettes eller overskrives på disken), disken avmonteres og slås av. Uten disken: ingenting. Status i
`.kaldkopi.json`, vist under Innstillinger → Sikkerhet. Ta disken ut etterpå, eller la den stå: den er avmontert og
strømløs mellom kjøringene. Hjemme (Docker) finnes ikke dette; der er hytta den kalde kopien.

## 9. Det som gjenstår

- Den som har root på **Proxmox-verten**, kan slette alt. Hold verten utenfor tailnetet, eller bare med `tag:hytte`.
- Den som tar over Skjold Backup på hytta, kan **lese** alt hytta kan lese hjemme (det er jobben dens), og vente til
  versjonene er eldre enn låsen og lagringstiden. Snapshotene på verten og den kalde kopien dekker det.
- `tar` på Unraid følger en symbolsk lenke midt i en sti som hytta selv har funnet på (bare lesing). `find` går
  aldri gjennom lenker, så vanlige jobber ber aldri om det.
- Reserven kan lese databasene i alle `skjold-*`-containere hjemme (det er det den trenger).
