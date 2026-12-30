import test from 'node:test';
import assert from 'node:assert/strict';
import { aktivLinje, andel } from '../src/ordtid.ts';

test('Ord fylles gradvis og blir stående i pausen', () => {
  const ord = { startMs: 1200, endMs: 1800, text: 'fjell' };
  assert.deepEqual([1100, 1200, 1500, 1800, 2600].map(ms => andel(ord, ms)), [0, 0, 0.5, 1, 1]);
});

test('Riktig linje ved start, linjeskift og tilbakespoling', () => {
  const linjer = [{ startMs: 200 }, { startMs: 3000 }];
  assert.deepEqual([0, 2999, 3000, 500].map(ms => aktivLinje(linjer, ms)), [-1, 0, 1, 0]);
});
