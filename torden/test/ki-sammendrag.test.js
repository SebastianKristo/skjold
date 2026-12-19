'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { lagKiSammendrag, fakta } = require('../src/ki-sammendrag');
const v = { lat: 59, lon: 10, navn: 'privat', nå: { temp: 4, følesSom: 1, vind: 3, symbol: 'cloudy' },
  dager: [{ tmin: 2, tmaks: 5, nedbør: 0, symbol: 'cloudy' }, { tmin: 3, tmaks: 7 }] };
const env = { TORDEN_OLLAMA_URL: 'http://localhost:11434', TORDEN_OLLAMA_MODELL: 'test:latest' };
test('KI er av uten konfigurasjon, og data inneholder ikke sted eller konto', async () => {
  assert.equal(lagKiSammendrag({ env: {} }).aktiv, false);
  assert.equal(lagKiSammendrag({ env: { ...env, TORDEN_OLLAMA_URL: 'http://user:pass@localhost' } }).aktiv, false);
  const f = fakta(v); assert.deepEqual(Object.keys(f), ['nå', 'iDag', 'iMorgen']);
  assert.equal(f.nå.tempC, 4); assert.equal(f.iMorgen.maksC, 7);
  assert(!JSON.stringify(f).includes('privat'));
});
test('Ollama bruker en fast adresse, kun fakta og gjenbruker samme svar', async () => {
  let kall = 0;
  const ki = lagKiSammendrag({ env, fetch: async (url, opts) => {
    kall++; assert.equal(url, 'http://localhost:11434/api/chat'); assert.equal(opts.redirect, 'error');
    const req = JSON.parse(opts.body); assert.deepEqual(JSON.parse(req.messages[1].content), fakta(v));
    return new Response(JSON.stringify({ message: { content: JSON.stringify({ sammendrag: 'Overskyet og kjølig.', punkter: ['Fire grader.'] }) } }));
  } });
  assert.equal((await ki.lag(v)).kilde, 'ollama');
  assert.equal((await ki.lag(v)).sammendrag, 'Overskyet og kjølig.');
  assert.equal(kall, 1);
});
test('Feil, tomme svar og manglende temperatur blir ikke KI-tekst', async () => {
  await assert.rejects(lagKiSammendrag({ env, fetch: async () => new Response('{}', { status: 500 }) }).lag(v));
  await assert.rejects(lagKiSammendrag({ env, fetch: async () => new Response('{}') }).lag(v));
  await assert.rejects(lagKiSammendrag({ env }).lag({}));
});
