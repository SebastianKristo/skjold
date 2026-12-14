// Skjold Huske: påminnelsesappen bygger på Gjøremål (samme lister, oppgaver, deling, Glimt og HA-synk) og legger til det
// som mangler under /api/huske. Hele API-et står i docs/huske-kontrakt.md (Android- og Apple-appene bygger på den).
//
//   GET    /api/huske                      alt nettversjonen og appene trenger: lister, grupper, oppgaver, faste lister (Nå, Fremover …)
//   POST   /api/huske/parse {text, list?}  «Skriv som du snakker»: hva tolkeren forsto (tolker.js), uten å lagre
//   POST   /api/huske/add {text, list?, view?, lastId?}  lager oppgaven(e), eller endrer forrige («flytt den til 11»)
//   PUT    /api/huske/lists/:id/order {ids}               egen rekkefølge på oppgavene i en liste (dra og slipp)
//   POST   /api/huske/tasks/:id/move {list?, before?, after?}  flytter én oppgave (dra og slipp, også til en annen liste)
//   GET    /api/huske/layout · PUT /api/huske/layout       grupper av lister og rekkefølgen på listene (per bruker)
//   POST   /api/huske/groups · PATCH/DELETE /api/huske/groups/:id
//   GET    /api/huske/snooze-options · POST /api/huske/tasks/:id/snooze {preset|until} · DELETE /api/huske/tasks/:id/snooze
//   POST   /api/huske/tasks/:id/complete   «Ferdig» fra varselet (gjentakelser får neste forekomst)
//   POST   /api/huske/action {token, action, preset?} · GET /huske/handling?t=…&a=…   handlingene i varselet uten innlogging
//   GET/POST/PATCH/DELETE /api/huske/places   lagrede steder (navn, punkt og radius)
//   GET    /api/huske/geofences · POST /api/huske/geofences/hit   stedsvarsler: appene lager geofencen, serveren sier hva og hvor
//   GET/PUT /api/huske/settings · GET /api/huske/settings/ha-services   hvor påminnelsene sendes (web, apper, Home Assistant)
//   GET    /api/huske/plan?days=7           planen appene bruker for lokale varsler
//   POST   /api/huske/test-reminder         et prøvevarsel til kanalene som er på
// Påminnelsene sendes av jobben «huske.paminnelser» (hvert minutt) gjennom notifyUser (sanntid, køen til appene og Web Push)
// og Home Assistant (notify.*). Varselet har handlingene «Utsett» og «Ferdig».
import { Hono } from '../../hono.js';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { kv, OWNER } from '../db.js';
import { authOrToken as authOrToken0 } from '../mobile.js';
import { userInfo } from '../auth/session.js';
import { notifyUser } from '../notify.js';
import { registerJob } from '../jobs/index.js';
import { cfg } from '../settings.js';
import { serverUrls47 } from '../system/server-urls.js';
import { broadcast } from '../realtime.js';
import { osloParts, osloToUtc, addDays, isIsoDate, mondayOf } from '../dates/oslo.js';
import { tabOrder43 } from './order.js';
import { tasksHaSummary45 } from './ha.js';
import { tolk, oppgaveFelt, kortDato, langDato, gjentasTekst, EARLY, EARLY_TEXT, PLACES, PLACE_TEXT } from './tolker.js';

const authOrToken = (c, next) => authOrToken0(c, next); // sen binding (mobile.js → routes.js → huske.js)
let H = null; // hjelperne fra routes.js (initHuske)
const MIN = 60_000, DAY = 86_400_000;
const EARLY_MIN = { none: 0, '5m': 5, '15m': 15, '30m': 30, '1h': 60, '1d': 1440, '2d': 2880, '1w': 10080 };
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const iso = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString() : null);
const str = (v, n) => String(v ?? '').trim().replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const hasCol = (t, col) => H.q(`PRAGMA table_info(${t})`).all().some((c) => c.name === col);
const newId = (p) => `${p}${randomBytes(5).toString('hex')}`;

/* ---------------- Oppsett ---------------- */

function migrate() {
  for (const [col, def] of [['pos', 'REAL'], ['snooze_until', 'INTEGER'], ['remind_sent', 'INTEGER'], ['geo_fired_at', 'INTEGER'], ['source_text', 'TEXT']]) {
    if (!hasCol('hl_tasks', col)) H.db.exec(`ALTER TABLE hl_tasks ADD COLUMN ${col} ${def}`);
  }
  H.db.exec(`
  CREATE INDEX IF NOT EXISTS hl_tasks_huske_pos ON hl_tasks(list, pos);
  CREATE TABLE IF NOT EXISTS huske_groups (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, collapsed INTEGER NOT NULL DEFAULT 0, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS huske_groups_user ON huske_groups(user_id, sort);
  CREATE TABLE IF NOT EXISTS huske_list_place (user_id TEXT NOT NULL, list_id TEXT NOT NULL, group_id TEXT, sort REAL NOT NULL DEFAULT 0, PRIMARY KEY (user_id, list_id));
  CREATE TABLE IF NOT EXISTS huske_places (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, radius INTEGER NOT NULL DEFAULT 150, place TEXT, created INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS huske_places_user ON huske_places(user_id);
  `);
}

/** Kalles av routes.js når tabellene finnes. */
export function initHuske(helpers) {
  H = helpers;
  migrate();
}

/* ---------------- Innstillinger ---------------- */

export const SNOOZE_IDS = ['10m', '15m', '30m', '1h', '3h', 'kveld', 'morgen', 'neste-uke'];
const DEFAULT_SETTINGS = { channels: { web: true, app: true, ha: false }, haService: null, allDayTime: '08:00', defaultEarly: '1h', snoozeDefault: '10m', eveningTime: '20:00', morningTime: '08:00' };
export function settingsOf(u) {
  const s = kv.get(u, 'huske_settings', {}) ?? {};
  const ch = s.channels ?? {};
  return {
    channels: { web: typeof ch.web === 'boolean' ? ch.web : true, app: typeof ch.app === 'boolean' ? ch.app : true, ha: typeof ch.ha === 'boolean' ? ch.ha : false },
    haService: typeof s.haService === 'string' && /^notify\.[a-z0-9_]+$/.test(s.haService) ? s.haService : null,
    allDayTime: HM.test(s.allDayTime) ? s.allDayTime : DEFAULT_SETTINGS.allDayTime,
    defaultEarly: EARLY.includes(s.defaultEarly) ? s.defaultEarly : DEFAULT_SETTINGS.defaultEarly,
    snoozeDefault: SNOOZE_IDS.includes(s.snoozeDefault) ? s.snoozeDefault : DEFAULT_SETTINGS.snoozeDefault,
    eveningTime: HM.test(s.eveningTime) ? s.eveningTime : DEFAULT_SETTINGS.eveningTime,
    morningTime: HM.test(s.morningTime) ? s.morningTime : DEFAULT_SETTINGS.morningTime,
  };
}
const haReady = () => !!(cfg('ha_url') && cfg('ha_token'));

/* ---------------- Når påminnelsen kommer ---------------- */

/** Hvem påminnelsen gjelder: den som har fått oppgaven, ellers den som lagde den (delte lister varsler bare om det som gjelder deg). */
export const recipientOf = (r) => r.assignee || r.created_by || null;

/**
 * Tidspunktet (ms) påminnelsen skal komme, eller null. Utsatt vinner. Uten klokkeslett brukes «hele dagen»-tiden (standard 08:00).
 * Varsel før: minutter og timer gjelder bare oppgaver med klokkeslett; dager og uker gjelder alle med dato.
 */
export function remindAtOf(r, s = settingsOf(recipientOf(r) ?? OWNER)) {
  if (!r || r.done || r.archived_at) return null;
  if (!isIsoDate(r.due)) return Number.isFinite(r.snooze_until) && r.snooze_until > 0 ? r.snooze_until : null;
  const base = osloToUtc(r.due, HM.test(r.time ?? '') ? r.time : s.allDayTime).getTime();
  const e = EARLY_MIN[r.early] ?? 0;
  const at = r.time ? base - e * MIN : e >= 1440 ? base - e * MIN : base;
  // Utsatt: gjelder så lenge den ikke er eldre enn selve påminnelsen (da er oppgaven flyttet senere, og den nye tiden gjelder).
  if (Number.isFinite(r.snooze_until) && r.snooze_until > 0 && r.snooze_until >= at) return r.snooze_until;
  return at;
}

/** Felt til itemOut i routes.js. Klientene viser tekstene og regner ikke selv (Logikk hører hjemme på serveren). */
export function huskeOut(r) {
  if (!H) return {};
  const t = H.today();
  let geo = null; try { geo = r.geo ? JSON.parse(r.geo) : null; } catch { geo = null; }
  const remindAt = remindAtOf(r);
  const dueState = r.done || !r.due ? null : r.due < t ? 'over' : r.due === t ? 'today' : null;
  return {
    pos: r.pos ?? null, snoozeUntil: r.snooze_until && remindAt === r.snooze_until ? iso(r.snooze_until) : null, remindAt: iso(remindAt),
    dueText: r.due ? `${kortDato(r.due, t)}${r.time ? ` ${r.time}` : ''}` : null, dueState, repText: r.rep && r.rep !== 'none' ? gjentasTekst(r.rep, r.due) : null,
    earlyText: r.early && r.early !== 'none' ? EARLY_TEXT[r.early] : null,
    placeText: geo ? `${geo.on === 'leave' ? 'Når du drar fra' : 'Når du kommer til'} ${geo.label ?? 'stedet'}` : r.place ? placeText(r.place) : null,
    geoRadius: geo ? geo.radius ?? 150 : null, geoOn: geo ? geo.on ?? 'arrive' : null, sourceText: r.source_text ?? null,
  };
}
const placeText = (p) => (p === 'leave' ? 'Når du drar hjemmefra' : p === 'home' ? 'Når du kommer hjem' : p === 'store' ? 'Når du er ved butikken' : `Når du kommer til ${PLACE_TEXT[p] ?? p}`);

/* ---------------- Utsett ---------------- */

/** Valgene for «Utsett» nå. → [{id, label, at}] (at = ISO). «I kveld» bare før kveldstiden. */
export function snoozeOptions(now = Date.now(), s = DEFAULT_SETTINGS) {
  const p = osloParts(now), t = p.date;
  const at = (date, hm) => osloToUtc(date, hm).getTime();
  const [eh, em] = s.eveningTime.split(':').map(Number);
  const out = [
    { id: '10m', label: '10 min', at: now + 10 * MIN },
    { id: '15m', label: '15 min', at: now + 15 * MIN },
    { id: '30m', label: '30 min', at: now + 30 * MIN },
    { id: '1h', label: '1 time', at: now + 60 * MIN },
    { id: '3h', label: '3 timer', at: now + 180 * MIN },
  ];
  if (p.minutes < eh * 60 + em - 30) out.push({ id: 'kveld', label: `I kveld ${s.eveningTime}`, at: at(t, s.eveningTime) });
  out.push({ id: 'morgen', label: `I morgen ${s.morningTime}`, at: at(addDays(t, 1), s.morningTime) });
  out.push({ id: 'neste-uke', label: `Mandag ${s.morningTime}`, at: at(mondayOf(addDays(t, 7)), s.morningTime) });
  return out.map((x) => ({ ...x, at: new Date(x.at).toISOString() }));
}
/** De fire som vises først (i varselet og i appene). */
const SNOOZE_SHORT = ['10m', '1h', 'kveld', 'morgen'];
const snoozeShort = (now, s) => { const all = snoozeOptions(now, s); const short = all.filter((x) => SNOOZE_SHORT.includes(x.id)); return short.length >= 4 ? short : [...short, all.find((x) => x.id === 'neste-uke')].filter(Boolean); };

function snoozeTask(u, id, b, now = Date.now()) {
  const cur = H.byId(+id);
  if (!cur || !H.canSeeTask(cur, u)) return { status: 404, body: { error: 'Fant ikke oppgaven' } };
  if (cur.done) return { status: 400, body: { error: 'Oppgaven er allerede gjort' } };
  let until = null, label = null;
  if (b?.until) {
    const t = Date.parse(b.until);
    if (!Number.isFinite(t) || t <= now || t > now + 366 * DAY) return { status: 400, body: { error: 'until må være et tidspunkt fram i tid (ISO 8601)' } };
    until = t;
    const p = osloParts(t);
    label = `${kortDato(p.date, osloParts(now).date)} ${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
  } else {
    const preset = b?.preset ?? settingsOf(u).snoozeDefault;
    const opt = snoozeOptions(now, settingsOf(u)).find((x) => x.id === preset);
    if (!opt) return { status: 400, body: { error: `preset må være ${SNOOZE_IDS.join(', ')}` } };
    until = Date.parse(opt.at); label = opt.label;
  }
  H.q('UPDATE hl_tasks SET snooze_until=?, updated_at=? WHERE id=?').run(until, Date.now(), cur.id);
  const row = H.byId(cur.id), item = H.itemOut(row);
  H.send(H.audienceOfTask(row), 'updated', { item });
  return { status: 200, body: { item, until: iso(until), label, toast: `Utsatt til ${label.charAt(0).toLowerCase()}${label.slice(1)}` } };
}
function unsnooze(u, id) {
  const cur = H.byId(+id);
  if (!cur || !H.canSeeTask(cur, u)) return { status: 404, body: { error: 'Fant ikke oppgaven' } };
  H.q('UPDATE hl_tasks SET snooze_until=NULL, remind_sent=NULL, updated_at=? WHERE id=?').run(Date.now(), cur.id);
  const row = H.byId(cur.id), item = H.itemOut(row);
  H.send(H.audienceOfTask(row), 'updated', { item });
  return { status: 200, body: { item } };
}
function completeTask(u, id) {
  const r = H.patchTask(u, +id, { done: true });
  if (r.status === 200) r.body.toast = r.body.next ? `Gjort. Neste: ${r.body.next.dueText ?? ''}`.trim() : 'Gjort';
  return r;
}

/* ---------------- Handlinger i varselet uten innlogging (signert lenke) ---------------- */
// Varselet har handlingene «Utsett» og «Ferdig». Web Push og appene svarer med innloggingen de har. Home Assistant (og andre
// som bare kan åpne en lenke) får en signert lenke som gjelder én oppgave for én bruker i tre døgn, og bare disse to handlingene.

const actionKey = () => {
  let k = kv.get(OWNER, 'huske_action_key', null);
  if (!k) { k = randomBytes(32).toString('base64url'); kv.set(OWNER, 'huske_action_key', k); }
  return Buffer.from(k, 'base64url');
};
export function actionToken(u, taskId, now = Date.now()) {
  const body = Buffer.from(`${u}.${taskId}.${Math.floor(now / 1000) + 3 * 86400}`).toString('base64url');
  const sig = createHmac('sha256', actionKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}
export function readActionToken(token, now = Date.now()) {
  const [body, sig] = String(token ?? '').split('.');
  if (!body || !sig) return null;
  const want = createHmac('sha256', actionKey()).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  const [u, taskId, exp] = Buffer.from(body, 'base64url').toString().split('.');
  if (!u || !/^\d+$/.test(taskId ?? '') || !(+exp * 1000 > now) || !userInfo(u)) return null;
  return { user: u, taskId: +taskId };
}
function runAction(token, action, preset) {
  const t = readActionToken(token);
  if (!t) return { status: 401, body: { error: 'Lenken er utløpt eller ugyldig' } };
  if (action === 'done') return completeTask(t.user, t.taskId);
  if (action === 'snooze') return snoozeTask(t.user, t.taskId, preset ? { preset } : {});
  return { status: 400, body: { error: "action må være 'done' eller 'snooze'" } };
}

/* ---------------- Varselet ---------------- */

/** Teksten under tittelen: «Om 30 min · Hjemme · 1 av 2 underoppgaver». */
function reminderBody(r, now) {
  const l = r.list ? H.listRow(r.list) : null;
  let when = 'Nå';
  if (r.due && r.time) {
    const start = osloToUtc(r.due, r.time).getTime(), d = Math.round((start - now) / MIN);
    when = d > 1 && d < 120 ? `Om ${d} min` : d >= 120 && r.due === H.today() ? `Kl ${r.time}` : d <= -1 ? `Kl ${r.time}` : r.due === H.today() ? 'Nå' : `${kortDato(r.due, H.today())} kl ${r.time}`;
  } else if (r.due) when = r.due < H.today() ? 'Forfalt' : r.due === H.today() ? 'I dag' : kortDato(r.due, H.today());
  let subs = []; try { subs = JSON.parse(r.subs ?? '[]'); } catch { subs = []; }
  const sub = subs.length ? `${subs.filter((x) => x?.done).length} av ${subs.length} underoppgaver` : null;
  return [when, l?.name, sub].filter(Boolean).join(' · ');
}
/** Varselet for en oppgave (samme form i planen, Web Push, køen og Home Assistant). */
export function reminderPayload(r, u, now = Date.now(), at = remindAtOf(r)) {
  const s = settingsOf(u);
  const opts = snoozeShort(now, s);
  const def = opts.find((x) => x.id === s.snoozeDefault) ?? opts[0];
  return {
    title: r.title, body: reminderBody(r, now), url: `/huske/#/oppgave/${r.id}`, tag: `huske-${r.id}`, category: 'huske',
    data: {
      kind: 'huske.paminnelse', taskId: r.id, listId: r.list || null, at: iso(at),
      actions: [{ action: 'snooze', title: `Utsett ${def.label.charAt(0).toLowerCase()}${def.label.slice(1)}` }, { action: 'done', title: 'Ferdig' }],
      snooze: { default: def.id, options: opts }, actionToken: actionToken(u, r.id, now),
    },
  };
}

/** Home Assistant: notify.<tjeneste> med handlingene som lenker når serveren har en offentlig adresse (PUBLIC_URL). */
async function sendHa(service, p) {
  const base = String(cfg('ha_url') || '').replace(/\/$/, ''), token = cfg('ha_token');
  if (!base || !token || !service) return { ok: false, error: 'Home Assistant er ikke satt opp' };
  const urls = serverUrls47();
  const pub = urls.source?.publicUrl === 'env' ? urls.publicUrl.replace(/\/$/, '') : null;
  const link = (a, extra = '') => `${pub}/huske/handling?t=${encodeURIComponent(p.data.actionToken)}&a=${a}${extra}`;
  const data = { tag: p.tag, group: 'skjold-huske', ...(pub && p.data.taskId ? { url: `${pub}${p.url}`, clickAction: `${pub}${p.url}`,
    actions: [{ action: 'URI', title: p.data.actions[0].title, uri: link('snooze', `&p=${p.data.snooze.default}`) }, { action: 'URI', title: 'Ferdig', uri: link('done') }] } : {}) };
  try {
    const r = await fetch(`${base}/api/services/notify/${service.replace(/^notify\./, '')}`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: p.title, message: p.body || p.title, data }), signal: AbortSignal.timeout(8000) });
    return r.ok ? { ok: true } : { ok: false, error: `Home Assistant svarte ${r.status}` };
  } catch (e) { return { ok: false, error: `Fikk ikke kontakt med Home Assistant (${e.cause?.code ?? e.message})` }; }
}

/** Sender ett varsel til kanalene brukeren har slått på. → {web, app, ha, notify} */
export async function deliver(u, p, now = Date.now()) {
  const s = settingsOf(u);
  const res = await notifyUser(u, p, { now, queue: s.channels.app, push: s.channels.web });
  let ha = null;
  if (s.channels.ha && s.haService && !res.skipped?.startsWith?.('varsler av') && !res.skipped?.includes?.('huske av')) ha = await sendHa(s.haService, p);
  return { notify: res, ha };
}

/** Jobben: sender påminnelsene som har kommet, én gang per tidspunkt. Eldre enn 6 timer sendes ikke (serveren var nede). → antall sendt */
export async function runReminders(now = Date.now()) {
  if (!H) return 0;
  const t = H.today();
  const rows = H.q(`SELECT * FROM hl_tasks WHERE done=0 AND archived_at IS NULL AND ((due IS NOT NULL AND due<=?) OR snooze_until IS NOT NULL)`).all(addDays(t, 8));
  let sent = 0;
  for (const r of rows) {
    const u = recipientOf(r);
    if (!u || !userInfo(u)) continue;
    const at = remindAtOf(r, settingsOf(u));
    if (!at || at > now || at < now - 6 * 3600_000 || r.remind_sent === at) continue;
    H.q('UPDATE hl_tasks SET remind_sent=? WHERE id=?').run(at, r.id);
    try { await deliver(u, reminderPayload(r, u, now, at), now); sent++; } catch (e) { console.warn('[huske] varsel:', e.message); }
  }
  return sent;
}
registerJob('huske.paminnelser', MIN, () => runReminders(), { note: 'Skjold Huske: påminnelser (tid, utsatt) til web, appene og Home Assistant', firstRunAfterMs: 15_000 });

/** Planen for lokale varsler i appene: påminnelsene de neste dagene for brukeren. */
export function planFor(u, days = 7, now = Date.now()) {
  const t = H.today(), until = now + days * DAY;
  const rows = H.q(`SELECT * FROM hl_tasks WHERE done=0 AND archived_at IS NULL AND ((due IS NOT NULL AND due<=?) OR snooze_until IS NOT NULL) AND ${H.VISIBLE}`).all(addDays(t, days + 8), { u });
  const s = settingsOf(u);
  return rows.filter((r) => recipientOf(r) === u).map((r) => ({ r, at: remindAtOf(r, s) })).filter((x) => x.at && x.at > now - MIN && x.at <= until)
    .sort((a, b) => a.at - b.at).slice(0, 64).map(({ r, at }) => { const p = reminderPayload(r, u, now, at); return { taskId: r.id, at: iso(at), title: p.title, body: p.body, tag: `${p.tag}-${at}`, url: p.url, listId: r.list || null, actions: p.data.actions, snooze: p.data.snooze }; });
}

/* ---------------- Rekkefølge ---------------- */

/** Oppgavene i en liste i egen rekkefølge: pos først, så de uten pos (eldste først). */
const byPos = (a, b) => (a.pos ?? Infinity) - (b.pos ?? Infinity) || (a.pos == null && b.pos == null ? a.createdAt - b.createdAt : 0) || a.id - b.id;

function setOrder(u, listId, ids) {
  const l = H.listRow(listId);
  if (!H.canSeeList(l, u)) return { status: 404, body: { error: 'Fant ikke listen' } };
  if (!Array.isArray(ids) || ids.length > 2000 || ids.some((x) => !Number.isInteger(+x))) return { status: 400, body: { error: 'Forventet {ids:[oppgave-id]}' } };
  const mine = new Set(H.q('SELECT id FROM hl_tasks WHERE list=?').pluck().all(l.id));
  const order = [...new Set(ids.map(Number))].filter((x) => mine.has(x));
  const now = Date.now();
  H.db.transaction(() => { order.forEach((id, i) => H.q('UPDATE hl_tasks SET pos=?, updated_at=? WHERE id=?').run(i, now, id)); })();
  H.send(H.audienceOfList(l), 'order', { list: l.id, ids: order });
  return { status: 200, body: { ok: true, list: l.id, ids: order } };
}
/** Plass mellom to naboer (before = oppgaven den skal stå foran, after = oppgaven den skal stå etter). */
function posBetween(listId, beforeId, afterId, selfId) {
  const rows = H.q('SELECT id, pos, created_at FROM hl_tasks WHERE list=? AND done=0 AND archived_at IS NULL AND id<>?').all(listId, selfId)
    .map((r) => ({ id: r.id, pos: r.pos, createdAt: r.created_at })).sort(byPos);
  // Gi alle en pos først (de uten får plass etter de med), så blir plassene entydige.
  if (rows.some((r) => r.pos == null)) { rows.forEach((r, i) => { r.pos = i; H.q('UPDATE hl_tasks SET pos=? WHERE id=?').run(i, r.id); }); }
  const i = beforeId != null ? rows.findIndex((r) => r.id === +beforeId) : afterId != null ? rows.findIndex((r) => r.id === +afterId) + 1 : 0;
  const k = i < 0 ? rows.length : i;
  const prev = rows[k - 1]?.pos, next = rows[k]?.pos;
  if (prev == null && next == null) return 0;
  if (prev == null) return next - 1;
  if (next == null) return prev + 1;
  return (prev + next) / 2;
}
function moveTask(u, id, b) {
  const cur = H.byId(+id);
  if (!cur || !H.canSeeTask(cur, u)) return { status: 404, body: { error: 'Fant ikke oppgaven' } };
  let listId = cur.list;
  if (b?.list !== undefined && b.list !== cur.list) {
    const r = H.patchTask(u, cur.id, { list: b.list });
    if (r.status !== 200) return r;
    listId = H.byId(cur.id).list;
  }
  const pos = posBetween(listId, b?.before ?? null, b?.after ?? null, cur.id);
  H.q('UPDATE hl_tasks SET pos=?, updated_at=? WHERE id=?').run(pos, Date.now(), cur.id);
  const row = H.byId(cur.id), item = H.itemOut(row);
  H.send(H.audienceOfTask(row), 'updated', { item });
  return { status: 200, body: { item } };
}
const topPos = (listId) => { const m = H.q('SELECT MIN(pos) m FROM hl_tasks WHERE list=? AND done=0 AND archived_at IS NULL').get(listId)?.m; return m == null ? 0 : m - 1; };

/* ---------------- Grupper av lister (per bruker) ---------------- */

function layoutOf(u) {
  const visible = H.listsOf(u);
  const known = new Set(visible.map((l) => l.id));
  // Første gang: «Delte» og «Bare meg», som i designet. Brukeren kan gi nytt navn, flytte og slette.
  if (!kv.get(u, 'huske_layout_v1', false)) {
    const shared = visible.filter((l) => l.household || H.memberIds(l.id).length > 0 || l.owner !== u), mine = visible.filter((l) => !shared.includes(l));
    H.db.transaction(() => {
      const ins = H.q('INSERT INTO huske_groups(id, user_id, name, sort, collapsed, created) VALUES(?,?,?,?,0,?)');
      const put = H.q('INSERT OR REPLACE INTO huske_list_place(user_id, list_id, group_id, sort) VALUES(?,?,?,?)');
      let gi = 0;
      for (const [name, ls] of [['Delte', shared], ['Bare meg', mine]]) {
        if (!ls.length) continue;
        const gid = newId('g');
        ins.run(gid, u, name, gi++, Date.now());
        ls.forEach((l, i) => put.run(u, l.id, gid, i));
      }
    })();
    kv.set(u, 'huske_layout_v1', true);
  }
  const groups = H.q('SELECT * FROM huske_groups WHERE user_id=? ORDER BY sort, created').all(u);
  const place = new Map(H.q('SELECT * FROM huske_list_place WHERE user_id=?').all(u).map((r) => [r.list_id, r]));
  const gids = new Set(groups.map((g) => g.id));
  const inGroup = (gid) => visible.filter((l) => place.get(l.id)?.group_id === gid).sort((a, b) => place.get(a.id).sort - place.get(b.id).sort).map((l) => l.id);
  // Lister uten plass (nye, eller delt med meg etterpå) og lister i en gruppe som er borte: til slutt, uten gruppe.
  const ungrouped = visible.filter((l) => !place.has(l.id) || !place.get(l.id).group_id || !gids.has(place.get(l.id).group_id))
    .sort((a, b) => (place.get(a.id)?.sort ?? 1e9) - (place.get(b.id)?.sort ?? 1e9)).map((l) => l.id);
  return { groups: groups.map((g) => ({ id: g.id, name: g.name, collapsed: !!g.collapsed, lists: inGroup(g.id) })), ungrouped, known };
}
const layoutOut = (u) => { const { groups, ungrouped } = layoutOf(u); return { groups, ungrouped }; };
function saveLayout(u, b) {
  const { known } = layoutOf(u);
  const groups = H.q('SELECT id FROM huske_groups WHERE user_id=?').pluck().all(u);
  if (!b || !Array.isArray(b.groups ?? []) || !Array.isArray(b.ungrouped ?? [])) return { status: 400, body: { error: 'Forventet {groups:[{id, lists:[id]}], ungrouped:[id]}' } };
  if ((b.groups ?? []).some((g) => !groups.includes(g?.id) || !Array.isArray(g.lists ?? []))) return { status: 400, body: { error: 'Ukjent gruppe' } };
  const seen = new Set();
  H.db.transaction(() => {
    H.q('DELETE FROM huske_list_place WHERE user_id=?').run(u);
    const put = H.q('INSERT INTO huske_list_place(user_id, list_id, group_id, sort) VALUES(?,?,?,?)');
    (b.groups ?? []).forEach((g, gi) => {
      H.q('UPDATE huske_groups SET sort=? WHERE id=? AND user_id=?').run(gi, g.id, u);
      (g.lists ?? []).forEach((id, i) => { if (known.has(id) && !seen.has(id)) { seen.add(id); put.run(u, id, g.id, i); } });
    });
    (b.ungrouped ?? []).forEach((id, i) => { if (known.has(id) && !seen.has(id)) { seen.add(id); put.run(u, id, null, i); } });
  })();
  syncTabOrder(u);
  return { status: 200, body: layoutOut(u) };
}
/** Samme rekkefølge i Gjøremål i Skjoldlab (fanene, /api/tasks/lists/order). De faste fanene står der de sto. */
function syncTabOrder(u) {
  const { groups, ungrouped } = layoutOf(u);
  const flat = [...groups.flatMap((g) => g.lists), ...ungrouped];
  const cur = tabOrder43(u).ids;
  const specials = cur.filter((k) => ['alle', 'arkivert', 'glimt'].includes(k));
  kv.set(u, 'huske_tab_order', [...specials.filter((k) => k === 'alle'), ...flat, ...specials.filter((k) => k !== 'alle')]);
  try { broadcast('tasks', { action: 'listOrder', ids: tabOrder43(u).ids }, [u]); } catch { /* */ }
}

/* ---------------- Steder ---------------- */

const placeOut = (r) => ({ id: r.id, name: r.name, lat: r.lat, lon: r.lon, radius: r.radius, place: r.place ?? null });
function cleanPlace(b, partial) {
  const out = {};
  if (!partial || 'name' in b) { const n = str(b.name, 60); if (!n) throw new Error('Gi stedet et navn'); out.name = n; }
  if (!partial || 'lat' in b || 'lon' in b) {
    const lat = +b.lat, lon = +(b.lon ?? b.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error('lat og lon må være gyldige koordinater');
    out.lat = Math.round(lat * 1e6) / 1e6; out.lon = Math.round(lon * 1e6) / 1e6;
  }
  if ('radius' in b) { const r = Math.round(+b.radius); if (!(r >= 50 && r <= 5000)) throw new Error('radius må være 50–5000 meter'); out.radius = r; }
  if ('place' in b) { if (b.place && !PLACES.includes(b.place)) throw new Error(`place må være ${PLACES.join(', ')} eller null`); out.place = b.place || null; }
  return out;
}
const placesOf = (u) => H.q('SELECT * FROM huske_places WHERE user_id=? ORDER BY created').all(u).map(placeOut);

/** Stedsvarslene appene skal lage geofence for (iOS tillater 20). Gjelder oppgaver som gjelder meg. */
export function geofencesFor(u) {
  const rows = H.q(`SELECT * FROM hl_tasks WHERE done=0 AND archived_at IS NULL AND (geo IS NOT NULL OR place IS NOT NULL) AND ${H.VISIBLE}`).all({ u }).filter((r) => recipientOf(r) === u);
  const places = placesOf(u), out = [];
  for (const r of rows) {
    let g = null; try { g = r.geo ? JSON.parse(r.geo) : null; } catch { g = null; }
    const l = r.list ? H.listRow(r.list) : null;
    const base = { taskId: r.id, title: r.title, listId: r.list || null, listName: l?.name ?? null, firedAt: iso(r.geo_fired_at) };
    if (g && Number.isFinite(g.lat)) out.push({ ...base, id: `t${r.id}`, lat: g.lat, lon: g.lon, radius: g.radius ?? 150, on: g.on ?? 'arrive', label: g.label ?? null });
    else if (r.place) {
      const on = r.place === 'leave' ? 'leave' : 'arrive', type = r.place === 'leave' ? 'home' : r.place;
      for (const p of places.filter((x) => x.place === type)) out.push({ ...base, id: `t${r.id}-${p.id}`, placeId: p.id, lat: p.lat, lon: p.lon, radius: p.radius, on, label: p.name });
    }
  }
  return out.slice(0, 20);
}

/* ---------------- Oversikten (GET /api/huske) ---------------- */

const SMART = [
  { id: 'na', name: 'Nå', description: 'Forfalt og i dag', icon: 'na' },
  { id: 'fremover', name: 'Fremover', description: 'Alt med dato fremover', icon: 'fremover' },
  { id: 'merket', name: 'Merket', description: 'Det du har hengt merke på', icon: 'merket' },
  { id: 'meg', name: 'Til meg', description: 'Gitt til deg, fra alle lister', icon: 'meg' },
  { id: 'alt', name: 'Alt', description: 'Alle åpne oppgaver', icon: 'alt' },
  { id: 'gjort', name: 'Gjort', description: 'Fullført de siste 30 dagene', icon: 'gjort' },
];
const initials = (n) => String(n || '?').trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
const joinNames = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} og ${a[a.length - 1]}` : a[0] ?? '');

export function overview(u, now = Date.now()) {
  const t = H.today();
  const rows = H.q(`SELECT * FROM hl_tasks WHERE ${H.VISIBLE} AND (archived_at IS NULL OR (done=1 AND done_at>=?))`).all({ u }, now - 30 * DAY);
  const items = rows.map(H.itemOut);
  const open = items.filter((x) => !x.done && !x.archived);
  const byDue = (a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || (a.time ?? '99').localeCompare(b.time ?? '99') || byPos(a, b);
  const lay = layoutOf(u);
  const allLists = H.lists(u);
  const listById = new Map(allLists.map((l) => [l.id, l]));
  const orderedListIds = [...lay.groups.flatMap((g) => g.lists), ...lay.ungrouped];
  const ids = (a) => a.map((x) => x.id);
  const over = open.filter((x) => x.due && x.due < t).sort(byDue), idag = open.filter((x) => x.due === t).sort(byDue);
  const frem = open.filter((x) => x.due && x.due > t).sort(byDue);
  const days = [...new Set(frem.map((x) => x.due))];
  const done30 = items.filter((x) => x.done && (x.doneAt ?? 0) >= now - 30 * DAY).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
  const views = {
    na: [{ key: 'over', title: 'Forfalt', tone: 'over', ids: ids(over) }, { key: 'idag', title: `I dag · ${langDato(t, t).replace(/^I dag, /, '')}`, tone: null, ids: ids(idag) }],
    fremover: days.map((d) => ({ key: d, title: langDato(d, t), tone: null, ids: ids(frem.filter((x) => x.due === d)) })),
    merket: [{ key: 'alle', title: null, tone: null, ids: ids(open.filter((x) => x.flag).sort(byDue)) }],
    meg: [{ key: 'alle', title: null, tone: null, ids: ids(open.filter((x) => x.assignee === u).sort(byDue)) }],
    alt: orderedListIds.map((id) => ({ key: id, title: listById.get(id)?.name ?? id, color: listById.get(id)?.color ?? null, tone: null, ids: ids(open.filter((x) => x.list === id).sort(byPos)) })),
    gjort: [{ key: 'alle', title: null, tone: null, ids: ids(done30) }],
  };
  const count = (v) => views[v].reduce((n, s) => n + s.ids.length, 0);
  const me = userInfo(u);
  const lists = orderedListIds.filter((id) => listById.has(id)).map((id) => {
    const l = listById.get(id), all = items.filter((x) => x.list === id && !x.archived), dn = all.filter((x) => x.done);
    const others = l.members.filter((m) => m.userId !== u).map((m) => String(m.name ?? '').split(/\s+/)[0]);
    return { ...l, open: all.length - dn.length, done: dn.length, total: all.length, meter: all.length ? Math.round((dn.length / all.length) * 5) : 0,
      meterText: `${dn.length} av ${all.length} gjort`, sub: `${all.length - dn.length} åpne · ${dn.length} gjort`,
      sharedText: others.length ? `Delt med ${joinNames(others)} · sanntid` : null,
      order: ids(open.filter((x) => x.list === id).sort(byPos)), doneIds: ids(all.filter((x) => x.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))) };
  });
  let ha = null;
  try { ha = tasksHaSummary45(u); } catch { ha = null; }
  return {
    today: t, now: new Date(now).toISOString(),
    me: me ? { id: me.id, name: me.displayName, avatarUrl: me.avatarUrl ?? null, initials: initials(me.displayName || me.username) } : { id: u, name: 'Deg', avatarUrl: null, initials: '?' },
    hello: `${langDato(t, t)} · ${count('na')} nå · ${over.length} forfalt`,
    smart: SMART.map((s) => ({ ...s, count: count(s.id) })), views,
    lists, groups: lay.groups, ungrouped: lay.ungrouped, items, members: H.members(u), defaultList: H.defaultList(u),
    settings: settingsOf(u), ha: ha ? { enabled: ha.enabled, linked: ha.linked, text: ha.enabled ? `Synket med Home Assistant · ${ha.syncedText.replace(/^Synket /, '')}` : null, lists: ha.lists } : null,
  };
}

/* ---------------- Rutene ---------------- */

export const huskeRoutes = new Hono();
const out = (c, r) => c.json(r.body, r.status);
const json = (c) => c.req.json().catch(() => ({}));
huskeRoutes.use('*', async (c, next) => {
  if (c.req.path.endsWith('/action')) return next(); // signert lenke, uten innlogging
  return authOrToken(c, async () => { H.ensureLists(c.get('user')); await next(); });
});

huskeRoutes.get('/', (c) => { c.header('Cache-Control', 'no-store'); return c.json(overview(c.get('user'))); });

function parseCtx(u, b) {
  const p = osloParts(Date.now());
  const active = b?.list && H.canSeeList(H.listRow(b.list), u) ? b.list : null;
  return { idag: p.date, naaMin: p.minutes, lister: H.listsOf(u).map((l) => ({ id: l.id, name: l.name })), personer: H.members(u).map((m) => ({ id: m.id, name: m.name, username: m.username })),
    steder: placesOf(u), aktivListe: active, standardListe: H.defaultList(u), standardVarsel: settingsOf(u).defaultEarly };
}
huskeRoutes.post('/parse', async (c) => {
  const b = await json(c);
  const text = String(b?.text ?? b?.q ?? '');
  if (text.length > 400) return c.json({ error: 'Teksten er for lang (maks 400 tegn). Bruk Glimt for lange beskjeder.' }, 400);
  return c.json(tolk(text, parseCtx(c.get('user'), b)));
});
huskeRoutes.post('/add', async (c) => {
  const u = c.get('user'), b = await json(c);
  const text = String(b?.text ?? '').trim();
  if (!text) return c.json({ error: 'Skriv hva du vil huske' }, 400);
  if (text.length > 400) return c.json({ error: 'Teksten er for lang (maks 400 tegn)' }, 400);
  const p = tolk(text, parseCtx(u, b));
  if (p.edit) {
    if (!b.lastId) return c.json({ error: 'Det er ingen forrige oppgave å endre her' }, 400);
    const r = H.patchTask(u, +b.lastId, p.edit.patch);
    if (r.status !== 200) return out(c, r);
    return c.json({ items: [r.body.item], edited: true, parsed: p, toast: { text: 'Endret', detail: r.body.item.dueText ?? '' } });
  }
  const view = String(b.view ?? '');
  const base = oppgaveFelt(p);
  if (view === 'merket') base.flag = true;
  if (view === 'meg') base.assignee = u;
  if (view === 'na' && !base.due) base.due = H.today();
  const titles = p.items.length ? p.items.map((x) => x.title) : [p.title || text];
  let created = [];
  try {
    for (const title of titles.slice(0, 20)) {
      const t = H.cleanTask({ ...base, title }, false, u, base.list ?? H.defaultList(u));
      created.push(H.insertTask(u, t));
    }
  } catch (e) { return c.json({ error: e.message }, 400); }
  // Nye oppgaver legges øverst i lista, og husker teksten de ble laget av når tolkeren forsto noe.
  const top = created.length ? topPos(created[0].list) : 0; // før de nye får plass (de har pos NULL nå)
  created = created.map((r, i) => {
    H.q('UPDATE hl_tasks SET pos=?, source_text=? WHERE id=?').run(top - (created.length - i), p.understood ? text : null, r.id);
    const row = H.byId(r.id);
    H.send(H.audienceOfTask(row), 'updated', { item: H.itemOut(row) });
    return H.itemOut(row);
  });
  const l = created[0]?.list ? H.listRow(created[0].list) : null;
  return c.json({ items: created, parsed: p, toast: { text: `Lagt i ${l?.name ?? 'lista'}`, detail: [created[0]?.dueText, created.length > 1 ? `${created.length} oppgaver` : null].filter(Boolean).join(' · ') } }, 201);
});

huskeRoutes.put('/lists/:id/order', async (c) => out(c, setOrder(c.get('user'), c.req.param('id'), (await json(c))?.ids)));
huskeRoutes.post('/tasks/:id{[0-9]+}/move', async (c) => out(c, moveTask(c.get('user'), c.req.param('id'), await json(c))));

huskeRoutes.get('/layout', (c) => c.json(layoutOut(c.get('user'))));
huskeRoutes.put('/layout', async (c) => out(c, saveLayout(c.get('user'), await json(c))));
huskeRoutes.post('/groups', async (c) => {
  const u = c.get('user'), b = await json(c), name = str(b?.name, 40);
  if (!name) return c.json({ error: 'Gi gruppen et navn' }, 400);
  if (H.q('SELECT COUNT(*) n FROM huske_groups WHERE user_id=?').get(u).n >= 30) return c.json({ error: 'Maks 30 grupper' }, 400);
  layoutOf(u); // standardgruppene først, så den nye havner sist
  const id = newId('g'), sort = (H.q('SELECT MAX(sort) m FROM huske_groups WHERE user_id=?').get(u).m ?? -1) + 1;
  H.q('INSERT INTO huske_groups(id, user_id, name, sort, collapsed, created) VALUES(?,?,?,?,0,?)').run(id, u, name, sort, Date.now());
  if (Array.isArray(b.lists) && b.lists.length) {
    const cur = layoutOut(u), move = new Set(b.lists.map(String));
    const strip = (a) => a.filter((x) => !move.has(x));
    saveLayout(u, { groups: cur.groups.map((g) => ({ id: g.id, lists: g.id === id ? [...move] : strip(g.lists) })), ungrouped: strip(cur.ungrouped) });
  }
  const lay = layoutOut(u);
  return c.json({ group: lay.groups.find((g) => g.id === id), ...lay }, 201);
});
huskeRoutes.patch('/groups/:id', async (c) => {
  const u = c.get('user'), b = await json(c), g = H.q('SELECT * FROM huske_groups WHERE id=? AND user_id=?').get(c.req.param('id'), u);
  if (!g) return c.json({ error: 'Fant ikke gruppen' }, 404);
  const name = b?.name !== undefined ? str(b.name, 40) : g.name;
  if (!name) return c.json({ error: 'Gi gruppen et navn' }, 400);
  H.q('UPDATE huske_groups SET name=?, collapsed=? WHERE id=?').run(name, b?.collapsed !== undefined ? (b.collapsed ? 1 : 0) : g.collapsed, g.id);
  const lay = layoutOut(u);
  return c.json({ group: lay.groups.find((x) => x.id === g.id), ...lay });
});
huskeRoutes.delete('/groups/:id', (c) => {
  const u = c.get('user'), g = H.q('SELECT * FROM huske_groups WHERE id=? AND user_id=?').get(c.req.param('id'), u);
  if (!g) return c.json({ error: 'Fant ikke gruppen' }, 404);
  const max = H.q('SELECT MAX(sort) m FROM huske_list_place WHERE user_id=? AND group_id IS NULL').get(u).m ?? 0;
  H.db.transaction(() => {
    H.q('UPDATE huske_list_place SET group_id=NULL, sort=sort+? WHERE user_id=? AND group_id=?').run(max + 1, u, g.id);
    H.q('DELETE FROM huske_groups WHERE id=?').run(g.id);
  })();
  syncTabOrder(u);
  return c.json({ ok: true, ...layoutOut(u) });
});

huskeRoutes.get('/snooze-options', (c) => c.json({ options: snoozeOptions(Date.now(), settingsOf(c.get('user'))), default: settingsOf(c.get('user')).snoozeDefault, short: SNOOZE_SHORT }));
huskeRoutes.post('/tasks/:id{[0-9]+}/snooze', async (c) => out(c, snoozeTask(c.get('user'), c.req.param('id'), await json(c))));
huskeRoutes.delete('/tasks/:id{[0-9]+}/snooze', (c) => out(c, unsnooze(c.get('user'), c.req.param('id'))));
huskeRoutes.post('/tasks/:id{[0-9]+}/complete', (c) => out(c, completeTask(c.get('user'), c.req.param('id'))));
huskeRoutes.post('/action', async (c) => { const b = await json(c); return out(c, runAction(b?.token, b?.action, b?.preset)); });

huskeRoutes.get('/places', (c) => c.json({ places: placesOf(c.get('user')) }));
huskeRoutes.post('/places', async (c) => {
  const u = c.get('user');
  let p; try { p = cleanPlace(await json(c), false); } catch (e) { return c.json({ error: e.message }, 400); }
  if (H.q('SELECT COUNT(*) n FROM huske_places WHERE user_id=?').get(u).n >= 50) return c.json({ error: 'Maks 50 steder' }, 400);
  const id = newId('p');
  H.q('INSERT INTO huske_places(id, user_id, name, lat, lon, radius, place, created) VALUES(?,?,?,?,?,?,?,?)').run(id, u, p.name, p.lat, p.lon, p.radius ?? 150, p.place ?? null, Date.now());
  return c.json({ place: placeOut(H.q('SELECT * FROM huske_places WHERE id=?').get(id)), places: placesOf(u) }, 201);
});
huskeRoutes.patch('/places/:id', async (c) => {
  const u = c.get('user'), cur = H.q('SELECT * FROM huske_places WHERE id=? AND user_id=?').get(c.req.param('id'), u);
  if (!cur) return c.json({ error: 'Fant ikke stedet' }, 404);
  let p; try { p = cleanPlace(await json(c), true); } catch (e) { return c.json({ error: e.message }, 400); }
  const keys = Object.keys(p);
  if (keys.length) H.q(`UPDATE huske_places SET ${keys.map((k) => `${k}=?`).join(', ')} WHERE id=?`).run(...keys.map((k) => p[k]), cur.id);
  return c.json({ place: placeOut(H.q('SELECT * FROM huske_places WHERE id=?').get(cur.id)), places: placesOf(u) });
});
huskeRoutes.delete('/places/:id', (c) => {
  const u = c.get('user'), n = H.q('DELETE FROM huske_places WHERE id=? AND user_id=?').run(c.req.param('id'), u).changes;
  return n ? c.json({ ok: true, places: placesOf(u) }) : c.json({ error: 'Fant ikke stedet' }, 404);
});

huskeRoutes.get('/geofences', (c) => c.json({ items: geofencesFor(c.get('user')), max: 20 }));
huskeRoutes.post('/geofences/hit', async (c) => {
  const u = c.get('user'), b = await json(c), cur = H.byId(+b?.taskId);
  if (!cur || !H.canSeeTask(cur, u)) return c.json({ error: 'Fant ikke oppgaven' }, 404);
  if (b?.on !== undefined && !['arrive', 'leave'].includes(b.on)) return c.json({ error: "on må være 'arrive' eller 'leave'" }, 400);
  const now = Date.now();
  H.q('UPDATE hl_tasks SET geo_fired_at=? WHERE id=?').run(now, cur.id);
  const p = reminderPayload(cur, u, now, now);
  const fence = geofencesFor(u).find((f) => f.taskId === cur.id);
  p.body = [fence?.on === 'leave' ? `Du drar fra ${fence.label ?? 'stedet'}` : `Du er ved ${fence?.label ?? 'stedet'}`, p.body.split(' · ').slice(1).join(' · ')].filter(Boolean).join(' · ');
  // Appen viser varselet selv. notify:true sender det også til web og Home Assistant (ikke tilbake til appene).
  if (b?.notify) { const s = settingsOf(u); await notifyUser(u, p, { now, queue: false, push: s.channels.web }); if (s.channels.ha && s.haService) await sendHa(s.haService, p); }
  return c.json({ ok: true, notification: { title: p.title, body: p.body, tag: p.tag, url: p.url, actions: p.data.actions, snooze: p.data.snooze } });
});

huskeRoutes.get('/settings', (c) => { const u = c.get('user'); return c.json({ ...settingsOf(u), defaultList: H.defaultList(u), haAvailable: haReady(), snoozeIds: SNOOZE_IDS, earlyIds: EARLY }); });
huskeRoutes.put('/settings', async (c) => {
  const u = c.get('user'), b = await json(c), cur = kv.get(u, 'huske_settings', {}) ?? {};
  const next = { ...cur };
  if (b.channels !== undefined) {
    if (typeof b.channels !== 'object' || !b.channels) return c.json({ error: 'channels må være {web, app, ha}' }, 400);
    next.channels = { ...settingsOf(u).channels };
    for (const k of ['web', 'app', 'ha']) if (k in b.channels) { if (typeof b.channels[k] !== 'boolean') return c.json({ error: `channels.${k} må være true/false` }, 400); next.channels[k] = b.channels[k]; }
  }
  if (b.haService !== undefined) { if (b.haService !== null && !/^notify\.[a-z0-9_]+$/.test(String(b.haService))) return c.json({ error: 'haService må være notify.<tjeneste>' }, 400); next.haService = b.haService; }
  for (const k of ['allDayTime', 'eveningTime', 'morningTime']) if (b[k] !== undefined) { if (!HM.test(String(b[k]))) return c.json({ error: `${k} må være TT:MM` }, 400); next[k] = b[k]; }
  if (b.defaultEarly !== undefined) { if (!EARLY.includes(b.defaultEarly)) return c.json({ error: `defaultEarly må være ${EARLY.join(', ')}` }, 400); next.defaultEarly = b.defaultEarly; }
  if (b.snoozeDefault !== undefined) { if (!SNOOZE_IDS.includes(b.snoozeDefault)) return c.json({ error: `snoozeDefault må være ${SNOOZE_IDS.join(', ')}` }, 400); next.snoozeDefault = b.snoozeDefault; }
  if (b.defaultList !== undefined) {
    if (b.defaultList === null) kv.del(u, 'tasks_default_list');
    else { const l = H.listRow(b.defaultList); if (!H.canSeeList(l, u)) return c.json({ error: 'Fant ikke listen' }, 404); kv.set(u, 'tasks_default_list', l.id); }
  }
  kv.set(u, 'huske_settings', next);
  return c.json({ ...settingsOf(u), defaultList: H.defaultList(u), haAvailable: haReady(), snoozeIds: SNOOZE_IDS, earlyIds: EARLY });
});
huskeRoutes.get('/settings/ha-services', async (c) => {
  if (!haReady()) return c.json({ available: false, services: [] });
  try {
    const r = await fetch(`${String(cfg('ha_url')).replace(/\/$/, '')}/api/services`, { headers: { Authorization: `Bearer ${cfg('ha_token')}` }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) return c.json({ available: true, services: [], error: `Home Assistant svarte ${r.status}` });
    const d = await r.json();
    const notify = (Array.isArray(d) ? d : []).find((x) => x?.domain === 'notify');
    return c.json({ available: true, services: Object.keys(notify?.services ?? {}).filter((s) => s !== 'send_message' && s !== 'persistent_notification').map((s) => `notify.${s}`).sort() });
  } catch (e) { return c.json({ available: true, services: [], error: `Fikk ikke kontakt med Home Assistant (${e.cause?.code ?? e.message})` }); }
});

huskeRoutes.get('/plan', (c) => {
  const days = Math.min(14, Math.max(1, parseInt(c.req.query('days') ?? '7', 10) || 7));
  return c.json({ items: planFor(c.get('user'), days), generatedAt: new Date().toISOString(), days });
});
huskeRoutes.post('/test-reminder', async (c) => {
  const u = c.get('user'), now = Date.now();
  const p = { title: 'Prøvevarsel fra Skjold Huske', body: 'Slik ser påminnelsene ut', url: '/huske/', tag: 'huske-test', category: 'huske',
    data: { kind: 'huske.paminnelse', taskId: null, test: true, actions: [{ action: 'snooze', title: 'Utsett 10 min' }, { action: 'done', title: 'Ferdig' }] } };
  const r = await deliver(u, p, now);
  return c.json({ ok: true, web: r.notify.pushed, queued: r.notify.id != null, skipped: r.notify.skipped ?? null, ha: r.ha });
});

/* ---------------- /huske/handling: siden lenken i Home Assistant-varselet åpner ---------------- */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
export function actionPage(c) {
  const t = c.req.query('t'), a = c.req.query('a'), p = c.req.query('p');
  const r = runAction(t, a, SNOOZE_IDS.includes(p) ? p : null);
  const ok = r.status === 200;
  const title = ok ? (a === 'done' ? 'Ferdig' : 'Utsatt') : 'Det gikk ikke';
  const text = ok ? (a === 'done' ? `«${r.body.item?.title ?? ''}» er gjort.` : `«${r.body.item?.title ?? ''}» kommer igjen ${String(r.body.label ?? '').toLowerCase()}.`) : r.body.error;
  const body = `<!doctype html><html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} · Skjold Huske</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0b0c;color:#f4f1ea;font:16px/1.5 system-ui,sans-serif}main{max-width:420px;padding:32px;text-align:center}h1{font-size:28px;margin:0 0 8px}a{color:#f0c46a}</style>
</head><body><main><h1>${esc(title)}</h1><p>${esc(text)}</p><p><a href="/huske/">Åpne Skjold Huske</a></p></main></body></html>`;
  return c.body(body, ok ? 200 : r.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'" });
}
