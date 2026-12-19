<p align="center"><img src="merke/skjold-torden-ikon.svg" width="96" alt="Skjold Torden"></p>

# Skjold Torden

Været for stedene dine, med data fra MET Norway. Produktsiden: [docs/produkter/torden.md](../docs/produkter/torden.md).
API-et, kildene og reglene mot dem: [docs/KONTRAKT.md](docs/KONTRAKT.md).

## Kjør lokalt

Trenger Node 22 (bruker `node:sqlite`). Ingen `npm install`: serveren har ingen avhengigheter.

```bash
cd torden
npm start                 # http://localhost:8282
npm run demo              # fiktive data uten nett (TORDEN_DATA=falsk)
npm test                  # testene bruker fixtures og en falsk datakilde, ikke nettet
```

## Sett opp

Åpne Torden i nettleseren første gang og trykk **Sett opp med Skjold**. Serveren får en kode fra Skjold Cloud, du
godkjenner den på hjem.skjold-lab.com/koble (lenken har koden fylt ut), og så logger du inn med Skjold. Den første som
logger inn blir administrator. Ingen nøkkel å lime inn i Unraid-malen eller compose. Det samme virker i appen for
iPhone, iPad og Mac.

Uten Skjold: **Lag konto med passord**. Du kan koble til senere under Innstillinger → Skjold Cloud («Koble til med kode»,
eller en koblingsnøkkel). Der kobler du også fra.

`SKJOLD_CLOUD_KEY` er valgfri. Med den kobler Torden seg til Skjold Cloud av seg selv ved oppstart.

Rutene for oppsettet (`/api/oppsett/skjold`) virker uten innlogging bare så lenge serveren ikke har noen brukere og ikke
er koblet, aldri over Skjold-adressen, og med en grense på fem nye koder per adresse per ti minutter. Svarene har bare
koden og lenken, aldri `device_code` eller nøkler. Se [docs/KONTRAKT.md](docs/KONTRAKT.md).

## Miljøvariabler

Alle er valgfrie. Se også toppen av `server.js`.

| Variabel | Hva |
|---|---|
| `PORT` | Porten (standard 8282) |
| `DATA_DIR` | Databasen `torden.db` (standard `./data`, `/data` i Docker) |
| `FROST_CLIENT_ID` | Klient-ID fra frost.met.no. Slår på observasjoner fra nærmeste målestasjon |
| `STORMGEO_URL`, `STORMGEO_NOKKEL` | Storm i sammenligningen. **Krever avtale med StormGeo.** Tom: av |
| `TORDEN_KARTFLISER` | Egne kartfliser, f.eks. `https://fliser.eksempel.no/{z}/{x}/{y}.png` (standard OpenStreetMap) |
| `TORDEN_USER_AGENT` | User-Agent mot kildene (standard `SkjoldTorden/<versjon> (+https://github.com/SebastianKristo/skjold)`) |
| `TORDEN_DATA` | `falsk`: fiktive data uten nettkall (demo, tester og skjermbilder) |
| `SKJOLD_CLOUD_KEY`, `SKJOLD_LOCAL_URL` | Valgfritt. Skjold Cloud: «Logg inn med Skjold», appvelgeren og Skjold-adressen. Uten nøkkel: «Sett opp med Skjold» i nettleseren |

## Mappene

| | |
|---|---|
| `server.js` | Starter serveren, Skjold Cloud, «Logg inn med Skjold» og appvelgeren |
| `src/app.js` | Rutene, innloggingen og de statiske filene |
| `src/hent.js` | Alle kall ut: User-Agent, cache etter `Expires`, `If-Modified-Since` og 304 |
| `src/kilder.js` | Kildene (MET, Frost, Open-Meteo, NOAA, StormGeo) og krediteringen |
| `src/met.js`, `src/varsel.js` | Tolker MET-svarene: nå, perioder (00–06, 06–12, 12–18, 18–00), time for time, dager |
| `src/sammenligning.js` | Avvik og enighet mellom kildene |
| `src/vaerappen.js` | Værappen i Apple-appen: rutene `/api/weather/…` og `/api/me/layout` med samme form som i Skjoldlab |
| `src/vaerside.js` | Værsiden (Nå, som i Skjoldlab-appen): timene satt sammen fra MET og Open-Meteo, sola, månen, «MET mot ECMWF» og «Glimt · ukas vær» |
| `src/steder.js` | Søk i Kartverkets stedsnavn og Nominatim, høyde fra Geonorge |
| `src/nordlys.js`, `src/vaer.js` | Nordlys fra Kp, UV, luftkvalitet, «føles som» og vindnavn |
| `src/falsk.js` | Den falske datakilden (svarer som alle kildene, med fiktive tall) |
| `public/` | Web-appen og PWA-en uten byggesteg: `app.js`, `vaerside.js` (værsiden), `graf.js` (SVG-grafer), `symboler.js` (egne værsymboler), `kart.js` (eget kart med fire lag) |
| `apps/apple/` | Appen for iPhone, iPad og Mac (SwiftUI, XcodeGen, Mac Catalyst). Værsiden er kopiert fra Skjoldlab (`Torden/Sources/Vaer/Lab`, `kopier-vaer-fra-lab.mjs`), se [docs/vaer-fra-lab.md](docs/vaer-fra-lab.md) |
| `apps/android/` | Appen for Android (Kotlin og Jetpack Compose, `no.kristo.skjold.torden`): værsiden med himmelen, timer, 10 dager, feltene, kartet, stedslista, sol og måne, og innlogging (også med Skjold). Bygges av `torden-android.yml` til `torden-android-latest` og ligger i Skjold Torget |
| `merke/` | Logoen og ikonene (`lag-merke.mjs` lager PNG-ene) |
| `test/` | Testene med `fixtures/`, og `skjermbilder.mjs` (Playwright) |

## Skjermbilder

```bash
TORDEN_DATA=falsk PORT=8282 DATA_DIR=/tmp/torden-demo node server.js
node test/skjermbilder.mjs http://localhost:8282 ./bilder
```

Noen av dem ligger i [`skjermbilder/`](skjermbilder/).

## Docker

`ghcr.io/sebastiankristo/skjold/torden`, bygget av `.github/workflows/docker.yml`. Compose-fila er
[`install/compose/docker-compose.torden.yml`](../install/compose/docker-compose.torden.yml), Unraid-malen
[`install/unraid/skjold-torden.xml`](../install/unraid/skjold-torden.xml).

## Kreditering

Data fra MET Norway (CC BY 4.0). Modelldata fra Open-Meteo (CC BY 4.0). Stedsnavn og høyde fra Kartverket (CC BY 4.0).
Kp-varsel fra NOAA SWPC. Kart og søk i utlandet: © OpenStreetMap-bidragsytere (ODbL). Krediteringen står synlig i appen.
Torden henter ikke noe fra yr.no eller storm.no.

Vår egen kode (MIT). Symbolene og designet er våre egne.

## Valgfritt KI-sammendrag på Android

Torden kan bruke en Ollama-instans på eget nett. Legg miljøvariablene `TORDEN_OLLAMA_URL` (f.eks. `http://192.168.1.20:11434`) og `TORDEN_OLLAMA_MODELL` (navnet på en installert modell fra `ollama list`) inn i Torden-containeren i Unraid. Adressen skal være tilgjengelig **fra Torden-serveren** og ikke fra internett. Ollama må lytte på det interne nettverket; begrens porten i brannmuren til Torden-serveren, og ikke åpne den mot internett. Start containeren på nytt.

Kun værverdier sendes til modellen. Stedsnavn, koordinater, kontoinformasjon og økt sendes ikke. Ollama er frivillig; når den ikke er aktiv, eller den ikke svarer, vises et lokalt sammendrag. KI-generert tekst merkes, og erstatter aldri farevarsler eller de vanlige prognosene.

Pollenprognosen bruker [Open-Meteo / CAMS](https://open-meteo.com/en/docs/air-quality-api) og viser tilgjengelige konsentrasjoner i pollenkorn/m³. Sesong- og toppnivå følger [EEA/CAMS' SILAM-grenser](https://climate-adapt.eea.europa.eu/en/observatory/publications-data/analysis-data/cams-ground-level-pollen-forecast). Prognosene er tilgjengelige for Europa; manglende data vises som ukjent, ikke som null.
