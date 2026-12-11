// Tjenestenøkler for Ollama-inngangen (server/ai/ollama-inngang.js): én nøkkel per Skjold-tjeneste (f.eks. Skjold Glimt).
//
// - Admin lager og fjerner nøkler i Innstillinger → Glimt og AI → AI → Tjenester (GET/POST/PATCH/DELETE /api/ai/tjenester).
// - Nøkkelen vises én gang når den lages. Bare SHA-256 av den lagres (kv hos eieren), sammen med de fire siste tegnene.
// - Valgfritt per nøkkel: en liste med modeller den får bruke (tom = alle lokale), og en grense for forespørsler per minutt.
// - Rettigheten «Glimt for brukere» (glimt: true, av som standard): nøkkelen får bruke Glimt-tjenesten (/api/ai/glimt-tjeneste,
//   server/glimt/tjeneste/) for brukere som selv har slått det på. Uten den gir nøkkelen bare Ollama-inngangen.
// - Nøkkelen logges aldri. Feilmeldinger og logglinjer viser bare navnet på nøkkelen.
//
// API (bare admin):
//   GET    /            → {nokler:[rad], inngang:'/api/ai/ollama'}
//   POST   / {navn, modeller?, perMin?, glimt?} → {...rad, nokkel}  (nøkkelen vises bare her)
//   PATCH  /:id {navn?, modeller?, perMin?, glimt?} → rad
//   DELETE /:id         → {ok}  (Skjold Glimt-koblingene som ble laget med nøkkelen, slutter å virke)
//   rad = {id, navn, tail, laget, modeller:[], perMin, glimt, sistBrukt, antall}
import { Hono } from 'hono';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { kv, OWNER } from '../db.js';
import { authOrToken } from '../mobile.js';
import { isAdmin } from '../auth/session.js';

const KEY = 'ai_tjenestenokler';
export const PREFIKS = 'skl_';
export const STANDARD_PER_MIN = 30;
export const MAKS_SAMTIDIG = 3; // forespørsler per nøkkel som venter eller kjører samtidig
const MAKS_NOKLER = 20;

const hash = (s) => createHash('sha256').update(String(s)).digest();
const alle = () => { const v = kv.get(OWNER, KEY, []); return Array.isArray(v) ? v : []; };
const lagre = (l) => kv.set(OWNER, KEY, l);
const rad = (k) => ({ id: k.id, navn: k.navn, tail: k.tail, laget: k.laget, modeller: k.modeller ?? [], perMin: k.perMin ?? STANDARD_PER_MIN, glimt: k.glimt === true, sistBrukt: k.sistBrukt ?? null, antall: k.antall ?? 0 });
/** Har nøkkelen rettigheten «Glimt for brukere»? */
export const harGlimtRett = (k) => k?.glimt === true;

const rensNavn = (v) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60);
const rensModeller = (v) => (Array.isArray(v) ? v : String(v ?? '').split(/[,\s]+/)).map((m) => String(m).trim()).filter((m) => m && m.length <= 120 && /^[\w.:/-]+$/.test(m)).slice(0, 50);
const rensPerMin = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 ? Math.min(n, 600) : STANDARD_PER_MIN; };

/** Lager en nøkkel. → {rad, nokkel} (nøkkelen finnes bare i dette svaret). */
export function lagNokkel({ navn, modeller = [], perMin, glimt = false } = {}) {
  const n = rensNavn(navn);
  if (!n) throw Object.assign(new Error('Gi nøkkelen et navn, f.eks. «Skjold Glimt»'), { status: 400 });
  const l = alle();
  if (l.length >= MAKS_NOKLER) throw Object.assign(new Error(`Maks ${MAKS_NOKLER} tjenestenøkler`), { status: 400 });
  const nokkel = PREFIKS + randomBytes(32).toString('base64url');
  const k = { id: randomBytes(6).toString('hex'), navn: n, hash: hash(nokkel).toString('hex'), tail: nokkel.slice(-4), laget: Date.now(), modeller: rensModeller(modeller), perMin: rensPerMin(perMin), glimt: glimt === true, sistBrukt: null, antall: 0 };
  lagre([...l, k]);
  return { rad: rad(k), nokkel };
}
export function endreNokkel(id, { navn, modeller, perMin, glimt } = {}) {
  const l = alle(), k = l.find((x) => x.id === id);
  if (!k) return null;
  if (navn !== undefined && rensNavn(navn)) k.navn = rensNavn(navn);
  if (modeller !== undefined) k.modeller = rensModeller(modeller);
  if (perMin !== undefined) k.perMin = rensPerMin(perMin);
  if (typeof glimt === 'boolean') k.glimt = glimt;
  lagre(l);
  return rad(k);
}
export function fjernNokkel(id) {
  const l = alle(), n = l.filter((x) => x.id !== id);
  if (n.length === l.length) return false;
  lagre(n);
  bruk.delete(id);
  return true;
}
export const nokler = () => alle().map(rad);

/** Nøkkelen i «Authorization: Bearer …» → raden (uten hash) eller null. Sammenligner hasher med konstant tid. */
export function tjenesteNokkelFra(c) {
  const h = c.req.header('authorization') ?? '';
  const m = /^Bearer\s+(\S+)$/i.exec(h.trim());
  if (!m || !m[1].startsWith(PREFIKS)) return null;
  const hx = hash(m[1]);
  for (const k of alle()) {
    let kh;
    try { kh = Buffer.from(k.hash, 'hex'); } catch { continue; }
    if (kh.length === hx.length && timingSafeEqual(kh, hx)) return rad(k);
  }
  return null;
}

/* ---------------- Hastighetsgrense og bruk (i minnet) ---------------- */

const bruk = new Map(); // id → {tider:[ms], aktive}
/** Sjekker grensene for nøkkelen og teller forespørselen. → {ok:true, ferdig()} | {ok:false, grunn, ventS} */
export function slippInn(k, { naa = Date.now() } = {}) {
  const b = bruk.get(k.id) ?? { tider: [], aktive: 0 };
  bruk.set(k.id, b);
  b.tider = b.tider.filter((t) => naa - t < 60_000);
  if (b.tider.length >= (k.perMin ?? STANDARD_PER_MIN)) return { ok: false, grunn: `For mange forespørsler fra «${k.navn}» (maks ${k.perMin} per minutt)`, ventS: Math.max(1, Math.ceil((60_000 - (naa - b.tider[0])) / 1000)) };
  if (b.aktive >= MAKS_SAMTIDIG) return { ok: false, grunn: `«${k.navn}» har allerede ${MAKS_SAMTIDIG} forespørsler i kø`, ventS: 5 };
  b.tider.push(naa); b.aktive++;
  merkBrukt(k.id, naa);
  let ferdig = false;
  return { ok: true, ferdig: () => { if (!ferdig) { ferdig = true; b.aktive = Math.max(0, b.aktive - 1); } } };
}
// «Sist brukt» og antall lagres høyst én gang per minutt per nøkkel (ikke en skriving per forespørsel).
const venter = new Map(); // id → antall siden sist lagret
const sistLagret = new Map();
function merkBrukt(id, naa) {
  venter.set(id, (venter.get(id) ?? 0) + 1);
  if (naa - (sistLagret.get(id) ?? 0) < 60_000) return;
  sistLagret.set(id, naa);
  const l = alle(), k = l.find((x) => x.id === id);
  if (!k) return;
  k.sistBrukt = naa; k.antall = (k.antall ?? 0) + (venter.get(id) ?? 1);
  venter.set(id, 0);
  try { lagre(l); } catch { /* telleren er ikke viktig */ }
}
/** Tester: tøm tellerne. */
export function _nullstillBruk() { bruk.clear(); venter.clear(); sistLagret.clear(); }

/* ---------------- Admin-API ---------------- */

export const tjenesterApi = new Hono();
tjenesterApi.use('*', authOrToken);
tjenesterApi.use('*', async (c, next) => { if (!isAdmin(c.get('user'))) return c.json({ error: 'Bare administratorer kan styre tjenestenøklene' }, 403); await next(); });
const NS = { 'Cache-Control': 'no-store' };
tjenesterApi.get('/', (c) => c.json({ nokler: nokler(), inngang: '/api/ai/ollama' }, 200, NS));
tjenesterApi.post('/', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  try {
    const { rad: r, nokkel } = lagNokkel(b ?? {});
    console.info(`[ai-inngang] ny tjenestenøkkel «${r.navn}» (${r.id})`);
    return c.json({ ...r, nokkel }, 201, NS);
  } catch (e) { return c.json({ error: e.message }, e.status ?? 400); }
});
tjenesterApi.patch('/:id', async (c) => {
  const b = await c.req.json().catch(() => ({}));
  const r = endreNokkel(c.req.param('id'), b ?? {});
  return r ? c.json(r, 200, NS) : c.json({ error: 'Fant ikke nøkkelen' }, 404);
});
tjenesterApi.delete('/:id', (c) => {
  const ok = fjernNokkel(c.req.param('id'));
  if (ok) console.info(`[ai-inngang] fjernet tjenestenøkkel ${c.req.param('id')}`);
  return ok ? c.json({ ok: true }, 200, NS) : c.json({ error: 'Fant ikke nøkkelen' }, 404);
});
