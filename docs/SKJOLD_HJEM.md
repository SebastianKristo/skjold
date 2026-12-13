# Skjold-hjem – steder, hovedenhet og reserve via Cloudflare

Mål: én innlogging i appen (iOS/Android) og web-UI-et gir tilgang til alle Skjold-enheter, gruppert i **steder** (Hjem, Hytta …).
Øverst i appen/web-UI-et er en **stedsvelger** (meny som bytter sted). Hvert sted har en **hovedenhet** (valgt av brukeren) og en
**reserveliste**. Hovedenheten er stedets kontaktpunkt mot skyen; går den offline, tar neste i reservelista over til hovedenheten er
tilbake (automatisk tilbakefall).

## Deler
1. **Sky** – Cloudflare Worker `skjold-hjem` (mappe `skjold/sky/`), én Durable Object per sted (`Sted`), D1/KV ikke nødvendig.
   Adresse: `https://hjem.skjold-lab.com` (Worker-rute). Brukerinnlogging: Cloudflare Access foran hele domenet
   (Worker leser `Cf-Access-Authenticated-User-Email`; lokalt/test: header `X-Skjold-User`).
   Enheter går utenom Access på `/enhet/*` og autentiseres med egen enhetsnøkkel.
   - `/` er **Skjold Cloud-dashbordet**: appene, tjenestene, hjemmene, koblede servere og kontoen.
   - `/lyd/` er **fjernstyringen av høyttalerne** (web-UI-et fra `skjold/app`, det samme som på enheten).
     `/lyd/?sted=<id>` åpner et bestemt hjem. Gamle lenker (`/?snarvei=`, `/?host=`, `/?kiosk=1`, `/index.html`,
     `#sanglek-spiller` på roten) sendes hit. `/cloud` sender til `/`.
   - Appene (iOS, Android) og enhetene bruker bare `/api/*`, `/enhet/*` og `/konto`, så de berøres ikke.
2. **Enhet** – `pi/ki_amp_daemon.py`: modul «sky» som holder én WebSocket ut til skyen, svarer på relé-forespørsler mot sitt
   eget API, og (når den er aktiv hovedenhet) også videresender til andre Skjold-enheter på samme LAN (oppdaget via mDNS).
3. **Klienter** – web-UI (`skjold/app`), iOS (`skjold/ios`), Android (`skjold/android`): stedsvelger + bruk av skyens API når
   enheten ikke nås direkte på LAN.

## Datamodell (i `Sted`-objektet, lagret i Durable Object storage)
```json
{ "id": "st_ab12", "navn": "Hytta", "eier": "navn@epost",
  "medlemmer": ["navn@epost"],
  "enheter": [ {"id": "<daemon id = hostname>", "navn": "Skjold Core", "produkt": "core", "rom": "Stue",
                "noekkelHash": "sha256…", "lagtTil": 1730000000} ],
  "hoved": "<enhets-id>", "reserve": ["<id>", "<id>"] }
```
Brukerens liste over steder: Durable Object `Konto` per e-post (`idFromName(epost)`) med `{steder: [{id, navn}]}`.

## Rolle: aktiv hovedenhet
- Skyen kjenner hvilke enheter som har åpen WebSocket.
- **Aktiv hovedenhet** = `hoved` hvis tilkoblet, ellers første tilkoblede i `reserve`, ellers første tilkoblede enhet.
- Ved endring sender skyen `{"t":"rolle","aktiv":"<id>","hoved":"<id>"}` til alle enheter i stedet. Bytte skjer straks når
  en enhet kobler fra (WebSocket close / ingen ping på 45 s) eller hovedenheten kobler til igjen (tilbakefall).
- Forespørsel til en enhet: rett til enheten hvis den er tilkoblet; ellers via aktiv hovedenhet (`via`), som prøver LAN-adressen.

## API for klienter (bak Access) – alle svar JSON
| Metode | Sti | Hva |
|---|---|---|
| GET | `/api/hjem/steder` | `[{id, navn, rolle:"eier"\|"medlem", enheter, online}]` |
| POST | `/api/hjem/steder` `{navn}` | nytt sted |
| PATCH | `/api/hjem/steder/{sted}` `{navn?, hoved?, reserve?}` | endre navn / hovedenhet / reserve |
| DELETE | `/api/hjem/steder/{sted}` | slett sted (bare eier) |
| GET | `/api/hjem/steder/{sted}/enheter` | `[{id, navn, produkt, rom, online, aktivHoved, hoved, reserveNr, lan, sist}]` |
| POST | `/api/hjem/steder/{sted}/kobling` | `{kode:"K7Q2XM", utloper}` – sekssifret kode (gyldig 10 min) som tastes inn på enheten |
| DELETE | `/api/hjem/steder/{sted}/enheter/{id}` | fjern enhet |
| ANY | `/api/hjem/steder/{sted}/enheter/{id}/api/...` | **relé** til enhetens eget API (`/api/status`, `/api/volume` …), samme svar som lokalt |
| GET | `/api/hjem/steder/{sted}/enheter/{id}/api/events` | SSE fra enheten via relé |
| GET | `/` | web-UI-et (samme bygg som på enhetene), som da bruker relé-stiene |

## Enhet ↔ sky (WebSocket `wss://…/enhet/ws`)
- Kobling første gang: `POST /enhet/kobl {kode, id, navn, produkt}` → `{sted, noekkel}`; enheten lagrer `noekkel` i
  `/var/lib/ki-amp/sky.json` (0600). Deretter `GET /enhet/ws` med `Authorization: Bearer <id>.<noekkel>` (Upgrade: websocket).
- Meldinger (JSON, én per ramme):
  - sky → enhet: `{"t":"req","rid":"…","m":"GET","p":"/api/status","h":{…},"b":"<base64>|null","til":"<id>"}` (`til` ≠ egen id
    ⇒ enheten er hovedenhet og skal videresende til `til` på LAN)
  - enhet → sky: `{"t":"res","rid":"…","s":200,"h":{"content-type":"application/json"},"b":"<base64>"}`
  - SSE: sky → `{"t":"sub","rid":"…","p":"/api/events","til":"<id>"}`, enhet → `{"t":"ev","rid":"…","d":"<data-linje>"}` …,
    sky → `{"t":"unsub","rid":"…"}`
  - `{"t":"hei","id","navn","produkt","versjon","lan":[{id,navn,ip,port,produkt}]}` ved tilkobling og når LAN-lista endres
  - `{"t":"ping"}` / `{"t":"pong"}` hvert 20. s; `{"t":"rolle",…}` fra skyen
- Enhetens lokale API: `GET/POST /api/sky` – `{koblet, sted, stedNavn, aktivHoved, erHoved, tilkoblet}`;
  `POST /api/sky {kode}` kobler til, `POST /api/sky {koble_fra:true}` kobler fra.

## Klienter: stedsvelger
- Øverst (web: header ved enhetsnavnet; app: tittel på Hjem/Rom) en meny «Hjem ▾» som lister steder fra `/api/hjem/steder`
  pluss «Dette nettverket» (LAN-oppdagelse som i dag). Valgt sted huskes.
- Romlisten viser stedets enheter (online/offline), med merke «Hoved» og «Reserve 1/2 …», og «aktiv» på den som er
  kontaktpunkt nå. I Innstillinger → Steder: gi nytt navn, velg hovedenhet, sorter reserveliste, legg til enhet (vis kode),
  fjern enhet, lag/slett sted.
- Er enheten på samme LAN (svarer på sin lokale adresse) brukes den direkte; ellers relé via skyen.

## Presiseringer fra implementasjonen (`skjold/sky`, `pi/ki_amp_daemon.py`)
Disse utfyller tabellene over; ingen stier eller meldingstyper er endret.
- **Enhetsnøkkel**: `noekkel` har formen `<sted>.<64 hex>` (32 tilfeldige byte). Da finner `/enhet/ws` stedet rett fra
  `Authorization: Bearer <id>.<noekkel>` uten egen indeks. Skyen lagrer bare SHA-256 av hele `noekkel`.
  `/enhet/kobl` svarer `{sted, stedNavn, noekkel}`. Ny kobling av samme id erstatter nøkkelen. Første enhet blir `hoved`.
- **Koblingskode**: `POST …/kobling` → `201 {kode, utloper}` der `utloper` er ISO-tid. Tegn `A–Z`/`2–9` uten `I O 0 1`,
  engangs, 10 min. En tredje Durable Object `Koder` (navn «koder») holder kode → sted.
- **`GET /api/hjem/steder`**: `enheter` = antall enheter, `online` = antall tilkoblet (0 = ingen). I tillegg `hoved`,
  `reserve`, `aktiv` og `medlemmer`. `POST`/`PATCH` svarer med samme objekt for stedet.
- **`GET …/enheter`**: `lan` = `{ip, port, via}` når en tilkoblet enhet har sett den på LAN-et (`via` = den som så den),
  ellers `null`; `reserveNr` er 1-basert eller `null`; `sist` = Unix-sekunder; i tillegg `versjon`.
- **Relé**: skyen sender `req`/`sub` rett til enheten om den er tilkoblet, ellers til aktiv hovedenhet med `til` satt.
  Mål kan være en registrert enhet eller en enhet som står i en tilkoblet enhets `lan`-liste. Feil: `404` ukjent enhet,
  `503` ingen enhet på stedet er tilkoblet, `504` ikke svar på 25 s, `502` enheten koblet fra underveis. Svaret har
  headeren `x-skjold-via: <id>`. Feil-JSON fra skyen er `{"feil": "…"}`.
- **Enheten** slipper bare gjennom stier under `/api/` og avviser endring av `/api/sky` via skyen (403), så skyen ikke kan
  koble enheten fra. Videresending til LAN går bare til enheter funnet med mDNS (ingen vilkårlige adresser).
- **SSE-slutt**: når strømmen fra enheten tar slutt sender enheten `{"t":"res","rid":"…","s":204}`; skyen lukker da
  strømmen mot klienten (klienten kobler til på nytt). Leser ikke klienten lenger, sender skyen `unsub`.
- **Liv**: enheten sender `{"t":"ping"}` (nøyaktig denne teksten – skyen svarer `{"t":"pong"}` uten å vekke objektet) hvert
  20. s; skyen sender også `ping` hvert 30. s og kobler fra etter 45 s uten livstegn. Enheten kobler til på nytt etter
  60 s uten melding fra skyen, med pause 2 → 60 s.
- **WebSocket-lukkekoder fra skyen**: 4000 ingen ping, 4001 enheten fjernet, 4002 sted slettet, 4003 ny nøkkel,
  4004 ny tilkobling for samme id.
- **`/api/sky`** (enheten) svarer også `url`, `id` og `feil` (siste tilkoblingsfeil). `POST {kode, url?}` – `url`
  overstyrer `KI_AMP_SKY_URL` (test). `/api/status` har `sky: {koblet, sted, erAktivHoved}`.

## Automatisk innmelding av enheter på samme nett
Målet er at en enhet som først er med i et sted, alltid kan nås fra `https://hjem.skjold-lab.com`, og at du bare trenger
å taste kode på **den første** enheten i hvert hjem.

- Den aktive hovedenheten melder LAN-lista si til skyen i `hei`. For hver Skjold-enhet der som ikke er med i stedet,
  lager skyen en vanlig koblingskode og sender `{"t":"inviter","til":"<id>","kode":"K7Q2XM"}` til hovedenheten.
- Hovedenheten leser `GET /api/sky` på enheten (bare adresser mDNS har funnet). Er enheten ledig, sender den
  `POST /api/sky {"kode","auto":true,"url"}`. Enheten melder seg så inn selv med `/enhet/kobl` og får **egen nøkkel og
  egen forbindelse** til skyen. Den er dermed ikke avhengig av at hovedenheten er på.
- En enhet som alt er med i et sted, blir aldri flyttet: hovedenheten sender ikke koden, og enheten selv svarer `409` på
  `auto`. En kode du taster inn selv, flytter fortsatt enheten.
- Fjerner du en enhet fra stedet, huskes den som `utelatt` og meldes ikke inn igjen. Taster du kode på den, er den med igjen.
- En enhet som ikke tar imot koden, prøves på nytt med økende pause: 10 min, 20 min, 40 min … opp til et døgn.
  Høyst tre invitasjoner per runde (`hei` og hvert 30. s).
- Slå av per sted: `PATCH /api/hjem/steder/{sted} {"autoLegg": false}` (bryteren «Legg til nye enheter automatisk» i
  web-UI-et). `GET …/steder` har feltet `autoLegg`. Slå av på én enhet: `KI_AMP_SKY_AUTO=0`.
- Koden går ukryptert over LAN-et fra hovedenheten til enheten. Den virker én gang og i ti minutter.

## Web-UI-et fra skyen uten valgt enhet

Når web-UI-et kjører på `hjem.skjold-lab.com/lyd/`, er egen adresse skyen, ikke en enhet. Før en enhet er valgt
(ingen hjem, et hjem uten enheter, eller mens hjemmene lastes), spør appen derfor ikke `/api/status` på egen adresse.
Før gjorde den det, og skyen svarte 404, så det sto «Får ikke kontakt med hjem.skjold-lab.com (HTTP 404)» og
«Frakoblet». Nå vises «Ingen Skjold-enhet i dette hjemmet ennå» med en lenke til Skjold Cloud, og appen kobler til
via relé så snart en enhet er valgt. Et lagret hjem som ikke finnes lenger, glemmes.
