// Prompt 46 (GLIMT46): Glimt-oppfølgingene bygget på motoren i server/glimt45/. Fast «i dag»: fredag 23. oktober 2026.
// Abonnementer og faste utgifter, avslutningsfrist i Subscription OS + påminnelse, sammensatte værspørsmål, standardkalender,
// rask time («Kino: Dune» + Colosseum Kino), Gjøremål uten omskriving av norsken, og Chat uten nett når Nettsøk er av.
// Mock av Ollama/værtjeneste/stedssøk/film for determinisme. Testene sjekker lagrede/hentede data, ikke bare svartekst.
import './lib/day-clock.mjs'; // værsvarene regner stedets egen dato fra klokka: mellom 00 og 06 er New York en dag bak Oslo, og «i morgen»-datoene i testen stemmer ikke
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-p46g-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-46g';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.OCR_FALLBACK = '0';
delete process.env.OLLAMA_URL;
delete process.env.GEMINI_API_KEY;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const realFetch = globalThis.fetch;
globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
test.after(() => { globalThis.fetch = realFetch; });

const { default: app } = await import('../server/index.js');
const { db, kv } = await import('../server/db.js');
const E = await import('../server/glimt/engine.js');
const P = await import('../server/glimt/plan.js');
const W = await import('../server/glimt/weather.js');
const SB = await import('../server/glimt/subscriptions.js');
const C46 = await import('../server/glimt/calendar.js');
const T46 = await import('../server/gjoremal/glimt-wording.js');
const tg41 = await import('../server/gjoremal/glimt-jobs.js');
const gate = await import('../server/ai/gate.js');
const web = await import('../server/web-search.js');

const TODAY = '2026-10-23';
E._setClock45({ today: TODAY, nowMin: 600 });
let ipN = 10;
async function req(path, { method = 'GET', headers = {}, body } = {}) {
  const r = await app.request(path, { method, headers: { 'x-forwarded-for': `198.51.100.${ipN++ % 250}`, ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* */ }
  return { status: r.status, body: json, text };
}
async function login(username, password) {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': `198.51.100.${ipN++ % 250}` }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200);
  return r.headers.getSetCookie().map((x) => x.split(';')[0]).find((x) => x.startsWith('hl_sid='));
}
const as = (cookie) => (path, method = 'GET', body) => req(path, { method, headers: { cookie }, body });
const A = as(await login('sebastian', 'testpassord1'));
for (const [u, name] of [['ola', 'Ola'], ['kari', 'Kari'], ['per', 'Per']]) assert.equal((await A('/api/users', 'POST', { username: u, password: `${u}Passord123`, role: 'bruker', name })).status, 200);
const O = as(await login('ola', 'olaPassord123'));
const K = as(await login('kari', 'kariPassord123'));
const PR = as(await login('per', 'perPassord123'));
const idOf = (u) => db.prepare('SELECT id FROM users WHERE username=?').pluck().get(u);
const OLA = idOf('ola'), KARI = idOf('kari'), PER = idOf('per');
let rid = 0;
const RID = () => `t46-${String(++rid).padStart(4, '0')}-${Math.random().toString(36).slice(2, 8)}`;
const agent = (who, text, extra = {}) => who('/api/glimt/agent', 'POST', { text, module: 'home', requestId: RID(), ...extra });
const tasksOf = (u) => db.prepare('SELECT * FROM hl_tasks WHERE created_by=? AND archived_at IS NULL ORDER BY id').all(u);
const trialsOf = (u) => db.prepare('SELECT * FROM trials WHERE user_id=? ORDER BY id').all(u);
const localEvents = (u) => kv.get(u, 'kal_local_events', []) ?? [];

/* ---------------- Testdata: abonnementer og faste trekk ---------------- */

await O('/api/glimt/agent', 'POST', { text: 'Hva brukte jeg på mat forrige måned?', module: 'finance' }); // lager ledger/kategorier
const subIns = db.prepare('INSERT INTO fh_subscriptions(name,plan,price,cycle,next_date,created,user_id,active) VALUES(?,?,?,?,?,?,?,1) RETURNING id');
const SUBS = {
  netflix: subIns.get('Netflix', 'Standard', 14900, 'monthly', '2026-11-05', Date.now(), OLA).id,
  spotify: subIns.get('Spotify', 'Premium', 11900, 'monthly', '2026-11-01', Date.now(), OLA).id,
  domene: subIns.get('Domeneboks', '', 120000, 'yearly', '2027-03-01', Date.now(), OLA).id, // 1 200 kr/år = 100 kr/mnd
  ukjent: subIns.get('Avisa', '', 0, 'monthly', null, Date.now(), OLA).id, // mangler pris
};
db.prepare('UPDATE fh_subscriptions SET prev_price=9900, price_changed=? WHERE id=?').run('2026-09-01', SUBS.spotify);
db.prepare('INSERT INTO fh_recurring(name, amount, interval, day, active, user_id) VALUES(?,?,?,?,1,?)').run('Husleie', -950000, 'monthly', 1, OLA);

test('abonnementer: dyreste (månedspris), månedlig mot årlig, total, prisøkning, manglende pris – fra faktiske data', async () => {
  const r = await agent(O, 'Hva er det dyreste abonnementet jeg har?');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.actions[0].tool, 'finance.subscriptions');
  const res = r.body.actions[0].result;
  assert.equal(res.ranked[0].name, 'Netflix');
  assert.deepEqual([res.ranked[0].monthly, res.ranked[0].yearly], [149, 1788]);
  assert.deepEqual(res.ranked.map((x) => x.name), ['Netflix', 'Spotify', 'Domeneboks'], 'årlig 1 200 kr = 100 kr/mnd, under Spotify');
  assert.deepEqual(res.uncertain.map((x) => x.name), ['Avisa']);
  // Prompt 47: rangert på månedspris, og svaret viser både kr/mnd og kr/år.
  assert.match(r.body.reply, /Det dyreste abonnementet ditt er \*\*Netflix\*\* til \*\*149 kr\/mnd\*\* \(1 788 kr\/år\)/);
  assert.match(r.body.reply, /«Avisa» mangler pris/);
  // Flere naturlige formuleringer → samme verktøy og samme svar.
  for (const q of ['Hvilket av abonnementene mine koster mest?', 'Hva er den største årlige abonnementskostnaden min?', 'Hvilket abonnement er dyrest hvis vi regner per måned?', 'Hva bruker jeg mest på abonnementer?']) {
    const x = await agent(O, q);
    assert.equal(x.body.actions[0].tool, 'finance.subscriptions', q);
    assert.equal(x.body.actions[0].result.ranked[0].name, 'Netflix', q);
  }
  assert.equal((await agent(O, 'Hvilket abonnement er dyrest hvis vi regner per måned?')).body.actions[0].args.basis, 'monthly');
  const tot = await agent(O, 'Hvor mye betaler jeg totalt for abonnementer hver måned?');
  assert.equal(tot.body.actions[0].args.mode, 'total');
  assert.deepEqual(tot.body.actions[0].result.total, { monthly: 368, yearly: 4416 });
  assert.match(tot.body.reply, /\*\*368 kr per måned\*\*/);
  const up = await agent(O, 'Hvilke abonnementer har blitt dyrere?');
  assert.deepEqual(up.body.actions[0].result.ranked.map((x) => x.name), ['Spotify']);
  assert.match(up.body.reply, /Spotify\*\* 99 kr → 119 kr per måned \(\+20 %/);
});

test('abonnementer: tom liste, datakilden nede og samme spørsmål fra Hjem (/api/assist)', async () => {
  const k = await agent(K, 'Hva er det dyreste abonnementet jeg har?');
  assert.match(k.body.reply, /ingen registrerte abonnementer/);
  assert.doesNotMatch(k.body.reply, /Subscription OS/);
  SB._setSubsFail46(() => { throw new Error('Finans svarer ikke'); });
  try {
    const f = await agent(O, 'Hva er det dyreste abonnementet jeg har?');
    assert.equal(f.body.actions[0].status, 'failed');
    assert.match(f.body.reply, /Fikk ikke lest abonnementene fra Abonnementer: Finans svarer ikke/);
    assert.doesNotMatch(f.body.reply, /Subscription OS/, 'Fase 6 (Q4): «Subscription OS» står ikke i svaret');
    assert.equal(f.body.joke, null);
  } finally { SB._setSubsFail46(null); }
  const h = await O('/api/assist', 'POST', { q: 'Hva er det dyreste abonnementet mitt?' });
  assert.equal(h.status, 200, h.text);
  assert.match(h.body.text, /Netflix/);
  assert.equal(h.body.agent.actions[0].tool, 'finance.subscriptions');
});

// Prompt 47: tekstmønstrene legger ikke inn kall selv lenger. De gir planleggeren ETT nytt forsøk med et hint (Steg G), og en
// modell som følger hintet, får hentet abonnementene.
test('modellen vil svare uten data (finance.summary/chat) → nytt forsøk med hint henter abonnementene', async () => {
  const prompts = [];
  P._setGlimtModel45(async ({ prompt }) => { prompts.push(prompt); return /use finance\.subscriptions/.test(prompt) ? { data: { intent: 'finance_query', calls: [{ tool: 'finance.subscriptions', args: { mode: 'top' } }] }, model: 'mock' } : { data: { intent: 'summarize', module: 'finance', calls: [{ tool: 'finance.summary', args: { category: 'Abonnementer' } }] }, model: 'mock' }; });
  P._setToolMode45('json');
  try {
    const r = await agent(O, 'Hva er det dyreste abonnementet jeg har?');
    assert.equal(r.body.engine, 'ollama-json');
    assert.deepEqual(r.body.actions.map((x) => x.tool), ['finance.subscriptions']);
    assert.equal(r.body.actions[0].result.ranked[0].name, 'Netflix');
    assert.equal(prompts.length, 2, 'ett nytt forsøk');
    assert.match(prompts[1], /use finance\.subscriptions/);
  } finally { P._setGlimtModel45(null); P._setToolMode45(null); }
});

test('faste utgifter: de fem største og betalinger denne måneden (abonnementer + faste trekk)', async () => {
  const r = await agent(O, 'Hva er de fem største faste utgiftene mine?');
  assert.equal(r.body.actions[0].tool, 'finance.fixed');
  assert.deepEqual(r.body.actions[0].result.top.map((x) => x.name), ['Husleie', 'Netflix', 'Spotify', 'Domeneboks']);
  const m = await agent(O, 'Hvilke faste betalinger har jeg denne måneden?');
  assert.equal(m.body.actions[0].args.month, '2026-10');
  assert.ok(m.body.actions[0].result.items.some((x) => x.name === 'Husleie' && x.date === '2026-10-01'));
});

/* ---------------- Avslutningsfrist i Subscription OS + påminnelse ---------------- */

test('«Minn meg på å avslutte Spotify 15.11»: påminnelse i Gjøremål OG Prøveperioder, koblet til abonnementet, uten duplikater', async () => {
  const r = await agent(O, 'Minn meg på å avslutte Spotify 15.11');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body.actions.map((x) => [x.tool, x.status]), [['tasks.create', 'done'], ['subscriptions.trial', 'done']]);
  const task = tasksOf(OLA).find((x) => x.title === 'Avslutte Spotify');
  assert.ok(task, JSON.stringify(tasksOf(OLA).map((x) => x.title)));
  assert.equal(task.due, '2026-11-15');
  let tr = trialsOf(OLA).filter((x) => x.service === 'Spotify');
  assert.equal(tr.length, 1);
  assert.deepEqual([tr[0].cancel_by, tr[0].ends_at, tr[0].subscription_id, tr[0].price_after, tr[0].status], ['2026-11-15', '2026-11-15', SUBS.spotify, 119, 'active']);
  // Abonnementet selv er uendret (pris, syklus, neste trekk).
  const sub = db.prepare('SELECT price, cycle, next_date, active FROM fh_subscriptions WHERE id=?').get(SUBS.spotify);
  assert.deepEqual(sub, { price: 11900, cycle: 'monthly', next_date: '2026-11-01', active: 1 });
  // Vises i Subscription OS → Prøveperioder (samme liste som appene henter).
  const list = await O('/finans/api/subscriptions/trials');
  assert.ok(list.body.items.some((x) => x.service === 'Spotify' && x.endsAt === '2026-11-15'));
  // Subscription-loggen (SERVER46) har trial_start for prøven.
  assert.ok(db.prepare("SELECT 1 FROM subscription_events WHERE user_id=? AND type='trial_start' AND service='Spotify'").get(OLA), 'trial_start i loggen');
  assert.match(r.body.reply, /Lagt i Gjøremål.*\*\*Avslutte Spotify\*\*.*Registrert i Abonnementer → Prøveperioder: \*\*Spotify\*\* må avsluttes innen \*\*søndag 15\. november\*\*/);
  // Gjentatt forespørsel (ny requestId): ingen ny påminnelse og ingen ny prøve.
  const again = await agent(O, 'Minn meg på å avslutte Spotify 15.11');
  assert.equal(again.body.actions[1].result.status, 'unchanged');
  assert.equal(tasksOf(OLA).filter((x) => x.title === 'Avslutte Spotify').length, 1);
  assert.equal(trialsOf(OLA).filter((x) => x.service === 'Spotify').length, 1);
  // Ny frist → oppdaterer den eksisterende raden.
  const upd = await agent(O, 'Minn meg på å avslutte Spotify 20.11');
  assert.equal(upd.body.actions[1].result.status, 'updated');
  tr = trialsOf(OLA).filter((x) => x.service === 'Spotify');
  assert.equal(tr.length, 1);
  assert.deepEqual([tr[0].cancel_by, tr[0].ends_at], ['2026-11-20', '2026-11-20']);
  assert.match(upd.body.reply, /avsluttes innen \*\*fredag 20\. november\*\* \(var søndag 15\. november\)/);
});

test('ny tjeneste uten pris, kjent prøveslutt beholdes, manglende dato → spørsmål, år og passerte datoer', async () => {
  const d = await agent(K, 'Jeg må kansellere Disney+ 15.11');
  assert.deepEqual(d.body.actions.map((x) => x.status), ['done', 'done']);
  const t = trialsOf(KARI).find((x) => x.service === 'Disney+');
  assert.deepEqual([t.ends_at, t.cancel_by, t.ends_kind, t.price_after], ['2026-11-15', '2026-11-15', 'cancel_by', null], 'ingen oppdiktet pris');
  assert.match(d.body.reply, /Når prøven faktisk slutter, vet jeg ikke/);
  // Kjent prøve (fra skjemaet) med sluttdato og pris: «før prøveperioden går ut» bruker sluttdatoen, og ingenting overskrives.
  const tr = await import('../server/finans/trials.js');
  const v = tr.createTrial(KARI, { service: 'Viaplay', endsAt: '2026-11-30', priceAfter: 449 }, { today: TODAY }).row;
  const r = await agent(K, 'Minn meg på å avslutte Viaplay før prøveperioden går ut');
  assert.equal(r.body.actions.at(-1).status, 'done', r.text);
  const row = trialsOf(KARI).find((x) => x.id === v.id);
  assert.deepEqual([row.ends_at, row.cancel_by, row.price_after, row.ends_kind], ['2026-11-30', '2026-11-30', 449, 'trial_end']);
  assert.equal(tasksOf(KARI).find((x) => /Viaplay/.test(x.title)).due, '2026-11-30', 'påminnelsen får fristen');
  // Ingen dato og ingen kjent prøve → ett spørsmål, ingenting lagret.
  const n0 = tasksOf(KARI).length, t0 = trialsOf(KARI).length;
  const q = await agent(K, 'Minn meg på å avslutte Netflix');
  assert.match(q.body.reply, /Når må Netflix avsluttes\?/);
  assert.ok(q.body.ask);
  assert.deepEqual([tasksOf(KARI).length, trialsOf(KARI).length], [n0, t0]);
  // Uten tjeneste → spør hvilken.
  assert.match((await agent(K, 'Minn meg på å avslutte abonnementet 15.11')).body.reply, /Hvilken tjeneste/);
  // 15.10 er passert i år → neste år (appens regel); 15.10.2026 med år er passert → feil, ingenting lagret.
  const y = await agent(K, 'Minn meg på å avslutte Storytel 15.10');
  assert.equal(trialsOf(KARI).find((x) => x.service === 'Storytel').cancel_by, '2027-10-15');
  const past = await agent(K, 'Minn meg på å avslutte Audible 15.10.2026');
  assert.equal(past.body.actions.at(-1).status, 'failed');
  assert.ok(!trialsOf(KARI).some((x) => x.service === 'Audible'));
  assert.ok(!tasksOf(KARI).some((x) => /Audible/.test(x.title)), 'ingen halv handling');
  assert.ok(y.body.reply);
});

test('feil i én av oppdateringene: påminnelsen lagres, Glimt sier at Prøveperioder feilet', async () => {
  SB._setSubsFail46((src) => { if (src === 'trials') throw new Error('Abonnementsdatabasen er låst'); });
  try {
    const r = await agent(PR, 'Minn meg på å avslutte HBO Max 12.11');
    assert.deepEqual(r.body.actions.map((x) => [x.tool, x.status]), [['tasks.create', 'done'], ['subscriptions.trial', 'failed']]);
    assert.match(r.body.reply, /Lagt i Gjøremål/);
    assert.match(r.body.reply, /Fikk ikke registrert det i Abonnementer → Prøveperioder: Abonnementsdatabasen er låst/);
    assert.ok(!/Registrert i Abonnementer/.test(r.body.reply));
    assert.equal(r.body.joke, null);
    assert.ok(tasksOf(PER).some((x) => x.title === 'Avslutte HBO Max'));
    assert.ok(!trialsOf(PER).some((x) => x.service === 'HBO Max'));
  } finally { SB._setSubsFail46(null); }
});

test('ikke enhver oppgave med «abonnement»: «Husk å fornye abonnementet på avisen» er bare et gjøremål', async () => {
  const r = await agent(PR, 'Husk å fornye abonnementet på avisen');
  assert.deepEqual(r.body.actions.map((x) => x.tool), ['tasks.create']);
  const p = P.localPlan45('Minn meg på å avslutte Spotify 15.10', { today: TODAY });
  assert.deepEqual(p.calls.map((c) => c.tool), ['tasks.create', 'subscriptions.trial']);
  // Selve prøveregistreringen («gratis i 14 dager») går som før.
  assert.deepEqual(P.localPlan45('Viaplay gratis i 14 dager, påminn meg om å avslutte', { today: TODAY, legacyIntent: 'trial.create' }).calls.map((c) => c.tool), ['app.answer']);
});

/* ---------------- Vær: sammensatte spørsmål ---------------- */

const wxCalls = [];
let inflight = 0, maxInflight = 0;
const WX = {
  Oslo: { tz: 'Europe/Oslo', start: '2026-10-23', now: 9, hi: [10, 8, 7, 9, 11, 6, 5], lo: [4, 3, 1, 2, 5, 0, -1], pp: [10, 80, 20, 0, 60, 30, 10], cond: 'Lettskyet' },
  'New York': { tz: 'America/New_York', start: '2026-10-22', now: 17, hi: [18, 19, 21, 16, 15, 14, 13], lo: [11, 12, 13, 9, 8, 8, 7], pp: [0, 10, 0, 40, 70, 10, 0], cond: 'Klart' }, // stedets egne datoer
  Stockholm: { tz: 'Europe/Stockholm', start: '2026-10-23', now: 7, hi: [8, 6, 5, 7, 8, 4, 3], lo: [2, 1, 0, 1, 2, -2, -3], pp: [20, 90, 10, 0, 50, 20, 0], cond: 'Skyet' },
  Bergen: { tz: 'Europe/Oslo', start: '2026-10-23', now: 8, hi: [9, 10, null, 8, 9, 7, 6], lo: [5, 6, null, 4, 5, 3, 2], pp: [90, 95, 0, 80, 70, 60, 50], cond: 'Regn' },
  London: { tz: 'Europe/London', start: '2026-10-23', now: 12, hi: [13, 14, 15, 16, 12], lo: [8, 9, 10, 9, 7], pp: [10, 20, 30, 60, 80], cond: 'Overskyet' }, // bare 5 dager
};
const addD = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
W._setWeather46(async (name) => {
  wxCalls.push(name);
  inflight++; maxInflight = Math.max(maxInflight, inflight);
  await new Promise((r) => setTimeout(r, 20));
  inflight--;
  if (name === 'Tokyo') throw new Error('Open-Meteo svarte 503');
  const w = WX[name];
  if (!w) throw Object.assign(new Error(`Fant ikke stedet «${name}»`), { status: 404, suggest: /yrok/i.test(name) ? 'New York' : null });
  return { place: { name, label: name === 'New York' ? 'New York, USA' : name, tz: w.tz }, now: { temp: w.now, cond: w.cond, wind: 4 }, source: 'test',
    days: w.hi.map((hi, i) => ({ date: addD(w.start, i), hi, lo: w.lo[i], cond: w.cond, precipProb: w.pp[i] })) };
});

test('vær: «Oslo i dag og temperaturen i New York i morgen» → to kall (parallelt) med riktige steder og datoer, samlet svar', async () => {
  wxCalls.length = 0; maxInflight = 0;
  const r = await agent(O, 'Hvordan er været i Oslo i dag og temperaturen i New York i morgen?');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.body.actions.map((x) => [x.tool, x.status, x.args.place, x.args.when.from, x.args.info]), [['weather.get', 'done', 'Oslo', '2026-10-23', 'summary'], ['weather.get', 'done', 'New York', '2026-10-24', 'temp']]);
  assert.deepEqual(wxCalls.sort(), ['New York', 'Oslo']);
  assert.equal(maxInflight, 2, 'kallene går parallelt');
  // New York sin «i morgen» er datoen 24.10 i stedets egen liste (ikke indeks 1 = 23.10 der).
  assert.deepEqual(r.body.actions[1].result.days.map((d) => [d.date, d.hi, d.lo]), [['2026-10-24', 21, 13]]);
  assert.match(r.body.reply, /I dag i Oslo: \*\*lettskyet, 4–10°\*\* \(min–maks\).*I morgen i New York, USA: maks \*\*21°\*\*, min 13°/);
  // Samme fra Hjem-søket (/api/assist): motoren tar det, ikke det gamle én-sted-svaret.
  const h = await O('/api/assist', 'POST', { q: 'Hvordan er været i Oslo i dag og temperaturen i New York i morgen?' });
  assert.match(h.body.text, /Oslo.*New York/);
  assert.deepEqual(h.body.agent.actions.map((x) => x.tool), ['weather.get', 'weather.get']);
});

test('vær: to byer samme dag, sammenligning, nå + i morgen (arver sted), periode, ukedag og regn', async () => {
  const s = await agent(O, 'Sammenlign været i Oslo og Stockholm i morgen.');
  assert.deepEqual(s.body.actions.map((x) => [x.args.place, x.args.when.from]), [['Oslo', '2026-10-24'], ['Stockholm', '2026-10-24']]);
  assert.match(s.body.reply, /Varmest blir det i \*\*Oslo\*\* \(8° mot 6° i Stockholm\)/);
  const c = await agent(O, 'Er det varmere i Oslo eller New York i morgen?');
  assert.match(c.body.reply, /Varmest blir det i \*\*New York, USA\*\* \(21° mot 8° i Oslo\)/);
  const n = await agent(O, 'Hva er temperaturen i Oslo nå, og hvordan blir den i morgen?');
  assert.deepEqual(n.body.actions.map((x) => [x.args.place, x.args.when.kind, x.args.when.from]), [['Oslo', 'now', '2026-10-23'], ['Oslo', 'day', '2026-10-24']]);
  assert.match(n.body.reply, /I Oslo er det \*\*9°\*\* nå.*I morgen i Oslo: maks \*\*8°\*\*/, 'i morgen ≠ dagens temperatur');
  const b = await agent(O, 'Hvordan blir været i Oslo i morgen, og regner det i Stockholm på lørdag?');
  assert.deepEqual(b.body.actions.map((x) => [x.args.place, x.args.when.from, x.args.info]), [['Oslo', '2026-10-24', 'summary'], ['Stockholm', '2026-10-24', 'precip']]);
  assert.match(b.body.reply, /Ja, det ser ut til å bli nedbør \(\*\*90 %\*\*\)/);
  const both = await agent(O, 'Hva er temperaturen i Oslo og New York akkurat nå?');
  assert.deepEqual(both.body.actions.map((x) => [x.args.place, x.args.when.kind]), [['Oslo', 'now'], ['New York', 'now']]);
  const ask = await agent(O, 'Sammenlign været i tre byer i helgen.');
  assert.match(ask.body.reply, /Hvilke tre byer/);
  assert.equal(ask.body.actions.length, 0);
});

test('vær: periode der prognosen er kortere, manglende data, ugyldig sted og feil fra værtjenesten', async () => {
  const l = await agent(O, 'Hvor varmt blir det i London neste uke?');
  assert.equal(l.body.actions[0].status, 'done');
  assert.match(l.body.reply, /Neste uke i London \(prognosen går til tirsdag\): maks \*\*16°\*\* \(mandag\)/);
  const m = await agent(O, 'Hva blir temperaturen i Bergen søndag, og i Oslo i morgen?');
  assert.deepEqual(m.body.actions.map((x) => x.status), ['failed', 'done']);
  assert.match(m.body.reply, /Værtjenesten ga ingen prognose for Bergen/);
  assert.match(m.body.reply, /I morgen i Oslo/);
  const bad = await agent(O, 'Hva er temperaturen i Oslo og Nwe Yrok nå?');
  assert.deepEqual(bad.body.actions.map((x) => x.status), ['done', 'failed']);
  assert.match(bad.body.reply, /Fant ikke stedet «Nwe Yrok»\. Mente du New York\?/);
  assert.ok(!/\?\./.test(bad.body.reply));
  const down = await agent(O, 'Hva er temperaturen i Tokyo og Oslo i morgen?');
  assert.match(down.body.reply, /Fikk ikke hentet været for Tokyo \(Open-Meteo svarte 503\)/);
  assert.match(down.body.reply, /I morgen i Oslo/);
});

test('vær: relative datoer ved månedsskifte og årsskifte, helg og ukedag (deterministisk oppdeling)', () => {
  const a = W.analyzeWeather46('Temperaturen i Oslo i morgen og i Bergen i overmorgen?', '2026-10-31');
  assert.deepEqual(a.requests.map((r) => [r.place, r.when.from]), [['Oslo', '2026-11-01'], ['Bergen', '2026-11-02']]);
  const y = W.analyzeWeather46('Været i Oslo i dag og i Stockholm i morgen', '2026-12-31');
  assert.deepEqual(y.requests.map((r) => [r.place, r.when.from]), [['Oslo', '2026-12-31'], ['Stockholm', '2027-01-01']]);
  const h = W.analyzeWeather46('været i oslo og bergen til helgen', TODAY);
  assert.deepEqual(h.requests.map((r) => [r.place, r.when.from, r.when.to]), [['Oslo', '2026-10-24', '2026-10-25'], ['Bergen', '2026-10-24', '2026-10-25']]);
  assert.equal(W.isCompoundWeather46('Hvordan er været i Oslo i dag?', TODAY), false, 'ett sted, én dag: det gamle svaret');
  assert.equal(W.analyzeWeather46('Blir det regn i Bergen på fredag?', TODAY).requests[0].when.from, '2026-10-23', 'prompt 47: «på fredag» en fredag = i dag');
  assert.equal(W.analyzeWeather46('Blir det regn i Bergen neste fredag?', TODAY).requests[0].when.from, '2026-10-30');
});

/* ---------------- Kalender: standardkalender ---------------- */

test('kalender: standardkalenderen brukes (ingen «må være privat eller familie»), nevnt kalender, skrivebeskyttet og ukjent', async () => {
  const r = await agent(K, 'Legg til kino fredag kl 19', { module: 'calendar' });
  assert.equal(r.body.actions[0].status, 'done', r.text);
  assert.equal(r.body.actions[0].result.calendar.id, 'personlig');
  assert.ok(!/privat eller familie/i.test(r.body.reply));
  // Bytt standardkalender (Innstillinger → Kalender → Standardkalender) → nye avtaler havner der.
  const cal = await K('/api/kalender/calendars', 'POST', { name: 'Fritid', color: '#336699' });
  assert.equal(cal.status, 201, cal.text);
  assert.equal((await K('/api/kalender/calendars/prefs', 'PUT', { defaultCalendar: cal.body.calendar.id })).status, 200);
  const f = await agent(K, 'Legg til padel lørdag kl 10', { module: 'calendar' });
  assert.equal(f.body.actions[0].result.calendar.id, cal.body.calendar.id);
  assert.match(f.body.reply, /i Fritid-kalenderen/);
  const ev = (await K(`/api/kalender?from=2026-10-24&to=2026-10-24`)).body?.events?.find((x) => x.title === 'Padel') ?? null;
  if (ev) assert.equal(ev.appCalendar, cal.body.calendar.id);
  // «i familiekalenderen» → Familie (lagringen), og ordet havner ikke i tittelen.
  const fam = await agent(K, 'Legg til middag i familiekalenderen fredag 18', { module: 'calendar' });
  assert.equal(fam.body.actions[0].result.calendar.id, 'familie');
  const saved = localEvents(KARI).find((x) => x.title === 'Middag');
  assert.equal(saved.calendar, 'familie');
  // Skrivebeskyttet → tydelig spørsmål, ingenting lagret.
  const n0 = localEvents(KARI).length;
  const ro = await agent(K, 'Legg til lunsj i helligdager-kalenderen fredag 12', { module: 'calendar' });
  assert.match(ro.body.reply, /^Helligdager er skrivebeskyttet\. Legg i Fritid\?$/);
  assert.equal(localEvents(KARI).length, n0);
  const unk = await agent(K, 'Legg til lunsj i jobbkalenderen fredag 12', { module: 'calendar' });
  assert.match(unk.body.reply, /^Fant ingen kalender som heter «Jobb»\. Legg i Fritid\?$/); // prompt 70: aldri «Hvilken kalender?»-lista i teksten
  assert.ok(unk.body.ask.options.some((o) => o.id === 'personlig'));
  // Svar på spørsmålet: samme tekst med context.calendarId.
  const pick = await agent(K, 'Legg til lunsj i jobbkalenderen fredag 12', { module: 'calendar', context: { calendarId: 'personlig' } });
  assert.equal(pick.body.actions[0].result.calendar.id, 'personlig');
  // GET /api/glimt/agent/calendars → skrivbare kalendere og standard.
  const list = await K('/api/glimt/agent/calendars');
  assert.equal(list.body.defaultCalendar, cal.body.calendar.id);
  assert.ok(list.body.calendars.some((x) => x.id === 'personlig') && list.body.readOnly.some((x) => x.id === 'helligdager'));
  await K('/api/kalender/calendars/prefs', 'PUT', { defaultCalendar: 'personlig' });
});

test('kalender-API: appens kalender-id i «calendar» (som appene sender) gir ikke lenger 400', async () => {
  const p = await K('/api/kalender/events', 'POST', { title: 'Fra appen', date: '2026-11-02', start: '10:00', end: '11:00', allDay: false, calendar: 'personlig' });
  assert.equal(p.status, 201, p.text);
  assert.equal(p.body.event.appCalendar, 'personlig');
  const ro = await K('/api/kalender/events', 'POST', { title: 'x', date: '2026-11-02', allDay: true, calendar: 'helligdager' });
  assert.equal(ro.status, 400);
  assert.match(ro.body.error, /skrivebeskyttet/);
  assert.equal((await K('/api/kalender/events', 'POST', { title: 'x', date: '2026-11-02', allDay: true, calendar: 'timeplan' })).status, 400, 'ukjent id som før');
});

/* ---------------- Rask time: «Kino: Dune» (prompt 70, før «Dune – Kino») ---------------- */

C46._setPlace46(async (name) => (/colosseum/i.test(name) ? { address: 'Fridtjof Nansens vei 6, 0369 Oslo', label: 'Fridtjof Nansens vei 6, Majorstuen', lat: 59.9296, lon: 10.7116 } : null));
C46._setMovie46(async (t) => (/^dune$/i.test(t) ? { title: 'Dune', year: 2021, runtime: 150, poster: 'https://image.tmdb.org/t/p/w500/dune.jpg' } : null));

test('rask time: forhåndsvisning (lagrer ingenting) og lagring – «Kino: Dune», Colosseum Kino, 17.12 17:30–20:00 (spilletid 2 t 30, prompt 70 uten +15)', async () => {
  const before = localEvents(OLA).length;
  const pv = await O('/api/glimt/agent/preview', 'POST', { text: 'vi skal se på dune på coluseum kino 17.12 kl 17:30', module: 'calendar', context: { today: TODAY, defaultCalendarId: 'personlig', local: { date: '2026-12-17', start: '17:30' } } });
  assert.equal(pv.status, 200, pv.text);
  assert.deepEqual([pv.body.title, pv.body.location, pv.body.address, pv.body.date, pv.body.start, pv.body.end, pv.body.calendarId, pv.body.reminder, pv.body.saved],
    ['Kino: Dune', 'Colosseum Kino', 'Fridtjof Nansens vei 6, 0369 Oslo', '2026-12-17', '17:30', '20:00', 'personlig', 60, false]);
  assert.equal(pv.body.poster, 'https://image.tmdb.org/t/p/w500/dune.jpg');
  assert.equal(pv.body.preview.line2, 'Torsdag 17. desember · 17:30–20:00 · 1 t før');
  assert.equal(pv.body.actions[0].status, 'proposed');
  assert.equal(localEvents(OLA).length, before, 'forhåndsvisningen lagrer aldri');
  // Lagring etterpå (samme tekst) blir ikke stoppet av forhåndsvisningen (egen nøkkel).
  const r = await agent(O, 'vi skal se på dune på coluseum kino 17.12 kl 17:30', { module: 'calendar' });
  assert.equal(r.body.actions[0].status, 'done', r.text);
  const e = localEvents(OLA).find((x) => x.title === 'Kino: Dune');
  assert.deepEqual([e.date, e.start, e.end, e.location], ['2026-12-17', '17:30', '20:00', 'Colosseum Kino']);
  // Flere eksempler uten modell.
  const t = await O('/api/glimt/agent/preview', 'POST', { text: 'tannlege hos Nina fredag kl 9', module: 'calendar' });
  assert.deepEqual([t.body.title, t.body.location, t.body.date, t.body.start], ['Tannlege', 'Nina', '2026-10-30', '09:00']);
  const m = await O('/api/glimt/agent/preview', 'POST', { text: 'middag med mormor søndag 18', module: 'calendar' });
  assert.deepEqual([m.body.title, m.body.location, m.body.date, m.body.start], ['Middag med mormor', null, '2026-10-25', '18:00']);
  // Ikke en avtale → ingen forhåndsvisning, og ingenting gjøres (heller ikke de gamle svarene).
  const no = await O('/api/glimt/agent/preview', 'POST', { text: 'Viaplay gratis i 14 dager', module: 'calendar' });
  assert.equal(no.body.preview, null);
  assert.ok(!trialsOf(OLA).some((x) => x.service === 'Viaplay'));
});

test('rask time med modell: modellen bestemmer tittel og sted, teksten bestemmer dato/tid; sted som ikke står i teksten forkastes', async () => {
  P._setGlimtModel45(async () => ({ data: { intent: 'create', module: 'calendar', calls: [{ tool: 'calendar.create', args: { title: 'Dune – Kino', location: 'Colosseum Kino', date: '2026-12-18', time: '18:00' } }] }, model: 'mock' }));
  P._setToolMode45('json');
  try {
    const pv = await O('/api/glimt/agent/preview', 'POST', { text: 'vi skal se på dune på coluseum kino 17.12 kl 17:30', module: 'calendar' });
    assert.equal(pv.body.engine, 'ollama-json');
    assert.deepEqual([pv.body.title, pv.body.location, pv.body.date, pv.body.start], ['Kino: Dune', 'Colosseum Kino', '2026-12-17', '17:30']);
    P._setGlimtModel45(async () => ({ data: { intent: 'create', module: 'calendar', calls: [{ tool: 'calendar.create', args: { title: 'Tannlege', location: 'Storgata 1' } }] }, model: 'mock' }));
    const t = await O('/api/glimt/agent/preview', 'POST', { text: 'tannlege hos Nina fredag kl 9', module: 'calendar' });
    assert.equal(t.body.location, 'Nina', 'oppdiktet sted forkastes');
  } finally { P._setGlimtModel45(null); P._setToolMode45(null); }
});

/* ---------------- Gjøremål: plukk ut, ikke skriv om ---------------- */

test('Gjøremål: titlene klippes ut av brukerens tekst; omskrevet/feil norsk byttes med brukerens ord', async () => {
  const text = 'Husk å kjøpe melk, brød og egg i morgen';
  // Posisjoner + ordrett tekst (ny kontrakt).
  const a = T46.normalize46({ items: [{ start: 7, slutt: 39, tekst: 'kjøpe melk, brød og egg i morgen', frist: 'i morgen' }] }, text);
  assert.deepEqual(a.items.map((x) => x.n), ['Kjøpe melk, brød og egg']);
  // Feil posisjoner (vanlig for små modeller) → teksten finnes i originalen.
  const b = T46.normalize46({ items: [{ start: 0, slutt: 3, tekst: 'kjøpe melk' }] }, text);
  assert.deepEqual(b.items.map((x) => x.n), ['Kjøpe melk']);
  // Etterkontroll: «Köpa mjölk» / «Ring tannlege for Pål» finnes ikke i originalen → brukerens egne ord.
  const local = [{ n: 'Ringe tannlegen og bestille time til Pål' }];
  assert.deepEqual(T46.keepUserWords46('Ringe tannlegen og bestille time til Pål', [{ n: 'Ring tannlege og bestill time for Pål' }], local).map((x) => x.n), ['Ringe tannlegen og bestille time til Pål']);
  assert.deepEqual(T46.keepUserWords46(text, [{ n: 'Köpa mjölk, bröd och ägg' }], []).map((x) => x.n), ['Kjøpe melk, brød og egg'], 'svensk omskriving → originalteksten');
  assert.ok(!T46.inOriginal46('Köpa mjölk', text));
  // Hele jobben (Gjøremål → Glimt i bakgrunnen) med en modell som skriver om: titlene blir brukerens.
  tg41._ai41.impl = async () => ({ tasks: [{ title: 'Ring tannlege for Pål' }, { title: 'Vask bil' }], _engine: 'Ollama · test' });
  tg41._ai41.ms = 200;
  try {
    const r = await tg41.understand41(OLA, 'Ringe tannlegen og bestille time til Pål, og så vaske bilen i morgen', { today: TODAY });
    assert.equal(r.engine, 'glimt');
    assert.ok(r.items.every((x) => !/for Pål|^Vask bil$/.test(x.n)), JSON.stringify(r.items.map((x) => x.n)));
  } finally { tg41._ai41.impl = null; tg41._ai41.ms = null; }
  // Den nye prompten er på bokmål og ber om posisjoner, ikke omskriving.
  const p = T46.prompt46(text, { today: TODAY });
  assert.match(p, /IKKE skriv om teksten/);
  assert.ok(!/imperativ/i.test(p));
  // Motoren (Hjem): modellens omskrevne tittel brukes ikke.
  P._setGlimtModel45(async () => ({ data: { intent: 'create', module: 'tasks', calls: [{ tool: 'tasks.create', args: { title: 'Ring tannlege for Pål', due: 'i morgen' } }] }, model: 'mock' }));
  P._setToolMode45('json');
  try {
    const r = await agent(PR, 'Husk å ringe tannlegen for Pål i morgen');
    assert.equal(r.body.actions[0].args.title, 'Ringe tannlegen for Pål');
  } finally { P._setGlimtModel45(null); P._setToolMode45(null); }
});

/* ---------------- Chat: ingen nett når Nettsøk er av ---------------- */

test('Chat: Nettsøk av → ingen eget nettsøk, Open WebUI får web_search:false og tool_ids:[], Glimt sier fra', async () => {
  const body = gate.owuiBody('chat', { model: 'qwen3:8b', messages: [{ role: 'user', content: 'hei' }] });
  assert.deepEqual([body.features, body.tool_ids], [{ web_search: false }, []]);
  assert.deepEqual(gate.owuiBody('chat', { model: 'x', messages: [] }, { extra: { features: { web_search: true } } }).features, { web_search: true });
  let searches = 0;
  web._setWebFetch(async () => { searches++; throw new Error('nett'); });
  try {
    const r = await app.request('/api/chat/send', { method: 'POST', headers: { cookie: await login('per', 'perPassord123'), 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3:8b', webSearch: false, messages: [{ role: 'user', content: 'hvem er statsminister i England' }] }) });
    const txt = await r.text();
    assert.equal(r.status, 200, txt);
    assert.equal(searches, 0, 'ingen nettkall');
    const done = JSON.parse(/event: done\ndata: (.*)/.exec(txt)[1]);
    assert.deepEqual(done.tools, ['none']);
    assert.ok(!done.used.includes('Nettsøk'));
    assert.equal(done.webSearch, false);
    assert.equal(done.webSearchOff.action.label, 'Søk denne gangen');
    assert.match(txt, /event: websearch_off/);
  } finally { web._setWebFetch(null); }
  // Glimt-motoren: webSearch:false videre til de gamle svarene (ingen nettsøk der heller).
  const g = await agent(PR, 'hvem er statsminister i England', { webSearch: false });
  assert.equal(g.status, 200);
  assert.ok(!g.body.legacyAnswer?.web);
});

test('modellen glemmer et delspørsmål (bare Oslo) → nytt forsøk med hint gir også New York', async () => {
  P._setGlimtModel45(async ({ prompt }) => ({ toolCalls: [{ function: { name: 'weather.get', arguments: { place: 'Oslo', when: 'i dag' } } }, ...(/New York/.test(prompt.split('\n').slice(1).join('\n')) ? [{ function: { name: 'weather.get', arguments: { place: 'New York', when: 'i morgen', info: 'temp' } } }] : [])], text: '', model: 'mock' }));
  P._setToolMode45('tools');
  try {
    const r = await agent(O, 'Hvordan er været i Oslo i dag og temperaturen i New York i morgen?');
    assert.equal(r.body.engine, 'ollama-tools');
    assert.deepEqual(r.body.actions.map((x) => [x.args.place, x.args.when.from]), [['Oslo', '2026-10-23'], ['New York', '2026-10-24']]);
  } finally { P._setGlimtModel45(null); P._setToolMode45(null); }
});

test('Chat henter to norske statsråder fra én offentlig side, uten å sende spørsmålet', async () => {
  const question = 'hvem er statsminister i Norge og hvem ble nylig ny landbruksminister i Norge';
  const send = async webSearch => {
    const res = await app.request('/api/chat/send', { method: 'POST', headers: { cookie: await login('per', 'perPassord123'), 'content-type': 'application/json' }, body: JSON.stringify({ model: 'qwen3:8b', webSearch, messages: [{ role: 'user', content: question }] }) });
    const txt = await res.text();
    assert.equal(res.status, 200, txt);
    return txt;
  };
  const urls = [];
  web._setWebFetch(async url => {
    urls.push(String(url));
    return new Response(['Statsminister Ada Test', 'Landbruks- og matminister Børre Eksempel'].map((title, i) =>
      '<h2 class="title"><a href="/no/dep/test/id' + i + '/">' + title + ' (Ap)</a></h2><p>Tiltrådte: 0' + (i + 1) + '.01.2026</p>').join(''));
  });
  try {
    assert.match(await send(false), /event: websearch_off/);
    assert.equal(urls.length, 0);
    const txt = await send(true);
    assert.deepEqual(urls, ['https://www.regjeringen.no/no/om-regjeringa/noverande/regjeringensmedlemmer/id543170/']);
    const answer = JSON.parse(/event: delta\ndata: (.*)/.exec(txt)[1]).text;
    assert.match(answer, /Ada Test/);
    assert.equal(answer.split('\n\n').length, 3);
    assert.ok(!answer.includes('\\n'));
    assert.match(answer, /Børre Eksempel/);
    assert.match(answer, /02\.01\.2026/);
    const done = JSON.parse(/event: done\ndata: (.*)/.exec(txt)[1]);
    assert.equal(done.web.hits.length, 2);
    assert.ok(done.used.includes('Nettsøk'));
    web._setWebFetch(async () => new Response('<html>Ingen treff</html>'));
    assert.match(await send(true), /kunne ikke bekrefte/i);
  } finally { web._setWebFetch(null); }
});

test('Statsrådsoppslag skiller nåværende norske roller fra historikk og andre land', async () => {
  const { offices, members } = await import('../server/ai/statsrader.js');
  assert.deepEqual(offices('Hvem er Norges statsminister og landbruks- og matminister?'), ['statsminister', 'landbruks- og matminister']);
  assert.deepEqual(offices('Hvem er finansministeren i Norge nå?'), ['finansminister']);
  for (const q of ['Hvem var statsminister i Norge?', 'Hvem er statsminister i Sverige?', 'Hvem er statsminister i Norge og Sverige?', 'Hvem er statsminister i Norge i 1980?']) assert.equal(offices(q), null);
  assert.deepEqual(members('<h2><a href="https://eksempel.no/">Statsminister Navn Test</a></h2>Tiltrådte: 01.01.2020', ['statsminister'], x => x), []);
});

test('Auto bruker bare siste offentlige spørsmål, aldri historikk eller blandede private spørsmål', async () => {
  const sent = [];
  const cookie = await login('per', 'perPassord123');
  const send = async (content, webSearch = 'auto') => {
    const res = await app.request('/api/chat/send', { method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'qwen3:8b', webSearch, messages: [
        { role: 'user', content: 'Vis kvittering fra HEMMELIG' }, { role: 'assistant', content: 'Møte HEMMELIG' }, { role: 'user', content }
      ] }) });
    assert.equal(res.status, 200);
    return res.text();
  };
  web._setWebFetch(async (url, init) => {
    sent.push(String(url) + String(init?.body ?? ''));
    return new Response('<html>Ingen treff</html>');
  });
  try {
    for (const q of ['Hei', 'Vis meg et bilde av kvitteringen HEMMELIG', 'Vis et bilde av møtet i kalenderen HEMMELIG', 'Forklar fotosyntese', 'Hvem er på møtet HEMMELIG?', 'Siste pris på kvitteringen HEMMELIG', 'Hva koster det jeg kjøpte på HEMMELIG?', 'Nyheter om HEMMELIG@example.org']) await send(q);
    await send('Søk etter avtalen HEMMELIG i kalenderen', true);
    await send('Nyeste versjon av Firefox?', false);
    assert.deepEqual(sent, []);
    assert.match(await send('Nyeste versjon av Firefox?'), /kunne ikke bekrefte/i);
    assert.ok(sent.some(s => /Firefox/i.test(s)));
    assert.ok(sent.every(s => !s.includes('HEMMELIG')));
  } finally { web._setWebFetch(null); }
});

test('Bildekort knyttes til egen samtale og gjenbrukes uten nytt søk', async () => {
  const { _setNet73 } = await import('../server/nyheter/saved.js');
  const cookie = await login('per', 'perPassord123');
  const send = async (content, chatId) => {
    const res = await app.request('/api/chat/send', { method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ chatId, model: 'qwen3:8b', webSearch: 'auto', messages: [{ role: 'user', content }] }) });
    const data = (await res.text()).split('\n').filter(x => x.startsWith('data:')).map(x => JSON.parse(x.slice(5)));
    return data.find(x => x.chatId && x.web);
  };
  const calls = [];
  web._setWebFetch(async () => {
    calls.push('search');
    return new Response('<div class="result"><a class="result__a" href="https://www.vg.no/jakke">Ny jakke</a><div class="result__snippet">En jakke</div></div>');
  });
  _setNet73({ fetch: async (url, init) => {
    calls.push(String(url));
    assert.equal(init.redirect, 'error');
    if (String(url).endsWith('/jakke')) return new Response('<meta content="https://akamai.vgc.no/test.jpg" property="og:image">', { headers: { 'content-type': 'text/html' } });
    return new Response(new Uint8Array([255,216,255,224]), { headers: { 'content-type': 'image/jpeg' } });
  } });
  try {
    const first = await send('Vis meg bilder av jakken til Vedum og lenker til artiklene');
    assert.ok(first?.web.hits[0].preview);
    const path = '/api/chat/chats/' + first.chatId + '/preview/' + first.web.hits[0].preview;
    assert.equal((await app.request(path, { headers: { cookie: await login('ola', 'olaPassord123') } })).status, 404);
    const next = await send('Hva slags jakke var det, har du et bilde du kan vise?', first.chatId);
    assert.deepEqual(next.web.hits, first.web.hits);
    const saved = await (await app.request('/api/chat/chats/' + first.chatId, { headers: { cookie } })).json();
    assert.equal(saved.messages.at(-1).meta.facts.at(-1).when, 'forrige svar');
    assert.deepEqual(calls, ['search']);
    const image = await app.request(path, { headers: { cookie } });
    assert.equal(image.headers.get('content-type'), 'image/jpeg');
    assert.deepEqual(calls.slice(1), ['https://www.vg.no/jakke', 'https://akamai.vgc.no/test.jpg']);
  } finally { _setNet73(null); web._setWebFetch(null); }
});

test('Bildekort avviser ukjente verter, aktivt innhold og for store filer', async () => {
  const { articleImage, previewKey } = await import('../server/ai/chat/preview.js');
  for (const url of ['http://vg.no', 'https://vg.no.evil.org', 'https://x@vg.no', 'https://127.0.0.1', 'https://vg.no:8080']) assert.equal(previewKey(url), null);
  for (const img of ['https://127.0.0.1/a', 'https://gfx.nrk.no/fake', 'https://gfx.nrk.no/big']) {
    let calls = 0;
    const result = await articleImage('https://nrk.no/test', async () => {
      if (++calls === 1) return new Response('<meta property="og:image" content="' + img + '">', { headers: { 'content-type': 'text/html' } });
      return new Response(img.endsWith('big') ? new Uint8Array(5000000) : '<svg/>', { headers: { 'content-type': 'image/png' } });
    });
    assert.equal(result, null);
    assert.equal(calls, img.includes('127.') ? 1 : 2);
  }
});

test('Finans-appen leser lokalt og sender bare det nye offentlige spørsmålet til nettsøk', async () => {
  const { issueToken } = await import('../server/finans/routes.js');
  const { token } = issueToken(PER, { name:'Finans test', scopes:['finance:read','glimt:ask'] });
  const call = (path, body) => app.request(path, {
    method:body ? 'POST' : 'GET', headers:{ authorization:'Bearer '+token, 'content-type':'application/json' },
    body:JSON.stringify(body),
  });
  const urls = [];
  web._setWebFetch(async (url, options) => {
    urls.push(JSON.stringify([String(url),options?.body]));
    return new Response(['Statsminister Ada Test','Landbruks- og matminister Børre Eksempel'].map((title,i)=>
      '<h2 class="title"><a href="/no/dep/test/id'+i+'/">'+title+' (Ap)</a></h2><p>Tiltrådte: 0'+(i+1)+'.01.2026</p>').join(''));
  });
  try {
    for (const path of ['/api/me','/api/chat/models','/api/kalender/calendars','/finans/api/bootstrap','/finans/api/overview','/finans/api/transactions?limit=500','/finans/api/folders']) {
      assert.equal((await call(path)).status,200,path);
    }
    for (const path of ['/api/me/layout', '/finans/api/tokens']) {
      assert.ok([401,403].includes((await call(path)).status),path);
    }
    const marker = 'ZebraKontrollord';
    kv.set(PER, 'kal_local_events', [{id:'loc-abcdef1234', title:marker, allDay:true, date:'2026-10-24', calendar:'personlig'}]);
    const agent = { text:'Hva har jeg i kalenderen i morgen?', module:'calendar',webSearch:false,requestId:crypto.randomUUID() };
    const cal = await call('/api/glimt/agent',agent);
    assert.equal(cal.status,200);
    assert.ok((await cal.json()).reply.includes(marker));
    assert.equal((await call('/api/glimt/agent',{...agent,text:'Lag møte i morgen'})).status,403);
    const search = q => call('/finans/api/search/ask',{q,scope:null});
    const receipt = await search('Når kjøpte jeg sist skruer på Biltema?');
    assert.equal(receipt.status,200);
    assert.ok((await receipt.json()).text);
    await search('Når kjøpte jeg '+marker+'?');
    const ask = (content,webSearch,chatId) => call('/api/chat/send',{model:'auto',webSearch,myData:false,chatId,messages:[{role:'user',content}]});
    assert.equal((await ask('Min kvittering '+marker,'auto')).status,403);
    const history = await ask('Forklar ordet '+marker,false);
    assert.equal(history.status,200);
    const id = JSON.parse(/event: done\ndata: (.*)/.exec(await history.text())[1]).chatId;
    assert.ok(id);
    assert.equal(urls.length,0);
    const question = 'Hvem er statsminister i Norge og hvem ble nylig ny landbruksminister i Norge?';
    for (const chatId of [undefined,id]) {
      const answer = await ask(question,'auto',chatId);
      assert.equal(answer.status,200);
      const stream = await answer.text();
      assert.match(stream,/event: delta/);
      assert.equal(JSON.parse(/event: done\ndata: (.*)/.exec(stream)[1]).web.hits.length,2);
    }
    assert.ok(urls.length>0);
    assert.equal(urls.filter(s=>s.includes(marker)).length,0);
  } finally { web._setWebFetch(null); }
});

test('Bilder prioriterer artikkel om motivet foran andre artikler om samme person', async () => {
  const { relevantMediaHits, webMeta } = await import('../server/web-search.js');
  const hits = [
    { title: 'Vedums antrekk', url: 'https://nettavisen.no/antrekk' },
    { title: 'Vedum-jakka skapte mediestorm', url: 'https://nationen.no/jakka' },
    { title: 'Åpner opp om jakka', url: 'https://nationen.no/jakke' }
  ];
  const query = 'Vis meg bilder av jakken til Trygve Slagsvold Vedum';
  assert.deepEqual(relevantMediaHits(query, hits), [hits[1], hits[2], hits[0]]);
  assert.ok(webMeta({ query, hits }).hits[0].preview);
});

test('Direkte bildeforespørsel velger hovedbildet og logo fra biblioteket', async () => {
  const { directImageIntent } = await import('../public/js/glimt-medier.js');
  const { findPublicImage, loadPublicImage } = await import('../server/ai/chat/image-search.js');
  const request = directImageIntent('Vis meg et bilde av slottet i Oslo');
  assert.equal(request.motif, 'slottet i Oslo');
  assert.equal(directImageIntent('Vis meg logoen til Rema 1000').logo, true);
  assert.equal(directImageIntent('Vis meg et bilde av Vedum og lenker til artiklene'), null);
  const img = await findPublicImage('per', request, { load: async () => true, fetcher: async url => {
    assert.equal(new URL(url).searchParams.get('gsrsearch'), 'slottet i Oslo');
    return Response.json({ query: { pages: [{ title: 'Det kongelige slott', fullurl: 'https://no.wikipedia.org/wiki/Det_kongelige_slott', pageimage: 'Slottet_i_Oslo.jpg', original: { source: 'https://upload.wikimedia.org/full.jpg' }, thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/slottet.jpg' } }] } });
  } });
  assert.equal(img.image, 'https://upload.wikimedia.org/full.jpg');
  assert.equal(img.title, 'Det kongelige slott');
  assert.equal(img.url, 'https://commons.wikimedia.org/wiki/File:Slottet_i_Oslo.jpg');
  assert.equal(await loadPublicImage({ image: 'https://127.0.0.1/secret' }), null);
  const logo = await findPublicImage('per', directImageIntent('Vis meg logoen til Rema 1000'));
  assert.equal(logo.logo, 'rema-1000');
  assert.equal((await loadPublicImage(logo)).type, 'image/png');
});

test('Et direkte logosøk lagres som ett bilde med beskyttet kilde og uten ekstra nettsøk', async () => {
  const cookie = await login('per', 'perPassord123');
  const response = await app.request('/api/chat/send', { method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ model: 'qwen3:8b', webSearch: 'auto', messages: [{ role: 'user', content: 'Vis meg logoen til Rema 1000' }] }) });
  const done = (await response.text()).split('\n').filter(s => s.startsWith('data:')).map(s => JSON.parse(s.slice(5))).find(s => s.engine === 'image-search');
  assert.ok(done);
  const hit = done.facts[0].values.hits[0];
  assert.equal(hit.logo, 'rema-1000');
  const path = '/api/chat/chats/' + done.chatId + '/preview/' + hit.preview;
  assert.equal((await app.request(path, { headers: { cookie } })).headers.get('content-type'), 'image/png');
  assert.equal((await app.request(path, { headers: { cookie: await login('ola', 'olaPassord123') } })).status, 404);
  const { sourceCards } = await import('../public/js/glimt-kilder.js');
  const html = sourceCards(done.facts, done.chatId, s => String(s));
  assert.match(html, /class="gk-direct"/);
  assert.match(html, /<img src="\/api\/chat\/chats\//);
  assert.equal((html.match(/<img /g) ?? []).length, 1);
});

test('Nytt fotografnavn søker på kreditering og gjenbruker ikke forrige bilde', async () => {
  const { directImageIntent, mediaIntent } = await import('../public/js/glimt-medier.js');
  const { findPublicImage } = await import('../server/ai/chat/image-search.js');
  const { publicQuery } = await import('../server/ai/tool-router.js');
  const q = 'vis meg et bilde fotograg kari nordmann har tatt';
  assert.ok(publicQuery(q.replace('vis meg et ', 'vis ')));
  assert.equal(mediaIntent(q), 'search');
  assert.equal(mediaIntent('Vis meg bildet'), 'previous');
  const request = directImageIntent(q);
  assert.equal(request.motif, 'kari nordmann');
  assert.equal(directImageIntent('Vis et bilde tatt av Kari Nordmann').photographer, true);
  assert.equal(directImageIntent('Vis et bilde av Kari Nordmann').photographer, undefined);
  const page = (title, artist) => ({ title, imageinfo: [{ thumburl: 'https://upload.wikimedia.org/test.jpg', extmetadata: { Artist: { value: artist } } }] });
  const pages = [page('File:Kari Nordmann.jpg', 'En annen')];
  const fetcher = async url => {
    if (new URL(url).hostname !== 'commons.wikimedia.org' || new URL(url).searchParams.has('gcmtitle')) return new Response(null, { status: 404 });
    assert.equal(new URL(url).searchParams.get('gsrsearch'), '"kari nordmann"');
    return Response.json({ query: { pages } });
  };
  assert.equal(await findPublicImage('per', request, { fetcher, load: async () => true }), null);
  pages.push(page('File:Fjell.jpg', '<a>Kari Nordmann</a>'));
  assert.equal((await findPublicImage('per', request, { fetcher, load: async () => true })).title, 'Foto av Kari Nordmann');
});

test('Fotografsøk uten treff etter logosøk viser ingen gammel kilde', async t => {
  const { _setNet73 } = await import('../server/nyheter/saved.js');
  const urls = [];
  _setNet73({ fetch: async url => { urls.push(new URL(url)); return Response.json({ query: { pages: [] } }); } });
  t.after(() => _setNet73(null));
  const cookie = await login('per', 'perPassord123');
  const ask = async (content, chatId) => (await app.request('/api/chat/send', {
    method: 'POST', headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ chatId, model: 'qwen3:8b', webSearch: 'auto', messages: [{ role: 'user', content }] })
  })).text();
  const first = await ask('Vis meg logoen til Rema 1000');
  const id = JSON.parse(/event: done\ndata: (.*)/.exec(first)[1]).chatId;
  const stream = await ask('vis meg et bilde fotograg kari nordmann har tatt', id);
  assert.match(stream, /kari nordmann oppført som fotograf/);
  assert.doesNotMatch(stream.slice(stream.indexOf("event: delta")), /Rema|Kilder fra forrige svar|artikler om motivet/i);
  assert.deepEqual(urls.filter(url => url.hostname === 'commons.wikimedia.org' && url.searchParams.has('gsrsearch')).map(url => url.searchParams.get('gsrsearch')), ['"kari nordmann"']);
});

test('World Press Photo knytter fotografen til bildet på samme priskort', async () => {
  const { findPublicImage } = await import('../server/ai/chat/image-search.js');
  const card = (id, name) => `<a href="/collection/photo-contest/2018/${id}/1">
    <div style="background: url('/getmedia/abc/${id}?maxsidesize=400')"></div>
    <p class="winners-grid__item-photographer">${name}</p></a>`;
  const fetcher = async url => new Response(url.endsWith('/kari-nordmann') ? '<h1>Kari Nordmann</h1><p>Vinner i 2018</p>' : card('a', 'En Annen') + card('b', 'Kari Nordmann'), { headers: { 'content-type': 'text/html' } });
  const hit = await findPublicImage('per', { photographer: true, motif: 'kari nordmann' }, { fetcher, load: async () => true });
  assert.equal(hit.title, 'Foto av Kari Nordmann');
  assert.equal(hit.url, 'https://www.worldpressphoto.org/collection/photo-contest/2018/b/1');
  assert.equal(hit.image, 'https://www.worldpressphoto.org/getmedia/abc/b');
});

test('Nettsøk sjekker bildet på kildesiden og fortsetter når første fil er ødelagt', async () => {
  const { directImageIntent } = await import('../public/js/glimt-medier.js');
  const { findPublicImage } = await import('../server/ai/chat/image-search.js');
  const request = directImageIntent('Vis meg et fotografi tatt av Zoë O’Neill');
  assert.equal(directImageIntent('Finn bilder som Platon har tatt').motif, 'Platon');
  assert.equal(directImageIntent('Vis et bilde av fotografen Kari Nordmann').photographer, undefined);
  const seen = [];
  const result = await findPublicImage('per', request, {
    fetcher: async () => new Response(null, { status: 503 }),
    search: async q => { seen.push(q); return { hits: [{ url: 'https://avis.example/sak' }] }; },
    get: async url => ({ finalUrl: url, buf: Buffer.from(`
      <figure><img src="/portrett.jpg"><figcaption>Zoë O’Neill. Foto: Per Olsen</figcaption></figure>
      <figure><img src="/feil.jpg"><figcaption>Photo by Zoë O'Neill</figcaption></figure>
      <figure><img src="/rett.jpg"><div><figcaption>Fjellet. Foto: Zoë O’Neill / NTB</figcaption><figcaption></figcaption></div></figure>`) }),
    load: async hit => { seen.push(hit.image); return hit.image.endsWith('/rett.jpg'); }
  });
  assert.equal(result.url, 'https://avis.example/sak');
  assert.equal(seen[0], '"Foto: Zoë O’Neill"');
  assert.deepEqual(seen.slice(1), ['https://avis.example/feil.jpg', 'https://avis.example/rett.jpg']);
});

test('Bare opphavsperson på selve bildet teller, aldri artikkelforfatter eller delvis navn', async () => {
  const { creditedPhotos } = await import('../server/ai/chat/photo-credit.js');
  const hits = creditedPhotos(`<script type="application/ld+json">
    {"@type":"Article","author":{"name":"李明"},"image":[
      {"@type":"ImageObject","contentUrl":"/uten.jpg"},
      {"@type":"ImageObject","creator":{"name":"李明"},"contentUrl":"/ja.jpg"}]}
    </script><img alt="Foto: 李明 Hansen" src="/nei.jpg"><img data-credit="李明" src="javascript:bad">
    <figure><img src="/a"><img src="/b"><figcaption>Foto: 李明</figcaption></figure>`,
    'https://example.org/', '李明');
  assert.deepEqual(hits.map(x => x.image), ['https://example.org/ja.jpg']);
});

test('Openverse må oppgi riktig fotograf selv om søkemotoren gir deltreff', async () => {
  const { findPublicImage } = await import('../server/ai/chat/image-search.js');
  const result = await findPublicImage('per', { motif: 'Ana María', photographer: true }, {
    search: async () => ({ hits: [] }),
    fetcher: async url => new URL(url).hostname === 'api.openverse.org'
      ? Response.json({ results: ['Ana María Olsen', 'Ana María'].map((creator, i) => ({
          creator, thumbnail: 'https://image.example/' + i, foreign_landing_url: 'https://photo.example/' + i
        })) }) : new Response(null, { status: 404 }),
    load: async () => true
  });
  assert.equal(result.url, 'https://photo.example/1');
});

test('Openverse godtar forespørselen og bare ekte bildefiler går videre', async t => {
  const { _setNet73 } = await import('../server/nyheter/saved.js');
  const { loadPublicImage } = await import('../server/ai/chat/image-search.js');
  const seen = [];
  _setNet73({ resolve: async () => ['8.8.8.8'], fetch: async (url, opts) => {
    seen.push(opts.headers.Accept);
    if (opts.headers.Accept !== '*/*') return new Response(null, { status: 406 });
    return new Response(url.endsWith('/ok') ? Buffer.from([255,216,255,224]) : 'feil', { headers: { 'content-type': 'image/jpeg' } });
  } });
  t.after(() => _setNet73(null));
  assert.equal((await loadPublicImage({ image: 'https://api.openverse.org/ok' }))?.type, 'image/jpeg');
  assert.equal(await loadPublicImage({ image: 'https://api.openverse.org/bad' }), null);
  await loadPublicImage({ image: 'https://avis.example/ok' });
  assert.deepEqual(seen.slice(0, 2), ['*/*', '*/*']);
  assert.equal(seen[2], 'image/jpeg,image/png,image/webp');
});

test('Nettsøk prøver engelsk ved manglende norsk kreditering uten å lese samme artikkel om igjen', async () => {
  const { searchPhotoPages } = await import('../server/ai/chat/photo-credit.js');
  const queries = [], pages = [];
  const photo = await searchPhotoPages('Ada Nord', {
    signal: AbortSignal.timeout(3000),
    search: async q => {
      queries.push(q);
      const hits = [{ url: 'https://avis.example/profil' }];
      if (q === '"Photo by Ada Nord"') hits.push({ url: 'https://news.example/article' });
      return { provider: 'searxng', hits };
    },
    get: async url => {
      pages.push(url);
      const text = url.endsWith('/profil') ? 'Foto: Per Nord' : 'Photo by Ada Nord';
      return { finalUrl: url, buf: Buffer.from(`<figure><img src="/photo.jpg"><figcaption>${text}</figcaption></figure>`) };
    },
    load: async () => true
  });
  assert.deepEqual(queries, ['"Foto: Ada Nord"', '"Photo by Ada Nord"']);
  assert.deepEqual(pages, ['https://avis.example/profil', 'https://news.example/article']);
  assert.equal(photo.image, 'https://news.example/photo.jpg');
});

test('Kreditert bilde velger største srcset og beholder src som reserve', async () => {
  const { creditedPhotos } = await import('../server/ai/chat/photo-credit.js');
  const hits = creditedPhotos('<figure><img src="/mini" srcset="/stor 2400w, /liten 480w"><figcaption>Foto: Ada Nord</figcaption></figure>', 'https://avis.example/', 'Ada Nord');
  assert.deepEqual(hits.map(h => h.image), ['https://avis.example/stor', 'https://avis.example/mini']);
});

test('Openverse prøver originalen først og lagrer bare den fungerende varianten', async () => {
  const { findPublicImage } = await import('../server/ai/chat/image-search.js');
  for (const ok of [true, false]) {
    const seen = [];
    const hit = await findPublicImage('per', { motif: 'Ada Nord', photographer: true }, {
      search: async () => ({ hits: [] }),
      fetcher: async url => new URL(url).hostname === 'api.openverse.org'
        ? Response.json({ results: [{ creator: 'Ada Nord', url: 'https://avis.example/full',
          thumbnail: 'https://avis.example/mini', foreign_landing_url: 'https://avis.example/' }] })
        : new Response(null, { status: 404 }),
      load: async h => { seen.push(h.image); return ok || h.image.endsWith('/mini'); }
    });
    assert.deepEqual(seen, ok ? ['https://avis.example/full'] : ['https://avis.example/full', 'https://avis.example/mini']);
    assert.equal(hit.image, seen.at(-1));
  }
});

test('Chat søker på «noen bilder» og viser bare krediterte bilder i egen samtale', async t => {
  const { _setNet73 } = await import('../server/nyheter/saved.js');
  const { sourceCards } = await import('../public/js/glimt-kilder.js');
  const calls = [];
  _setNet73({ resolve: async () => ['8.8.8.8'], fetch: async url => {
    calls.push(url);
    const host = new URL(url).hostname;
    if (host === 'commons.wikimedia.org') return Response.json({ query: { pages: [{
      title: 'File:Test78.jpg', imageinfo: [{ url: 'https://upload.wikimedia.org/test78.jpg', extmetadata: { Artist: { value: 'Arild Kristo' } } }]
    }] } });
    if (host === 'api.openverse.org') return Response.json({ results: [
      { creator: 'Arild Kristo', url: 'https://avis.example/test78.jpg', foreign_landing_url: 'https://avis.example/artikkel' }
    ] });
    if (url.endsWith('/test78.jpg')) return new Response(Buffer.from([255,216,255,224,host.length]), { headers: { 'content-type': 'image/jpeg' } });
    return new Response(null, { status: 404 });
  } });
  t.after(() => _setNet73(null));
  const ask = async (content, chatId, webSearch = 'auto') => {
    const r = await PR('/api/chat/send', 'POST', { chatId, model: 'qwen3:8b', webSearch, messages: [{ role: 'user', content }] });
    return r.text.split('\n').filter(x => x.startsWith('data:')).map(x => JSON.parse(x.slice(5))).find(x => x.engine === 'image-search');
  };
  const prev = await ask('Vis meg logoen til Rema 1000');
  const exact = 'vis meg noen bilder arild kristo har tatt';
  for (const q of [exact, 'Kan du vise meg noen bilder som Arild Kristo har tatt?']) {
    const done = await ask(q, prev.chatId);
    assert.equal(done?.web.query.toLowerCase(), 'arild kristo');
    const html = sourceCards(done.facts, done.chatId, String);
    assert.equal((html.match(/<img /g) ?? []).length, 2);
    assert.doesNotMatch(html, /Rema/i);
    for (const h of done.web.hits) {
      const path = '/api/chat/chats/' + done.chatId + '/preview/' + h.preview;
      assert.equal((await PR(path)).status, 200);
      assert.equal((await O(path)).status, 404);
    }
  }
  calls.length = 0;
  assert.equal(await ask(exact, null, false), undefined);
  assert.equal(await ask('Kan du vise meg noen bilder min kollega har tatt?'), undefined);
  assert.deepEqual(calls, []);
});
