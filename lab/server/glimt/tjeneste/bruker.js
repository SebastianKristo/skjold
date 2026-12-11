// Brukerens egne valg for Skjold Glimt (Innstillinger → Konto og sikkerhet → Skjold Glimt). Økt eller app-token, alltid egen bruker.
//
//   GET    /api/me/skjold-glimt            → {samtykke, skjoldKonto:bool, lenker:[{id, via, glimtNavn, laget, sistBrukt}], holdtTilbake}
//   PUT    /api/me/skjold-glimt {samtykke} → samme (av: Skjold Glimt avvises straks; lenkene beholdes til brukeren fjerner dem)
//   POST   /api/me/skjold-glimt/kode       → {kode:'ABCD-EFGH', utloper}  (krever samtykke; 10 minutter, engangs)
//   DELETE /api/me/skjold-glimt/lenker/:id → {ok}
import { Hono } from 'hono';
import { authOrToken } from '../../mobile.js';
import { skjoldKontoFor } from '../../cloud/konto.js';
import { samtykkeFor, settSamtykke, lagKode, lenkerFor, fjernLenke } from './lenker.js';
import { synligMinne } from './api.js';

const NS = { 'Cache-Control': 'no-store' };
export const skjoldGlimtBrukerApi = new Hono();
skjoldGlimtBrukerApi.use('*', authOrToken);
// «Logg inn som» kan se, men ikke slå på deling for en annen bruker.
skjoldGlimtBrukerApi.use('*', async (c, next) => {
  if (c.req.method !== 'GET' && c.get('impersonation')?.target) return c.json({ error: 'Kan ikke endres under «Logg inn som»' }, 403, NS);
  await next();
});

const status = (u) => {
  const m = synligMinne(u);
  return { samtykke: samtykkeFor(u), skjoldKonto: !!skjoldKontoFor(u), lenker: lenkerFor(u), synlige: m.punkter.length, holdtTilbake: m.holdtTilbake };
};
skjoldGlimtBrukerApi.get('/', (c) => c.json(status(c.get('user')), 200, NS));
skjoldGlimtBrukerApi.put('/', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  if (typeof b?.samtykke !== 'boolean') return c.json({ error: 'samtykke må være true eller false' }, 400, NS);
  settSamtykke(c.get('user'), b.samtykke);
  return c.json(status(c.get('user')), 200, NS);
});
skjoldGlimtBrukerApi.post('/kode', (c) => {
  const u = c.get('user');
  if (!samtykkeFor(u)) return c.json({ error: 'Slå på «La Skjold Glimt bruke Glimt-minnet og samtalene mine» først.' }, 409, NS);
  return c.json(lagKode(u), 201, NS);
});
skjoldGlimtBrukerApi.delete('/lenker/:id', (c) => (fjernLenke(c.get('user'), c.req.param('id')) ? c.json({ ok: true }, 200, NS) : c.json({ error: 'Fant ikke koblingen' }, 404, NS)));
