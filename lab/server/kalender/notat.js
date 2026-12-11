// Synk mellom Skjold Kalender og Skjold Notat. Alt er per bruker. Motstykket i Notat er server/kalender.js i notat-program.
//
// Notat → Kalender: brukeren kobler til Notat med adressen og en nøkkel laget i Notat (marg_…, gjelder bare Notats
// /api/kalender/notat/*). Datoene i Notat-databasene blir kalenderen «Notat» (id 'notat-kalender', source 'notat') i alle
// hendelseslistene (addEventSource), og står i kalenderlista sammen med iCal og HA (addExtKind i external.js), så navn, farge,
// vis/skjul og fjern virker som for et abonnement. Endrer brukeren tittel eller dato på en Notat-hendelse, skrives det tilbake
// til Notat (PATCH /api/kalender/events/notat-r-…); sletting tar bare bort datoen på raden i Notat, ikke siden.
//
// Kalender → Notat: brukeren lager en nøkkel her (fh_-token med bare tilgangen kalender:synk) og limer den inn i Notat.
// Notat leser hendelsene og kan lage, endre og slette egne hendelser (Personlig/Privat) gjennom API-et under.
//
//   GET    /api/kalender/notat/kobling                  → {connected, url, name, color, fetchedAt, error, keyIssued}   (økt)
//   POST   /api/kalender/notat/kobling {url, token, name?, color?} → 201 {calendar}                             (økt)
//   DELETE /api/kalender/notat/kobling                  → {ok}                                                    (økt)
//   POST   /api/kalender/notat/nokkel                   → {token}  vises én gang, erstatter forrige                (økt)
//   GET    /api/kalender/notat/hendelser?from&to        → {from, to, events:[synkform]}           (økt eller kalender:synk)
//   POST   /api/kalender/notat/hendelser {title, date, start?, end?, allDay?, location?, note?} → 201 {ok, event}
//   PATCH  /api/kalender/notat/hendelser/:id {…}        → {ok, event}
//   DELETE /api/kalender/notat/hendelser/:id            → {ok}
// synkform = {id, title, date, allDay, start, end, startTime, endTime, time, location, note, calendar, color, editable}
//
// Sikkerhet: nøkkelen til Notat lagres kryptert (sealSecret) og sendes aldri til nettleseren eller i logger. Adressen hentes
// bare når den er offentlig eller verten er godkjent av en administrator (samme liste som iCal, net/local-fetch.js), og
// omdirigeringer følges ikke, så nøkkelen bare går til verten brukeren la inn. Nøkkelen fra Notat-siden kan bare brukes på
// rutene over (kalender:synk), og kan bare lages med en innlogget økt.
import { Hono } from 'hono';
import { kv } from '../db.js';
import { sealSecret, openSecret } from '../settings.js';
import { sessionUser, userInfo } from '../auth/session.js';
import { tokenAccessOf, issueToken, revokeTokenOf } from '../finans/routes.js';
import { authOrToken } from '../mobile.js';
import { isLocalHost86, localHosts86, normHost86, approveIfAdmin86, LOCAL_MSG86 } from '../net/local-fetch.js';
import { osloDate, addDays } from '../dates/oslo.js';
import { addEventSource, eventsFor, eventInput, createEvent, updateEvent, deleteEvent, typeOf, osloAt, clearCalendarCache } from './events.js';
import { addExtKind, shades, PALETTE } from './external.js';
import { appCalendarsOf } from './calendars.js';

export const CAL_ID = 'notat-kalender';
export const SCOPE = 'kalender:synk';
const KEY = 'kal_notat', KEY_TOKEN = 'kal_notat_nokkel';
const COLOR = /^#[0-9a-f]{6}$/i, DATE = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const CACHE_MS = 5 * 60_000, MAX_BYTES = 5 * 1024 * 1024, MAX_RANGE = 400;
const pad = (n) => String(n).padStart(2, '0');

let F = (u, i) => fetch(u, i);
/** Bare for tester: erstatter fetch mot Notat. */
export const _setNotatFetch = (fn) => { F = fn ?? ((u, i) => fetch(u, i)); cache.clear(); };

const store = (u) => { const v = kv.get(u, KEY, null); return v && typeof v === 'object' && v.url ? v : null; };
const save = (u, v) => (v ? kv.set(u, KEY, v) : kv.del(u, KEY));

/** Adressen til Notat uten skråstrek til slutt, eller null (bare http/https, ingen brukernavn). */
export function normalizeNotatUrl(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    return `${u.origin}${u.pathname}`.replace(/\/+$/, '');
  } catch { return null; }
}

/* ---------------- Kall mot Notat ---------------- */

const err = (message, status = 502) => Object.assign(new Error(message), { status });
async function notatCall(row, path, { method = 'GET', body } = {}) {
  const url = `${row.url}${path}`, host = normHost86(new URL(url).hostname);
  // Samme regel som iCal: lokale verter bare når en administrator har godkjent dem.
  if (!localHosts86().includes(host) && await isLocalHost86(host)) throw err(LOCAL_MSG86, 403);
  const token = openSecret(row.token);
  if (!token) throw err('Nøkkelen til Skjold Notat kan ikke leses lenger. Koble til på nytt.', 409);
  let r;
  try {
    r = await F(url, { method, redirect: 'manual', signal: AbortSignal.timeout(12_000),
      headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'User-Agent': 'homelab-os kalender', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}) });
  } catch (e) { throw err(`Fikk ikke kontakt med Skjold Notat (${e.cause?.code ?? e.name})`); }
  if (r.status >= 300 && r.status < 400) throw err('Skjold Notat svarte med en omdirigering. Bruk den fulle adressen (https://…).');
  const text = await r.text();
  if (text.length > MAX_BYTES) throw err('Svaret fra Skjold Notat er for stort');
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch { throw err('Skjold Notat svarte ikke med JSON. Er adressen riktig?'); }
  if (r.status === 401 || r.status === 403) throw err('Skjold Notat avviste nøkkelen. Lag en ny i Notat og koble til på nytt.', 409);
  if (!r.ok) throw err(String(j.error ?? `Skjold Notat svarte ${r.status}`).slice(0, 300), r.status === 404 ? 404 : r.status === 400 ? 400 : 502);
  return j;
}

/* ---------------- Notat → Kalender: hendelsene ---------------- */

const cache = new Map(); // user → {at, from, to, items, url}
/** Radene fra Notat i [from, to] (datoer). Hentes for et bredt vindu og holdes i 5 minutter; ved feil brukes forrige svar. */
async function notatItems(u, row, from, to) {
  const today = osloDate();
  const win = { from: addDays(today, -120), to: addDays(today, MAX_RANGE) };
  const inWin = from >= win.from && to <= win.to;
  const c = cache.get(u);
  if (inWin && c && c.url === row.url && Date.now() - c.at < CACHE_MS && c.from === win.from) return c.items;
  const q = inWin ? win : { from, to: to > addDays(from, MAX_RANGE) ? addDays(from, MAX_RANGE) : to };
  try {
    const j = await notatCall(row, `/api/kalender/notat/hendelser?from=${q.from}&to=${q.to}`);
    const items = (Array.isArray(j.events) ? j.events : []).filter((e) => typeof e?.id === 'string' && DATE.test(e.date ?? '')).slice(0, 5000);
    if (inWin) cache.set(u, { at: Date.now(), from: win.from, to: win.to, items, url: row.url });
    if (row.error || !row.fetchedAt || Date.now() - row.fetchedAt > CACHE_MS) { const cur = store(u); if (cur) save(u, { ...cur, error: null, fetchedAt: Date.now() }); }
    return items;
  } catch (e) {
    const cur = store(u); if (cur && cur.error !== e.message) save(u, { ...cur, error: e.message, fetchedAt: Date.now() });
    if (c && c.url === row.url) return c.items;
    throw e;
  }
}
const addHour = (hm) => { const [h, m] = hm.split(':').map(Number); return h >= 23 ? '23:59' : `${pad(h + 1)}:${pad(m)}`; };
/** Én Notat-rad som hendelse i Kalender (samme form som de andre kildene). */
export function notatEvent(row, it) {
  const t = String(it.title || 'Uten tittel').slice(0, 200), timed = HM.test(it.time ?? '');
  const startMs = timed ? osloAt(it.date, it.time) : null, endHm = timed ? addHour(it.time) : null;
  const key = timed ? `${it.date.replace(/-/g, '')}T${it.time.replace(':', '')}` : it.date.replace(/-/g, '');
  const note = [it.database, it.status].filter(Boolean).join(' · ');
  return { id: `notat-r-${it.id}-${key}`, title: t, short: t.length > 18 ? `${t.slice(0, 17)}…` : t, subject: null, room: '', teacher: '', note: note || null,
    start: timed ? new Date(startMs).toISOString() : it.date, end: timed ? new Date(osloAt(it.date, endHm)).toISOString() : addDays(it.date, 1),
    allDay: !timed, date: it.date, time: timed ? `${it.time}–${endHm}` : null, inAllDayRow: !timed,
    type: typeOf({ title: t, allDay: !timed, source: 'google', durationMs: timed ? 3600_000 : 0 }), color: row.color, source: 'notat', calendar: CAL_ID,
    editable: true, reminder: 'none', extCalendar: CAL_ID, origin: row.name || 'Skjold Notat', notatId: it.id };
}
addEventSource(async (user, fromDate, toDate) => {
  const row = store(user);
  if (!row) return null; // skjult kalender (visible:false) filtreres i klientene, som for iCal
  const items = await notatItems(user, row, fromDate, toDate);
  return { id: 'notat', name: row.name || 'Notat', events: items.filter((it) => it.date >= fromDate && it.date <= toDate).map((it) => notatEvent(row, it)) };
});

/* ---------------- Kalenderlista (via external.js) ---------------- */

function calOut(row) {
  return { id: CAL_ID, key: CAL_ID, name: row.name || 'Notat', color: row.color, ...shades(row.color), backend: 'notat', sources: ['notat'], visible: row.visible !== false, hidMenu: !!row.hidMenu,
    builtin: false, writable: false, source: 'notat', badge: 'Skjold Notat', url: row.url, fetchedAt: row.fetchedAt ? new Date(row.fetchedAt).toISOString() : null, error: row.error ?? null };
}
addExtKind({
  isId: (id) => id === CAL_ID,
  list: (u) => { const r = store(u); return r ? [calOut(r)] : []; },
  patch: (u, id, b) => {
    const r = store(u);
    if (!r) return { error: 'Fant ikke kalenderen', status: 404 };
    if (b.name !== undefined) { const n = String(b.name ?? '').replace(/\s+/g, ' ').trim(); if (!n || n.length > 40) return { error: 'Navnet må være 1–40 tegn' }; r.name = n; }
    if (b.color !== undefined) { if (!COLOR.test(String(b.color))) return { error: 'Farge må være #rrggbb' }; r.color = b.color.toLowerCase(); }
    for (const k of ['visible', 'hidMenu']) if (b[k] !== undefined) { if (typeof b[k] !== 'boolean') return { error: `${k} må være true eller false` }; r[k] = b[k]; }
    save(u, r); clearCalendarCache(u);
    return { calendar: calOut(r) };
  },
  remove: (u) => { if (!store(u)) return false; save(u, null); cache.delete(u); clearCalendarCache(u); return true; },
});

/* ---------------- Tilkobling ---------------- */

export async function connectNotat(u, b) {
  const url = normalizeNotatUrl(b?.url), token = String(b?.token ?? '').trim();
  if (!url) return { error: 'Skriv adressen til Skjold Notat, for eksempel https://notat.eksempel.no' };
  if (!/^marg_[A-Za-z0-9_-]{20,}$/.test(token)) return { error: 'Lim inn nøkkelen fra Skjold Notat (den starter med marg_)' };
  if (b.color !== undefined && !COLOR.test(String(b.color))) return { error: 'Farge må være #rrggbb' };
  await approveIfAdmin86(u, url).catch(() => {}); // en admin som selv legger inn en lokal adresse, godkjenner verten (som iCal)
  const row = { url, token: sealSecret(token), name: String(b.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'Notat',
    color: (b.color ?? PALETTE.find((c) => !appCalendarsOf(u).some((x) => x.color === c)) ?? PALETTE[4]).toLowerCase(), visible: true, hidMenu: false, created: Date.now(), fetchedAt: null, error: null };
  try { const t = osloDate(); await notatCall(row, `/api/kalender/notat/hendelser?from=${t}&to=${t}`); }
  catch (e) { return { error: `Fikk ikke koblet til Skjold Notat: ${e.message}`, status: e.status === 403 ? 403 : 400 }; }
  row.fetchedAt = Date.now();
  save(u, row); cache.delete(u); clearCalendarCache(u);
  return { calendar: calOut(row) };
}

/** Ny nøkkel for Notat (bare kalender:synk). Den forrige trekkes tilbake. → {token} */
export function issueNotatKey(u) {
  const old = kv.get(u, KEY_TOKEN, null);
  if (old) revokeTokenOf(u, old);
  const t = issueToken(u, { name: 'Skjold Notat (kalendersynk)', scopes: [SCOPE], never: true });
  kv.set(u, KEY_TOKEN, t.fullId);
  return { token: t.token };
}

/* ---------------- Kalender → Notat: API-et Notat bruker ---------------- */

const nameOf = (u) => { const m = new Map(appCalendarsOf(u).map((c) => [c.id, c.name])); return (e) => m.get(e.appCalendar) ?? null; };
const OSLO_HM = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const hmOf = (iso) => OSLO_HM.format(new Date(iso));
/** En hendelse i formen Notat får (ingen interne felt som googleId). */
export function syncOut(e, calName = () => null) {
  return { id: e.id, title: e.title, date: e.date, allDay: !!e.allDay, start: e.start, end: e.end, startTime: e.allDay ? null : hmOf(e.start), endTime: e.allDay ? null : hmOf(e.end),
    time: e.time ?? null, location: e.room || '', note: e.note ?? '', calendar: calName(e) ?? e.origin ?? null, color: e.appColor ?? e.color ?? null, editable: !!e.editable };
}

export const notatApi = new Hono();
const bad = (c, msg, status = 400) => c.json({ error: msg }, status);
// Økt (nettleseren) eller fh_-token med kalender:synk (Notat-serveren).
const syncAuth = async (c, next) => {
  let id = sessionUser(c);
  if (!id) { const a = tokenAccessOf(c); if (a?.scopes.has(SCOPE)) id = a.user; }
  if (!id || !userInfo(id)) return c.json({ error: 'Ikke innlogget' }, 401);
  c.set('user', id);
  await next();
};
// Oppsettet (kobling og nøkkel) krever innlogget økt i nettleseren, ikke et token.
const sessionOnly = async (c, next) => {
  const id = sessionUser(c);
  if (!id || !userInfo(id)) return c.json({ error: 'Logg inn i Skjoldlab for å koble til Skjold Notat' }, 401);
  c.set('user', id);
  await next();
};
notatApi.get('/kobling', sessionOnly, (c) => {
  const u = c.get('user'), r = store(u);
  return c.json(r ? { connected: true, url: r.url, name: r.name, color: r.color, fetchedAt: r.fetchedAt ? new Date(r.fetchedAt).toISOString() : null, error: r.error ?? null, keyIssued: !!kv.get(u, KEY_TOKEN, null) }
    : { connected: false, keyIssued: !!kv.get(u, KEY_TOKEN, null) });
});
notatApi.post('/kobling', sessionOnly, async (c) => {
  const r = await connectNotat(c.get('user'), await c.req.json().catch(() => ({})));
  return r.error ? bad(c, r.error, r.status ?? 400) : c.json(r, 201);
});
notatApi.delete('/kobling', sessionOnly, (c) => { const u = c.get('user'); save(u, null); cache.delete(u); clearCalendarCache(u); return c.json({ ok: true }); });
notatApi.post('/nokkel', sessionOnly, (c) => c.json(issueNotatKey(c.get('user')), 201, { 'Cache-Control': 'no-store' }));

notatApi.get('/hendelser', syncAuth, async (c) => {
  const u = c.get('user'), t = osloDate();
  const from = DATE.test(c.req.query('from') ?? '') ? c.req.query('from') : addDays(t, -60);
  let to = DATE.test(c.req.query('to') ?? '') ? c.req.query('to') : addDays(t, 365);
  if (to < from) to = from;
  if (to > addDays(from, MAX_RANGE)) to = addDays(from, MAX_RANGE);
  const { events } = await eventsFor(u, from, to);
  const name = nameOf(u);
  return c.json({ from, to, events: events.filter((e) => e.source !== 'notat').map((e) => syncOut(e, name)) }); // Notats egne rader sendes ikke tilbake
});
const fieldsOf = (b) => { const o = {}; for (const k of ['title', 'date', 'start', 'end', 'endDate', 'allDay', 'location', 'note']) if (b?.[k] !== undefined) o[k] = b[k]; if (o.allDay === undefined && o.start !== undefined) o.allDay = !o.start; return o; };
const fail = (c, e) => bad(c, String(e?.message ?? e).slice(0, 300), e?.status && e.status < 500 ? e.status : 502);
notatApi.post('/hendelser', syncAuth, async (c) => {
  const u = c.get('user');
  const r = eventInput({ ...fieldsOf(await c.req.json().catch(() => ({}))), calendar: 'privat' });
  if (r.error) return bad(c, r.error);
  try { const ev = await createEvent(u, { ...r.value, origin: 'Skjold Notat' }); return c.json({ ok: true, event: ev ? syncOut(ev, nameOf(u)) : null }, 201); } catch (e) { return fail(c, e); }
});
notatApi.patch('/hendelser/:id', syncAuth, async (c) => {
  const u = c.get('user'), id = c.req.param('id');
  if (id.startsWith('notat-r-')) return bad(c, 'Denne hendelsen kommer fra Skjold Notat. Endre den der.');
  try { const ev = await updateEvent(u, id, fieldsOf(await c.req.json().catch(() => ({})))); return c.json({ ok: true, event: ev ? syncOut(ev, nameOf(u)) : null }); } catch (e) { return fail(c, e); }
});
notatApi.delete('/hendelser/:id', syncAuth, async (c) => {
  const id = c.req.param('id');
  if (id.startsWith('notat-r-')) return bad(c, 'Denne hendelsen kommer fra Skjold Notat. Endre den der.');
  try { return c.json(await deleteEvent(c.get('user'), id)); } catch (e) { return fail(c, e); }
});

/* ---------------- Endre en Notat-hendelse fra Kalender (skriver tilbake til Notat) ---------------- */

const ROW_ID = /^notat-r-(.+)-(\d{8})(?:T\d{4})?$/;
/** PATCH-feltene fra Kalender-skjemaet → {title?, date?} for Notat. date er YYYY-MM-DD eller YYYY-MM-DDTHH:MM. */
export function notatPatch(b, ev) {
  const out = {};
  if (b.title !== undefined) out.title = b.title;
  const date = b.date ?? ev.date, allDay = b.allDay ?? ev.allDay, start = b.start ?? (ev.allDay ? null : hmOf(ev.start));
  if (b.date !== undefined || b.allDay !== undefined || b.start !== undefined) {
    if (!DATE.test(String(date))) return { error: 'Ugyldig dato (YYYY-MM-DD)' };
    if (!allDay && !HM.test(String(start ?? ''))) return { error: 'Ugyldig starttid (HH:MM)' };
    out.date = allDay ? date : `${date}T${start}`;
  }
  return { value: out };
}
async function writeBack(c) {
  const u = c.get('user'), id = decodeURIComponent(c.req.path.split('/').pop()), m = id.match(ROW_ID), row = store(u);
  if (!m || !row) return bad(c, 'Fant ikke hendelsen', 404);
  const d = `${m[2].slice(0, 4)}-${m[2].slice(4, 6)}-${m[2].slice(6, 8)}`;
  const ev = (await eventsFor(u, d, d)).events.find((e) => e.id === id);
  if (!ev) return bad(c, 'Fant ikke hendelsen', 404);
  const b = c.req.method === 'DELETE' ? {} : await c.req.json().catch(() => ({})) ?? {};
  try {
    if (c.req.method === 'DELETE') await notatCall(row, '/api/kalender/notat/rad', { method: 'POST', body: { id: m[1], remove: true } });
    else {
      const p = notatPatch(b, ev);
      if (p.error) return bad(c, p.error);
      if (!Object.keys(p.value).length) return c.json({ ok: true, event: ev });
      await notatCall(row, '/api/kalender/notat/rad', { method: 'POST', body: { id: m[1], ...p.value } });
    }
  } catch (e) { return fail(c, e); }
  cache.delete(u); clearCalendarCache(u);
  if (c.req.method === 'DELETE') return c.json({ ok: true });
  const day = DATE.test(b.date ?? '') ? b.date : ev.date;
  const again = (await eventsFor(u, day, day)).events.find((e) => e.notatId === m[1]) ?? null;
  return c.json({ ok: true, event: again });
}
/** Mellomvare på /api/kalender/events/* før de andre: PATCH og DELETE på Notat-hendelser går til Notat. */
export const notatEventsMw = async (c, next) => {
  const last = decodeURIComponent(c.req.path.split('/').pop() ?? '');
  if (!['PATCH', 'DELETE'].includes(c.req.method) || !last.startsWith('notat-r-') || c.req.path.split('/').length !== 5) return next();
  let out;
  const denied = await authOrToken(c, async () => { out = await writeBack(c); });
  return denied ?? out;
};
