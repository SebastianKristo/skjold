// «Sett opp KI»: test en Gemini- eller Claude-nøkkel før den lagres, med fetch byttet ut. Ingen ekte nøkler.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAI } from '../ai.js';

const db = { query: async () => ({ rows: [{ n: 0 }] }) };
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

async function withFetch(fn, body) {
  const orig = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts = {}) => {
    const u = String(url?.url ?? url), h = new Headers(opts.headers || url?.headers || {});
    calls.push({ url: u, headers: Object.fromEntries(h.entries()) });
    return fn(u, opts);
  };
  try { return { result: await body(), calls }; } finally { globalThis.fetch = orig; }
}

const GEMINI_LISTE = { models: [
  { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] }] };

test('Gemini: en ny nøkkel testes før den er lagret, selv om Gemini er slått av', async () => {
  const settings = { gemini_enabled: 'false', gemini_key: '', claude_model: 'claude-opus-5-5' };
  const ai = createAI({ db, settings });
  const { result, calls } = await withFetch(() => json(GEMINI_LISTE), () => ai.test('gemini', { key: '  test-nokkel-gemini  ' }));
  assert.equal(result.ok, true);
  assert.equal(result.suggested, 'gemini-2.5-flash');
  // Nøkkelen går i en header, aldri i adressen
  assert.equal(calls[0].headers['x-goog-api-key'], 'test-nokkel-gemini');
  assert.doesNotMatch(calls[0].url, /test-nokkel/);
  // Innstillingene er urørt: ingenting lagres eller slås på av en test
  assert.equal(settings.gemini_enabled, 'false');
  assert.equal(settings.gemini_key, '');
});

test('Gemini: tom nøkkel bruker den lagrede, og ugyldig nøkkel gir en klar feil', async () => {
  const ai = createAI({ db, settings: { gemini_enabled: 'false', gemini_key: 'lagret-test-nokkel' } });
  const { calls } = await withFetch(() => json(GEMINI_LISTE), () => ai.test('gemini', { key: '' }));
  assert.equal(calls[0].headers['x-goog-api-key'], 'lagret-test-nokkel');
  await withFetch(() => json({ error: { message: 'API key not valid. Please pass a valid API key.' } }, 400), async () => {
    await assert.rejects(ai.test('gemini', { key: 'feil-test-nokkel' }), /Gemini: API key not valid/);
  });
});

test('Uten nøkkel, eller med ukjent leverandør, testes ingenting', async () => {
  const ai = createAI({ db, settings: { gemini_enabled: 'true', gemini_key: '', claude_enabled: 'false', claude_key: '' } });
  const { calls } = await withFetch(() => json({}), async () => {
    await assert.rejects(ai.test('gemini', { key: '   ' }), /Lim inn en API-nøkkel/);
    await assert.rejects(ai.test('claude', { key: '' }), /Lim inn en API-nøkkel/);
    await assert.rejects(ai.test('ollama', { key: 'x' }), /Ukjent leverandør/);
  });
  assert.equal(calls.length, 0);
});

test('Claude: en ny nøkkel testes mot modellisten, og innstillingens modell foreslås', async () => {
  const settings = { claude_enabled: 'false', claude_key: '', claude_model: 'claude-opus-5-5' };
  const ai = createAI({ db, settings });
  const liste = { data: [{ type: 'model', id: 'claude-fable-5', display_name: 'Claude Fable 5' }, { type: 'model', id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5' }],
    has_more: false, first_id: 'claude-fable-5', last_id: 'claude-opus-5-5' };
  const { result, calls } = await withFetch(() => json(liste), () => ai.test('claude', { key: 'test-nokkel-claude' }));
  assert.equal(result.ok, true);
  assert.deepEqual(result.list, ['claude-fable-5', 'claude-opus-5-5']);
  assert.equal(result.suggested, 'claude-opus-5-5');
  assert.match(calls[0].url, /\/v1\/models/);
  // SDK-et sender nøkkelen i en header (x-api-key eller Authorization), aldri i adressen
  assert.match(calls[0].headers['x-api-key'] || calls[0].headers.authorization || '', /test-nokkel-claude/);
  assert.doesNotMatch(calls[0].url, /test-nokkel/);
  assert.equal(settings.claude_enabled, 'false');
  await withFetch(() => json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401), async () => {
    await assert.rejects(ai.test('claude', { key: 'feil-test-nokkel' }), /Claude: ugyldig API-nøkkel/);
  });
});

test('Modellisten foreslår Claude-modellen fra innstillingene, ellers den første', async () => {
  const liste = { data: [{ type: 'model', id: 'claude-fable-5' }, { type: 'model', id: 'claude-sonnet-5' }], has_more: false };
  const ai = createAI({ db, settings: { claude_enabled: 'true', claude_key: 'test-nokkel', claude_model: 'claude-sonnet-5' } });
  const { result } = await withFetch(() => json(liste), () => ai.models());
  assert.deepEqual(result.models, ['claude:claude-fable-5', 'claude:claude-sonnet-5']);
  assert.equal(result.suggested.claude, 'claude-sonnet-5');
  const ai2 = createAI({ db, settings: { claude_enabled: 'true', claude_key: 'test-nokkel', claude_model: 'claude-ukjent' } });
  assert.equal((await withFetch(() => json(liste), () => ai2.models())).result.suggested.claude, 'claude-fable-5');
});
