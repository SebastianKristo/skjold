# Sikkerhet i Skjold: trusselbilde og plan

Målet: de som skanner internett og prøver passord, skal stoppes før de når serveren. Og kommer noen likevel inn i én
tjeneste, skal de bli der: ikke komme videre i hjemmenettet, ikke få Unraid, og ikke kunne slette eller kryptere
backupene.

Dette dokumentet er kartet. Verktøyene ligger i `install/`:

| Hva | Hvor |
|---|---|
| Cloudflare-reglene (WAF, grense på innlogging, HTTPS) | [`install/cloudflare/herd.sh`](../install/cloudflare/herd.sh), [README](../install/cloudflare/README.md) |
| Herdede Unraid-maler og stacker | [`install/unraid/`](../install/unraid/README.md#herde-det-du-har-fra-før), [`install/compose/`](../install/compose/) |
| Docker-proxyene (Stack og Oppdaterer) | `skjold-docker-les.xml`, `skjold-docker-proxy.xml`, compose-stacken |
| Tailscale-reglene | [`install/tailscale/acl.hujson`](../install/tailscale/acl.hujson), [README](../install/tailscale/README.md) |
| Proxmox-brannmuren på hytta | `install/proxmox.sh` → **brannmur** |
| Sjekken på Unraid | [`install/sjekk-sikkerhet.sh`](../install/sjekk-sikkerhet.sh) (leser bare) |

## 1. Inngangene

| Inngang | Hvem når den | Hva som står foran |
|---|---|---|
| **Tunnelene** `*.skjold-lab.com` (cloudflared inne i hver tjeneste) | Hele internett | Cloudflare (WAF, grense, Bot Fight Mode), innloggingen i tjenesten. `hjem.` har Cloudflare Access |
| **Appene** (Musikk, Media, Bilder, Drive, Skjold) | Den som har en gyldig innlogging/token | Innlogging, passkey, «Logg inn med Skjold» |
| **WebDAV** (`drive…/dav/`) | Internett | App-passord (Basic auth). Telles ikke av grensen i Cloudflare (synk gjør mange kall) |
| **Tailscale** | Maskinene i tailnetet | I dag: alle når alle. Mål: ACL-ene |
| **Hjemmenettet (LAN)** | Alt på nettet hjemme: telefoner, TV, IoT, gjester | Publiserte porter (4747, 7979, 8484 …), Unraid-UI, SMB, SSH, Lyrion (9000, ofte uten passord) |
| **SSH-nøkkelen fra hytta** | Skjold Backup på hytta | Gir root på Unraid (rsync, `docker exec/stop/start` for reserven) |
| **Docker-socketen** | Skjold Oppdaterer, Skjold Stack (før), Portainer | Full kontroll over verten |
| **Images** (`ghcr.io/sebastiankristo/skjold/*:latest`, Postgres, Navidrome, Lyrion) | GitHub-kontoen og registrene | GitHub-innloggingen, 2FA. Oppdatereren henter bare samme image og tagg |

## 2. I dag: hva får den som tar over ÉN container?

Alle tjenestene ligger på ett flatt Docker-nettverk (`skjold`) med vei ut til hjemmenettet og internett.

| Tar over … | Når i dag | Verst tenkelig |
|---|---|---|
| **En hvilken som helst tjeneste** (Musikk, Media, Drive, Bilder, Skriv, Notat …) | Alle andre containere på `skjold` (også databasene på 5432), Unraid-verten (SMB 445, web-UI, SSH), hele hjemmenettet, internett | Gjette databasepassord, angripe Unraid-UI-et og SMB, spre seg til andre maskiner |
| **Skjold Stack** | Som over, **pluss Docker-socketen** (`:ro` hjelper ikke: API-et er det samme) | Starte en container med hele Unraid montert = **root på Unraid**. Stack er på internett via tunnelen |
| **Skjold Oppdaterer** | Docker-socketen | Root på Unraid. Nås bare fra `skjold`, og API-et er lite |
| **Skjold Drive** | `/filer` med skrivetilgang (må ha det), versjonene i `.skjold/` på samme disk | Kryptere eller slette alle Drive-filene **og** versjonene |
| **Skjold Bilder** | `/data/upload` med skrivetilgang | Slette eller kryptere bildene fra telefonene |
| **Skjold Musikk** | `/data` | Lite: musikken er ikke montert |
| **Skjold Media, Navidrome, Lyrion** | Filmene/musikken **bare lesing** (`:ro`) | Lese, ikke endre. Lyrion har vertens nettverk og når alt på LAN |
| **En database** | Internett (ingen grunn), alle på `skjold` | Sende dataene ut |
| **Skjold Backup hjemme** | Vertens nettverk, root, `/mnt/user` (bare lesing), arkivet (skriv), SSH-nøkkelen | Lese alt, slette det lokale arkivet, gå videre med SSH-nøkkelen |
| **Unraid selv** (f.eks. via SMB eller et lekket passord) | Alt hjemme, og via Tailscale: **SSH og nettsiden til Skjold Backup på hytta** | Ransomware som også når backupene |
| **Skjold Backup på hytta** | SSH som root til Unraid | Alt hjemme |

## 3. Målbildet

1. **Kanten** (Cloudflare) stopper skannere, kjente verktøy og raske passordforsøk. Ingen porter åpne i ruteren.
2. **Én container = én boks.** Ingen tjeneste har Docker-socketen. Ingen er privilegert. Alle har
   `no-new-privileges`, bare rettighetene de trenger, og grenser på prosesser og minne. Det som bare leses, er `:ro`.
3. **Databasene er ikke på nett.** De ligger på `skjold-db` (internt: ingen vei ut), og bare appen deres når dem.
4. **Hjem og hytte er to soner.** Hytta *henter* fra hjem. Hjem kan ikke nå backupene på hytta (Tailscale-ACL og
   Proxmox-brannmur). Nøklene er forskjellige og begrenset.
5. **Backupene kan ikke slettes hjemmefra**: snapshots på hytta som Skjold Backup selv ikke kan slette, og en
   frakoblet kopi.
6. **Sjekken** viser avvik, så det ikke sklir ut igjen.

## 4. Lagene

### 4.1 Kanten: Cloudflare

`install/cloudflare/herd.sh` legger inn, for hele sonen: blokkering av skannerstier og kjente verktøy, valgfri
«managed challenge» for land og nettverk, grense på innloggingsstiene, Bot Fight Mode, Security Level, Always Use
HTTPS, TLS 1.2+, TLS 1.3 og HSTS. Det er idempotent, har `--dry-run` og `--angre`. Detaljer, planbegrensninger
(Free: én grense, 10 s) og hva som kan slutte å virke: [install/cloudflare/README.md](../install/cloudflare/README.md).

Anbefalt i tillegg, for hånd i Cloudflare Zero Trust: **Access** (innlogging før siden i det hele tatt vises) foran
det bare du bruker: `hjem.` (finnes), `stack.`, `backup.` og Unraid hvis den er der. Ikke foran Musikk, Media, Bilder
og Drive: appene kan ikke logge inn gjennom Access.

### 4.2 Docker: én container = én boks

Gjort i Unraid-malene og compose-stackene:

| Container | Nettverk | Rettigheter | Grenser | Mapper |
|---|---|---|---|---|
| `skjold-musikk`, `skjold-drive`, `skjold-drive-lager` | `skjold` | `--cap-drop ALL` + CHOWN, DAC_OVERRIDE, FOWNER, SETGID, SETUID (entrypoint gir mappene eier og bytter bruker) | 1024 prosesser, 2 GB (Musikk med Navidrome inni: 1536, 3 GB) | Musikk: musikken `:ro`. Drive: `/filer` rw (må) |
| `skjold-bilder` | `skjold` + `skjold-db` | `--cap-drop ALL` (kjører som `node`) | 1024, 4 GB | Immich-mappene `:ro` |
| `skjold-notat` (én container: Postgres, API, web, backup) | `skjold` | `--cap-drop ALL` + de fem over, KILL (stoppe tjenestene rent) og NET_BIND_SERVICE. Postgres bare på 127.0.0.1, API og backup som `node`, Caddy som `caddy` | 1024, 3 GB | |
| `skjold-bilder-db` | **bare `skjold-db`** | `--cap-drop ALL` + de fem over (Postgres bytter til `postgres`) | 512, 2 GB | |
| `skjold-media` | `skjold` | dropper NET_RAW, MKNOD, AUDIT_WRITE, SYS_CHROOT, SETFCAP | 2048, 6 GB | filmer og serier `:ro` |
| `lyrion`, `skjold-bilder-ml`, `skjold-skriv`, `skjold-stack` | som før | som Media | 256–1024, 256 MB–4 GB | musikken `:ro` |
| `skjold-oppdaterer` | `skjold` | `--cap-drop ALL`, `--read-only` | 128, 256 MB | bare proxy-socketen |
| `skjold-docker-proxy`, `skjold-docker-les` | **`none`** | `--cap-drop ALL`, `--read-only` | 64, 64 MB | Docker-socketen `:ro` |
| `skjold-backup` (hjemme) | host | standard (må lese alle filer) | 1024, 4 GB | `/mnt/user` `:ro` |
| `skjold-kontor` | `skjold` | `--cap-add MKNOD` som før, **uten** `no-new-privileges` | 4096, 4 GB | |

Alle har `--security-opt no-new-privileges=true`, unntatt Kontor: Collabora starter dokumentprosessene med
filrettigheter (`coolforkit`), og det stopper `no-new-privileges`.

**`--read-only`** (skrivebeskyttet rotfilsystem) er bare satt der vi vet at tjenesten ikke skriver utenfor mappene
sine (proxyene, oppdatereren, cloudflared i compose). De andre skriver til `/tmp`, hurtigbuffer eller `HOME` på steder
som ikke er kartlagt. Kan prøves én om gangen med `--read-only --tmpfs /tmp`.

**Grensene** er romslige, så de ikke stopper vanlig bruk. Dreper Docker en container med `OOMKilled`, øk `--memory`.

**Docker-socketen.** Den gir full kontroll over verten, også montert `:ro`. Nå:

- **Skjold Stack** får `skjold-docker-les`: en proxy ([wollomatic/socket-proxy](https://github.com/wollomatic/socket-proxy))
  uten nettverk, som bare svarer på `GET /containers/json`. Stack ser containerne, og kan ikke gjøre noe med dem.
- **Skjold Oppdaterer** får `skjold-docker-proxy`, som bare slipper gjennom det
  [`install/oppdaterer/src/docker.js`](../install/oppdaterer/src/docker.js) bruker:

  | Metode | Tillatt |
  |---|---|
  | GET | `/_ping`, `/version`, `/containers/json`, `/containers/<id>/json`, `/images/<ref>/json`, `/distribution/<ref>/json` |
  | POST | `/images/create`, `/containers/create`, `/containers/<id>/start`, `…/stop`, `…/rename`, `/networks/<nett>/connect` |
  | DELETE | `/containers/<id>`, `/images/<ref>` |

  Ingen `exec`, `volumes`, `build`, `swarm`, `plugins` eller `secrets`. På Unraid kan nye containere i tillegg bare få
  mapper under `/mnt`, `/var/run/skjold-docker-les` og `/var/run/tailscale` (`SP_ALLOWBINDMOUNTFROM`), ikke `/`,
  `/boot` eller Docker-socketen.
- Proxyene snakker med appen gjennom en unix-socket i en egen mappe (`/var/run/skjold-docker-*` på Unraid, et
  navngitt volum i compose) som bare den ene appen har montert. Ingen andre containere når dem.
- Oppdaterer-koden er ikke endret: den leser `DOCKER_SOCKET`, og Stack leser `DOCKER_SOCK`.
- **Portainer** (Proxmox-menyen) har fortsatt hele socketen. Bruk den bare på LAN, aldri gjennom en tunnel.

**Hvilke tjenester trenger internett?** Alle tjenestene med Skjold-adresse kjører cloudflared selv, så de må ut på
internett (Cloudflare, port 7844/443). De kan derfor ikke ligge på et internt nettverk.

| Tjeneste | Trenger ut | Vurdering |
|---|---|---|
| Databasene | Nei | **Internt nett (gjort)** |
| Docker-proxyene | Nei | **Uten nettverk (gjort)** |
| `skjold-bilder-ml` | Bare første gang (modellene fra Hugging Face) | Kan flyttes til et internt nett etter nedlastingen, med `docker network connect`/`disconnect`. Ikke gjort, for nye modeller må lastes ned |
| `skjold-oppdaterer` | Nei (Docker henter imagene) | Ligger på `skjold` fordi appene må nå den. Kunne vært et eget internt nett med appene; ikke gjort, for appene trenger `skjold` uansett |
| Drive, Skriv, Notat, Kontor | Tunnelen | Utover tunnelen trenger de ikke internett (Notat: Ollama og SMB på LAN) |
| Musikk, Media, Bilder, Navidrome, Lyrion | Tunnelen, metadata, podkaster, YouTube, radio, kart | Må ut |

En brannmur på utgående trafikk per container (bare Cloudflare og noen få adresser) er neste steg, men krever
regler i Unraid sin iptables eller en egen proxy, og er ikke gjort.

### 4.3 Nettverket hjemme (Unraid)

Anbefalt, for hånd:

1. **Eget VLAN for serveren** (og et for IoT og gjester). Brannmur i ruteren: klienter → Unraid bare på portene til
   tjenestene, SMB og web-UI; IoT og gjester → Unraid ingenting (Lyrion unntatt hvis høyttalerne er der).
2. **Ingen portvideresending** i ruteren. Alt utenfra går gjennom tunnelene eller Tailscale. Aldri SMB (445),
   Unraid-UI, SSH eller Lyrion mot internett. **Unraid Connect → Remote Access**: av, eller bare via Tailscale.
3. **SMB:** ingen delinger som *Public*. Bruk *Secure* (alle leser, utvalgte skriver) eller *Private*. Delinger som
   klienter bare leser (filmer, musikk for TV-en), gi brukerne **Read-only** under **Shares → SMB User Access**.
   Ransomware på en PC kan bare kryptere det PC-en kan skrive til. Delingene med backupene (arkivet til Skjold Backup
   hjemme og den lokale nattkopien, f.eks. `backup`) skal **ikke** deles over SMB (Export: *No*). `sjekk-sikkerhet.sh`
   sier fra, og sier også fra hvis hyttas nøkkel i `authorized_keys` mangler lesetilgangen (`skjold-les`).
4. **Unraid-innlogging:** sterkt passord for root, SSH bare med nøkkel (Settings → Management Access), og web-UI med
   HTTPS.
5. **Lyrion:** sett passord (Innstillinger → Avansert → Sikkerhet). Den har vertens nettverk og plugins.
6. **Publiserte porter:** det som bare brukes via Skjold-adressen (f.eks. Stack, Notat), trenger ingen port på Unraid.
   Fjern porten i malen hvis du ikke bruker den hjemme.
7. **Drive Lager:** velg én share, ikke hele `/mnt/user` (malen krever nå at du velger).

### 4.4 Hytta: Tailscale og Proxmox

- **Tailscale-ACL** ([acl.hujson](../install/tailscale/acl.hujson)): `tag:hytte-backup` → `tag:hjem` på 22, 4747, 4748.
  `tag:hjem` → `tag:hytte-backup` bare 8091 (vakten for reserven; 8090 til vakten er flyttet) og 4747/4748 (Musikk-klyngen). Ikke SSH, ikke
  SMB, ikke Proxmox. Bruker du ikke reserven: ingenting.
- **Proxmox-brannmur** (`proxmox.sh` → brannmur): Skjold Backup-LXC-en tar bare imot nettsiden (8090) og
  reservetjenestene fra hjemmenettet på hytta, og Tailscale (UDP 41641). Valgfritt: ingen vei til andre maskiner på
  hytta-nettet. Trafikken *i* Tailscale-tunnelen styres av ACL-ene.
- **Proxmox selv:** web-UI (8006) og SSH bare fra hytta-nettet og dine enheter i Tailscale. Ikke i tailnetet hvis du
  ikke trenger det (`tag:hytte` når ingenting fra hjem).

### 4.5 Nøklene mellom hjem og hytte

- **Hytta → Unraid (SSH)** har bare **lesetilgang**. Skjold Backup lager linjen selv (Innstillinger → Sikkerhet →
  **Kopier til Unraid**, eller veiviseren): `restrict,no-pty,from="<hyttas Tailscale-IP-er>",command="…"` med et lite
  skript som bare slipper gjennom lesing (liste, tar, sjekksum, `rsync --sender`, databasekopier fra
  `skjold-*`-containere). Ikke `rm`, ikke `docker stop`, ikke skriving. Lim den inn under **Users → root → SSH
  authorized keys** på Unraid (i stedet for den gamle nøkkelen). Hele oppsettet: [backup/SIKKERHET.md](../backup/SIKKERHET.md#1-bare-henting-og-bare-lesing-hjemme).
  `sjekk-sikkerhet.sh` sier fra om nøkler uten `from=`.
- **Reserven trenger ikke root hjemme lenger.** Databasekopiene går gjennom det faste skriptet, gjerdet erstattes av
  vakten, og «Gi tilbake» gjøres av hjem (`install/backup/skjold-hent-tilbake.sh`, med en engangskode fra hytta).
- **Egne nøkler per retning og formål.** Hytta har sin nøkkel til Unraid. Unraid har **ingen** nøkkel til hytta.
  Reservenøkkelen (vakten) og Skjold Cloud-nøkkelen er egne nøkler, og kan byttes hver for seg.
- **Skjold Cloud-nøkkelen** (`SKJOLD_CLOUD_KEY`) står i alle containerne. Den kan koble nye servere til kontoen din.
  Bytt den hvis en container er tatt over (hjem.skjold-lab.com/cloud).

## 5. Ransomware: backupene

Hele bildet (Skjold Backup gjør sin del, se [Skjold Backup](produkter/skjold-backup.md) og
[Backup](produkter/backup.md)):

| Lag | Hva | Beskytter mot |
|---|---|---|
| **Pull, ikke push** | Skjold Backup på hytta *henter* fra Unraid over SSH. Unraid har ingen nøkkel og ingen vei til hytta (ACL + brannmur) | Ransomware hjemme kan ikke nå backupene |
| **Separate nøkler** | Én nøkkel per retning og formål (4.5). Ingen delte passord mellom hjem og hytte | Ett lekket passord åpner ikke alt |
| **Snapshots som ikke kan slettes** | Versjonene på hytta er uforanderlige: Skjold Backup kan legge til, men ikke slette eller endre før de er utløpt (håndheves under Skjold Backup, f.eks. ZFS-snapshots på Proxmox-verten som LXC-en ikke kan røre) | En angriper som tar over Skjold Backup, eller en kryptert kilde som synkes over |
| **Oppbevaring** | Daglige, ukentlige og månedlige versjoner. Flere uker tilbake | Kryptering som oppdages sent |
| **Frakoblet kopi** | En USB-disk på hytta som bare monteres mens jobben går (og ellers er avmontert, helst strømløs), eller en disk som byttes og tas med | Alt som er på nett samtidig, også en angriper med root på hytta |
| **Lokal kopi hjemme** | Nattkopien til `LOKAL_BACKUP_DIR` og Skjold Backup hjemme | Rask gjenoppretting. Papirkurv (30 dager) og vakt mot masseendringer, men **ikke** vern mot en angriper med root: den er på samme maskin |
| **Varsling** | Skjold Backup varsler når en jobb feiler. Følg med på uvanlig store endringer i en jobb | At noe er galt før de gode versjonene er utløpt |

Slik er det gjort i Skjold Backup (detaljene, testene og hva som gjenstår: [backup/SIKKERHET.md](../backup/SIKKERHET.md)):

- **Pull og lesetilgang:** hyttas nøkkel hjemme kan bare lese (tvungen kommando, `from=`, `restrict`).
- **Uforanderlige versjoner:** skrevet én gang, skrivebeskyttet, og bare oppryddingen sletter, etter versjonslåsen
  (standard 7 dager). Kortere lagring, kortere lås og å slå av vakten krever slette-PIN, passkey eller passord.
- **Snapshots på verten:** `backup/install.sh` legger arkivet i et eget ZFS-datasett og setter opp sanoid på
  Proxmox-verten (48 timer, 30 dager, 8 uker, 6 måneder). LXC-en har ikke `zfs` og kan ikke slette dem.
- **Vakten:** ser en jobb ut som løsepengevirus (kjente endelser, løsepengebrev, stor andel endret, nye endelser,
  tekstfiler som plutselig er tilfeldige bytes), lagres versjonen bare til side, forrige står urørt, du får varsel
  (Unraid/ntfy), og jobben står til du har godkjent (med bekreftelse) eller forkastet.
- **Kald kopi:** `skjold-kaldkopi` på verten kopierer arkivet hver søndag til en USB-disk merket `SKJOLD-KALD` (montert
  bare mens den kopierer, slått av etterpå).

**Test gjenoppretting** av en database og noen filer fra hytta minst to ganger i året.

Filene i Skjold Drive er spesielt utsatt: Drive må kunne skrive alle filene, og versjonene ligger på samme disk.
Bare backupen på hytta (og den frakoblede kopien) beskytter dem.

## 6. Sjekken

`install/sjekk-sikkerhet.sh` på Unraid (som root). Den leser bare, og viser: containere som kjører som root, har
Docker-socketen, er privilegerte eller mangler `no-new-privileges`, `--cap-drop` og grenser; mapper for
filmer/musikk/bilder med skrivetilgang; databaser utenfor et internt nettverk; publiserte porter; maler uten
herding; SMB-delinger som er *Public*; SSH-nøkler uten `from=`. Avslutter med 1 hvis noe bør fikses.

Kjør den etter endringer, og gjerne månedlig fra User Scripts (`bash … --kort`).

## 7. Resterende risiko

- **Oppdatereren kan fortsatt lage containere.** Proxyen ser ikke inn i forespørselen utover mappene: en angriper
  som tar over oppdatereren, kan lage en privilegert container. Oppdatereren er ikke på internett og har et lite API.
- **Vakten på hytta:** har nå en egen port, **8091** (bare vakten, «Gi tilbake» og Skjold Musikk). Pek
  `SKJOLD_RESERVE_VAKT` i Drive, Bilder og Stack på `:8091`, og fjern 8090 fra ACL-en for `tag:hjem` når det er gjort.
  Rutene finnes fortsatt på 8090 så lenge eldre oppsett trenger dem. Se [backup/SIKKERHET.md](../backup/SIKKERHET.md).
- **Hytta kan lese alt under `/mnt/user` hjemme** (og databasene i `skjold-*`-containerne). Det er jobben dens, men
  den som tar over hytta, kan lese det samme. Ikke skrive eller slette.
- **Drive-filene og bildene** kan krypteres av den som tar over Drive eller Bilder. Bare backupen hjelper.
- **Bot Fight Mode** kan stoppe egne skript og enheter, og kan ikke unntas på Free (`herd.sh --uten-botkamp`).
- **Images med `:latest`** fra registre vi ikke eier (Postgres, Lyrion, socket-proxy). Navidrome er låst (versjon og digest) i
  `musikk/Dockerfile`. Lås til versjon
  hvis du vil styre oppdateringene selv.
- **Imagene som kjører som root** (Media, Skriv, Stack, Bilder-ML, Lyrion). Navidrome kjører nå som `node` inni Skjold Musikk. Rettighetene er
  redusert, men en egen bruker i imaget er bedre. Endres i Dockerfilene i tjenestenes egne repoer (Skriv, Notat og
  Stack hentes fortsatt fra de gamle repoene) sammen med en `chown` i oppstarten, så eksisterende data ikke låses.

## 8. Rekkefølgen for eieren

1. **Cloudflare:** lag API-nøkkelen, kjør `herd.sh --dry-run`, så `herd.sh`. Test appene og Skjold-enhetene.
2. **Unraid:** `docker network create --internal skjold-db`. Flytt databasene, koble appene til (Post Arguments),
   hent ny `skjold-nattkopi.sh` i User Scripts.
3. **Unraid:** legg inn `skjold-docker-les` og `skjold-docker-proxy`, og bytt Stack og Oppdaterer over til dem.
4. **Unraid:** Extra Parameters fra malene, én container om gangen.
5. **Unraid:** `sjekk-sikkerhet.sh`, og fiks det som står med ✗.
6. **Tailscale:** ACL-ene og taggene. Test en backupjobb fra hytta og at Unraid **ikke** når hytta på 22.
7. **Hytta:** `proxmox.sh` → brannmur. Test nettsiden til Skjold Backup fra hytta-nettet.
8. **SSH-nøkkelen** fra hytta: bytt den ut med linjen fra Skjold Backup (Innstillinger → Sikkerhet → Kopier til
   Unraid). «Test tilkobling» skal vise «bare lesing».
9. **Backup:** kjør `backup/install.sh` på Proxmox-verten igjen (ZFS-datasett, sanoid, kald kopi), sett slette-PIN, og
   sett inn en USB-disk merket `SKJOLD-KALD`. Test en gjenoppretting.
10. **Ruteren:** VLAN, ingen portvideresending, SMB-delingene.

## 9. Rulle tilbake

| Hva | Slik |
|---|---|
| Cloudflare | `bash herd.sh --angre`, eller slå av reglene i Security → WAF |
| En container starter ikke | Fjern det nye i **Extra Parameters** (grensene eller `--cap-drop`), **Apply** |
| Databasenettverket | **Network Type** tilbake til `skjold` for databasen, fjern Post Arguments i appen |
| Proxyene | Stack: stien `/var/run/docker.sock` → `/var/run/docker.sock` og `DOCKER_SOCK` tom. Oppdaterer: tilbake til `/var/run/docker.sock` og `DOCKER_SOCKET=/var/run/docker.sock` |
| Tailscale | Lim inn den gamle ACL-en (ta vare på den før du endrer) |
| Proxmox-brannmuren | CT → Firewall → Options → Firewall: No, eller gjenopprett `/root/skjold-brannmur-*.fw` |
| Compose | Hent den forrige versjonen av stack-fila og `docker compose up -d` |
