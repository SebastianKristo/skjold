// Lokal KI (OpenAI-kompatibel, f.eks. mlx_lm.server) og Gemini Flash, med fetch byttet ut.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAI, bestGeminiFlash, openaiBase } from '../ai.js';

const db = { query: async () => ({ rows: [{ n: 0 }] }) };
const sse = lines => new Response(lines.map(l => `data: ${l}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } });
const json = o => new Response(JSON.stringify(o), { headers: { 'Content-Type': 'application/json' } });

async function withFetch(fn, body) {
  const orig = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts = {}) => { calls.push({ url: String(url), opts }); return fn(String(url), opts); };
  try { return { result: await body(), calls }; } finally { globalThis.fetch = orig; }
}

test('openaiBase legger til /v1 bare når den mangler', () => {
  assert.equal(openaiBase('http://192.168.1.20:8080'), 'http://192.168.1.20:8080/v1');
  assert.equal(openaiBase('http://192.168.1.20:8080/v1/'), 'http://192.168.1.20:8080/v1');
  assert.equal(openaiBase(''), '');
});

test('OpenAI-kompatibel: lister modeller og strømmer svar (SSE)', async () => {
  const settings = { openai_enabled: 'true', openai_url: 'http://192.168.1.20:8080', openai_key: 'hemmelig', openai_model: '', default_model: 'openai:mlx-community/Qwen3-8B-4bit', private_local: 'true', fallback: 'none' };
  const ai = createAI({ db, settings });
  const { result, calls } = await withFetch((url) => {
    if (url.endsWith('/v1/models')) return json({ object: 'list', data: [{ id: 'mlx-community/Qwen3-8B-4bit' }, { id: 'nomic-embed-text' }] });
    if (url.endsWith('/v1/chat/completions')) return sse([
      JSON.stringify({ choices: [{ delta: { role: 'assistant' } }] }),
      JSON.stringify({ choices: [{ delta: { content: 'Hei' } }] }),
      JSON.stringify({ choices: [{ delta: { content: ' du' } }] }),
      '[DONE]']);
    throw new Error('uventet ' + url);
  }, async () => {
    const m = await ai.models();
    let out = '';
    const used = await ai.run({ prompt: 'Si hei', context: { private: true } }, t => { out += t; });
    return { m, out, used, t: await ai.test('openai') };
  });
  assert.deepEqual(result.m.models, ['openai:mlx-community/Qwen3-8B-4bit']);
  assert.equal(result.out, 'Hei du');
  assert.deepEqual(result.used, { provider: 'openai', model: 'mlx-community/Qwen3-8B-4bit' });
  assert.equal(result.t.ok, true);
  const chat = calls.find(c => c.url.endsWith('/chat/completions'));
  assert.equal(chat.opts.headers.Authorization, 'Bearer hemmelig');
  const body = JSON.parse(chat.opts.body);
  assert.equal(body.stream, true);
  assert.equal(body.model, 'mlx-community/Qwen3-8B-4bit');
  assert.equal(body.messages[0].role, 'system');
  assert.equal(body.messages[1].content, 'Si hei');
});

test('OpenAI-kompatibel: tåler vanlig JSON-svar og gir klar feil uten kontakt', async () => {
  const settings = { openai_enabled: 'true', openai_url: 'http://192.168.1.20:1234/v1', openai_model: 'lokal', default_model: '', fallback: 'none' };
  const ai = createAI({ db, settings });
  const { result } = await withFetch((url) => url.endsWith('/models') ? json({ data: [{ id: 'lokal' }] }) : json({ choices: [{ message: { content: 'Ferdig' } }] }),
    async () => { let out = ''; await ai.run({ prompt: 'x' }, t => { out += t; }); return out; });
  assert.equal(result, 'Ferdig');
  await withFetch(() => { throw new TypeError('fetch failed'); }, async () => {
    await assert.rejects(ai.test('openai'), /får ikke kontakt/);
  });
});

test('Private sider går til lokal KI selv om Gemini er valgt', async () => {
  const settings = { openai_enabled: 'true', openai_url: 'http://192.168.1.20:8080/v1', gemini_enabled: 'true', gemini_key: 'k', private_local: 'true', fallback: 'openai', default_model: '' };
  const ai = createAI({ db, settings });
  const { result, calls } = await withFetch(url => url.endsWith('/models') ? json({ data: [{ id: 'm' }] }) : sse([JSON.stringify({ choices: [{ delta: { content: 'ok' } }] })]),
    async () => ai.run({ model: 'gemini:gemini-2.5-flash', prompt: 'p', context: { private: true } }, () => {}));
  assert.equal(result.provider, 'openai');
  assert.ok(!calls.some(c => c.url.includes('googleapis')));
});

test('bestGeminiFlash velger nyeste Flash', () => {
  assert.equal(bestGeminiFlash(['gemini-2.5-pro', 'gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3-flash-preview']), 'gemini-3-flash-preview');
  assert.equal(bestGeminiFlash(['gemini-2.5-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-flash-preview-09-2025']), 'gemini-2.5-flash');
  assert.equal(bestGeminiFlash(['gemini-2.5-pro']), '');
});

test('Gemini: nøkkel i header, ikke i adressen; Flash er forslaget og standard', async () => {
  const settings = { gemini_enabled: 'true', gemini_key: 'AIzaHEMMELIG', gemini_model: '', default_model: 'gemini:', private_local: 'false', fallback: 'none' };
  const ai = createAI({ db, settings });
  const list = { models: [
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-3-flash-preview', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
    { name: 'models/gemini-2.5-flash-preview-tts', supportedGenerationMethods: ['generateContent'] }] };
  const { result, calls } = await withFetch((url) => {
    if (url.includes('/models?')) return json(list);
    if (url.includes(':streamGenerateContent')) return sse([
      JSON.stringify({ candidates: [{ content: { parts: [{ text: 'tenker', thought: true }] } }] }),
      JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Hei' }] } }] }),
      JSON.stringify({ candidates: [{ content: { parts: [{ text: ' fra Gemini' }] }, finishReason: 'STOP' }] })]);
    throw new Error('uventet ' + url);
  }, async () => {
    const m = await ai.models();
    let out = '';
    const used = await ai.run({ prompt: 'hei' }, t => { out += t; });
    return { m, out, used };
  });
  assert.equal(result.m.suggested.gemini, 'gemini-3-flash-preview');
  assert.ok(!result.m.models.some(x => /tts|embedding/.test(x)));
  assert.equal(result.out, 'Hei fra Gemini');
  assert.deepEqual(result.used, { provider: 'gemini', model: 'gemini-3-flash-preview' });
  for (const c of calls) {
    assert.doesNotMatch(c.url, /HEMMELIG|key=/);
    assert.equal(c.opts.headers['x-goog-api-key'], 'AIzaHEMMELIG');
  }
  assert.match(calls.at(-1).url, /models\/gemini-3-flash-preview:streamGenerateContent\?alt=sse$/);
});

test('Gemini: valgt modell i innstillingene brukes foran forslaget', async () => {
  const settings = { gemini_enabled: 'true', gemini_key: 'k', gemini_model: 'gemini-2.5-flash', default_model: 'gemini:', fallback: 'none' };
  const ai = createAI({ db, settings });
  const { result } = await withFetch(() => sse([JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] })]),
    async () => ai.run({ prompt: 'p' }, () => {}));
  assert.equal(result.model, 'gemini-2.5-flash');
});
