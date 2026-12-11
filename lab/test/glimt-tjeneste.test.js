// Glimt-tjenesten (server/glimt/tjeneste/) mot den falske Ollama-en: Skjold Glimt bruker Glimt i Skjoldlab for brukere som har
// koblet seg og sagt ja. Testene dekker tilgangen (feil nøkkel, nøkkel uten rettighet, bruker uten samtykke, annen bruker),
// minnet begge veier, samtalene, strømmingen, og at økonomi og helse aldri lekker ut.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-glimt-tjeneste-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-glimt-tj';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.OLLAMA_URL = 'http://ollama.sim:11434';
delete process.env.MOCK_DATA;
for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OLLAMA_MODEL', 'OLLAMA_TEXT_MODEL', 'OPENWEBUI_URL', 'AI_GPU_VRAM_GB']) delete process.env[k];
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { createOllamaSim, SIM_MODELS } = await import('./ollama-sim.js');
const sim = createOllamaSim({ base: 'http://ollama.sim:11434', scale: 0.01, models: SIM_MODELS });
const realFetch = globalThis.fetch;
globalThis.fetch = (u, i) => (String(u).startsWith('http://ollama.sim') ? sim.fetch(u, i) : realFetch(u, i));
test.after(() => { globalThis.fetch = realFetch; });

const { default: app } = await import('../server/index.js');
const gate = await import('../server/ai/gate.js');
const nokler = await import('../server/ai/tjenestenokler.js');
const tjeneste = await import('../server/glimt/tjeneste/api.js');
const { erSensitiv } = await import('../server/glimt/tjeneste/filter.js');
const { createUser } = await import('../server/auth/session.js');
const { lagreSkjoldKonto, fjernSkjoldKonto } = await import('../server/cloud/konto.js');
const { q } = await import('../server/db.js');

const login = async (username, password) => {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
};
const adminCookie = await login('sebastian', 'testpassord1');
const kari = createUser({ username: 'kari', password: 'karipassord1', name: 'Kari' });
const kariCookie = await login('kari', 'karipassord1');
const som = (cookie) => async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const admin = som(adminCookie), kariS = som(kariCookie);

let NOKKEL = '', LENKE = '';
const G = (path, { method = 'GET', body, key = NOKKEL, lenke = LENKE } = {}) => app.request(new Request(`http://skjoldlab.test/api/ai/glimt-tjeneste${path}`, {
  method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(lenke ? { 'x-skjold-glimt-lenke': lenke } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
  body: body !== undefined ? JSON.stringify(body) : undefined }));
const GJ = async (path, o) => { const r = await G(path, o); return { status: r.status, body: await r.json().catch(() => null) }; };
const linjer = async (r) => (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));

beforeEach(() => {
  sim.reset(); gate._resetGate(); nokler._nullstillBruk(); tjeneste._nullstillTjeneste();
  Object.assign(gate._gateTest, { backoffMs: [20, 80], psTtlMs: 0, unloadGraceMs: 0, maxRetries: 2 });
  sim.tokenMs = 2;
  sim.answer = null;
});

test('filteret: økonomi, helse og hemmeligheter er sensitive, vanlige ting er ikke det', () => {
  for (const t of ['Lønna mi er 50 000 kr', 'Har boliglånet i banken', 'Kontonummer 1234 56 78901', 'Bruker medisin mot astma', 'Passordet er hemmelig', 'Fastlegen heter Hansen']) assert.ok(erSensitiv(t), t);
  for (const t of ['Kari liker kanelboller', 'Hunden heter Bamse', 'Det er bra nok', 'Vi bor på Grünerløkka']) assert.ok(!erSensitiv(t), t);
});

test('tilgang: uten nøkkel og med feil nøkkel 401, nøkkel uten «Glimt for brukere» 403, økt gir ikke tilgang', async () => {
  const ny = await admin('/api/ai/tjenester', 'POST', { navn: 'Skjold Glimt' });
  assert.equal(ny.status, 201);
  assert.equal(ny.body.glimt, false, 'rettigheten er av som standard');
  NOKKEL = ny.body.nokkel;
  assert.equal((await G('/meg', { key: '' })).status, 401);
  assert.equal((await G('/meg', { key: 'skl_feil' })).status, 401);
  const uten = await GJ('/koble', { method: 'POST', body: { kode: 'ABCD-EFGH' } });
  assert.equal(uten.status, 403);
  assert.equal(uten.body.rett, false);
  assert.match(uten.body.error, /Glimt for brukere/);
  assert.equal((await app.request('/api/ai/glimt-tjeneste/meg', { headers: { cookie: kariCookie } })).status, 401);
  // Bare admin kan gi rettigheten.
  assert.equal((await kariS(`/api/ai/tjenester/${ny.body.id}`, 'PATCH', { glimt: true })).status, 403);
  const p = await admin(`/api/ai/tjenester/${ny.body.id}`, 'PATCH', { glimt: true });
  assert.equal(p.body.glimt, true);
  // Uten lenke: 401.
  assert.equal((await G('/meg', { lenke: '' })).status, 401);
  assert.equal((await G('/meg', { lenke: 'sgl_finnesikke' })).status, 401);
});

test('kobling med kode: krever samtykke, koden virker én gang, og lenken gir bare den brukeren', async () => {
  const st = await kariS('/api/me/skjold-glimt');
  assert.equal(st.body.samtykke, false, 'av som standard');
  assert.equal((await kariS('/api/me/skjold-glimt/kode', 'POST')).status, 409, 'ingen kode uten samtykke');
  assert.equal((await kariS('/api/me/skjold-glimt', 'PUT', { samtykke: true })).body.samtykke, true);
  const kode = (await kariS('/api/me/skjold-glimt/kode', 'POST')).body;
  assert.match(kode.kode, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await GJ('/koble', { method: 'POST', body: { kode: 'AAAA-BBBB' } })).status, 403);
  const k = await GJ('/koble', { method: 'POST', body: { kode: kode.kode.toLowerCase(), glimtBruker: 'kari@glimt' } });
  assert.equal(k.status, 201);
  assert.match(k.body.lenke, /^sgl_/);
  assert.equal(k.body.bruker.navn, 'Kari');
  assert.equal((await GJ('/koble', { method: 'POST', body: { kode: kode.kode } })).status, 403, 'engangskode');
  LENKE = k.body.lenke;
  const meg = await GJ('/meg');
  assert.equal(meg.status, 200);
  assert.equal(meg.body.bruker.navn, 'Kari');
  assert.equal(meg.body.glimt.navn, 'Glimt');
  // Lenken lagres bare som hash.
  assert.ok(!JSON.stringify(q('SELECT * FROM glimt_tjeneste_lenker').all()).includes(LENKE));
  // Brukeren ser koblingen i Konto og sikkerhet.
  const l = (await kariS('/api/me/skjold-glimt')).body.lenker;
  assert.equal(l.length, 1);
  assert.equal(l[0].via, 'kode');
  assert.equal(l[0].glimtNavn, 'kari@glimt');
});

test('kobling med Skjold-konto (sub): bare en koblet konto, og lenken dør når kontoen kobles fra', async () => {
  const ingen = await GJ('/koble', { method: 'POST', body: { sub: 'sub_ukjent_123456' } });
  assert.equal(ingen.status, 404);
  assert.deepEqual(lagreSkjoldKonto(kari.id, { sub: 'sub_kari_123456', email: 'kari@eksempel.no', name: 'Kari' }), { ok: true });
  assert.equal(lagreSkjoldKonto('owner', { sub: 'sub_kari_123456' }).status, 409, 'én Skjold-konto per Skjoldlab-bruker');
  const k = await GJ('/koble', { method: 'POST', body: { sub: 'sub_kari_123456' } });
  assert.equal(k.status, 201);
  assert.equal(k.body.via, 'skjold');
  assert.equal((await GJ('/meg', { lenke: k.body.lenke })).status, 200);
  fjernSkjoldKonto(kari.id);
  assert.equal((await GJ('/meg', { lenke: k.body.lenke })).status, 401);
  lagreSkjoldKonto(kari.id, { sub: 'sub_kari_123456' });
  assert.equal((await GJ('/meg', { lenke: k.body.lenke })).status, 200);
});

test('samtykke av: alle kall avvises straks, og en annen nøkkel kan ikke bruke lenken', async () => {
  await kariS('/api/me/skjold-glimt', 'PUT', { samtykke: false });
  const r = await GJ('/minne');
  assert.equal(r.status, 403);
  assert.equal(r.body.samtykke, false);
  await kariS('/api/me/skjold-glimt', 'PUT', { samtykke: true });
  assert.equal((await GJ('/minne')).status, 200);
  const annen = await admin('/api/ai/tjenester', 'POST', { navn: 'Annen tjeneste', glimt: true });
  assert.equal((await GJ('/minne', { key: annen.body.nokkel })).status, 401, 'lenken er bundet til nøkkelen den ble laget med');
  await admin(`/api/ai/tjenester/${annen.body.id}`, 'DELETE');
  // Admin har ikke sagt ja: en kode fra admin kan ikke lages, og admins data er aldri synlige gjennom Karis lenke.
  assert.equal((await admin('/api/me/skjold-glimt/kode', 'POST')).status, 409);
});

test('minnet begge veier: Skjoldlab → Skjold Glimt (uten økonomi og helse) og Skjold Glimt → Skjoldlab', async () => {
  for (const text of ['Kari liker kanelboller', 'Lønna mi er 50 000 kr i måneden', 'Går til psykolog hver tirsdag']) assert.equal((await kariS('/api/ai/memory', 'POST', { text })).status, 201);
  await admin('/api/ai/memory', 'POST', { text: 'Sebastian sin hemmelige hobby er frimerker' });
  const m = await GJ('/minne');
  const tekster = m.body.punkter.map((p) => p.tekst);
  assert.ok(tekster.includes('Kari liker kanelboller'));
  assert.ok(!tekster.some((t) => /Lønna|psykolog/.test(t)), 'økonomi og helse sendes aldri');
  assert.ok(!tekster.some((t) => /frimerker/.test(t)), 'aldri en annen brukers minne');
  assert.equal(m.body.holdtTilbake, 2);
  assert.ok(!JSON.stringify(m.body).includes('50 000'));

  const ny = await GJ('/minne', { method: 'POST', body: { tekst: 'Hunden heter Bamse' } });
  assert.equal(ny.status, 201);
  const iLab = (await kariS('/api/ai/memory')).body.items.find((x) => x.text === 'Hunden heter Bamse');
  assert.equal(iLab.src, 'Skjold Glimt');
  assert.equal(ny.body.punkt.id, `m${iLab.id}`);
  const endret = await GJ(`/minne/${ny.body.punkt.id}`, { method: 'PATCH', body: { tekst: 'Hunden heter Bamse og er en beagle' } });
  assert.equal(endret.status, 200);
  assert.ok((await kariS('/api/ai/memory')).body.items.some((x) => x.text === 'Hunden heter Bamse og er en beagle'));

  // Sensitivt fra Skjold Glimt lagres i Skjoldlab, men vises ikke tilbake.
  const s = await GJ('/minne', { method: 'POST', body: { tekst: 'Kontonummeret mitt er 1234 56 78901' } });
  assert.equal(s.body.holdtTilbake, true);
  const skjultId = (await kariS('/api/ai/memory')).body.items.find((x) => /Kontonummeret/.test(x.text)).id;
  assert.equal((await G(`/minne/m${skjultId}`, { method: 'DELETE' })).status, 404, 'kan ikke røre det som er holdt tilbake');
  const sebId = (await admin('/api/ai/memory')).body.items[0].id;
  assert.equal((await G(`/minne/m${sebId}`, { method: 'DELETE' })).status, 404, 'kan ikke røre en annen brukers minne');
  assert.equal((await G(`/minne/${ny.body.punkt.id}`, { method: 'DELETE' })).status, 200);
  assert.ok(!(await kariS('/api/ai/memory')).body.items.some((x) => /Bamse/.test(x.text)));
});

const lagChat = (u, { title, messages, settings = {}, kind = null }) => {
  const id = randomUUID(), now = Date.now();
  q('INSERT INTO hl_chats(id,user_id,title,model,settings,messages,created,updated,kind) VALUES(?,?,?,?,?,?,?,?,?)').run(id, u, title, 'qwen3:8b', JSON.stringify(settings), JSON.stringify(messages), now, now, kind);
  return id;
};

test('samtalene: Skjoldlabs vanlige samtaler vises, Økonomi, kvitteringer og sensitive samtaler gjør ikke det, og nye havner i «Skjold Glimt»', async () => {
  const vanlig = lagChat(kari.id, { title: 'Turplan', messages: [{ role: 'user', content: 'Hvor skal vi gå på tur?', ts: Date.now() }, { role: 'assistant', content: 'Prøv Vettakollen.', ts: Date.now() }] });
  const okonomi = lagChat(kari.id, { title: 'Hjelp', settings: { persona: 'okonomi' }, messages: [{ role: 'user', content: 'Hei' }] });
  const verktoy = lagChat(kari.id, { title: 'Spørsmål', messages: [{ role: 'user', content: 'Hva brukte jeg?' }, { role: 'assistant', content: 'Du brukte en del.', meta: { used: ['Økonomi'] } }] });
  const sensitiv = lagChat(kari.id, { title: 'Prat', messages: [{ role: 'user', content: 'Saldoen min er lav' }] });
  const skann = lagChat(kari.id, { title: 'Kvittering', kind: 'receipt', messages: [] });
  const sebs = lagChat('owner', { title: 'Sebastians plan', messages: [{ role: 'user', content: 'Hei' }] });
  const liste = (await GJ('/samtaler')).body.samtaler.map((s) => s.id);
  assert.ok(liste.includes(vanlig));
  for (const id of [okonomi, verktoy, sensitiv, skann, sebs]) {
    assert.ok(!liste.includes(id));
    assert.equal((await G(`/samtaler/${id}`)).status, 404);
    assert.equal((await G(`/samtaler/${id}`, { method: 'DELETE' })).status, 404);
  }
  const en = (await GJ(`/samtaler/${vanlig}`)).body;
  assert.equal(en.samtale.kilde, 'Skjoldlab');
  assert.deepEqual(en.meldinger.map((m) => [m.rolle, m.innhold]), [['bruker', 'Hvor skal vi gå på tur?'], ['assistent', 'Prøv Vettakollen.']]);

  const ny = await GJ('/samtaler', { method: 'POST', body: {} });
  assert.equal(ny.status, 201);
  assert.equal(ny.body.mappe, 'Skjold Glimt');
  const chat = (await kariS('/api/chat/chats')).body;
  const mappe = chat.folders.find((f) => f.name === 'Skjold Glimt');
  assert.ok(mappe?.chats.some((c) => c.id === ny.body.id), 'samtalen vises i Chat i Skjoldlab, i mappen «Skjold Glimt»');
  assert.equal((await GJ(`/samtaler/${ny.body.id}`, { method: 'PATCH', body: { tittel: 'Fra Glimt' } })).body.tittel, 'Fra Glimt');
});

test('svar: strømmer med Skjold Glimts hendelser, lagres i Skjoldlab, «husk at» blir minne, og økonomi er aldri i prompten', async () => {
  await kariS('/api/ai/memory', 'POST', { text: 'Lønna mi er 50 000 kr i måneden' });
  await kariS('/api/ai/memory', 'POST', { text: 'Kari liker kanelboller' });
  const ny = (await GJ('/samtaler', { method: 'POST', body: {} })).body;
  const r = await G(`/samtaler/${ny.id}/svar`, { method: 'POST', body: { innhold: 'Husk at jeg liker grønn te' } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /ndjson/);
  const h = await linjer(r);
  assert.equal(h[0].t, 'bruker');
  assert.equal(h[0].melding.innhold, 'Husk at jeg liker grønn te');
  assert.equal(h[1].t, 'start');
  const tekst = h.filter((x) => x.t === 'tekst').map((x) => x.d).join('');
  assert.match(tekst, /Svar fra/);
  const ferdig = h.find((x) => x.t === 'ferdig');
  assert.equal(ferdig.melding.innhold, tekst);
  assert.equal(h.at(-1).t, 'tittel');
  assert.equal(h.at(-1).tittel, 'Husk at jeg liker grønn te');

  const kall = sim.log.find((x) => x.path === '/api/chat');
  const system = kall.body.messages[0];
  assert.equal(system.role, 'system');
  assert.match(system.content, /kanelboller/);
  assert.match(system.content, /grønn te/, '«husk at» er lagt i minnet før svaret');
  assert.ok(!/Lønna|50 000/.test(JSON.stringify(kall.body)), 'økonomi sendes aldri til modellen for Skjold Glimt');
  assert.ok(!kall.body.tools, 'ingen verktøy');

  const lagret = (await kariS(`/api/chat/chats/${ny.id}`)).body;
  assert.deepEqual(lagret.messages.map((m) => m.role), ['user', 'assistant']);
  assert.equal(lagret.messages[1].content, tekst);
  assert.ok((await kariS('/api/ai/memory')).body.items.some((x) => x.text === 'jeg liker grønn te' && x.src === 'Skjold Glimt'));
  const igjen = (await GJ(`/samtaler/${ny.id}`)).body.meldinger;
  assert.equal(igjen.length, 2);

  // På nytt: bytter ut det siste svaret.
  const p = await linjer(await G(`/samtaler/${ny.id}/svar`, { method: 'POST', body: { handling: 'pa-nytt' } }));
  assert.ok(p.some((x) => x.t === 'ferdig'));
  assert.equal((await GJ(`/samtaler/${ny.id}`)).body.meldinger.length, 2);
  assert.equal((await G('/samtaler/finnesikke/svar', { method: 'POST', body: { innhold: 'hei' } })).status, 404);
});

test('svar i en samtale som startet i Skjoldlab: samme samtale, ingen kopi', async () => {
  const id = lagChat(kari.id, { title: 'Middag', messages: [{ role: 'user', content: 'Hva skal vi ha til middag?' }, { role: 'assistant', content: 'Taco!' }] });
  const h = await linjer(await G(`/samtaler/${id}/svar`, { method: 'POST', body: { innhold: 'Og til dessert?' } }));
  assert.ok(h.some((x) => x.t === 'ferdig'));
  assert.ok(!h.some((x) => x.t === 'tittel'), 'tittelen beholdes');
  const kall = sim.log.find((x) => x.path === '/api/chat');
  assert.deepEqual(kall.body.messages.slice(1).map((m) => m.content.replace(/\s*\/no_think$/, '')), ['Hva skal vi ha til middag?', 'Taco!', 'Og til dessert?']);
  const lagret = (await kariS(`/api/chat/chats/${id}`)).body;
  assert.equal(lagret.messages.length, 4);
  assert.equal(lagret.title, 'Middag');
});

test('fjerne koblingen: brukeren fjerner den i Skjoldlab, og Skjold Glimt kan fjerne sin egen', async () => {
  const l = (await kariS('/api/me/skjold-glimt')).body.lenker;
  assert.ok(l.length >= 1);
  const egen = l.find((x) => x.via === 'kode');
  assert.equal((await kariS(`/api/me/skjold-glimt/lenker/${egen.id}`, 'DELETE')).status, 200);
  assert.equal((await G('/meg')).status, 401);
  // Skjold Glimt fjerner en lenke den selv har.
  const k = (await GJ('/koble', { method: 'POST', body: { sub: 'sub_kari_123456' } })).body.lenke;
  assert.equal((await G('/koble', { method: 'DELETE', lenke: k })).status, 200);
  assert.equal((await G('/meg', { lenke: k })).status, 401);
});
