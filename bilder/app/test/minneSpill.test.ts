import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bla, minneDrag } from '../src/minneSpill.ts';

test('minner blar enkeltbilder, hele minner og avslutter etter siste bilde', () => {
  const p = { minne: 0, bilde: 0 };
  const q = { minne: 1, bilde: 0 };
  assert.deepEqual(bla([2,1], p, 1), { ...p, bilde: 1 });
  assert.deepEqual(bla([2,1], p, 1, true), q);
  assert.deepEqual(bla([2,1], q, -1), { ...p, bilde: 1 });
  assert.deepEqual(bla([2,1], q, -1, true), p);
  assert.equal(bla([2,1], q, 1), null);
});
test('små drag går tilbake, raske og lange drag bytter minne', () => {
  assert.equal(minneDrag(10, 1, 800), 0);
  assert.equal(minneDrag(-34, -1, 800), 1);
  assert.equal(minneDrag(145, 0, 800), -1);
});
