// Innlimte meldinger i Kalender («GLIMT FORSTÅR»). Eieren limte inn en SMS fra frisøren, og Glimt viste hele meldingen som
// tittel med et gjettet klokkeslett (17:00). Nå: kort tittel (type + navn), adressen som sted, dato fra meldingen, klokkeslett
// bare når meldingen sier det (ellers «tid ikke oppgitt»), og telefon, avbestilling og hele meldingen i notatet.
// Fasiten shared/testvektorer/innlimte-meldinger.json kjøres også av appene (iOS og Android) uten nett.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-melding-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-melding';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
delete process.env.OLLAMA_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const realFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } }); };
test.after(() => { globalThis.fetch = realFetch; });

const { default: app } = await import('../server/index.js');
const E = await import('../server/glimt/engine.js');
const P = await import('../server/glimt/plan.js');
const quick = await import('../server/kalender/quick.js');
const M = await import('../public/js/innlimt-melding.js');

const FASIT = JSON.parse(readFileSync(new URL('../shared/testvektorer/innlimte-meldinger.json', import.meta.url), 'utf8'));
const V = Object.fromEntries(FASIT.vektorer.map((v) => [v.id, v]));
const TODAY = '2026-12-14';
E._setClock45({ today: TODAY, nowMin: 10 * 60 });
test.after(() => E._setClock45(null));

async function login(username, password) {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200, await r.clone().text());
  return r.headers.get('set-cookie').split(';')[0];
}
const cookie = await login('sebastian', 'testpassord1');
const A = async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let json = null; try { json = JSON.parse(await r.text()); } catch { /* */ }
  return { status: r.status, body: json };
};
const preview = async (text) => { const r = await A('/api/glimt/agent/preview', 'POST', { text, module: 'calendar', context: {} }); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

test('Fasiten: tittel, adresse, klokkeslett, telefon og notat (felles regel for server, web og appene)', () => {
  assert.ok(FASIT.vektorer.length >= 5);
  for (const v of FASIT.vektorer) {
    const f = v.forventet;
    assert.equal(M.erInnlimtMelding(v.tekst), f.melding, `${v.id}: melding`);
    if (!f.melding) continue;
    const m = M.tolkMelding(v.tekst);
    assert.equal(m.title, f.title, `${v.id}: tittel`);
    assert.ok(m.title.length <= 42, `${v.id}: tittelen er kort`);
    assert.equal(m.address, f.address, `${v.id}: adresse`);
    assert.equal(m.start, f.start, `${v.id}: klokkeslett`);
    assert.equal(m.phone, f.phone, `${v.id}: telefon`);
    for (const s of f.noteHas ?? []) assert.ok(m.note.includes(s), `${v.id}: notatet har «${s}»`);
    assert.ok(m.note.includes(v.tekst), `${v.id}: hele meldingen står i notatet`);
  }
});

test('SMS-en fra frisøren: kort tittel, adressen som sted, onsdag uten gjettet tid, og notatet', async () => {
  const b = await preview(V.m01.tekst);
  assert.equal(b.title, 'Frisørtime – Påhåret Studio Hoff');
  assert.equal(b.location, 'Hoffsveien 4, Skøyen');
  assert.equal(b.date, '2026-12-16');
  assert.equal(b.start, null, 'ingen gjettet tid');
  assert.equal(b.allDay, true);
  assert.equal(b.message, true);
  assert.equal(b.timeKnown, false);
  assert.match(b.preview.line2, /tid ikke oppgitt/);
  assert.match(b.note, /Tlf: 22 49 01 73/);
  assert.match(b.note, /avbestill 24 timer før/);
  assert.ok(b.note.includes(V.m01.tekst));
  // Ikke et abonnement som skal sies opp («avbestill»), og ikke hele meldingen som tittel.
  assert.ok(!(b.actions ?? []).some((a) => a.tool === 'subscriptions.trial'));
  assert.equal(P.localPlan45(V.m01.tekst, { module: 'calendar', today: TODAY }).calls[0].tool, 'calendar.create');
  assert.equal(P.localPlan45(V.m01.tekst, { module: 'home', today: TODAY }).calls[0].tool, 'calendar.create');
});

test('Tannlege, verksted og lege: dato og klokkeslett fra meldingen', async () => {
  for (const id of ['m02', 'm03', 'm04']) {
    const v = V[id], b = await preview(v.tekst);
    assert.equal(b.title, v.forventet.title, id);
    assert.equal(b.date, v.forventet.dato, id);
    assert.equal(b.start, v.forventet.start, id);
    assert.equal(b.timeKnown, true, id);
    if (v.forventet.address) assert.equal(b.location, v.forventet.address, id);
    assert.ok(b.note.includes(v.tekst), id);
  }
});

test('En vanlig kort tekst endres ikke: «frisør 14.30 fredag»', async () => {
  const b = await preview('frisør 14.30 fredag');
  assert.equal(b.title, 'Frisør');
  assert.equal(b.date, '2026-12-18');
  assert.equal(b.start, '14:30');
  assert.equal(b.message, false);
  assert.equal(b.timeKnown, true);
  assert.equal(b.note, null);
});

test('Modellen gjetter tid og bruker hele meldingen som tittel: Glimt retter det', async () => {
  P._setGlimtModel45(async () => ({ data: { intent: 'calendar_create', calls: [{ tool: 'calendar.create', args: { title: 'NB NY ADRESSE ER HOFFSVEIEN 4 skøyen. Vi minner om avtale', date: 'onsdag', time: '17:00', location: 'Påhåret Studio Hoff' } }], needs_clarification: false }, model: 'test' }));
  P._setToolMode45('json');
  try {
    const b = await preview(V.m01.tekst);
    assert.equal(b.title, 'Frisørtime – Påhåret Studio Hoff');
    assert.equal(b.start, null);
    assert.equal(b.location, 'Hoffsveien 4, Skøyen');
    // En god, kort tittel fra modellen brukes.
    P._setGlimtModel45(async () => ({ data: { intent: 'calendar_create', calls: [{ tool: 'calendar.create', args: { title: 'Hårklipp – Påhåret', date: 'onsdag', location: 'Hoffsveien 4, Skøyen' } }], needs_clarification: false }, model: 'test' }));
    assert.equal((await preview(V.m01.tekst)).title, 'Hårklipp – Påhåret');
  } finally { P._setGlimtModel45(null); P._setToolMode45(null); }
});

test('Lagring via Glimt: hele dagen, sted og notat i hendelsen', async () => {
  const r = await A('/api/glimt/agent', 'POST', { text: V.m01.tekst, module: 'calendar', requestId: 'melding-test-0001', context: {} });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const act = r.body.actions.find((a) => a.tool === 'calendar.create');
  assert.equal(act?.status, 'done', JSON.stringify(r.body).slice(0, 400));
  const g = await A(`/api/kalender/events/${encodeURIComponent(act.result.eventId)}`);
  assert.equal(g.status, 200, JSON.stringify(g.body));
  const ev = g.body.event ?? g.body;
  assert.equal(ev.title, 'Frisørtime – Påhåret Studio Hoff');
  assert.equal(ev.allDay, true);
  assert.match(ev.note ?? '', /Tlf: 22 49 01 73/);
});

test('Rask time (web og Android): /quick/parse og jobben bruker den samme regelen', async () => {
  const p = await A('/api/kalender/quick/parse', 'POST', { text: V.m01.tekst, today: TODAY });
  assert.equal(p.status, 200);
  assert.equal(p.body.title, 'Frisørtime – Påhåret Studio Hoff');
  assert.equal(p.body.place, 'Hoffsveien 4, Skøyen');
  assert.equal(p.body.date, '2026-12-16');
  assert.equal(p.body.start, null, 'telefonnummeret er ikke kl. 22');
  assert.equal(p.body.timeKnown, false);
  assert.equal(p.body.message, true);
  assert.match(p.body.note, /Avbestilling:/);
  const short = await A('/api/kalender/quick/parse', 'POST', { text: 'frisør 14.30 fredag', today: TODAY });
  assert.equal(short.body.start, '14:30');
  assert.equal(short.body.message, undefined);
  const j = await A('/api/kalender/quick', 'POST', { text: V.m02.tekst });
  assert.equal(j.status, 202);
  await quick._drain();
  const job = (await A('/api/kalender/quick/jobs')).body.find((x) => x.id === j.body.jobId);
  assert.equal(job.state, 'done', JSON.stringify(job));
  assert.equal(job.result.title, 'Tannlegetime – Tannhelse Majorstuen');
  assert.equal(job.result.start, '09:30');
  assert.equal(job.result.place, 'Bogstadveien 12, Oslo');
});
