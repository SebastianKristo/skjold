import test from 'node:test';
import assert from 'node:assert/strict';
import { festetRom, veksleFeste, sammeRom, volumRom } from '../src/skjold/romvalg.ts';

test('fest og løsne uten å duplisere id-er', () => {
  assert.deepEqual(festetRom('x'), []);
  const ids = festetRom('["a",false,"a","","b"]');
  assert.deepEqual(ids, ['a', 'b']);
  assert.deepEqual(veksleFeste(ids, 'b'), ['a']);
  assert.deepEqual(veksleFeste(ids, 'c'), ['c', 'a', 'b']);
});
test('rekkefølge betyr ikke noe, men endrede grupper og dubletter avvises', () => {
  assert.equal(sammeRom(['a', 'b'], ['b', 'a']), true);
  assert.equal(sammeRom(['a', 'b'], ['b', 'c']), false);
  assert.equal(sammeRom(['a', 'a'], ['a', 'b']), false);
});
test('gruppevolum krever unike, aktive rom uten demping', () => {
  const a = { vert: 'a', status: { lyrionSpiller: 'a', pa: true, demp: false } };
  const b = { vert: 'b', status: { ...a.status, lyrionSpiller: 'b' } };
  const ids = ['a', 'b'];
  assert.deepEqual(volumRom([a, b], ids), [a, b]);
  assert.deepEqual(volumRom([a], ids), []);
  assert.deepEqual(volumRom([a, b, a], ids), []);
  assert.deepEqual(volumRom([a, { ...b, vert: 'a' }], ids), []);
  assert.deepEqual(volumRom([a, { ...b, status: { ...b.status, demp: true } }], ids), []);
  assert.deepEqual(volumRom([a, { ...b, status: { ...b.status, pa: false } }], ids), []);
});
