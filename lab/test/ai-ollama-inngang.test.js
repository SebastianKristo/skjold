// Ollama-inngangen (server/ai/ollama-inngang.js) mot den falske Ollama-en (test/ollama-sim.js): andre Skjold-tjenester (Skjold Glimt)
// snakker Ollama med Skjoldlab, og kallene går i AI-køen med prioriteten «ekstern» – under Skjoldlabs egne kall.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-inngang-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-inngang';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.OLLAMA_URL = 'http://ollama.sim:11434';
delete process.env.MOCK_DATA;
for (const k of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'OLLAMA_MODEL', 'OLLAMA_TEXT_MODEL', 'OPENWEBUI_URL', 'AI_GPU_VRAM_GB']) delete process.env[k];
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { createOllamaSim, SIM_MODELS } = await import('./ollama-sim.js');
const sim = createOllamaSim({ base: 'http://ollama.sim:11434', scale: 0.01, models: { ...SIM_MODELS, 'gpt-oss:120b-cloud': { size: 1e6, vram: 1e6, loadS: 0, family: 'gptoss', caps: ['completion'] } } });
const realFetch = globalThis.fetch;
globalThis.fetch = (u, i) => (String(u).startsWith('http://ollama.sim') ? sim.fetch(u, i) : realFetch(u, i));
test.after(() => { globalThis.fetch = realFetch; });

const { default: app } = await import('../server/index.js');
const gate = await import('../server/ai/gate.js');
const inngang = await import('../server/ai/ollama-inngang.js');
const nokler = await import('../server/ai/tjenestenokler.js');

const r0 = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
assert.equal(r0.status, 200);
const cookie = r0.headers.get('set-cookie').split(';')[0];
const admin = async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const BASE = 'http://ollama.sim:11434';
let NOKKEL = '';
const O = (path, { method = 'GET', body, key = NOKKEL, signal } = {}) => app.request(new Request(`http://skjoldlab.test/api/ai/ollama${path}`, {
  method, signal, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined }));
/** NDJSON-svaret som liste med objekter. */
const linjer = async (r) => (await r.text()).split('\n').filter(Boolean).map((l) => JSON.parse(l));
const skjoldlabJobb = (model, priority) => gate.gateChat({ model, body: { messages: [{ role: 'user', content: 'Svar bare: ok' }], options: { num_predict: 8 } }, base: BASE, loadMs: 2000, warmMs: 1000, idleMs: 1000, priority, label: `test ${priority}` });

beforeEach(() => {
  sim.reset(); gate._resetGate(); inngang._nullstillInngang(); nokler._nullstillBruk();
  Object.assign(gate._gateTest, { backoffMs: [20, 80], psTtlMs: 0, unloadGraceMs: 0, maxRetries: 2 });
  inngang.KO_PING_MS.ms = 5000;
  sim.tokenMs = 4;
});

test('tjenestenøkkel: admin lager den, den vises én gang, bare hashen lagres; uten eller med feil nøkkel gir 401', async () => {
  const ny = await admin('/api/ai/tjenester', 'POST', { navn: 'Skjold Glimt' });
  assert.equal(ny.status, 201);
  assert.match(ny.body.nokkel, /^skl_[\w-]{40,}$/);
  NOKKEL = ny.body.nokkel;
  const liste = await admin('/api/ai/tjenester');
  assert.equal(liste.body.nokler.length, 1);
  assert.equal(liste.body.nokler[0].navn, 'Skjold Glimt');
  assert.equal(liste.body.nokler[0].tail, NOKKEL.slice(-4));
  assert.ok(!JSON.stringify(liste.body).includes(NOKKEL), 'nøkkelen sendes aldri igjen');
  assert.ok(!('hash' in liste.body.nokler[0]));

  const uten = await O('/api/tags', { key: '' });
  assert.equal(uten.status, 401);
  assert.match((await uten.json()).error, /Tjenestenøkkel mangler/);
  assert.equal((await O('/api/tags', { key: 'skl_feil' })).status, 401);
  // En vanlig innlogging (cookie) gir ikke tilgang til inngangen.
  assert.equal((await app.request('/api/ai/ollama/api/tags', { headers: { cookie } })).status, 401);
  assert.equal((await O('/api/tags')).status, 200);
  assert.equal((await O('/')).status, 200);
});

test('/api/tags og /api/version: bare lokale modeller (ingen sky), modellisten per nøkkel, og inngangen sier fra om seg selv', async () => {
  const t = await (await O('/api/tags')).json();
  const navn = t.models.map((m) => m.name).sort();
  assert.deepEqual(navn, ['llama3.2:3b', 'qwen2.5vl:7b', 'qwen3:8b']);
  const v = await (await O('/api/version')).json();
  assert.equal(v.version, '0.34.0');
  assert.equal(v.skjoldlab.inngang, true);
  const show = await O('/api/show', { method: 'POST', body: { model: 'qwen3:8b' } });
  assert.deepEqual((await show.json()).capabilities, ['completion', 'tools', 'thinking']);
  assert.equal((await O('/api/show', { method: 'POST', body: { model: 'gpt-oss:120b-cloud' } })).status, 403);

  const id = (await admin('/api/ai/tjenester')).body.nokler[0].id;
  assert.equal((await admin(`/api/ai/tjenester/${id}`, 'PATCH', { modeller: ['llama3.2:3b'] })).status, 200);
  inngang._nullstillInngang();
  assert.deepEqual((await (await O('/api/tags')).json()).models.map((m) => m.name), ['llama3.2:3b']);
  const nei = await O('/api/chat', { method: 'POST', body: { model: 'qwen3:8b', messages: [{ role: 'user', content: 'hei' }] } });
  assert.equal(nei.status, 403);
  assert.equal(sim.log.length, 0, 'ingenting nådde Ollama');
  await admin(`/api/ai/tjenester/${id}`, 'PATCH', { modeller: [] });
  assert.equal((await O('/api/nesten')).status, 404);
});

test('strømming: NDJSON som Ollama, verktøy fjernes, tenking bare når klienten ikke sa think:false', async () => {
  const r = await O('/api/chat', { method: 'POST', body: { model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Svar bare: ok' }], tools: [{ type: 'function', function: { name: 'x' } }], keep_alive: -1 } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /application\/x-ndjson/);
  assert.equal(r.headers.get('x-skjoldlab-inngang'), '1');
  const L = await linjer(r);
  assert.equal(L.map((x) => x.message?.content ?? '').join(''), 'ok');
  assert.equal(L.at(-1).done, true);
  assert.equal(L.at(-1).done_reason, 'stop');
  assert.ok(L.at(-1).eval_count > 0);
  const sendt = sim.log.find((x) => x.path === '/api/chat').body;
  assert.equal(sendt.tools, undefined, 'ingen verktøy');
  assert.notEqual(sendt.keep_alive, -1, 'køen styrer keep_alive');

  const med = await linjer(await O('/api/chat', { method: 'POST', body: { model: 'qwen3:8b', think: true, messages: [{ role: 'user', content: 'Tenk' }] } }));
  assert.ok(med.some((x) => x.message?.thinking), 'tenkingen sendes videre');
  const uten = await linjer(await O('/api/chat', { method: 'POST', body: { model: 'qwen3:8b', think: false, messages: [{ role: 'user', content: 'Ikke tenk' }] } }));
  assert.ok(!uten.some((x) => x.message?.thinking));

  const helt = await O('/api/chat', { method: 'POST', body: { model: 'llama3.2:3b', stream: false, messages: [{ role: 'user', content: 'Svar bare: ok' }] } });
  const j = await helt.json();
  assert.equal(j.message.content, 'ok');
  assert.equal(j.done, true);
});

test('prioritet: Skjoldlabs interaktive kall og bakgrunnsjobber går foran ekstern; køstatus mens kallet venter', async () => {
  inngang.KO_PING_MS.ms = 20;
  sim.tokenMs = 15;
  const forst = skjoldlabJobb('qwen3:8b', 'background'); // kjører nå
  await new Promise((r) => setTimeout(r, 10));
  const ekstern = O('/api/chat', { method: 'POST', body: { model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Svar bare: ok' }] } });
  await new Promise((r) => setTimeout(r, 10));
  const bakgrunn = skjoldlabJobb('qwen3:8b', 'background');
  const inter = skjoldlabJobb('qwen2.5vl:7b', 'interactive');
  const [L] = await Promise.all([ekstern.then(linjer), forst, bakgrunn, inter]);
  const rekke = sim.log.filter((x) => !x.unload && x.path === '/api/chat').map((x) => x.model);
  assert.deepEqual(rekke, ['qwen3:8b', 'qwen2.5vl:7b', 'qwen3:8b', 'llama3.2:3b'], 'ekstern sist, selv om den kom før');
  assert.equal(L[0].skjoldlab?.ko, 'venter');
  assert.ok(L[0].skjoldlab.plass >= 1);
  assert.ok(L.filter((x) => x.skjoldlab?.ko === 'venter').length >= 2, 'status gjentas mens den venter');
  assert.ok(L.some((x) => x.skjoldlab?.ko === 'i_gang'));
  assert.equal(L.map((x) => x.message?.content ?? '').join(''), 'ok');
  assert.equal(sim.maxActiveModels, 1, 'aldri to modeller samtidig');
});

test('kald modell: «i_gang» med kald:true også uten kø, varm modell uten kø gir ingen statuslinje', async () => {
  const kald = await linjer(await O('/api/chat', { method: 'POST', body: { model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Svar bare: ok' }] } }));
  assert.deepEqual(kald[0].skjoldlab, { ko: 'i_gang', kald: true });
  assert.ok(!kald.some((x) => x.skjoldlab?.ko === 'venter'));
  const varm = await linjer(await O('/api/chat', { method: 'POST', body: { model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Svar bare: ok' }] } }));
  assert.ok(!varm.some((x) => x.skjoldlab), 'varm modell: bare vanlige Ollama-linjer');
});

test('avbrudd: klienten lukker mens kallet venter i køen → det når aldri Ollama; midt i svaret → Ollama-kallet avbrytes', async () => {
  sim.tokenMs = 20;
  const forst = skjoldlabJobb('qwen3:8b', 'background');
  await new Promise((r) => setTimeout(r, 10));
  const ac = new AbortController();
  const r = await O('/api/chat', { method: 'POST', signal: ac.signal, body: { model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Svar bare: ok' }] } });
  assert.equal(r.status, 200); // køstatusen er sendt
  const rd = r.body.getReader();
  const { value } = await rd.read();
  assert.match(new TextDecoder().decode(value), /"ko":"venter"/);
  ac.abort();
  await rd.cancel().catch(() => {});
  await forst;
  await new Promise((res) => setTimeout(res, 30));
  assert.ok(!sim.log.some((x) => x.model === 'llama3.2:3b'), 'kallet ble tatt ut av køen');
  assert.equal(gate.gateState().waiting.length, 0);

  sim.reset(); gate._resetGate();
  sim.tokenMs = 30;
  const ac2 = new AbortController();
  const r2 = await O('/api/chat', { method: 'POST', signal: ac2.signal, body: { model: 'llama3.2:3b', messages: [{ role: 'user', content: 'Fortell en lang historie' }] } });
  const rd2 = r2.body.getReader();
  // Første tekstbit er kommet (kald modell: statuslinja «i_gang» kommer først).
  for (let t = ''; !/"content":"[^"]/.test(t);) t += new TextDecoder().decode((await rd2.read()).value);
  ac2.abort();
  await rd2.cancel().catch(() => {});
  await new Promise((res) => setTimeout(res, 80));
  const e = sim.log.find((x) => x.model === 'llama3.2:3b');
  assert.ok(e?.end, 'strømmen mot Ollama er stoppet');
  assert.equal(gate.gateState().running.length, 0);
});

test('hastighetsgrense per nøkkel: 429 med Retry-After over grensen', async () => {
  const ny = await admin('/api/ai/tjenester', 'POST', { navn: 'Treg tjeneste', perMin: 2 });
  const k = ny.body.nokkel;
  const spor = () => O('/api/chat', { key: k, method: 'POST', body: { model: 'llama3.2:3b', stream: false, messages: [{ role: 'user', content: 'Svar bare: ok' }] } });
  assert.equal((await spor()).status, 200);
  assert.equal((await spor()).status, 200);
  const tre = await spor();
  assert.equal(tre.status, 429);
  assert.ok(+tre.headers.get('retry-after') >= 1);
  assert.equal((await admin(`/api/ai/tjenester/${ny.body.id}`, 'DELETE')).status, 200);
  assert.equal((await O('/api/tags', { key: k })).status, 401, 'fjernet nøkkel virker ikke lenger');
});
