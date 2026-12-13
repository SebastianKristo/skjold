import test from 'node:test';
import assert from 'node:assert/strict';
import { claudeNavn, geminiNavn, kiNavn, kiGrupper, kiMangler } from '../src/kiModeller.mjs';

test('Claude-modellene får pene navn', () => {
  assert.equal(claudeNavn('claude-opus-5-5'), 'Claude Opus 5.5');
  assert.equal(claudeNavn('claude-sonnet-4-20250514'), 'Claude Sonnet 4');
  assert.equal(claudeNavn('claude-3-5-haiku-20241022'), 'Claude Haiku 3.5');
  assert.equal(claudeNavn('claude-fable-5'), 'Claude Fable 5');
  assert.equal(claudeNavn('noe-annet'), 'noe-annet');
});

test('Gemini-modellene får pene navn', () => {
  assert.equal(geminiNavn('gemini-2.5-flash'), 'Gemini 2.5 Flash');
  assert.equal(geminiNavn('gemini-2.5-flash-lite'), 'Gemini 2.5 Flash-Lite');
  assert.equal(geminiNavn('gemini-3-flash-preview'), 'Gemini 3 Flash (forhåndsvisning)');
  assert.equal(geminiNavn('gemini-2.5-flash-preview-09-2025'), 'Gemini 2.5 Flash (forhåndsvisning)');
});

test('den foreslåtte Flash-modellen heter «Gemini Flash (gratis)»', () => {
  const s = { gemini: 'gemini-2.5-flash' };
  assert.equal(kiNavn('gemini:gemini-2.5-flash', s), 'Gemini Flash (gratis)');
  assert.equal(kiNavn('gemini:', s), 'Gemini Flash (gratis)');
  assert.equal(kiNavn('gemini:gemini-2.5-pro', s), 'Gemini 2.5 Pro');
  assert.equal(kiNavn('claude:claude-opus-5-5', s), 'Claude Opus 5.5');
  assert.equal(kiNavn('ollama:llama3.1:8b', s), 'llama3.1:8b · Ollama');
  assert.equal(kiNavn('', s), 'Standardmodell');
});

test('velgeren grupperer modellene, med foreslått Flash først', () => {
  const g = kiGrupper(['ollama:llama3.1:8b', 'gemini:gemini-2.5-pro', 'gemini:gemini-2.5-flash', 'claude:claude-opus-5-5'], { gemini: 'gemini-2.5-flash' });
  assert.deepEqual(g, [
    ['Gemini', ['gemini:gemini-2.5-flash', 'gemini:gemini-2.5-pro']],
    ['Claude', ['claude:claude-opus-5-5']],
    ['Lokal KI', ['ollama:llama3.1:8b']],
  ]);
});

test('KI mangler når bare standardvalget finnes eller listen feiler', () => {
  assert.equal(kiMangler(['']), true);
  assert.equal(kiMangler(['', 'gemini:gemini-2.5-flash']), false);
  assert.equal(kiMangler(['', 'gemini:gemini-2.5-flash'], true), true);
});
