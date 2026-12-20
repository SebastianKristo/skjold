# Skjold Torden – kontrakt

Torden er en Node 22-server uten avhengigheter (`node:sqlite`, port 8282) med web-appen i `public/` (PWA uten byggesteg).
Den henter været fra åpne kilder, cacher svarene i `torden.db` og gir appen et enkelt, norsk API. Alle tider er
millisekunder siden 1970 (UTC), med `tz` (IANA) ved siden av. Datoer er `ÅÅÅÅ-MM-DD` i stedets tidssone.

## Kildene

| Kilde | Hva | Lisens og kreditering | Cache |
|---|---|---|---|
| MET Locationforecast 2.0 `complete` | Varselet: nå, perioder, time for time, dag 1–10 | «Data fra MET Norway», CC BY 4.0 | `Expires` |
| MET Subseasonal 1.0 `complete` | Dagene etter Locationforecast, til og med dag 21 (min, maks, nedbør, sjanse for nedbør per døgn) | «Data fra MET Norway», CC BY 4.0 | `Expires` (3 t) |
| MET Nowcast 2.0 | Nedbør de neste 90 minuttene (der radaren dekker) | Samme | `Expires` (min. 5 min) |
| MET Sunrise 3.0 | Sola opp og ned, mørketid og midnattssol | Samme | `Expires` (6 t) |
| MET MetAlerts 2.0 | Farevarsler for punktet | Samme | `Expires` (5 min) |
| MET Airqualityforecast 0.1 | Luftkvalitet (bare Norge) | Samme | `Expires` (30 min) |
| MET Frost (valgfri, `FROST_CLIENT_ID`) | Observasjoner fra nærmeste stasjon | «Observasjoner fra MET Norway (Frost)», CC BY 4.0 | 10 min (stasjoner 7 døgn) |
| Open-Meteo (uten nøkkel) | ECMWF, DWD ICON og NOAA GFS til sammenligningen, ECMWF IFS til «MET mot ECMWF», timeverdiene som fyller hullene på værsiden (forrige døgn, sikt, UV, timer lenger ut), ensemblet til dag 11–21 der MET Subseasonal ikke svarer, lagene på kartet, tidssonen | «Modelldata fra Open-Meteo», CC BY 4.0 | 30 min–3 t |
| NOAA SWPC | Kp-varselet til nordlys | «Kp-varsel fra NOAA SWPC» (fritt) | `Expires` |
| Kartverket stedsnavn og Geonorge høydedata | Søk og høyde i Norge | «Stedsnavn og høyde fra Kartverket», CC BY 4.0 | Lang |
| Nominatim | Søk i hele verden, bare når brukeren ber om det | «© OpenStreetMap-bidragsytere», ODbL | Lang |
| OpenStreetMap-fliser | Kartet (eller `TORDEN_KARTFLISER`) | «© OpenStreetMap-bidragsytere», ODbL | Nettleseren |
| StormGeo | Storm i sammenligningen. **Av som standard: krever avtale med StormGeo** | Etter avtalen | 30 min |

Torden skraper ikke yr.no eller storm.no. StormGeo har ikke noe åpent API.

### Reglene mot kildene (`src/hent.js`)

- **User-Agent** med en generisk lenke til repoet: `SkjoldTorden/<versjon> (+https://github.com/SebastianKristo/skjold)`.
  Aldri eierens e-post. Kan overstyres med `TORDEN_USER_AGENT`.
- **Cache:** et svar brukes til tiden i `Expires` (eller `Cache-Control: max-age`). Etterpå spør Torden med
  `If-Modified-Since`, og `304` forlenger det som ligger i cachen. Samme adresse hentes bare én gang om gangen. Svarer ikke kilden, brukes forrige svar (merket gammelt).
- **Koordinater** rundes til høyst 4 desimaler før de sendes ut, og i cache-nøkkelen.
- **Nominatim:** høyst ett kall i sekundet, ingen søk mens man skriver, og cache.
- **Kreditering:** hvert svar har `kreditering: [id …]`, og appen viser teksten nederst på siden og ved kartet.

## Innlogging

Apple og Android bruker systemets nettleser (delt Skjold Cloud-økt). Ved valg av «Logg inn med Skjold» uten serveradresse
åpnes Cloud sin `/finn-tjeneste?tjeneste=torden&redirect_uri=skjoldtorden://finn&state=…`. Bare HTTPS-adresser godtas.
`GET /api/oppstart` gir `skjoldApp: true` når den nye innloggingen er tilgjengelig.
Klienten starter `GET /api/auth/skjold/start?client=torden&redirect=skjoldtorden://auth&state=…&cc=…&cc_method=S256`.
Serveren prøver `prompt=none` først og fortsetter interaktivt ved behov. Etter kontroll av Cloud-medlemskapet returneres
en engangskode (60 sekunder) til appen. Klienten kontrollerer state og bytter koden med
`POST /api/auth/skjold/app-token` (JSON `{code,code_verifier}`, PKCE S256). Svaret er `{ok:true}` og den vanlige
`torden_okt`-informasjonskapselen. Koden kan bare brukes én gang og godtar bare det faste app-skjemaet. Den vanlige
webflyten og felles utlogging er beholdt. Eldre servere må oppdateres før den nye app-innloggingen kan brukes.


Som i Skjold Glimt: første konto blir administrator (`POST /api/oppsett`), passord med scrypt og en økt-cookie
(`HttpOnly`, `SameSite=Lax`). Med Skjold Cloud: «Logg inn med Skjold» (`/api/auth/skjold/…`). Skriv-kall må ha
`Content-Type: application/json` og, når `Origin` er satt, samme vert.

## API

Alle ruter unntatt `/api/health`, `/api/oppstart`, `/api/oppsett`, `/api/oppsett/skjold` og `/api/logg-inn` krever innlogging.

| Metode | Rute | Svar |
|---|---|---|
| GET | `/api/health` | `{ ok, app: 'torden', version }` |
| GET | `/api/oppstart` | `{ oppsett, skjold, skjoldOppsett, versjon, bruker, kart: { fliser, kreditering }, falsk, kreditering }`. `skjoldOppsett`: ny server som ikke er koblet, så «Sett opp med Skjold» kobler den til med kode |
| POST / GET / DELETE | `/api/oppsett/skjold` | «Sett opp med Skjold» uten nøkkel: start koden, se tilstanden, avbryt. Svar `{ tilstand: ingen\|pending\|koblet\|expired\|denied\|error, kode, lenke, lenkeMedKode, utloper, feil, klar }`. Bare åpent uten brukere og før serveren er koblet (ellers 409), aldri over Skjold-adressen (403), høyst fem nye koder per adresse per ti minutter (429). Når `tilstand` er `koblet` og `klar`, går klienten til `/api/auth/skjold/start`; den første som logger inn blir administrator |
| POST | `/api/oppsett`, `/api/logg-inn`, `/api/logg-ut` | Lager administratoren, logger inn og ut |
| GET/PATCH | `/api/meg` | Brukeren. PATCH tar `{ navn, valg: { tema: auto|mork|lys, varselvisning: tabell|graf, sisteSted } }` |
| POST | `/api/meg/passord` | Bytter passord |
| GET | `/api/steder/sok?q=&verden=1` | `{ steder: [{ id, navn, beskrivelse, land, lat, lon, tz, kilde }], kilde }` (Kartverket, eller Nominatim med `verden=1`) |
| GET | `/api/steder/punkt?lat=&lon=` | Stedet for et punkt. Med `&minPosisjon=1` brukes et kjent sted i nærheten eller «Min posisjon» hvis Kartverket mangler navn. Andre kartpunkter beholder koordinatene. |
| GET | `/api/steder/info?lat=&lon=` | Stedsarket: `{ id, lat, lon, tz, hoyde, hoydeKilde }` |
| GET/POST | `/api/steder/mine` | Mine steder. POST lagrer et sted (stjerne) |
| PUT | `/api/steder/mine/rekkefolge` | `{ ider: [...] }` |
| GET | `/api/steder/mine/oversikt` | Mine steder med temperatur og symbol nå |
| PATCH/DELETE | `/api/steder/mine/<id>` | Gi nytt navn, fjern |
| GET/POST/DELETE | `/api/steder/nylige` | Nylige steder (de 12 siste), legg til, tøm |
| GET | `/api/pollen?lat=&lon=` | CAMS via Open-Meteo: `{ pollen: { grass, alder, birch, olive, mugwort, ragweed } eller null, tid, gammel, kreditering }`. Konsentrasjon i pollenkorn/m³. Null betyr manglende prognose. |
| GET | `/api/ki-sammendrag?lat=&lon=&tz=` | Valgfri Ollama på egen Torden-server: `{ sammendrag, punkter, generert, kilde: "ollama" }`. Krever økt, aktiv konfigurasjon og gyldige koordinater. 503 hvis KI ikke svarer. |
| GET | `/api/vaer?lat=&lon=&tz=` | `{ oppdatert, hoyde, tz, nå, beskrivelse, iDag, perioder, timer, dager, farevarsler, sol, kreditering }` |
| GET | `/api/vaerside?lat=&lon=&tz=` | Værsiden (Nå): `{ tz, oppdatert, hentet, nå, iDag, iGår, nesteNedbør, timer, dager, måne, uke, farevarsler, kreditering }`. Se under |
| GET | `/api/sammenligning/uke?lat=&lon=&tz=` | «MET mot ECMWF» for uka: `{ kilder, dager, timer, enighet, enighetTekst, snittAvvik, antallEnige, glimt, oppdatert, kreditering }`, eller `{ feil }` når ECMWF ikke svarer |
| GET | `/api/farevarsler?lat=&lon=` | `{ farevarsler: [{ id, tittel, hendelse, nivå, område, beskrivelse, råd, konsekvens, fra, til }], kreditering }` (MetAlerts, farligst først, se farestatus nedenfor) |
| GET | `/api/nedbor?lat=&lon=` | `{ nedbor: { dekning, punkter: [{ tid, mm }], tekst } }` |
| GET | `/api/langtid?lat=&lon=` | `{ tz, dager: [{ dato, symbol, tekst, tmin, tmaks, nedbør, sjanse, vind, kilde: 'met'|'met-langtid'|'ensemble' }], metDager, kreditering }`. Dagene etter Locationforecast kommer fra MET Subseasonal (`met-langtid`, uten symbol); ensemblet fyller bare der MET mangler |
| GET | `/api/forhold?lat=&lon=` | `{ observasjoner, observasjonerAv, uv, nordlys, luft, sol, kreditering }` |
| GET | `/api/sammenligning?lat=&lon=` | `{ referanse, kilder, timer, perioder, enighet, enighetTekst, utilgjengelige, kreditering }` |
| GET | `/api/kart?nord=&sor=&ost=&vest=` | `{ punkter: [{ lat, lon, temp, nedbør, vind, retning, sky }], kreditering }` (utsnitt høyst 30 × 60 grader) |
| GET | `/api/weather/full?place=<id>\|lat=&lon=&name=` | Værsiden i appen, samme form som i Skjoldlab. Se «Værappen» under |
| GET/POST/DELETE/PUT | `/api/weather/places[/<id>\|/order]` | Stedene i værappen (de samme som Mine steder) |
| GET | `/api/weather/compare`, `/api/weather/search`, `/api/weather/here`, `/api/weather/ski` | MET mot ECMWF, stedssøk, Min posisjon, skiføret |
| GET/PUT | `/api/weather/layout`, `/api/weather/week-summary`, `/api/me/layout` | Rediger Vær, Glimt · ukas vær, små valg per bruker |
| GET | `/api/kilder` | Kildene, om de er på, og krediteringen |
| GET | `/api/apps` | Appvelgeren (Skjold-tjenestene) |
| GET/DELETE | `/api/admin/status`, `/api/admin/cache` | Status og tømming av cachen (admin) |
| GET/POST/PATCH/DELETE | `/api/admin/brukere[/<id>]` | Brukerne (admin) |
| … | `/api/cloud/…` | Koblingen til Skjold Cloud (admin), som i de andre tjenestene |

### Når kildene ikke svarer

På serveren og i den lokale motoren har `/api/farevarsler`, `/api/vaer` og `/api/vaerside` tre felt for farevarsler.

- `farevarsler` er fortsatt en liste, farligst først.
- `farestatus` er `ok` for et gyldig svar, `gammel` for en utløpt kopi etter kildefeil og `ukjent` uten brukbart svar.
- `fareHentet` er tidspunktet da innholdet ble hentet fra MET i millisekunder siden 1970, eller `null` uten svar.

Bare `ok` og en tom liste over aktive varsler bekrefter at det ikke er farevarsler. Manglende status fra eldre servere
behandles som ubekreftet. Appene beholder kjente varsler til de utløper eller erstattes av et bekreftet svar.
Widgetene får tidspunktet da appen sist leste en bekreftet liste. Ved gjengivelse etter 15 minutter regnes den som utdatert.

`/api/weather/full`, `/api/weather/here` og `/api/weather/compare` svarer med HTTP 502 og `{ feil }` når ingen
brukbare prognoser finnes. Fiktive prognoser brukes bare i tester og eksplisitt demomodus (`TORDEN_DATA=falsk`).

### Perioder og «nå»

- `perioder[]` er per dato, med periodene `00–06`, `06–12`, `12–18` og `18–00`. Hver har `symbol`, `temp` (høyeste),
  `tmin`, `nedbør` med `nedbørMin`/`nedbørMaks` (intervallet), `sjanse`, `vind`, `kast` og `retning` (grader, der vinden
  kommer fra). Perioder som er over, tas ikke med.
- `timer[dato][]` er time for time (6-timers steg lenger ut, `timer: 6`).
- `nå` har `temp`, `følesSom` (vindavkjøling under 10 °C, ellers lufttemperaturen), `vind`, `kast`, `retning`, `vindNavn`
  (Beaufort på norsk), `fra` (retningen i ord), `fukt`, `trykk`, `sky`, `uv`, `duggpunkt` og `nedbør`.
- Symbolkodene er MET sine (`clearsky_day`, `rain`, …). Tegningene er våre egne (`public/symboler.js`).

### Værsiden (`src/vaerside.js`)

Samme oppsett som værsiden i Skjoldlab-appen. Timene er MET (time for time) først, så Open-Meteo, så MET sine
6-timers blokker, og korte hull (høyst 12 timer) fylles lineært. Alt regnes ut på serveren; klientene bare viser.

- `nå`: som i `/api/vaer`, pluss `dag`, `sikt` (km) og `trykkTrend` (`stiger`, `synker` eller `stabilt`, siste 3 timer).
- `iDag`: `{ dato, tmaks, tmin, nedbør, sjanse, opp, ned, soltilstand, dagslengde }` (minutter). `iGår`: `{ tmaks, tmin, timer }`.
- `nesteNedbør`: første time de neste 7 dagene med minst 0,1 mm, `{ tid, mm }`, eller `null`.
- `timer[]`: de neste 24 timene fra timen nå: `{ tid, time, temp, følesSom, symbol, nedbør, sjanse, vind, kast, retning,
  fukt, trykk, uv, sikt, sol, dag, kilde }`.
- `dager[]`: 7 dager fra i dag: `{ dato, tmaks, tmin, symbol, nedbør, sjanse, vindMaks, kastMaks, uvMaks, opp, ned,
  soltilstand, dagslengde, måne: { fase, belyst, navn }, timer: [24], tekst }`.
- `måne`: `{ fase (0–1, 0,5 er full), belyst (%), navn, nesteFull, nesteNy }`.
- `uke` (Glimt · ukas vær): `figurer: [{ id, navn, om }]` og for hver figur (`sky`, `ugle`, `spire`)
  `{ tekst, tall: [[etikett, verdi, under] ×3], rader: [[etikett, verdi] ×3] }`. Regelbasert tekst, ingen KI.

`/api/sammenligning/uke` sammenligner MET (Locationforecast) med ECMWF IFS 0,25° (Open-Meteo) dag for dag: `avvik` er MET
minus ECMWF i makstemperatur (avrundet), og en dag er `enige` når avviket er under 2° og begge er enige om nedbør
(mer enn 0,5 mm). `enighet` er `god`, `middels` eller `dårlig` etter snittavviket. `glimt` forklarer den største
uenigheten. Navnet er nøytralt: det er MET Norway mot ECMWF, uten logoer fra andre tjenester.

### Værappen (`src/vaerappen.js`)

Appen for iPhone, iPad og Mac er værsiden fra Skjoldlab-appen (`docs/vaer-fra-lab.md`). Rutene har de samme navnene og
den samme JSON-formen som i Skjoldlab, så koden kan kopieres uendret. Nøklene `yr`, `pent` og `ecmwf` i svaret er
beholdt for klienten, men innholdet er MET Norway og ECMWF IFS 0,25° (Open-Meteo), og etikettene er «MET» og «ECMWF».
Lenken til kilden er `kildeUrl` (`https://api.met.no/`). Ingen video, og ingen lenker til andre værtjenester.

| Metode | Rute | Svar |
|---|---|---|
| GET | `/api/weather/full?place=<id>` eller `?lat=&lon=&name=` | `{ place, current, today, yesterday, hours, days, moon, nextRain, kind, kildeUrl, updatedAt, compare, ski, … }` (`place` har `id`, `name`, `lat`, `lon`) |
| GET | `/api/weather/compare?place=` | MET mot ECMWF i den eldre formen |
| GET | `/api/weather/places` | Brukerens steder `[{ id, name, region, lat, lon }]`. Uten egne steder: Oslo, Bergen, Trondheim og Tromsø |
| GET | `/api/weather/places?q=`, `/api/weather/search?q=` | Stedssøk (Kartverket, Open-Meteo som reserve) |
| POST | `/api/weather/places` `{ name, region, lat, lon }` | Legger til (høyst 20, ikke to innenfor 0,01°). 201 med listen |
| DELETE | `/api/weather/places/<id>` | Fjerner. Listen |
| PUT | `/api/weather/places/order` `{ ids }` | Ny rekkefølge. Listen |
| GET | `/api/weather/here?lat=&lon=` | Navn og vær for Min posisjon. Hvis navnet mangler, er `place.name` «Her». Apple og Android prøver da enhetens stedsoppslag og viser «Min posisjon» hvis det også feiler. |
| GET/PUT | `/api/weather/layout` | Rediger Vær: `{ order, hidden, ski, glimt }` |
| GET | `/api/weather/ski` | Skiføret (bare når det er snø) |
| GET/PUT | `/api/weather/week-summary?place=\|lat=&lon=&char=` | Glimt · ukas vær. Teksten lages på serveren uten KI (`engine: 'lokal'`) |
| GET/PUT | `/api/me/layout` | Små valg i appen per bruker (tabellen `bruker_kv`) |

Stedene ligger i tabellen for Mine steder, så de samme stedene vises på web og i appen. Standardstedene lagres som vanlige
steder første gang listen endres.

### Sammenligningen

Kildene er utbyttbare: hver kilde gir en tidsserie `{ tid, temp, nedbør (mm siste time), vind, kast, retning }`
(`src/kilder.js`), og `src/sammenligning.js` regner avvik mot MET og enighet 0–100 (45 % temperatur, 35 % nedbør,
20 % vind). Open-Meteo gir ECMWF, DWD ICON og NOAA GFS uten nøkkel.

**Storm (StormGeo)** står i `utilgjengelige` med teksten «Krever avtale med StormGeo» til `STORMGEO_URL` og
`STORMGEO_NOKKEL` er satt. Med en avtale kalles

```
GET {STORMGEO_URL}?lat=..&lon=..        Authorization: Bearer {STORMGEO_NOKKEL}
→ { tider: [{ tid: ISO-tid, temp, nedbør, vind, kast, retning }] }
```

Svarer StormGeo i et annet format, tilpasses `storm.serie()` i `src/kilder.js`.

## Data

`torden.db` (SQLite i WAL) har brukerne, øktene, Mine steder, nylige, små valg per bruker (`bruker_kv`) og cachen mot kildene (`url`, `kropp`, `utloper`,
`sist_endret`). Cachen kan tømmes uten at noe går tapt. Skjold Nattkopi tar kopi av databasen hver natt.

## Tester

`npm test` kjører alt mot `test/fixtures/` og `src/falsk.js`, som svarer som alle kildene (også `304` på
`If-Modified-Since`). Ingen test går mot nettet.
