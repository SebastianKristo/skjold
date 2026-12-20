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
  assert.deepEqual(calls, Array(2).fill('http://localhost:8080/v1/chat/completions'));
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
