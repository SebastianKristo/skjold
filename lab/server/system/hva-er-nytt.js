// «Hva er nytt»: lista over nyhetene som Skjoldlab og Skjold Kalender viser i et ark én gang etter en oppdatering.
// Kilden er shared/hva-er-nytt.json, den samme fila som iOS og Android bygger inn. Web henter den her.
// Hva brukeren har sett, lagres på enheten (ikke på serveren). Se docs/nyheter.md.
//   GET /api/hva-er-nytt → {nyheter: [{id, versjon, tittel, tekst, illustrasjon, apper, plattformer}]}
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hono } from 'hono';
import { authOrToken } from '../mobile.js';

const FIL = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'shared', 'hva-er-nytt.json');

/** Lista, lest én gang. Feltet _slik (veiledningen øverst i fila) sendes ikke. */
export const HVA_ER_NYTT = Object.freeze({ nyheter: JSON.parse(readFileSync(FIL, 'utf8')).nyheter ?? [] });

export const hvaErNyttApi = new Hono();
hvaErNyttApi.get('/hva-er-nytt', authOrToken, (c) => c.json(HVA_ER_NYTT, 200, { 'Cache-Control': 'private, no-cache' }));
