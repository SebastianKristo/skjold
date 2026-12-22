import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'lab-strata-'));
process.env.SESSION_SECRET = randomBytes(32).toString('hex');
process.env.NODE_ENV = 'test';
process.env.USER_NAME = 'Tester';
const password = randomBytes(24).toString('hex');
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword(password);
delete process.env.MOCK_DATA;
delete process.env.STRATA_URL;
delete process.env.STRATA_MODEL;
delete process.env.STRATA_API_KEY;
const { strataConfig, strataModel } = await import('../server/ai/strata.js');

test('Strata krever lokalt oppsett uten brukernavn, parametre eller omdirigering', async () => {
  assert.equal(strataConfig(), null);
  for (const url of ['https://eksempel.no', 'http://user@localhost', 'http://localhost/?x=y', 'file:///tmp']) {
    assert.throws(() => strataConfig({ STRATA_URL: url }), /Strata/);
  }
  const conf = strataConfig({ STRATA_URL: 'http://localhost:8080/v1/' });
  assert.equal(conf.url, 'http://localhost:8080');
  await assert.rejects(strataModel(conf, async () => Response.json({ data: [] })), /modell/);
  await assert.rejects(strataModel(conf, async () => Response.json({ data: [{ id: 'a' }, { id: 'b' }] })), /STRATA_MODEL/);
});

test('Kalender, søk og brief bruker Strata uten å kontakte Ollama', async () => {
  process.env.STRATA_URL = 'http://localhost:8080';
  const ai = await import('../server/ai/run.js');
  const calls = [];
  ai._setAiFetch(async (url, opts) => {
    calls.push(url);
    assert.equal(opts.redirect, 'error');
    if (url.endsWith('/v1/models')) return Response.json({ data: [{ id: 'test-125b' }] });
    assert.equal(url, 'http://localhost:8080/v1/chat/completions');
    const body = JSON.parse(opts.body);
    assert.equal(body.model, 'test-125b');
    assert.equal(body.stream, true);
    assert.equal(body.response_format.type, 'json_schema');
    return new Response('data: {"choices":[{"delta":{"content":"{}"}}]}\n\ndata: [DONE]\n\n');
  });
  for (const task of ['kalender', 'sok', 'brief']) {
    const plan = await ai.resolveTask(task, { user: 'Tester' });
    assert.deepEqual(plan.list.map(x => x.engine), ['strata']);
  }
  const result = await ai.run('glimt', { user: 'Tester', prompt: 'Test', schema: { type: 'object' } });
  assert.equal(result.engine, 'strata');
  assert.equal(result.text, '{}');
  assert.equal(calls.length, 2);
  process.env.STRATA_URL = 'http://localhost:8081';
  ai._setAiFetch(async () => new Response('', { status: 503 }));
  const failed = await ai.resolveTask('glimt', { user: 'Tester' });
  assert.deepEqual(failed.list, []);
  assert.match(failed.reason, /Strata/);
});

test('Auto og eksplisitt modell strømmer svar fra lokal Strata', async () => {
  process.env.STRATA_URL = 'http://localhost:8080';
  process.env.STRATA_MODEL = 'test-125b';
  const { default: app } = await import('../server/index.js');
  const chat = await import('../server/ai/chat/routes.js');
  const calls = [];
  chat._setChatFetch(async (url, opts) => {
    if (url.endsWith('/api/tags')) return Response.json({ models: [] });
    if (url.endsWith('/v1/status')) return Response.json({ loaded: true, model: 'test-125b', vision: true });
    calls.push(url);
    assert.equal(JSON.parse(opts.body).model, process.env.STRATA_MODEL);
    return new Response('data: {"choices":[{"delta":{"content":"Testmelding"}}]}\n\ndata: [DONE]\n\n');
  });
  const headers = { 'content-type': 'application/json' };
  const login = await app.request('/api/login', { method: 'POST', headers, body: JSON.stringify({ username: 'tester', password }) });
  assert.equal(login.status, 200);
  headers.cookie = login.headers.get('set-cookie').split(';')[0];
  for (const model of ['auto', 'strata:test-125b']) {
    const body = JSON.stringify({ model, messages: [{ role: 'user', content: 'Hei, hva kan du?' }] });
    const res = await app.request('/api/chat/send', { method: 'POST', headers, body });
    assert.equal(res.status, 200);
    const stream = await res.text();
    assert.match(stream, /Testmelding/);
    assert.match(stream, /"engine":"strata"/);
  }
  assert.equal((await chat.listModels()).find(m => m.provider === 'strata').vision, true);
  assert.deepEqual(calls, Array(2).fill('http://localhost:8080/v1/chat/completions'));
  for (const myData of [true,false]) {
    const body = JSON.stringify({ model:'auto', myData, messages:[{ role:'user', content:'sist jeg var på Biltema' }] });
    const res = await app.request('/api/chat/send', { method:'POST',headers,body });
    assert.match(await res.text(), myData ? /ingen sikre treff/i : /Mine data/);
    assert.equal(calls.length,2);
  }
  const router = await import('../server/ai/tool-router.js');
  let routed = 0;
  router._setRouterLlm(async () => { routed++; return { tools: ['none'] }; });
  try {
    // «Hvor ligger Norge?» har en fast nettsøkregel. Test modellruting med et åpent spørsmål.
    assert.ok(router.routeLocal('Hvor ligger Norge?').tools.includes('web'));
    for (const think of [false, true]) {
      const body = JSON.stringify({ model: 'auto', settings: { think }, messages: [{ role: 'user', content: 'Hva betyr demokrati?' }] });
      const res = await app.request('/api/chat/send', { method: 'POST', headers, body });
      assert.match(await res.text(), /Testmelding/);
      assert.equal(routed, think ? 1 : 0, 'Kun tenkemodus skal bruke en ekstra modellrunde for ruting');
    }
  } finally { router._setRouterLlm(null); }

});

test('Administrator velger Strata og får avgrensede målinger, også ved brudd', async () => {
  const { default: app } = await import('../server/index.js');
  const { _setAiApiFetch } = await import('../server/ai/control.js');
  const { backendConfig } = await import('../server/ai/gate.js');
  const headers = { 'content-type': 'application/json' };
  const login = await app.request('/api/login', { method: 'POST', headers, body: JSON.stringify({ username: 'tester', password }) });
  headers.cookie = login.headers.get('set-cookie').split(';')[0];
  const set = mode => app.request('/api/ai/backend', { method: 'PUT', headers, body: JSON.stringify({ mode }) });
  const read = async () => (await app.request('/api/ai/strata/status', { headers })).json();
  delete process.env.STRATA_URL;
  assert.equal((await set('strata')).status, 400);
  process.env.STRATA_URL = 'http://localhost:8080';
  process.env.STRATA_MODEL = 'test-125b';
  try {
    assert.equal((await (await set('ollama')).json()).effective, 'ollama');
    assert.equal((await (await set('strata')).json()).effective, 'strata');
    assert.equal(backendConfig().mode, 'strata');
    _setAiApiFetch(async (url, opts) => {
      assert.equal(url, 'http://localhost:8080/v1/status');
      assert.equal(opts.redirect, 'error');
      return Response.json({ loaded: true, model: 'test-125b', secret: 'hidden', activity: { in_flight: 1 },
        machine: { ram: { used_gib: 12.3, total_gib: 16 }, gpu: { used_mib: 5120 } }, last_timings: { predicted_per_second: 3.8 } });
    });
    assert.deepEqual(await read(), { state: 'busy', model: 'test-125b', ram: 12.3, total: 16, gpu: 5, speed: 3.8 });
    _setAiApiFetch(async () => { throw Error('hidden'); });
    assert.equal((await read()).state, 'offline');
    assert.equal((await (await set('auto')).json()).effective, 'strata');
  } finally {
    _setAiApiFetch(null);
    delete process.env.STRATA_URL;
    delete process.env.STRATA_MODEL;
    await set('auto');
  }
});

test('Bilde fra Glimt og opplasting i Økonomi bruker bare lokal Strata og lagrer til kontroll', async () => {
  process.env.STRATA_URL = 'http://localhost:8123';
  const { default: app } = await import('../server/index.js');
  const { db } = await import('../server/db.js');
  const ai = await import('../server/ai/run.js');
  const chat = await import('../server/ai/chat/routes.js');
  const date = new Date().toISOString().slice(0, 10);
  const image = Buffer.concat([Buffer.from([255,216,255,224,0,16,74,70,73,70,0]), Buffer.alloc(512,7)]);
  const expected = { merchant: 'Matbutikken', org_number: null, time: '12:34', subtotal: null, payment_method: 'Visa', date, currency: 'NOK', total: 42.5, items: [
    { description: 'Melk', quantity: 1, unit_price: 22.5, amount: 22.5 }, { description: 'Brød', quantity: 1, unit_price: 20, amount: 20 }
  ], discounts: [], vat: [], category_suggestion: 'Mat og dagligvarer' };
  const seen = [], formats = [];
  let incomplete = false;
  const local = async (url, opts) => {
    if (url.endsWith('/api/tags')) return Response.json({ models: [] });
    assert.ok(url.startsWith(process.env.STRATA_URL + '/v1/'));
    if (url.endsWith('/models')) return Response.json({ data: [{ id: 'lokal', vision: true }] });
    const body = JSON.parse(opts.body);
    const parts = body.messages.at(-1).content;
    assert.match(parts.find(p => p.type === 'image_url').image_url.url, /^data:image\/jpeg;base64,/);
    seen.push(body.model);
    if (body.response_format) formats.push(body.response_format.type);
    const content = body.response_format ? JSON.stringify(incomplete && body.response_format.type === 'json_object' ? { ...expected, vat: undefined } : expected) : 'Melk og brød';
    return new Response('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\ndata: [DONE]\n\n');
  };
  ai._setAiFetch(local);
  chat._setChatFetch(local);
  try {
    const json = { 'content-type': 'application/json' };
    const login = await app.request('/api/login', { method: 'POST', headers: json, body: JSON.stringify({ username: 'tester', password }) });
    const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
    await app.request('/finans/api/transactions', { headers });
    const r = await app.request('/api/chat/send', { method: 'POST', headers: { ...headers, ...json },
      body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'Hva ser du?', images: [image.toString('base64')] }], noTools: true, imageMode: 'model' }) });
    assert.match(await r.text(), /Melk og brød/);
    const form = new FormData();
    form.append('image', new Blob([image], { type: 'image/jpeg' }), 'test.jpg');
    const scan = await app.request('/finans/api/receipts/scan', { method: 'POST', headers, body: form });
    const data = await scan.json();
    assert.equal(data.engine, 'strata', JSON.stringify(data.errors));
    assert.equal(data.receipt.items.length, 2);
    assert.ok(data.uncertain_fields.includes('total'));
    const stmt = db.prepare('SELECT status, category_id, merchant, total, provider FROM fh_receipts WHERE id=?');
    let row;
    for (let i = 0; i < 100; i++) {
      row = stmt.get(data.receipt_id);
      if (row.status === 'needs_review') break;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    assert.equal(row.status, 'needs_review');
    assert.equal(row.provider, 'strata');
    assert.equal(row.total, 4250);
    assert.equal(row.merchant, expected.merchant);
    assert.ok(row.category_id);
    assert.deepEqual(seen, ['lokal', 'lokal']);
    const resp = await app.request('/api/chat/send', { method: 'POST', headers: { ...headers, ...json },
      body: JSON.stringify({ model: 'auto', messages: [{ role: 'user', content: 'Les kvitteringen med varelinjer og sum.', images: [image.toString('base64')] }] }) });
    const done = JSON.parse((await resp.text()).split('event: done\ndata: ')[1]);
    const send = () => app.request(done.receipt.action.url, { method: 'POST', headers });
    const file = done.receipt.fileId;
    const snapshot = db.prepare('SELECT receipt_scan FROM hl_chat_files WHERE id=?').get(file).receipt_scan;
    const setSnapshot = db.prepare('UPDATE hl_chat_files SET receipt_scan=? WHERE id=?');
    setSnapshot.run(JSON.stringify({ ...JSON.parse(snapshot), digest: 'wrong' }), file);
    assert.equal((await send()).status, 409);
    setSnapshot.run(snapshot, file);
    const [a, parallel] = await Promise.all([send(), send()]);
    assert.equal(a.status, 201);
    const id = (await a.json()).receiptId;
    assert.ok(id && id !== data.receipt_id);
    assert.equal((await parallel.json()).receiptId, id);
    for (let i = 0; i < 100 && stmt.get(id)?.status !== 'needs_review'; i++) await new Promise(resolve => setTimeout(resolve, 40));
    assert.deepEqual(stmt.get(id), row);
    assert.equal((await (await send()).json()).receiptId, id);
    assert.deepEqual(seen, ['lokal', 'lokal', 'lokal']);
    const stored = JSON.parse(db.prepare('SELECT extraction FROM fh_receipts WHERE id=?').get(id).extraction);
    assert.equal(stored.receipt48.model_receipt.payment_method, expected.payment_method);
    assert.ok(stored.receipt48.uncertain_fields.includes('total'));
    assert.deepEqual(formats, ['json_object', 'json_object']);
    incomplete = true;
    const { runChain48 } = await import('../server/finans/receipts/chain.js');
    const retry = await runChain48({ image, mime: 'image/jpeg', categories: ['Mat og dagligvarer'], user: 'tester' });
    assert.equal(retry.receipt.total, expected.total);
    assert.deepEqual(formats.slice(2), ['json_object', 'json_schema']);
  } finally {
    ai._setAiFetch(null);
    chat._setChatFetch(null);
    delete process.env.STRATA_URL;
  }
});

test('entydig Apple Vision-resultat hopper over Strata', async () => {
  const {runChain48} = await import('../server/finans/receipts/chain.js');
  const real = global.fetch, prev = process.env.STRATA_URL;
  process.env.STRATA_URL = 'http://localhost:8123';
  const lines = ['KIWI TEST',new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Oslo'}).split('-').reverse().join('.')+' 12:30','Melk 22,50','SUM 22,50','Visa 22,50'];
  let calls = 0;
  global.fetch = async url => {
    calls++;
    assert.equal(url,'http://localhost:8123/v1/receipt-ocr');
    return Response.json({boxes:lines.map((text,i)=>({text,x:0,y:i/10,h:0.04,c:1}))});
  };
  try {
    const result = await runChain48({image:Buffer.from('test'), mime:'image/jpeg', user:'owner', categories:['Mat og dagligvarer']});
    assert.equal(calls,1);
    assert.equal(result.passed,true);
    assert.equal(result.provider,'mac_vision');
    assert.equal(result.receipt.category_suggestion,'Mat og dagligvarer');
  } finally {
    global.fetch = real;
    if (prev) process.env.STRATA_URL=prev; else delete process.env.STRATA_URL;
  }
});

test('Lokal KI for enkeltappene sperrer alle reserver og bruker Strata også for transaksjoner', async () => {
  const ai = await import('../server/ai/run.js');
  const { textJson } = await import('../server/finans/ai.js');
  const { secret, setSecret } = await import('../server/finans/db.js');
  const { externalBlocked48 } = await import('../server/finans/receipts/settings.js');
  const { gateChat } = await import('../server/ai/gate.js');
  const prev = { ...process.env };
  process.env.SKJOLD_LOCAL_AI_ONLY = '1';
  process.env.STRATA_URL = 'http://localhost:8087';
  delete process.env.STRATA_MODEL;
  setSecret('geminiKey', 'test-ignored-key');
  const calls = [];
  try {
    ai._setAiFetch(async (url, opts) => {
      calls.push(url);
      assert.ok(url.startsWith('http://localhost:8087/v1/'));
      if (url.endsWith('/models')) return Response.json({ data: [{ id: 'test-local' }] });
      return new Response('data: {"choices":[{"delta":{"content":"{\\"category\\":\\"Dagligvarer\\"}"}}]}\n\ndata: [DONE]\n\n');
    });
    assert.equal(secret('geminiKey'), '');
    assert.equal(externalBlocked48().blocked, true);
    for (const task of ['kat', 'fsok', 'glimt', 'rc']) assert.deepEqual((await ai.resolveTask(task)).list.map(x => x.engine), ['strata']);
    assert.equal((await ai.resolveTask('kb')).list.length, 0);
    const result = await textJson('Kategoriser REMA 1000', { type: 'object' }, { task: 'categorize' });
    assert.equal(result.engine, 'strata');
    assert.equal(result.data.category, 'Dagligvarer');
    await assert.rejects(gateChat({ backend: 'openwebui', model: 'test', body: {} }), /lokal KI/);
    process.env.STRATA_URL = 'http://localhost:8088';
    ai._setAiFetch(async url => { assert.equal(url, 'http://localhost:8088/v1/models'); return new Response('', { status: 503 }); });
    assert.equal((await ai.resolveTask('kat')).list.length, 0);
  } finally {
    for (const k of ['SKJOLD_LOCAL_AI_ONLY', 'STRATA_URL', 'STRATA_MODEL']) { if (prev[k] === undefined) delete process.env[k]; else process.env[k] = prev[k]; }
    setSecret('geminiKey', '');
    ai._setAiFetch(null);
  }
});

test('Finansstatus i låst lokal modus viser faktisk motor og modell', async () => {
  const { health } = await import('../server/finans/ai.js');
  const { settings } = await import('../server/finans/db.js');
  const prev = { ...process.env };
  const real = globalThis.fetch;
  process.env.SKJOLD_LOCAL_AI_ONLY = '1';
  process.env.STRATA_URL = 'http://localhost:8087';
  process.env.STRATA_MODEL = 'qwen4-test';
  try {
    globalThis.fetch = async url => {
      assert.equal(url, 'http://localhost:8087/v1/status');
      return Response.json({ loaded: true, model:'qwen4-test', active:'splash' });
    };
    const h = await health();
    assert.equal(h.provider, 'strata');
    assert.equal(h.strata.ok, true);
    assert.equal(h.strata.label, 'Splash');
    assert.equal(h.strata.model, 'qwen4-test');
    assert.equal(settings().localAiOnly, true);
    assert.equal(settings().localAiModel, 'qwen4-test');
    globalThis.fetch = async () => new Response('', {status:503});
    assert.equal((await health()).strata.ok, false);
  } finally {
    globalThis.fetch = real;
    for (const k of ['SKJOLD_LOCAL_AI_ONLY','STRATA_URL','STRATA_MODEL']) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
});
