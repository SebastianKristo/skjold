# Reserve på hytta

Går hovedserveren hjemme ned (strøm eller nett), kan Proxmox-serveren på hytta ta over Skjold-tjenestene. De virker
da videre på de vanlige adressene (`drive.skjold-lab.com`, `bilder.skjold-lab.com` …). Når hjem er oppe igjen, sendes
endringene hjem, og hjem tar over igjen.

| Tjeneste | Med i reserven | Database | Filer som speiles |
|---|---|---|---|
| Skjold Drive | ja | SQLite (`drive.db`) | data-mappa og Drive-filene |
| Skjold Skriv | ja | SQLite (`kobling.db`) | data-mappa (dokumenter, figurer) |
| Skjold Notat | ja | Postgres (`marg`) | vedleggene |
| Skjold Bilder | ja | Postgres (`bilder`) | opplastingene og Immich-biblioteket (bare lesing) |
| Skjold Stack | ja | – (JSON-filer) | data-mappa |
| Skjold Musikk | ja, med sin egen klynge | SQLite, kopi hvert 10. s | musikkmappa (Synk → speil). Se [Skjold Musikk](#skjold-musikk) |
| Skjold Media | nei (filmer og serier er for store) | | |
| Skjold Cloud | trengs ikke (Cloudflare Worker) | | |

**Kort fortalt:**

- Skjold Backup på hytta kopierer databasene hvert 5. minutt og filene hvert 15. minutt fra hjem.
- Hytta tar over bare når flertallet av tre stemmer sier at hjem er borte, og ingen sier at hjem lever.
- I første versjon tar du over med knappen **Ta over nå**. Du får et varsel når hjem har vært borte i 5 minutter.
  Automatisk overtakelse finnes, men er av til du har testet.
- Tilbakeføringen er også en knapp: **Gi tilbake**.

## Slik henger det sammen

```
           Skjold-adressene (drive.skjold-lab.com …)
                         │
                  Cloudflare-tunnel  ── én tunnel per tjeneste, med en kobling (cloudflared) der tjenesten kjører
                    │            │
        ┌───────────┘            └────────────┐
   HJEM (Unraid)                         HYTTA (Proxmox, CT 103)
   skjold-drive, -bilder, …              Skjold Backup ── styrer reserven
   (cloudflared i hver tjeneste)          │   kopierer over Tailscale/SSH, stemmer, «Ta over», «Gi tilbake»
                                          │   vakten /api/reserve/vakt
                                          └─ Docker: docker-compose.reserve.yml (stoppet til hytta tar over)
```

- **Identiteten følger dataene.** Hver tjeneste har `instance_id`, `server_id`, `server_secret` og `tunnel_token` i
  sine egne data (Drive og Skriv i SQLite, Notat og Bilder i Postgres, Stack i `cloud.json`). Kopien på hytta har
  derfor de samme. Starter reservecontaineren, kobler cloudflared seg til *samme* tunnel som en ny kobling, og
  Cloudflare sender trafikken dit. Ingen endring i Skjold Cloud eller DNS trengs.
- **Reserve-modus** (`SKJOLD_RESERVE_STED=hytta`): tjenesten bruker koblingen i kopien som den er. Den kobler aldri til
  på nytt og melder ikke nye adresser til Skjold Cloud (det ville overskrevet adressene hjemme). `SKJOLD_CLOUD_KEY`
  settes ikke på hytta.
- **Skjold Backup på hytta styrer Docker lokalt.** Reservecontainerne kjører i samme LXC som Skjold Backup
  (CT 103), så Backup bruker `docker compose` direkte. Det er enklest og trygt: ingen SSH-nøkkel til Proxmox-verten,
  ingen `pct exec`, og ingen forskjell i uid-er mellom to LXC-er. Vil du heller ha Docker i en annen LXC, sett
  «Docker på hytta» til den noden (Backup bruker da SSH, og må ha nøkkelen sin der).

## Hvem leder: tre stemmer

Hytta spør hvert 20. sekund:

| Stemme | «Lever» | «Borte» | «Ukjent» |
|---|---|---|---|
| **Direkte** | hytta når hjem over SSH, eller Skjold Backup hjemme svarer | ingen av dem svarer | hjem-noden er ikke satt |
| **Tailscale** | koordineringsserveren ser hjem som pålogget | hjem er frakoblet | hytta selv er ikke pålogget Tailscale |
| **Skjold-adressene** | adressen svarer gjennom Cloudflare (en kobling er oppe et sted) | Cloudflare svarer 530: ingen kobling | ingen adresse, eller hytta når ikke Cloudflare |

**Regelen:** hytta kan ta over når minst **to** stemmer sier «borte», **ingen** sier «lever», og hytta selv har
internett (Skjold Cloud eller Cloudflare svarer). I tillegg må det ha vart i ventetiden (5 min).

**Hvorfor dette og ikke en lease hos Skjold Cloud?** En lease er det beste vitnet, men Skjold Cloud-workeren har ikke et
API for det ennå (se [forslagene](#forslag-til-skjold-cloud)). Stemmen fra Skjold-adressene er nesten like god, og
den finnes i dag: den spør akkurat den tingen vi vil beskytte. Svarer adressen, har tunnelen en kobling hjemme, og da
ville en overtakelse gitt to koblinger som begge skriver. Derfor er «lever» fra adressene alltid et veto.
Drive, Bilder og Stack sender også `x-skjold-sted` i hvert svar, så Backup ser om det er hytta selv som svarer.

### Feilsituasjoner

| Hva skjer | Stemmene | Resultat |
|---|---|---|
| Strømmen går hjemme | borte · borte · borte (530) | Varsel etter 5 min. «Ta over nå» virker |
| Nettet går hjemme, Unraid står på | borte · borte · borte | Som over. Hjemme kjører tjenestene videre på hjemmenettet; se [tilbakeføring](#tilbakeføring) |
| Tailscale-forbindelsen hjem–hytta brytes, begge har nett | borte · lever · lever | Ingen tar over |
| Hytta mister nettet | borte · ukjent · ukjent, og ingen internett | Ingen tar over |
| Cloudflare-tunnelen hjemme har falt, men Unraid svarer | lever · lever · borte | Ingen tar over (fiks hjem) |
| Tailscale henger etter og sier pålogget | borte · lever · borte | Venter til Tailscale er enig |
| Hjem kommer tilbake mens hytta leder | lever · … | Varsel «hjem er tilbake». Gjerdet stopper tjenestene hjemme. Hytta leder til du trykker «Gi tilbake» |

Du kan ta over uten flertall (skriv `TA OVER` i dialogen). Gjør det bare når du vet at hjem er nede.

## Kopiering hjem → hytta

Skjold Backup på hytta henter alt over SSH (samme nøkkel og noder som jobbene), bare mens hjem leder.

- **SQLite** (Drive, Skriv): `docker exec <container> …` lager en konsistent kopi inne i containeren hjemme
  (`sqlite3 .backup` hvis containeren har det, ellers `VACUUM INTO` med `node:sqlite`), og strømmer den til hytta.
  Kopien sjekkes (`PRAGMA quick_check`) før den erstatter den forrige. En ødelagt kopi godtas aldri.
- **Postgres** (Notat, Bilder): `docker exec <db-container> pg_dump -Fc` strømmes til hytta og sjekkes. Notat er én
  container (`skjold-notat`), så der er det den. Etter at kopien er lagt inn, startes `skjold-notat` på nytt (hytta
  ved overtakelse, hjem ved tilbakeføring), så den leser den nye databasen fra start. Skjold Bilder er også én
  container (`skjold-bilder`). Den legger kopien inn med `skjold-db-gjenopprett`, som setter serveren på pause mens
  databasen legges inn.
  *Valg:* jevnlig `pg_dump`, ikke strømmende replikering. Replikering ville gitt kortere tap, men krever
  replikeringsbruker, `pg_hba`, WAL-oppsett, base backup, forfremming ved overtakelse og en ny base backup *andre veien*
  ved tilbakeføring. Det er mye som kan gå galt for en hjemmeserver. Databasene til Notat og Bilder er små nok til at en
  dump hvert 5. minutt er billig. Det kan bli replikering senere.
- **Filene**: `rsync -a` fra mappene hjemme til `DEST_ROOT/reserve/<tjeneste>/<mappe>/`. Databasefilene og
  cache tas ikke med. Slettinger speiles ikke (tryggere; en slettet fil kan komme tilbake etter en overtakelse).
- **Tap ved overtakelse:** høyst det som ble skrevet siden siste kopi: databasene ca. 5 min, filene ca. 15 min.

```
DEST_ROOT/reserve/
  drive/   .kopi/drive.db   data/   filer/
  skriv/   .kopi/kobling.db data/
  notat/   .kopi/notat.pgdump   filer/
  bilder/  .kopi/bilder.pgdump  upload/  immich/
  stack/   data/
```

## Overtakelse

«Ta over nå» (eller automatikken):

1. Sjekker stemmene igjen. Uten flertall stopper den (med mindre du har skrevet `TA OVER`).
2. Sjekker at hver tjeneste har en kopi. Tjenester uten kopi startes ikke.
3. Lagrer at **hytta leder** (ny epoke) *før* noe startes. Fra nå sier vakten «hvil» til hjem.
4. **Gjerdet:** prøver å stoppe appene hjemme (`docker stop` over SSH). Svarer ikke hjem, går den videre.
5. Legger siste SQLite-kopi på plass, starter Postgres og legger inn dumpen (`dropdb`, `createdb`, `pg_restore`).
6. Starter containerne med `docker compose -f docker-compose.reserve.yml up -d …`. cloudflared kobler seg til tunnelen.
7. Varsler (Unraid-varsel og eventuelt webhook/ntfy).

«Test overtakelse» gjør steg 1–2 og sjekker Docker på hytta og hjemme, uten å endre noe.

## Hjem må ikke skrive mens hytta leder

To lag:

- **Gjerdet** (alle tjenester): mens hytta leder og når hjem, stopper Backup appene hjemme med `docker stop`, høyst
  én gang i minuttet. Det tar også Skriv og Notat, som ikke har vakten ennå. Databasecontainerne får stå.
- **Vakten** (Drive, Bilder og Stack): med `SKJOLD_RESERVE_VAKT` spør tjenesten Skjold Backup på hytta før den starter.
  Leder hytta, venter den (og svarer 503 på porten). Etter oppstart spør den hvert 30. sekund, og avslutter hvis et
  annet sted leder. Hjemme starter den likevel etter 120 s hvis vakten ikke svarer, så hjem virker når hytta er nede.

Etter et strømbrudd kan altså en tjeneste hjemme uten vakt (Skriv, Notat) være oppe i et par minutter før gjerdet
stopper den. Vakten i Skriv og Notat lukker det hullet (se [forslag](#forslag-til-skriv-og-notat)).

### Med lesetilgang hjemme (anbefalt)

Med linjen fra **Kopier til Unraid** ([backup/SIKKERHET.md](../backup/SIKKERHET.md)) kan hytta bare lese hjemme. Da:

- **Kopieringen** virker som før (databasekopiene går gjennom et fast skript, filene med `rsync --sender`).
- **Gjerdet** går ikke (`docker stop` avvises). Vakten i Drive, Bilder og Stack holder dem nede. For Skriv og Notat
  (uten vakt ennå): slå av **Autostart** for `skjold-skriv` og `skjold-notat` på Unraid, så de
  ikke starter av seg selv mens hytta leder.
- **«Gi tilbake»** gjøres av hjem: hytta stopper tjenestene sine, lager kopiene og viser en kommando med en
  engangskode. Kjør den på Unraid (`install/backup/skjold-hent-tilbake.sh`). Den tar ZFS-snapshot og kopi av det
  gamle først, henter endringene over Tailscale (port 8091), legger dem på plass uten å slette noe, starter
  tjenestene og melder fra. Hytta leder til hjem har meldt at det er ferdig.

Det under gjelder en nøkkel med full tilgang (eldre oppsett).

## Tilbakeføring

«Gi tilbake» (en knapp, ikke automatisk):

1. Sjekker at hjem svarer (Docker over SSH).
2. Ingen leder: tjenestene på hytta stoppes, og tjenestene hjemme stoppes (gjerdet).
3. **SQLite:** konsistent kopi på hytta (`VACUUM INTO`), den gamle databasen hjemme flyttes til
   `sikringMappe` (standard `/mnt/user/appdata/skjold-reserve-sikring`), og kopien legges på plass med samme eier.
4. **Postgres:** `pg_dump` på hytta, en sikringsdump av databasen hjemme, så `dropdb`/`createdb`/`pg_restore` hjemme.
5. **Filene:** `rsync --update` hytta → hjem, uten sletting (filer slettet på hytta blir liggende hjemme).
6. Lagrer at **hjem leder** (ny epoke), og starter tjenestene hjemme (`docker start`).
7. Feiler noe underveis, leder hytta videre og starter tjenestene sine igjen. Du får et varsel.

**Hvorfor en knapp?** Tilbakeføringen overskriver databasene hjemme. Gjør du den mens hjem ikke er helt oppe (array
som starter, Docker som ikke er klar), kan det gå galt. En knapp lar deg velge et rolig tidspunkt, og tjenestene er nede
noen minutter. Det som ble skrevet hjemme i minuttene før strømbruddet (og ikke kom med i siste kopi), eller på
hjemmenettet mens nettet var nede, ligger i sikringen.

## Immich

Bilder trenger Immich-*filene*, ikke Immich selv. Mappa Immich lagrer i (den Bilder har som `/immich`) speiles til
`bilder/immich/` på hytta og monteres som `/immich` (bare lesing). Immich kjører ikke på hytta. Bruker du `/bibliotek`
eller `/external` i Bilder hjemme, legg dem til som egne mapper (de er ikke med som standard). Uten ML-tjenesten på hytta
virker alt unntatt ansikter, ting og smart søk på nye bilder (`COMPOSE_PROFILES=ml` slår den på).

## Skjold Musikk

Musikk har allerede en klynge med leder og reserve ([musikk/docs/reserve-servere.md](../musikk/docs/reserve-servere.md)):
reserven kjører hele tiden, henter en kopi av databasen hvert 10. sekund og tar over selv. Derfor styres ikke Musikk av
«Ta over nå»-knappen, men den er med i reserven på hytta:

- `docker-compose.reserve.yml` har `musikk` (profilen `musikk`), med Navidrome inni. Den kjører **hele tiden** på hytta
  som reserve i klyngen (`KLANG_CLUSTER_NODE=hytta`). Navidrome bruker `reserve/musikk/navidrome/` som før.
  **Fra to containere til én:** i `/opt/skjold-reserve`, hent compose-fila på nytt, så `docker stop skjold-navidrome &&
  docker rm skjold-navidrome` og `docker compose -f docker-compose.reserve.yml up -d musikk`. Dataene blir liggende, og
  `http://navidrome:4533` i klyngen virker videre (den peker inn i containeren).
- Musikkfilene speiles av Skjold Backup (Synk → Ny speiling, «Musikk til Skjold Musikk») til `reserve/musikk/musikk/`.
  Musikk som lastes ned på hytta mens den leder, sendes hjem («Send tilbake») når hjem tar over igjen.
- **Skjold-adressen og flisen:** lederen starter tunnelen fra Skjold Cloud med koblingen i databasen. Kopien har samme
  kobling, så når hytta blir leder, går `musikk.skjold-lab.com` til hytta, og hytta melder adressene sine til
  Skjold Cloud (flisen peker hit). Når hjem tar over igjen, gjør hjem det samme. Ingen egen Cloudflare-token trengs.
- Reserve-siden i Skjold Backup viser hvem som leder Musikk.

**Hvorfor tok ikke hytta over da Musikk ble stoppet hjemme?** Unraid-malen startet Skjold Musikk *uten* klynge
(ingen `KLANG_CLUSTER_*`, og port 4748 var ikke åpen), og det kjørte ingen Musikk på hytta. Da finnes det ingen reserve.

**Slik setter du det opp (eieren):**

1. Lag en klyngenøkkel: `openssl rand -hex 32`.
2. **Hjemme (Unraid):** Docker → `skjold-musikk` → Edit → *Show more settings*: **Klynge-port** `4748`,
   **Klynge: dette stedet** `hjem`, **Klynge: alle stedene**
   `hjem=http://<unraid-ts-ip>:4748|http://<unraid-ts-ip>:4747,hytta=http://<hytta-ts-ip>:4748|http://<hytta-ts-ip>:4747`
   og **Klynge: nøkkel**. Hent malen på nytt først hvis feltene mangler (install/unraid/README.md, steg 2). Apply.
3. **På hytta:** kjør `install/proxmox.sh` → **Reserve på hytta**, og svar på spørsmålene om Skjold Musikk (nøkkelen, IP-en
   hjemme, Navidrome-passordet). Det skriver `KLANG_CLUSTER_*` og `COMPOSE_PROFILES=musikk` i `/opt/skjold-reserve/.env`
   og starter `skjold-musikk` (med Navidrome inni). (For hånd: fyll inn delen «Skjold Musikk» i `.env` fra
   `install/compose/.env.reserve.example`, og kjør `docker compose -f docker-compose.reserve.yml up -d`.)
4. **Skjold Backup på hytta:** Synk → **Ny speiling** fra Unraid-noden, musikkmappa hjemme, til
   `/mnt/unraid/reserve/musikk/musikk`, «Hvert 15. min», **Musikk til Skjold Musikk** på, «Speil slettinger» av.
5. **Skjold Backup på hytta:** Innstillinger → **Skjold Musikk**: `http://127.0.0.1:4748` og klyngenøkkelen → «Lagre og test».
6. Åpne `http://<hytta>:4533` én gang og sjekk at Navidrome har brukeren `admin` med samme passord som hjemme.
7. Test: stopp `skjold-musikk` hjemme. Med to steder (hjem og hytta) er det ikke flertall, så hytta tar over **alene etter
   ca. 3 minutter**. Start den hjemme igjen: etter ca. 2 minutter er hjem leder igjen.

**Merk:** med bare to steder kan en nettverksdeling (begge på nett, men de når ikke hverandre over Tailscale) gi to
ledere i Musikk etter 3 minutter. Et tredje sted i klyngen løser det, eller at Musikk spør vakten i Skjold Backup
(`hjemBorte` i `/api/reserve/vakt`) før den tar over alene. Det siste er et forslag til Skjold Musikk (`musikk/`).

## Oppsett

**Hjemme (Unraid):** se [Reserve på hytta – hjemme](../install/unraid/README.md#reserve-på-hytta).
Kort: Skjold Backup på hytta må nå Unraid over SSH (som for jobbene), og Drive, Bilder og Stack får
`SKJOLD_RESERVE_VAKT` og `SKJOLD_RESERVE_NOKKEL` (valgfritt, men anbefalt).

**På hytta (Proxmox):** `install/proxmox.sh` → **Reserve på hytta**. Det slår på nesting i Skjold Backup-LXC-en,
installerer Docker, legger `docker-compose.reserve.yml` og `.env` i `/opt/skjold-reserve` og henter imagene (uten å
starte dem). Fyll inn `NOTAT_HEMMELIGHET` (samme som hjemme). Se [install/README.md](../install/README.md#reserve-på-hytta).

Så, i Skjold Backup på hytta → **Reserve**:

1. **Hjem (SSH-node):** Unraid-noden (samme som jobbene bruker).
2. Slå på tjenestene. Under **Endre** står mappene hjemme (standard: Unraid-malene) og Skjold-adressen.
3. **Reserve på.** Første kopi tas med en gang. **Kopier nå** tar en ny.
4. **Varsel-URL** (valgfri): en ntfy-adresse eller webhook. Unraid-varsler virker ikke når Unraid er nede.
5. **Test overtakelse.**

## Test det

1. Vent til alle tjenestene har kopi (Reserve-siden).
2. Hjemme: stopp `skjold-drive` og trekk ut nettverkskabelen (eller stopp Tailscale og tunnelen). Etter 5 min kommer
   varselet. Trykk «Ta over nå». `drive.skjold-lab.com` virker igjen etter et minutt.
3. Sett kabelen i igjen. Varselet «hjem er tilbake» kommer, og gjerdet stopper tjenestene hjemme.
4. Trykk «Gi tilbake». Endringene fra hytta er hjemme, og hjem leder.

Testene i repoet: `cd backup && node --test tests/` (valget av leder, overtakelse og tilbakeføring med falsk hjem og falsk
docker, ekte SQLite og to midlertidige Postgres-klynger), `drive/server` og `bilder/server` (`npm test`) og
`stack` (`node --test test/`).

## Ikke ferdig ennå

- Automatisk tilbakeføring (bevisst en knapp i første versjon).
- Vakten i Skriv og Notat (gjerdet dekker dem, med et par minutters hull etter et strømbrudd hjemme).
- Strømmende Postgres-replikering (pg_dump hvert 5. minutt i dag).
- Slettinger speiles ikke hjem → hytta eller tilbake.
- Lease hos Skjold Cloud som fjerde stemme (krever endring i workeren).
- Reserve for flere steder enn én hytte.
- Skjold Musikk med to steder: ingen tredje stemme ennå (se [Skjold Musikk](#skjold-musikk)).

## Forslag til Skjold Cloud

Workeren ligger i `pult-forsterker` (`skjold/sky/src/index.js`). Forslag:

1. **Lease per tjeneste** – den beste stemmen, og et ekte gjerde:
   `POST /api/cloud/servers/<id>/lease { sted, epoke, ttl }` med `server_id:server_secret` (Basic). Gir 200 med
   `{ sted, epoke, utløper }` hvis ingen annen har en gyldig lease, ellers 409 med den som har den. Hjem fornyer hvert
   30. sekund (ttl 90 s). Hytta kan bare ta over når leasen er utløpt, og vakten i tjenestene sjekker leasen ved
   oppstart. Overtakelse øker epoken, så en gammel leder kan ikke fornye.
2. ~~**`GET /api/cloud/servers/<id>/naboer?kind=skjold-backup`**~~ **Laget** (sammen med tjenestetoken): Skjold Backup
   bruker det i nedtrekkslista over backupstedene og til å finne Skjold-tjenestene. Se [tjenestetoken.md](tjenestetoken.md).
3. **Antall koblinger i tunnelen** i `GET /api/cloud/servers/<id>` (fra Cloudflare `cfd_tunnel/<id>/connections`), så
   Skjold Backup kan se *hvor* koblingene er, ikke bare at adressen svarer.

## Forslag til Skjold Musikk (`musikk/`)

- Før «tar over alene» (ingen flertall): spør `GET <Skjold Backup>/api/reserve/vakt?tjeneste=musikk&sted=<node>` med
  `x-skjold-reserve` og ta bare over når `hjemBorte` er `true`. Da blir Skjold Backup tredje stemme med to steder.
- Les `SKJOLD_LOCAL_URL` (som Drive og Bilder), så adressen som meldes til Skjold Cloud er vertens, ikke containerens.

## Forslag til Skriv og Notat

Endres i `latex-editor` og `notat-program`, så hentes de hit (`scripts/hent-fra-gamle-repoer.sh`):

- **Vakten:** kopier `stack/reserve.js` (CommonJS) eller `drive/server/src/reserve.ts`. Kall `ventPåLedelse` før
  serveren lytter, og `vakt(...)` etterpå (avslutt prosessen ved «hvile»). Tjenestenavn: `skriv` og `notat`.
- **Reserve-modus i Skjold Cloud-koblingen** (`skriv/apps/server/src/cloud.js`, `notat/server/skjold.js`): når
  `SKJOLD_RESERVE_STED=hytta`, ikke kall `pair/auto` og ikke `PUT /api/cloud/servers/<id>`; start bare tunnelen fra den
  lagrede koblingen.
- **`x-skjold-sted`** i alle svar når `SKJOLD_RESERVE_STED` er satt.
- **Notat:** koblingen er kryptert med `MARG_SECRET`, så reserven må ha den samme (`NOTAT_HEMMELIGHET` i
  `/opt/skjold-reserve/.env`).
