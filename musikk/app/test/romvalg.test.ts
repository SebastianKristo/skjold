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

import { romkort, soneNokkel } from '../src/skjold/romvalg.ts';
test('ett kort per sone, med festet rom først og separat visning ved lik ID på annen server', () => {
  const rad = (vert: string, lyrionSpiller: string, lyrionServer = 'a') => ({ vert, status: { lyrionSpiller, lyrionServer } });
  const liste = [rad('b','2'),rad('c','1','b'),rad('a','1'),{ vert: 'frakoblet' }];
  const kort = romkort(liste, new Map([['a', [{ medlemmer: ['1','2','3'] }]]]));
  assert.deepEqual(kort.map(k => k.rom.map(r => r.vert)), [['b','a'],['c'],['frakoblet']]);
  assert.deepEqual(kort[0].medlemmer, ['1','2','3']);
  assert.equal(kort[0].liste.length, 2);
  assert.equal(romkort(liste, new Map()).length, 4);
});
test('oppdager om en annen bruker har flyttet et rom mens sonevalget var åpent', () => {
  const key = (...grupper: string[][]) => soneNokkel(grupper.map(medlemmer => ({ medlemmer })));
  assert.equal(key(['a','b'],['c','d']), key(['d','c'],['b','a']));
  assert.notEqual(key(['a','b']), key(['a','b','c']));
});
