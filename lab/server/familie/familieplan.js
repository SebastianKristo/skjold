// Familieplanen: én felles ukevisning for husstanden. Middager (Mat), henting og levering (familiekalenderen, famcal.js),
// aktiviteter og gjøremål (Gjøremål) på én side per uke, med farge per person og «Hvem tar det?» for det ingen har tatt.
// Gjentakende maler («Tirsdag: Ola har fotball 17–18, noen må kjøre») blir hendelser i familiekalenderen med kjøreoppgaver,
// så «hvem kjører?»-varslene og Kalender virker som før. Uka settes sammen i familieplan-uke.js (ren logikk).
//
//   GET    /api/familieplan/uke[?start=YYYY-MM-DD] → uka (mandag–søndag): {start, slutt, uke, idag, dager:[…], ledige:[…], personer:[…],
//          ledigeTekst, maler:[mal], varsler}
//   POST   /api/familieplan/ta {type:'kjoring'|'gjoremal', id} → {ok, uke?}  «Hvem tar det?» – jeg tar det
//   POST   /api/familieplan/gi-fra {type:'kjoring', id} → {ok}  si fra seg en kjøring man har tatt
//   GET    /api/familieplan/maler → {maler, personer}
//   POST   /api/familieplan/maler {tittel, ukedag:1–7, start:'HH:MM', slutt:'HH:MM', person?, kjoring:'ingen'|'bringing'|'henting'|'begge', sted?, notat?, fra?} → {mal} (201)
//   PATCH  /api/familieplan/maler/:id (samme felt, og aktiv) → {mal}  (kommende forekomster endres også)
//   DELETE /api/familieplan/maler/:id → {ok}  (kommende forekomster slettes; det som har vært, blir stående)
//   GET    /api/familieplan/varsler → {kveld, morgen, push, epost, epostTil, epostKlar}
//   PUT    /api/familieplan/varsler {kveld?:'HH:MM'|null, morgen?:'HH:MM'|null, push?, epost?} → samme
// Alt er felles for husstanden (alle brukere på serveren), som familiekalenderen. Malene kan endres av den som laget dem og
// av administratorer. Sesjon eller app-token.
//
// Varslene (bakgrunnsjobben «familieplan.varsler», hvert 5. minutt): kvelden før (standard av) gjelder i morgen, morgenen
// gjelder i dag. Hver person får det som gjelder dem (det de har tatt, aktivitetene deres, middagen de lager) og det ingen har
// tatt. Push via notifyUser (gruppa Familie), e-post via kalender-utsendingen (egen SMTP eller Skjold Post).
import { Hono } from 'hono';
import { db, q, kv } from '../db.js';
import { isAdmin, listUsers } from '../auth/session.js';
import { authOrToken as authOrToken0 } from '../mobile.js';
import { registerJob } from '../jobs/index.js';
import { notifyUser } from '../notify.js';
import { osloParts } from '../dates/oslo.js';
import { listEvents51, members51, createEvent51, patchEvent51, deleteEvent51, addTask51, patchTask51, deleteTask51, getTask51, getEvent51 } from './famcal.js';
import { oppgaverIPerioden, taOppgave } from '../gjoremal/routes.js';
import { middagerIUka } from '../mat/plan.js';
import { sendKalenderEpost, brukerEpost, transport } from '../kalender/utsending.js';
import { serverUrls47 } from '../system/server-urls.js';
import { byggUke, mandag, leggTil, VARSEL_STANDARD, normaliserVarsel, forfalteVarsler, varselFor } from './familieplan-uke.js';
import { dtf } from '../intl-format.js';

db.exec(`CREATE TABLE IF NOT EXISTS familieplan_mal (id INTEGER PRIMARY KEY AUTOINCREMENT, tittel TEXT NOT NULL, ukedag INTEGER NOT NULL, start TEXT NOT NULL, slutt TEXT NOT NULL,
  person TEXT, kjoring TEXT NOT NULL DEFAULT 'ingen', sted TEXT, notat TEXT, fra TEXT NOT NULL, aktiv INTEGER NOT NULL DEFAULT 1, created_by TEXT NOT NULL, created INTEGER NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS familieplan_forekomst (mal_id INTEGER NOT NULL, dato TEXT NOT NULL, event_id INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (mal_id, dato));
CREATE INDEX IF NOT EXISTS familieplan_forekomst_event ON familieplan_forekomst(event_id);`);

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATO = /^\d{4}-\d{2}-\d{2}$/;
export const KJORING = { ingen: [], bringing: ['bringing'], henting: ['henting'], begge: ['bringing', 'henting'] };
const UKEDAG = { 1: 'Mandag', 2: 'Tirsdag', 3: 'Onsdag', 4: 'Torsdag', 5: 'Fredag', 6: 'Lørdag', 7: 'Søndag' };
const clean = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const idag = (now = Date.now()) => osloParts(now).date;
const MAKS_UKER_FREM = 8;

/* ---------------- Maler ---------------- */

const malRad = (id) => q('SELECT * FROM familieplan_mal WHERE id=?').get(+id) ?? null;
const navnPaa = (v, id) => members51(v).find((p) => p.userId === id) ?? null;
export function malUt(m, v) {
  const p = m.person ? navnPaa(v, m.person) : null;
  return { id: m.id, tittel: m.tittel, ukedag: m.ukedag, ukedagTekst: UKEDAG[m.ukedag], start: m.start, slutt: m.slutt, person: p, kjoring: m.kjoring, sted: m.sted ?? '', notat: m.notat ?? '',
    fra: m.fra, aktiv: !!m.aktiv, kanEndre: m.created_by === v || isAdmin(v),
    tekst: `${UKEDAG[m.ukedag]}: ${p ? `${p.name} har ` : ''}${m.tittel} ${m.start.replace(':', '.')}–${m.slutt.replace(':', '.')}${m.kjoring !== 'ingen' ? ', noen må kjøre' : ''}` };
}
/** Feltene fra skjemaet, kontrollert. → {o} | {error} */
export function malInn(b, v, gammel = null) {
  const o = {};
  if (b.tittel !== undefined || !gammel) { const t = clean(b.tittel, 80); if (!t) return { error: 'Skriv hva aktiviteten heter' }; o.tittel = t; }
  if (b.ukedag !== undefined || !gammel) { const d = Number(b.ukedag); if (!Number.isInteger(d) || d < 1 || d > 7) return { error: 'Velg en ukedag' }; o.ukedag = d; }
  for (const k of ['start', 'slutt']) if (b[k] !== undefined || !gammel) { if (!HM.test(String(b[k] ?? ''))) return { error: 'Start og slutt må være klokkeslett (TT:MM)' }; o[k] = b[k]; }
  if ((o.slutt ?? gammel?.slutt) <= (o.start ?? gammel?.start)) return { error: 'Slutt må være etter start' };
  if (b.person !== undefined) { if (b.person && !members51(v).some((p) => p.userId === b.person)) return { error: 'Ukjent person i familien' }; o.person = b.person || null; }
  if (b.kjoring !== undefined || !gammel) { const k = b.kjoring ?? 'ingen'; if (!KJORING[k]) return { error: 'Kjøring må være ingen, bringing, henting eller begge' }; o.kjoring = k; }
  if (b.sted !== undefined) o.sted = clean(b.sted, 120) || null;
  if (b.notat !== undefined) o.notat = clean(b.notat, 500) || null;
  if (b.fra !== undefined || !gammel) { const f = b.fra || idag(); if (!DATO.test(String(f))) return { error: 'Fra må være en dato (YYYY-MM-DD)' }; o.fra = f; }
  if (b.aktiv !== undefined) o.aktiv = b.aktiv ? 1 : 0;
  return { o };
}

/** Hendelsen (og kjøreoppgavene) for én forekomst av en mal. */
async function lagForekomst(m, dato, now = Date.now()) {
  const v = m.created_by;
  const p = m.person ? navnPaa(v, m.person) : null;
  const r = await createEvent51(v, {
    title: p ? `${m.tittel} (${p.name})` : m.tittel, start: `${dato}T${m.start}`, end: `${dato}T${m.slutt}`,
    ...(m.sted ? { place: m.sted } : {}), ...(m.notat ? { note: m.notat } : {}),
    tasks: KJORING[m.kjoring].map((kind) => ({ kind, ...(m.person ? { for: m.person } : {}) })),
  }, now);
  if (r.error) { console.warn('[familieplan] forekomst:', r.error); return null; }
  q('INSERT OR IGNORE INTO familieplan_forekomst(mal_id, dato, event_id, created) VALUES(?,?,?,?)').run(m.id, dato, r.event.id, now);
  return r.event.id;
}
/**
 * Lager hendelsene for malene i uka (fra mandag start) som ikke finnes ennå. Bare fra i dag og høyst åtte uker frem, og bare én
 * gang per mal og dato: sletter noen hendelsen i familiekalenderen, kommer den ikke tilbake.
 */
export async function materialiser(start, now = Date.now()) {
  const i0 = idag(now);
  if (leggTil(start, 6) < i0 || start > leggTil(mandag(i0), 7 * MAKS_UKER_FREM)) return 0;
  let n = 0;
  for (const m of q('SELECT * FROM familieplan_mal WHERE aktiv=1').all()) {
    const dato = leggTil(start, m.ukedag - 1);
    if (dato < i0 || dato < m.fra) continue;
    if (q('SELECT 1 FROM familieplan_forekomst WHERE mal_id=? AND dato=?').get(m.id, dato)) continue;
    if (await lagForekomst(m, dato, now)) n++;
  }
  return n;
}
/** Kommende forekomster av en mal (fra i morgen; dagens får stå): [{dato, event_id}] */
const kommende = (malId, now = Date.now()) => q('SELECT * FROM familieplan_forekomst WHERE mal_id=? AND dato>?').all(malId, idag(now));

export async function lagMal(v, b, now = Date.now()) {
  if (q('SELECT count(*) FROM familieplan_mal').pluck().get() >= 200) return { error: 'Høyst 200 maler' };
  const r = malInn(b ?? {}, v);
  if (r.error) return r;
  const m = q(`INSERT INTO familieplan_mal(tittel, ukedag, start, slutt, person, kjoring, sted, notat, fra, aktiv, created_by, created, updated)
    VALUES(@tittel, @ukedag, @start, @slutt, @person, @kjoring, @sted, @notat, @fra, 1, @v, @now, @now) RETURNING *`).get({ person: null, sted: null, notat: null, ...r.o, v, now });
  for (let w = 0; w < 2; w++) await materialiser(leggTil(mandag(idag(now)), 7 * w), now);
  return { mal: malUt(m, v) };
}
export async function endreMal(v, id, b, now = Date.now()) {
  const m = malRad(id);
  if (!m) return { error: 'Fant ikke malen', status: 404 };
  if (m.created_by !== v && !isAdmin(v)) return { error: 'Bare den som laget malen (eller en administrator) kan endre den', status: 403 };
  const r = malInn(b ?? {}, v, m);
  if (r.error) return r;
  const keys = Object.keys(r.o);
  if (keys.length) q(`UPDATE familieplan_mal SET ${keys.map((k) => `${k}=@${k}`).join(', ')}, updated=@now WHERE id=@id`).run({ ...r.o, now, id: m.id });
  const ny = malRad(m.id);
  // Kommende forekomster: ny ukedag eller slått av → slettes og lages på nytt; ellers oppdateres tid, tittel, sted og kjøring
  // (en kjøring noen har tatt, blir stående selv om malen ikke trenger den lenger).
  for (const f of kommende(m.id, now)) {
    const ev = getEvent51(f.event_id);
    if (!ev || !ny.aktiv || ny.ukedag !== m.ukedag || f.dato < ny.fra) {
      if (ev) deleteEvent51(ev.created_by, ev.id);
      q('DELETE FROM familieplan_forekomst WHERE mal_id=? AND dato=?').run(m.id, f.dato);
      continue;
    }
    const p = ny.person ? navnPaa(v, ny.person) : null;
    patchEvent51(ev.created_by, ev.id, { title: p ? `${ny.tittel} (${p.name})` : ny.tittel, start: `${f.dato}T${ny.start}`, end: `${f.dato}T${ny.slutt}`, place: ny.sted ?? null, note: ny.notat ?? null }, now);
    const tasks = q('SELECT * FROM famcal51_task WHERE event_id=?').all(ev.id), vil = KJORING[ny.kjoring];
    for (const t of tasks) {
      if (!vil.includes(t.kind) && !t.assignee) { deleteTask51(ev.created_by, t.id); continue; }
      await patchTask51(ev.created_by, t.id, { at: `${f.dato}T${t.kind === 'bringing' ? ny.start : ny.slutt}`, ...(ny.person !== m.person ? { for: ny.person } : {}) }, now);
    }
    for (const kind of vil) if (!tasks.some((t) => t.kind === kind)) await addTask51(ev.created_by, ev.id, { kind, ...(ny.person ? { for: ny.person } : {}) }, now);
  }
  for (let w = 0; w < 2; w++) await materialiser(leggTil(mandag(idag(now)), 7 * w), now);
  return { mal: malUt(malRad(m.id), v) };
}
export function slettMal(v, id, now = Date.now()) {
  const m = malRad(id);
  if (!m) return { error: 'Fant ikke malen', status: 404 };
  if (m.created_by !== v && !isAdmin(v)) return { error: 'Bare den som laget malen (eller en administrator) kan slette den', status: 403 };
  for (const f of kommende(m.id, now)) { const ev = getEvent51(f.event_id); if (ev) deleteEvent51(ev.created_by, ev.id); }
  q('DELETE FROM familieplan_forekomst WHERE mal_id=?').run(m.id);
  q('DELETE FROM familieplan_mal WHERE id=?').run(m.id);
  return { ok: true };
}

/* ---------------- Uka ---------------- */

export async function uke(v, start, now = Date.now()) {
  await materialiser(start, now);
  const slutt = leggTil(start, 6);
  let middager = [];
  try { middager = middagerIUka(start); } catch (e) { console.warn('[familieplan] mat:', String(e?.message ?? e).slice(0, 120)); }
  const hendelser = listEvents51(v, start, slutt, now);
  const malPerson = {}, malId = {};
  if (hendelser.length) {
    const rader = q(`SELECT f.event_id, m.id AS mal, m.person FROM familieplan_forekomst f JOIN familieplan_mal m ON m.id=f.mal_id WHERE f.event_id IN (${hendelser.map(() => '?').join(',')})`).all(...hendelser.map((e) => e.id));
    for (const r of rader) { malId[r.event_id] = r.mal; if (r.person) malPerson[r.event_id] = r.person; }
  }
  return byggUke({ start, idag: idag(now), personer: members51(v), middager, hendelser, malPerson, malId, gjoremal: oppgaverIPerioden(v, start, slutt) });
}

/** «Hvem tar det?» → {ok} | {error, status} */
export async function ta(v, type, id) {
  if (type === 'kjoring') {
    const t = getTask51(+id);
    if (!t) return { error: 'Fant ikke kjøringen', status: 404 };
    if (t.assignee && t.assignee !== v) return { error: `${navnPaa(v, t.assignee)?.name ?? 'Noen'} har allerede tatt den`, status: 409 };
    const r = await patchTask51(v, t.id, { assignee: v });
    return r.error ? r : { ok: true };
  }
  if (type === 'gjoremal') { const r = taOppgave(v, id); return r.error ? r : { ok: true }; }
  return { error: 'type må være kjoring eller gjoremal', status: 400 };
}
export async function giFra(v, type, id) {
  if (type !== 'kjoring') return { error: 'Bare kjøring kan gis fra her. Gjøremål endres i Gjøremål.', status: 400 };
  const t = getTask51(+id);
  if (!t) return { error: 'Fant ikke kjøringen', status: 404 };
  if (t.assignee !== v) return { error: 'Du har ikke tatt denne', status: 403 };
  const r = await patchTask51(v, t.id, { assignee: null });
  return r.error ? r : { ok: true };
}

/* ---------------- Varsler ---------------- */

export const varselAv = (u) => ({ ...VARSEL_STANDARD, ...(kv.get(u, 'familieplan_varsel', null) ?? {}) });
const varselUt = (u) => ({ ...varselAv(u), epostTil: brukerEpost(u), epostKlar: !!transport(u) && !!brukerEpost(u) });
const dagTekst = (d) => dtf('nb-NO', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00Z`));

/** Bakgrunnsjobben: lager hendelsene fra malene for denne og neste uke, og sender varslene som er forfalt. → antall varsler */
export async function sendFamilieplanVarsler(now = Date.now()) {
  const m0 = mandag(idag(now));
  for (const s of [m0, leggTil(m0, 7)]) await materialiser(s, now).catch((e) => console.warn('[familieplan] maler:', e.message));
  let n = 0;
  for (const usr of listUsers()) {
    const u = usr.id, innst = varselAv(u), sendt = kv.get(u, 'familieplan_sendt', {}) ?? {};
    const forfalt = forfalteVarsler(innst, now, sendt);
    if (!forfalt.length) continue;
    for (const f of forfalt) {
      // Merk først, så en treg sending ikke gir dobbelt varsel i neste runde.
      sendt[f.nokkel] = now;
      kv.set(u, 'familieplan_sendt', Object.fromEntries(Object.entries(sendt).sort((a, b) => b[1] - a[1]).slice(0, 30)));
      let tekst = null;
      try { const w = await uke(u, mandag(f.dato), now); tekst = varselFor(w.dager.find((d) => d.dato === f.dato), u, f.slot); } catch (e) { console.warn('[familieplan] uke:', e.message); }
      if (!tekst) continue;
      if (innst.push) {
        await notifyUser(u, { title: tekst.tittel, body: tekst.linjer.slice(0, 4).join(' · '), url: '/#/kalender/familieplan', tag: `familieplan-${f.nokkel}`, category: 'familie',
          data: { kind: 'familieplan', dato: f.dato } }).catch(() => {});
        n++;
      }
      const til = brukerEpost(u);
      if (innst.epost && til && transport(u)) {
        const base = String(serverUrls47().publicUrl ?? '').replace(/\/+$/, '');
        await sendKalenderEpost(u, { type: 'plan', to: til, eventId: `familieplan-${f.dato}`, data: { fraNavn: 'Familieplanen', tittel: `Familieplanen ${f.slot === 'kveld' ? 'i morgen' : 'i dag'}: ${dagTekst(f.dato)}`,
          naar: dagTekst(f.dato), beskrivelse: tekst.linjer.join('\n'), ...(base ? { apne: `${base}/#/kalender/familieplan` } : {}) } }).catch((e) => console.warn('[familieplan] e-post:', String(e?.message ?? e).slice(0, 120)));
        n++;
      }
    }
  }
  return n;
}

/* ---------------- Ruter (/api/familieplan/*) ---------------- */

const authOrToken = (c, next) => authOrToken0(c, next); // sen binding
const svar = (c, r, ok = 200) => (r.error ? c.json({ error: r.error }, r.status ?? 400) : c.json(r, ok));
const jsonInn = async (c) => { const b = await c.req.json().catch(() => ({})); return b && typeof b === 'object' && !Array.isArray(b) ? b : {}; };
const malerFor = (v) => q('SELECT * FROM familieplan_mal ORDER BY ukedag, start, id').all().map((m) => malUt(m, v));

export const familieplanApi = new Hono();
familieplanApi.use('*', authOrToken);
familieplanApi.get('/uke', async (c) => {
  const v = c.get('user'), s = c.req.query('start');
  const start = mandag(DATO.test(s ?? '') ? s : idag());
  return c.json({ ...(await uke(v, start)), maler: malerFor(v), varsler: varselUt(v) });
});
familieplanApi.post('/ta', async (c) => { const b = await jsonInn(c); return svar(c, await ta(c.get('user'), b.type, b.id)); });
familieplanApi.post('/gi-fra', async (c) => { const b = await jsonInn(c); return svar(c, await giFra(c.get('user'), b.type, b.id)); });
familieplanApi.get('/maler', (c) => c.json({ maler: malerFor(c.get('user')), personer: members51(c.get('user')) }));
familieplanApi.post('/maler', async (c) => svar(c, await lagMal(c.get('user'), await jsonInn(c)), 201));
familieplanApi.patch('/maler/:id', async (c) => svar(c, await endreMal(c.get('user'), c.req.param('id'), await jsonInn(c))));
familieplanApi.delete('/maler/:id', (c) => svar(c, slettMal(c.get('user'), c.req.param('id'))));
familieplanApi.get('/varsler', (c) => c.json(varselUt(c.get('user'))));
familieplanApi.put('/varsler', async (c) => {
  const u = c.get('user'), r = normaliserVarsel(await jsonInn(c), varselAv(u));
  if (r.error) return c.json({ error: r.error }, 400);
  kv.set(u, 'familieplan_varsel', r.varsel);
  return c.json(varselUt(u));
});

registerJob('familieplan.varsler', 5 * 60_000, () => sendFamilieplanVarsler(), { note: 'Familieplanen: maler for to uker og varsler kvelden før og morgenen samme dag' });
