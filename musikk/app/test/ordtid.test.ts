import test from 'node:test';
import assert from 'node:assert/strict';
import { aktivLinje, linjetid, andel, linjePosisjon, toneløft } from '../src/ordtid.ts';

test('Ord fylles gradvis og blir stående i pausen', () => {
  const ord = { startMs: 1200, endMs: 1800, text: 'fjell' };
  assert.deepEqual([1100, 1200, 1500, 1800, 2600].map(ms => andel(ord, ms)), [0, 0, 0.5, 1, 1]);
});

test('Riktig linje ved start, linjeskift og tilbakespoling', () => {
  const linjer = [{ startMs: 200 }, { startMs: 3000 }];
  assert.deepEqual([0, 2999, 3000, 500].map(ms => aktivLinje(linjer, ms)), [-1, 0, 1, 0]);
});

test('Lange toner løftes gradvis og lander før neste ord', () => {
  assert.equal(toneløft(420, 0.5), 0);
  assert.deepEqual([0, 0.5, 1].map(p => toneløft(1200, p)), [0, 1, 0]);
  assert.equal(toneløft(800, 0.5), 0.5);
  assert.ok(toneløft(1200, 0.25) < toneløft(1200, 0.5));
});

test('Første linjer står i ro før teksten ruller på telefon', () => {
  assert.deepEqual([12, 69, 126, 183].map(y => linjePosisjon(y, 700, true)), [0, 0, 14, 71]);
  assert.equal(linjePosisjon(150, 300, true), 90);
  assert.equal(linjePosisjon(300, 700, false), 90);
});

test('lokale ord og Unison bytter ikke linje 250 ms før tiden', () => {
  const linjer = [{ startMs: 0 }, { startMs: 1000, words: [{ startMs: 1000, endMs: 1400, text: 'Hei' }] }];
  assert.equal(aktivLinje(linjer, linjetid(900, false, linjer)), 0);
  assert.equal(aktivLinje(linjer, linjetid(1000, false, linjer)), 1);
  assert.equal(linjetid(900, true, [{}]), 900);
  assert.equal(linjetid(900, false, [{}]), 1150);
});
