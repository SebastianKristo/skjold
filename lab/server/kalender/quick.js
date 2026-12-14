// Prompt 29 (SERVER29): Kalender → rask time («time hos Nina frisør 14.30 25.09»). Montert under /api/kalender/quick
// (og /api/calendar/quick). Sesjon eller app-token (authOrToken). Alt er per bruker.
//   POST /parse {text, today?}  → parseQuick(text) + label (lokal og rask, til live forhåndsvisning i appene)
//   POST /      {text}          → 202 {jobId}. Jobben legges i cal_quick_jobs og kjøres i bakgrunnen:
//                                  Ollama (format:"json", temperature 0, prompten i spec) → reserve parseQuick når Ollama er
//                                  nede/feiler eller sikkerhet < 0,6 → hendelse i Privat (Google når koblet, ellers lokal),
//                                  varsel 1 t før, origin «AI · rask time», lang tekst i notat.
//                                  Ferdig/feilet → sanntid «calendar-quick» på /api/ws (samme form som Bursdager-varslene:
//                                  {action, job, title, body, category, url}).
//   GET  /jobs                  → [{id, state, text, result?, error?, found?, engine, created, updated}] (siste 20)
//   POST /:id/undo              → {ok} (sletter hendelsen jobben laget)
//   Prompt 31: POST /:id/cancel → {ok, state} (stopper en jobb som venter/kjører: «Avbrutt · ingenting ble lagt til»; 409 når ferdig)
//   «calendar-quick»-hendelsen har samme struktur som Glimt-jobbene (assist): {jobId, state, steps[], fields[], progress, title,
//   model, input} i tillegg til de gamle feltene, og sendes også underveis (action 'progress'). Ferdig → notifyUser (kø/Web Push).
import { Hono } from 'hono';
import { randomBytes } from 'node:crypto';
import { db, q } from '../db.js';
import { authOrToken } from '../mobile.js';
import { runAsUser } from '../settings.js';
import { broadcast } from '../realtime.js';
import { notifyOf, notifyUser } from '../notify.js';
import { eventInput, createEvent, deleteEvent } from './events.js';
import { settings } from '../finans/db.js';
import { aiTimeoutsOf, _aiTest, logAi } from '../finans/ai.js';
import { parseQuick, quickLabel, osloTodayISO, TYPES, DURATION, NO_DATE, NO_TIME, memoryMatch, aliasTitle, isNoiseLine, senderOf } from '../dates/quick.js'; // dato og tid fra den felles tolkeren
import { aliasesOf, aliasPrompt, setContext, touchMemory } from '../glimt/memory/remember.js'; // prompt 33: «Glimt husker»
import { run as aiRun } from '../ai/run.js';
import { erInnlimtMelding, tolkMelding } from '../../public/js/innlimt-melding.js'; // innlimte meldinger: kort tittel, adresse, notat

const MOCK = process.env.MOCK_DATA === '1';
const ORIGIN = 'AI · rask time';
const MAX_TEXT = 4000;
const MAX_PENDING = 10;
const MIN_CONF = 0.6;
const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^q[0-9a-f]{12}$/;
const WD = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];

db.exec(`CREATE TABLE IF NOT EXISTS cal_quick_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','done','failed')),
  text TEXT NOT NULL,
  result TEXT,
  error TEXT,
  found TEXT,
  engine TEXT,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS cal_quick_jobs_user ON cal_quick_jobs(user_id, created);`);
// Prompt 31: avbryt (Avbryt-knappen i AI-boblen).
if (!db.prepare('PRAGMA table_info(cal_quick_jobs)').all().some((c) => c.name === 'cancelled')) db.exec('ALTER TABLE cal_quick_jobs ADD COLUMN cancelled INTEGER NOT NULL DEFAULT 0');
export const CANCELLED = 'Avbrutt · ingenting ble lagt til';

/* ---------------- Ollama ---------------- */

// Prompt 33: tittel = type + avsender/bedrift, aldri en overskrift som «NB!». aliases = brukerens «Glimt husker» (bare lokal Ollama).
export const PROMPT = (text, today = osloTodayISO(), aliases = []) => `Dagens dato er ${today} (${WD[new Date(today + 'T12:00:00Z').getUTCDay()]}). Tidssone Europe/Oslo.
Hent ut én avtale fra teksten. Svar KUN JSON:
{"tittel":string,"dato":"YYYY-MM-DD"|null,"start":"HH:MM"|null,"slutt":"HH:MM"|null,
 "sted":string|null,"type":"lege"|"tannlege"|"frisør"|"fysio"|"psykolog"|"optiker"|"annet","sikkerhet":0-1}
Regler: dd.mm uten år = neste gang den datoen kommer. "14.30" er klokkeslett, "25.09" er dato.
Ikke finn på tid eller dato.
Tittel = type + avsender/bedrift med vanlig store/små bokstaver, f.eks. "Frisør · Påhåret Studio Hoff" eller "Tannlege · Tannhelse Sør".
Avsenderen står ofte i signaturen til slutt ("Mvh X", "Hilsen X", "Med vennlig hilsen X", "– X") eller som "fra X".
Finn typen fra ord i navnet eller teksten: frisør/hår/salong/klipp/barber = frisør, lege/legesenter/fastlege = lege, tannlege/tann = tannlege,
fysio = fysio, optiker = optiker, psykolog = psykolog. Uten type: bare bedriftsnavnet.
Bruk ALDRI overskrifter eller beskjeder som tittel: "NB!", "Viktig", "Husk", "Ny adresse", "Unngå gebyr", "avbestill", telefonnummer, "kan ikke besvares".
Sted kommer fra "Adresse:", "Ny adresse:", "Sted:" eller "Oppmøte:".${aliasPrompt(aliases) ? `
${aliasPrompt(aliases)}
Treffer teksten et av navnene, bruk den typen og tittelen.` : ''}

Tekst:
${text}`;

/** Standard (prompt 34): ruten «Glimt · kalender» via ai.run (JSON, temperature 0, validert modell og reserve). Tester bytter den ut. */
async function ollamaDefault(prompt, user) {
  const out = await aiRun('glimt', { user, prompt, json: true, temperature: 0, numPredict: 200, title: 'Kalender · rask time' });
  return out.data;
}
let ollamaImpl = null;
/** Bare for tester: falsk Ollama (prompt, user) → objekt, eller null for standard. */
export const _setQuickOllama = (fn) => { ollamaImpl = fn; };
// MOCK_DATA=1 uten OLLAMA_URL: ingen Ollama å spørre, så den lokale tolkeren brukes direkte (raskt i demo).
const ollamaOf = () => ollamaImpl ?? (MOCK && !process.env.OLLAMA_URL ? null : ollamaDefault);

const validDate = (s) => DATE.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const addMin = (hm, n) => { const [h, m] = hm.split(':').map(Number); const t = Math.min(23 * 60 + 59, h * 60 + m + n); return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
/** Ollama-svaret → samme form som parseQuick, eller null hvis det ikke kan brukes (ugyldig, uten dato, sikkerhet < 0,6). */
export function fromOllama(o) {
  if (!o || typeof o !== 'object') return null;
  const conf = Number(o.sikkerhet ?? o.confidence);
  if (!Number.isFinite(conf) || conf < MIN_CONF) return null;
  const date = typeof o.dato === 'string' && validDate(o.dato) ? o.dato : null;
  if (!date) return null;
  const title = String(o.tittel ?? '').trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!title) return null;
  const type = TYPES.includes(o.type) ? o.type : 'annet';
  const start = typeof o.start === 'string' && HM.test(o.start) ? o.start : null;
  let end = start && typeof o.slutt === 'string' && HM.test(o.slutt) && o.slutt > start ? o.slutt : null;
  const duration = DURATION[type] ?? 60;
  if (start && !end) end = addMin(start, duration);
  const place = typeof o.sted === 'string' && o.sted.trim() ? o.sted.trim().slice(0, 200) : null;
  return { ok: true, title, date, start, end, place, type, duration, allDay: !start, confidence: Math.round(conf * 100) / 100, isAppointment: true };
}

/**
 * Prompt 47: modellens svar brukes ikke ukritisk. Dato og klokkeslett kommer fra den felles datoparseren (glimt/dates.js) når
 * teksten har dem – modellens dato bare når teksten ikke sier noe selv. Tittelvakt: maks 60 tegn, ikke lik hele meldingen, og
 * ordene må stå i teksten (typeord som «Frisør» er lov) – ellers den lokale tittelen.
 */
/** Køen lager avtalen uten å spørre: klokkeslett uten dato gir «Fant ikke dato» (brukeren velger), ikke i dag/i morgen. */
const NO_GUESS = { timeWithoutDate: 'none' };

async function guardQuick47(r, text, today, local) {
  const { whenOf45, addMin45 } = await import('../glimt/dates.js');
  const { wordsFromText46 } = await import('../glimt/tools.js');
  const w = whenOf45(text, today, { prefer: 'future', timeWithoutDate: 'none' });
  const out = { ...r };
  if (!w.errors.length) {
    if (w.date && w.date !== out.date) out.date = w.date;
    if (w.start && w.start !== out.start) { out.start = w.start; out.end = w.end ?? addMin45(w.start, out.duration ?? 60); out.allDay = false; }
  }
  const norm = (x) => String(x ?? '').toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim();
  const words = String(out.title).replace(/·/g, ' ');
  if (out.title.length > 60 || norm(out.title) === norm(text) || !wordsFromText46(words, text)) out.title = local.title || out.title.slice(0, 60);
  return out;
}

/** Tolker teksten: Ollama først, parseQuick som reserve. → {r, engine}. Prompt 33: «Glimt husker» (aliasene) vinner. */
export async function interpret(text, user, today = osloTodayISO()) {
  let aliases = [];
  try { aliases = aliasesOf(user); } catch { /* */ }
  const local = parseQuick(text, today, aliases, NO_GUESS);
  const fn = ollamaOf();
  let res = null;
  if (fn) {
    try {
      const r0 = fromOllama(await fn(PROMPT(text, today, aliases), user));
      const r = r0 ? await guardQuick47(r0, text, today, local) : null;
      if (r) {
        // Overskrift («NB! NY ADRESSE …») eller telefonnummer som tittel: bruk den lokale tittelen.
        const bad = isNoiseLine(r.title) || /^(?:nb|obs|viktig|husk|ny adresse)\b/i.test(r.title);
        res = { r: { ...r, title: bad ? local.title : r.title, type: bad && local.type !== 'annet' ? local.type : r.type, place: r.place ?? local.place, ...(local.business ? { business: local.business } : {}) }, engine: 'ollama' };
      }
    } catch { /* Ollama nede eller ugyldig svar → lokal tolker */ }
  }
  if (!res) res = { r: local, engine: 'lokal' };
  const mem = memoryMatch(text, aliases);
  if (mem) {
    const type = TYPES.includes(mem.type) ? mem.type : 'annet';
    res.r = { ...res.r, type, title: aliasTitle(mem, local.business ?? senderOf(text)), confidence: Math.max(res.r.confidence ?? 0, 0.9), memory: local.memory ?? { id: mem.id, match: mem.match, type } };
    touchMemory(user, mem.id);
  }
  res.r = medMelding(res.r, text);
  return res;
}

/**
 * Innlimt melding (SMS/e-post om en time): tittelen blir type + navn («Frisørtime – Påhåret Studio Hoff»), stedet blir adressen,
 * notatet får telefon, avbestilling og hele meldingen, og klokkeslettet står bare når meldingen sier det (ellers hele dagen,
 * message + timeKnown:false, så klienten kan la brukeren velge). Et alias fra «Glimt husker» beholder sin tittel.
 */
export function medMelding(r, text) {
  if (!r || !erInnlimtMelding(text)) return r;
  const m = tolkMelding(text);
  const out = { ...r, message: true, note: m.note, ...(m.phone ? { phone: m.phone } : {}) };
  if (!r.memory) out.title = m.title;
  if (m.address) out.place = m.address;
  if (!m.start) { out.start = null; out.end = null; if (out.date) { out.allDay = true; out.why = NO_TIME; } }
  else if (out.start !== m.start) { out.start = m.start; out.end = m.end ?? addMin(m.start, out.duration ?? 60); out.allDay = false; delete out.why; }
  out.timeKnown = !!out.start;
  return out;
}

/* ---------------- Jobbkø ---------------- */

const parse = (s) => { try { return s ? JSON.parse(s) : undefined; } catch { return undefined; } };
export function jobOut(row) {
  const o = { id: row.id, state: row.state, text: row.text, engine: row.engine ?? null, created: row.created, updated: row.updated };
  const result = parse(row.result), found = parse(row.found);
  if (result) o.result = result;
  if (row.error) o.error = row.error;
  if (found) o.found = found;
  if (row.cancelled) o.cancelled = true;
  return o;
}

/* Prompt 31: samme struktur som Glimt-jobbene (AI-boblen viser steg, funn og prosent live). */
const STEPS = [['read', 'Leser teksten'], ['parse', 'Finner dato og klokkeslett'], ['check', 'Sjekker kalenderen'], ['save', 'Lagrer avtalen']];
const PCT = [8, 35, 70, 90];
export function quickProgress(job, at = 0) {
  const done = job.state === 'done', failed = job.state === 'failed';
  const steps = STEPS.map(([key, label], i) => ({ key, label, state: done || i < at ? 'done' : i === at ? (failed ? 'failed' : 'active') : 'pending' }));
  const r = job.result ?? job.found ?? null;
  const fields = r ? [{ k: 'Hva', v: r.title || '–' }, { k: 'Når', v: r.label || quickLabel({ date: r.date, start: r.start }) || '–' }, { k: 'Kalender', v: 'Privat' }, { k: 'Varsel', v: r.start ? '1 t før' : 'Ingen' }] : [];
  return { jobId: job.id, state: job.state, steps, fields, progress: done ? 100 : failed ? PCT[at] ?? 0 : PCT[at] ?? 0, title: 'Legger til i kalenderen',
    model: job.engine === 'ollama' ? 'Glimt · lokal' : 'Glimt · lokal tolker', input: job.text };
}
const progressEvent = (user, id, at) => { const job = jobOut(getJob(id)); broadcast('calendar-quick', { action: 'progress', job, ...quickProgress(job, at) }, [user]); };
const getJob = (id) => q('SELECT * FROM cal_quick_jobs WHERE id=?').get(id);
const setJob = (id, f) => { const keys = Object.keys(f); q(`UPDATE cal_quick_jobs SET ${keys.map((k) => `${k}=@${k}`).join(', ')}, updated=@updated WHERE id=@id`).run({ ...f, id, updated: Date.now() }); };

function announce(user, job) {
  let n; try { n = notifyOf(user); } catch { n = { on: true }; }
  const ok = job.state === 'done';
  const body = ok ? `✓ ${job.result.title} · ${job.result.label}` : `Fant ikke alt i «${job.text.slice(0, 60)}». Åpne skjemaet for å fullføre.`;
  const url = ok ? `finanshub://kalender?date=${job.result.date}` : 'finanshub://kalender?quick=' + job.id;
  const title = ok ? 'Lagt i kalenderen' : job.cancelled ? 'Avbrutt' : 'Rask time';
  // progress/steps fra quickProgress; title/body/url som før (varselteksten).
  broadcast('calendar-quick', { action: ok ? 'done' : 'failed', job, ...quickProgress(job, ok ? 4 : 1), title, body: job.cancelled ? CANCELLED : body, category: 'kalender', url, silent: n?.on === false }, [user]);
  if (!job.cancelled) notifyUser(user, { title, body, url: ok ? `/#/kalender?date=${job.result.date}` : '/#/kalender', tag: `quick-${job.id}`, category: 'kalender', data: { kind: 'calendar-quick', jobId: job.id, deepLink: url } }, { realtime: false })
    .catch((e) => console.warn('[rask time] varsel:', e.message));
}

async function runJob(id) {
  const row = getJob(id);
  if (!row || row.state !== 'queued') return;
  const user = row.user_id;
  setJob(id, { state: 'running' });
  progressEvent(user, id, 0);
  const text = row.text;
  let r, engine = 'lokal';
  progressEvent(user, id, 1);
  try { ({ r, engine } = await interpret(text, user)); } catch (e) { r = parseQuick(text, undefined, undefined, NO_GUESS); }
  if (getJob(id)?.cancelled) {
    setJob(id, { state: 'failed', error: CANCELLED, engine });
    announce(user, jobOut(getJob(id)));
    return;
  }
  setJob(id, { engine, found: JSON.stringify({ title: r.title || '', date: r.date ?? null, start: r.start ?? null, label: r.date ? quickLabel(r) : '' }) });
  progressEvent(user, id, 2);
  const found = { title: r.title || '', date: r.date ?? null, start: r.start ?? null, end: r.end ?? null, place: r.place ?? null, type: r.type ?? 'annet', note: r.note ?? text, calendar: 'privat', reminder: r.start ? '1h' : 'none' };
  if (!r.ok || !r.date) {
    setJob(id, { state: 'failed', error: r.why || NO_DATE, found: JSON.stringify(found), engine });
    announce(user, jobOut(getJob(id)));
    return;
  }
  const v = eventInput({ title: r.title || 'Avtale', allDay: !r.start, date: r.date, start: r.start, end: r.end, location: r.place ?? '', calendar: 'privat', repeat: 'none',
    reminder: r.start ? '1h' : 'none', note: r.note ?? (text.length > 60 ? text : '') });
  if (v.error) {
    setJob(id, { state: 'failed', error: v.error, found: JSON.stringify(found), engine });
    announce(user, jobOut(getJob(id)));
    return;
  }
  if (getJob(id)?.cancelled) {
    setJob(id, { state: 'failed', error: CANCELLED, found: null, engine });
    announce(user, jobOut(getJob(id)));
    return;
  }
  progressEvent(user, id, 3);
  try {
    const ev = await runAsUser(user, () => createEvent(user, { ...v.value, origin: ORIGIN }));
    // Prompt 37: adresse og kart når Glimt legger til (fra Homelab-appen).
    try { const { attachGeo } = await import('./subjects.js'); if (ev) await attachGeo(user, ev, { place: v.value.location || null, text }); } catch { /* geokoding er best effort */ }
    const result = { eventId: ev?.id ?? null, title: v.value.title, date: v.value.date, start: v.value.start, end: v.value.end, place: v.value.location || null, label: quickLabel({ date: v.value.date, start: v.value.start }),
      ...(ev?.address ? { address: ev.address, map: ev.map } : {}) };
    setJob(id, { state: 'done', result: JSON.stringify(result), error: null, found: null, engine });
    // Prompt 33: «det var frisør» i Glimt gjelder denne avtalen.
    setContext(user, { source: 'quick', jobId: id, eventId: result.eventId, title: result.title, text, business: r.business ?? senderOf(text) ?? null, type: r.type ?? 'annet' });
  } catch (e) {
    setJob(id, { state: 'failed', error: String(e?.message ?? e).slice(0, 300), found: JSON.stringify({ ...found, reconnect: !!e?.reconnect }), engine });
  }
  announce(user, jobOut(getJob(id)));
}

// Én jobb om gangen (Ollama har ett GPU-kort). Køen overlever ikke omstart i minnet, men tabellen gjør: se resume().
let chain = Promise.resolve();
const idle = new Set();
export function enqueue(id) {
  const p = chain.then(() => runJob(id)).catch((e) => {
    console.error('[rask time]', e?.message ?? e);
    try { setJob(id, { state: 'failed', error: 'Noe gikk galt. Prøv igjen.' }); } catch { /* */ }
  });
  chain = p;
  idle.add(p); p.finally(() => idle.delete(p));
  return p;
}
/** Bare for tester: venter til køen er tom. */
export const _drain = async () => { while (idle.size) await Promise.all([...idle]); };
// Ved oppstart: jobber som ble avbrutt av en omstart kjøres på nytt.
function resume() {
  q("UPDATE cal_quick_jobs SET state='queued' WHERE state='running'").run();
  for (const { id } of q("SELECT id FROM cal_quick_jobs WHERE state='queued' ORDER BY created").all()) enqueue(id);
}
if (process.env.NODE_ENV !== 'test') resume();

/* ---------------- Ruter ---------------- */

const api = new Hono();
api.use('*', authOrToken);
const body = async (c) => { const b = await c.req.json().catch(() => null); return b && typeof b === 'object' && !Array.isArray(b) ? b : null; };

api.post('/parse', async (c) => {
  const b = await body(c);
  if (!b || typeof b.text !== 'string') return c.json({ error: 'Forventet {text}' }, 400);
  const today = typeof b.today === 'string' && validDate(b.today) ? b.today : osloTodayISO();
  let aliases = [];
  try { aliases = aliasesOf(c.get('user')); } catch { /* */ }
  const text = b.text.slice(0, MAX_TEXT);
  const r = medMelding(parseQuick(text, today, aliases, NO_GUESS), text);
  return c.json({ ...r, label: quickLabel(r) });
});

/** Legger en rask time i køen. → {jobId} eller {error, status}. Brukes også av Glimt (intent appointment.create). */
export function startQuickJob(user, rawText) {
  const text = typeof rawText === 'string' ? rawText.replace(/\r\n?/g, '\n').trim() : '';
  if (!text) return { error: 'Skriv hva timen gjelder.', status: 400 };
  if (text.length > MAX_TEXT) return { error: `Teksten er for lang (maks ${MAX_TEXT} tegn)`, status: 400 };
  const pending = q("SELECT count(*) FROM cal_quick_jobs WHERE user_id=? AND state IN ('queued','running')").pluck().get(user);
  if (pending >= MAX_PENDING) return { error: 'For mange timer i køen. Vent litt.', status: 429 };
  const id = 'q' + randomBytes(6).toString('hex');
  const now = Date.now();
  q('INSERT INTO cal_quick_jobs(id, user_id, state, text, created, updated) VALUES(?,?,?,?,?,?)').run(id, user, 'queued', text, now, now);
  // Rydd: behold de 100 siste per bruker.
  q('DELETE FROM cal_quick_jobs WHERE user_id=? AND id NOT IN (SELECT id FROM cal_quick_jobs WHERE user_id=? ORDER BY created DESC LIMIT 100)').run(user, user);
  enqueue(id);
  return { jobId: id };
}

api.post('/', async (c) => {
  const b = await body(c);
  const r = startQuickJob(c.get('user'), b?.text);
  if (r.error) return c.json({ error: r.error }, r.status);
  return c.json({ jobId: r.jobId }, 202);
});

api.get('/jobs', (c) => c.json(q('SELECT * FROM cal_quick_jobs WHERE user_id=? ORDER BY created DESC, rowid DESC LIMIT 20').all(c.get('user')).map(jobOut)));

api.post('/:id/undo', async (c) => {
  const user = c.get('user'), id = c.req.param('id');
  if (!ID.test(id)) return c.json({ error: 'Ugyldig id' }, 400);
  const row = getJob(id);
  if (!row || row.user_id !== user) return c.json({ error: 'Fant ikke jobben' }, 404);
  const res = parse(row.result);
  if (row.state !== 'done' || !res?.eventId) return c.json({ error: 'Jobben har ingen hendelse å angre' }, 409);
  if (res.undone) return c.json({ error: 'Allerede angret' }, 409);
  try { await runAsUser(user, () => deleteEvent(user, res.eventId)); } catch (e) {
    if (e?.status !== 404) return c.json({ error: String(e?.message ?? e).slice(0, 300) }, e?.status && e.status < 500 ? e.status : 502);
  }
  setJob(id, { result: JSON.stringify({ ...res, undone: true }) });
  return c.json({ ok: true });
});

// Prompt 31: Avbryt. Venter jobben, avsluttes den med en gang; kjører den, stopper den før noe lagres.
api.post('/:id/cancel', (c) => {
  const user = c.get('user'), id = c.req.param('id');
  if (!ID.test(id)) return c.json({ error: 'Ugyldig id' }, 400);
  const row = getJob(id);
  if (!row || row.user_id !== user) return c.json({ error: 'Fant ikke jobben' }, 404);
  if (row.state === 'done') return c.json({ error: 'Timen er allerede lagt til. Bruk Angre.', state: 'done' }, 409);
  if (row.state === 'failed') return c.json({ ok: true, state: 'failed', cancelled: !!row.cancelled });
  q('UPDATE cal_quick_jobs SET cancelled=1, updated=? WHERE id=?').run(Date.now(), id);
  if (row.state === 'queued') { setJob(id, { state: 'failed', error: CANCELLED }); announce(user, jobOut(getJob(id))); }
  return c.json({ ok: true, state: getJob(id).state, cancelled: true });
});

export default api;
