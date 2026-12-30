import { test } from 'node:test';
import assert from 'node:assert/strict';
import { egneSpor, sammeSang } from '../src/egneSpor.ts';
import type { SearchResponse } from '../src/types.ts';

const sang = { id: 'a', title: 'På tur', artist: 'Nordlys', durationMs: 190000, sourceId: 'lokal' };
const svar: SearchResponse = { tracks: [sang], artists: [], albums: [], remote: [], warnings: [] };

test('samme sang på tvers av store bokstaver, mellomrom og små tidsavvik', () => {
  assert.ok(sammeSang(sang, { ...sang, title: ' på   TUR ', durationMs: 192000 }));
  assert.ok(sammeSang(sang, { ...sang, durationMs: null }));
});
test('annen artist, liveversjon og avvikende spilletid velges ikke', () => {
  for (const del of [{ artist: 'Andre' }, { artist: '' }, { title: 'På tur (live)' }, { durationMs: 203000 }]) {
    assert.equal(sammeSang(sang, { ...sang, ...del }), false);
  }
});
test('søk uten server finner nedlastede sanger etter artist og tittel', () => {
  assert.deepEqual(egneSpor('tur nord', [sang]), [sang]);
  assert.deepEqual(egneSpor('Ukjent', [sang]), []);
  assert.deepEqual(egneSpor('', [sang]), []);
});
test('samme ID gir ett køelement og lokale filer kommer først', () => {
  const annen = { ...sang, id: 'b', title: 'På tur igjen' };
  assert.deepEqual(egneSpor('tur', [sang], { ...svar, tracks: [annen, sang] }), [sang, annen]);
});
test('eksterne strømmer og YouTube-ID-er blir ikke lagt i den vanlige køen', () => {
  const andre = [{ ...sang, url: 'https://example.com' }, { ...sang, id: 'youtube:test' }, { ...sang, sourceId: 'youtube' }];
  assert.deepEqual(egneSpor('tur', andre, { ...svar, tracks: andre }), []);
});
test('kontrollerer at koblingen fra artistkatalogen gjelder riktig versjon', () => {
  const hit = { ...sang, kind: 'song' as const, have: true, url: '', track: sang };
  const artist = { name: 'Nordlys', albums: [], singles: [], songs: [hit] };
  assert.deepEqual(egneSpor('tur', [], { ...svar, tracks: [], artist }), [sang]);
  artist.songs[0].title = 'På tur (live)';
  assert.deepEqual(egneSpor('tur', [], { ...svar, tracks: [], artist }), []);
});
