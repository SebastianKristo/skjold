// Skjold Cloud: API-et for Innstillinger → Konto og sikkerhet → Skjold Cloud på web. Bare administrator, bare med økt (ikke app-token),
// og ikke under «Logg inn som». Appene bruker /api/admin/cloud/status (status.js), som godtar app-token og bare leser. Svarene har aldri hemmeligheter (server_secret, koblingsnøkkelen) og caches ikke.
// Stiene følger Skjold Drive (/api/admin/cloud …), så klientene kan behandle Skjold-tjenestene likt.
//
//   GET    /api/admin/cloud                  → status (spør også Skjold Cloud om kodene som venter, når det er på tide)
//   POST   /api/admin/cloud/pair             → start kobling med kode (én kode for tjenestene som mangler) → status
//   POST   /api/admin/cloud/pair/poll        → spør Skjold Cloud om kodene nå → status
//   DELETE /api/admin/cloud/pair             → avbryt kodene → status
//   PUT    /api/admin/cloud/key {key}        → lagre koblingsnøkkelen (kryptert) og koble til med den → status
//   POST   /api/admin/cloud/report           → meld adressene nå → {resultat, status}
//   PUT    /api/admin/cloud/settings {kalender?, cloudUrl?} → status
//   DELETE /api/admin/cloud                  → koble fra begge → status
import { Hono } from 'hono';
import { isAdmin, sessionUser } from '../auth/session.js';
import { status, startKode, pollKoder, avbrytKode, settNokkel, meldAlle, endreInnstillinger, kobleFra } from './kobling.js';

const NS = { 'Cache-Control': 'no-store' };
const feil = (c, e) => c.json({ error: e?.message ?? 'Noe gikk galt' }, e?.status ?? 500, NS);
const kropp = async (c) => { try { const b = await c.req.json(); return b && typeof b === 'object' ? b : {}; } catch { return {}; } };

export const cloudApi = new Hono();
cloudApi.use('*', async (c, next) => {
  const u = sessionUser(c);
  if (!u) return c.json({ error: 'Ikke innlogget' }, 401, NS);
  if (!isAdmin(u) || c.get('impersonation')?.target) return c.json({ error: 'Bare administratorer kan koble serveren til Skjold Cloud' }, 403, NS);
  c.set('user', u);
  await next();
});
cloudApi.get('/', async (c) => {
  try { await pollKoder(); return c.json(await status(), 200, NS); } catch (e) { return feil(c, e); }
});
cloudApi.post('/pair', async (c) => {
  try { return c.json(await startKode(), 200, NS); } catch (e) { return feil(c, e); }
});
cloudApi.post('/pair/poll', async (c) => {
  try { return c.json(await pollKoder({ force: true }), 200, NS); } catch (e) { return feil(c, e); }
});
cloudApi.delete('/pair', async (c) => c.json(await avbrytKode(), 200, NS));
cloudApi.put('/key', async (c) => {
  try { return c.json(await settNokkel((await kropp(c)).key), 200, NS); } catch (e) { return feil(c, e); }
});
cloudApi.post('/report', async (c) => {
  try { const resultat = await meldAlle({ tving: true }); return c.json({ resultat, status: await status() }, 200, NS); } catch (e) { return feil(c, e); }
});
cloudApi.put('/settings', async (c) => {
  try { return c.json(await endreInnstillinger(await kropp(c)), 200, NS); } catch (e) { return feil(c, e); }
});
cloudApi.delete('/', async (c) => {
  try { return c.json(await kobleFra(), 200, NS); } catch (e) { return feil(c, e); }
});
