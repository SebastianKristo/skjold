import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lyttermerker } from '../src/merker.ts';

test('tom historikk gir ingen merker', () => {
  assert.deepEqual(lyttermerker({ minutes: 0, topArtists: [], topTracks: [] }), []);
});
test('artist, sang og lyttetid har hver sin grense', () => {
  const data = (n: number) => ({ minutes: 60+n, topArtists: [{ name: 'Eira', plays: 5+n, minutes: 15 }],
    topTracks: [{ title: 'Nordlys', artist: 'Eira', plays: 3+n, trackId: '1', coverId: 'plate' }] });
  assert.equal(lyttermerker(data(-1)).length, 0);
  assert.deepEqual(lyttermerker(data(0)).map(m => m.tittel), ['Eira','Nordlys','Den første timen']);
  assert.equal(lyttermerker(data(0))[1].omslag, 'plate');
  assert.equal(lyttermerker(data(540))[2].tittel, 'Ti timer');
  assert.equal(lyttermerker(data(5940))[2].tittel, 'Hundre timer');
});
