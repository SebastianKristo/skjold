// «Hva er nytt»: når arket vises. Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NYHETER, forPlattform, lesSett, settVedStart, usette, type Nyhet } from '../src/nyheter.ts';

const liste: Nyhet[] = [
  { id: 'a', tittel: 'A', tekst: '', illustrasjon: 'merke' },
  { id: 'b', tittel: 'B', tekst: '', illustrasjon: 'merke', plattformer: ['ios'] },
];

test('ny installasjon: alt regnes som sett, så arket ikke vises', () => {
  const sett = settVedStart(null, false, liste);
  assert.deepEqual(usette(sett, 'ios', liste), []);
});

test('oppdatering uten lagret liste: nyhetene vises', () => {
  const sett = settVedStart(null, true, liste);
  assert.deepEqual(usette(sett, 'ios', liste).map((n) => n.id), ['a', 'b']);
});

test('lagret liste brukes, og bare nyheter for plattformen vises', () => {
  const sett = settVedStart(['a'], true, liste);
  assert.deepEqual(usette(sett, 'ios', liste).map((n) => n.id), ['b']);
  assert.deepEqual(usette(sett, 'android', liste), []);
  assert.deepEqual(forPlattform('web', liste).map((n) => n.id), ['a']);
});

test('ugyldig lagring tolkes som ingenting', () => {
  assert.equal(lesSett(null), null);
  assert.equal(lesSett('{'), null);
  assert.equal(lesSett('{"a":1}'), null);
  assert.deepEqual(lesSett('["a",2]'), ['a']);
});

test('id-ene i listen er unike', () => {
  assert.equal(new Set(NYHETER.map((n) => n.id)).size, NYHETER.length);
});
