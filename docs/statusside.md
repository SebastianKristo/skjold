# Statussiden

Når en tjeneste bytter server, oppdaterer, har vedlikehold eller ikke svarer, skal en nettleser få en pen side
og ikke rå JSON. Apper og API-kall får fortsatt JSON, akkurat som før.

## Hva siden viser

- Skjold-logoen, tjenestens navn og ikon, en stor tittel og en kort forklaring.
- Fem stolper som puster (som i logoen) og en gull-glød øverst. Rolig, og stopper med «redusert bevegelse».
- «Prøver igjen om N s …». Siden sjekker selv (først etter N sekunder, så litt lenger hver gang, maks 60 s)
  og laster inn igjen når tjenesten svarer. Knappen «Prøv nå» sjekker med en gang. Uten JavaScript lastes siden
  inn igjen etter N sekunder.
- Tidspunkt og en kort referanse (f.eks. `MUS-7F3A2C`). Ingen interne detaljer (ingen servernavn, steder eller feilmeldinger).
- Mørk eller lys etter systemet. Fungerer på telefon. Ingen eksterne filer: alt er inline (CSS, SVG, litt JS).
  Fontene er Sora og IBM Plex Mono når de finnes på maskinen, ellers systemfonten.

Varianter (`variant`):

| Variant | Tittel | Når | Prøver igjen |
|---|---|---|---|
| `bytter` | Bytter server | Reserveservere bytter leder, eller tjenesten kjører et annet sted | 5 s |
| `oppdaterer` | Oppdaterer | En ny versjon startes | 8 s |
| `vedlikehold` | Vedlikehold | Tatt ned med vilje. `slutt` gir nedtelling («Ferdig om ca. 12 min 05 s») | 30 s |
| `nede` | Svarer ikke | Oppstrøms (lederen, kilden) svarer ikke | 15 s |

## Hvor den ligger

- `scripts/statusside/statusside.mal.html`: malen (HTML og CSS). Kan åpnes rett i nettleseren for å se oppsettet.
- `scripts/statusside/statusside.kilde.ts`: koden (`statusside`, `svarStatus`, `vilHaHtml`, `lagRef`).
- `scripts/statusside/lag-statusside.mjs`: lager kopiene. Kjør `node scripts/statusside/lag-statusside.mjs` etter
  hver endring i malen eller koden, og commit kopiene. `--sjekk` feiler hvis en kopi er gammel (Stack-testene kjører den).

Kopiene (ikke endre dem direkte):

| Tjeneste | Fil | Brukes i |
|---|---|---|
| Skjold Musikk | `musikk/server/src/statusside.ts` | Reserveproxyen (`cluster/proxy.ts`): «Bytter server» og «Svarer ikke». Feilbehandleren i `app.ts`: 502/503/504 på sider utenfor `/api/` (f.eks. delte lenker under `/s/`) |
| Skjold Drive | `drive/server/src/statusside.ts` | Hvile-serveren i `reserve.ts` (reserven venter på å få lede) |
| Skjold Bilder | `bilder/server/src/statusside.ts` | Hvile-serveren i `reserve.ts` |
| Skjold Stack | `stack/statusside.js` (CommonJS) | Hvile-serveren i `reserve.js` (filen står også i `stack/Dockerfile`) |

## Slik bruker du den

```ts
import { svarStatus } from './statusside.js';

// Nettleser (GET/HEAD, Accept: text/html, ikke /api/): HTML. Alle andre: JSON-en som står sist.
svarStatus(req, res, 503, { tjeneste: 'musikk', variant: 'bytter' }, { error: 'Skjold Musikk bytter server …' }, { 'x-skjold-node': 'hjem' });
```

`svarStatus` setter alltid `Retry-After` (sekundene fra varianten, eller `sekunder`) og `Cache-Control: no-store` på HTML.
Valg: `tjeneste`, `variant`, og ev. `navn`, `tittel`, `tekst` (`{navn}` byttes ut), `sekunder`, `helse` (adresse
siden sjekker, ellers seg selv), `slutt` (vedlikehold) og `ref`.

`vilHaHtml(req)` er sann bare for vanlige sidevisninger: GET eller HEAD, `Accept` med `text/html`, `Sec-Fetch-Mode`
tom eller `navigate`, og stien starter ikke med `/api`, `/rest` (Subsonic), `/v1`, `/dav` eller `/webdav`.
Apper, `fetch()` fra web-appen og helsesjekker får derfor alltid JSON.

Med Fastify (der `reply` ikke er et rått svar): `vilHaHtml(req.raw)` og `reply.type('text/html').send(statusside({...}))`.

## Ikke tatt i bruk ennå

Media, Notat, Skriv, Glimt, Backup og Lab har ingen egen «bytter/oppdaterer/vedlikehold»-tilstand der en nettleser får
rå JSON: feilene der går bare til `/api/` og vises av web-appen. Når Skjold-serveren er helt av, svarer ingenting,
og Cloudflare viser sin egen side for tunnel-adressene.
