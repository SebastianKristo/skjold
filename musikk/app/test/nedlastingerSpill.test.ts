// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alleFerdige, ferdigTekst, kanPrøveIgjen, MAPPE_HJELP, manglerIBiblioteket, skanneTekst, sporFor, venterPaSkanning } from '../src/nedlastingerSpill.ts';
import type { Track, YubalJob } from '../src/types.ts';

const spor = (id: string): Track => ({ id, sourceId: 'navidrome', title: id, artist: 'A' });
const jobb = (id: string, extra: Partial<YubalJob>): YubalJob => ({ id, url: `https://music.youtube.com/watch?v=${id}`, status: 'completed', progress: 100, ...extra });

test('bare ferdige nedlastinger som finnes i biblioteket kan spilles', () => {
  assert.deepEqual(sporFor(jobb('a', { library: { state: 'ready', tracks: [spor('s1')] } })).map((t) => t.id), ['s1']);
  assert.deepEqual(sporFor(jobb('b', { library: { state: 'scanning' } })), []);
  assert.deepEqual(sporFor(jobb('c', {})), []);
  assert.deepEqual(sporFor(jobb('d', { status: 'downloading', library: { state: 'ready', tracks: [spor('s1')] } })), []);
});

test('«Spill alle ferdige» følger køen og tar hvert spor én gang', () => {
  const jobs = [
    jobb('a', { library: { state: 'ready', tracks: [spor('s1')] } }),
    jobb('b', { library: { state: 'scanning' } }),
    jobb('c', { library: { state: 'ready', tracks: [spor('s2'), spor('s1'), spor('s3')] } }),
  ];
  assert.deepEqual(alleFerdige(jobs).map((t) => t.id), ['s1', 's2', 's3']);
});

test('siden spør på nytt bare mens noe venter på skanning', () => {
  assert.equal(venterPaSkanning([jobb('a', { library: { state: 'scanning' } })]), true);
  assert.equal(venterPaSkanning([jobb('a', { library: { state: 'missing' } }), jobb('b', {})]), false);
});

test('statusteksten', () => {
  assert.equal(ferdigTekst(jobb('a', {})), 'Venter på biblioteket');
  assert.equal(ferdigTekst(jobb('a', { library: { state: 'scanning' } })), 'Ferdig · venter på skanning');
  assert.equal(ferdigTekst(jobb('a', { library: { state: 'missing' } })), 'Ferdig · finnes ikke i biblioteket');
  assert.equal(ferdigTekst(jobb('a', { library: { state: 'ready', kind: 'playlist', tracks: [spor('x'), spor('y')], playlistId: 'nd:p1' } })), 'Ferdig · spillelista har 2 sanger');
  assert.equal(ferdigTekst(jobb('a', { library: { state: 'ready', tracks: [spor('1'), spor('2')] } })), 'Ferdig · 2 sanger i biblioteket');
});

test('teller ferdige nedlastinger som ikke finnes i biblioteket', () => {
  assert.equal(manglerIBiblioteket([jobb('a', { library: { state: 'missing' } }), jobb('b', { library: { state: 'scanning' } }), jobb('c', { library: { state: 'missing' } })]), 2);
  assert.equal(manglerIBiblioteket([jobb('a', { status: 'failed', library: { state: 'missing' } })]), 0);
});

test('tekstene for ny skanning og musikkmappa', () => {
  assert.match(skanneTekst('startet'), /skanner/);
  assert.match(skanneTekst('venter'), /allerede/);
  assert.match(MAPPE_HJELP, /samme musikkmappe som Navidrome leser/);
});

test('nytt forsøk gjelder siste feil og oppretter ikke doble jobber', () => {
  const feil = jobb('a', { status: 'failed' });
  assert.equal(kanPrøveIgjen(feil, [feil]), true);
  for (const status of ['completed', 'pending', 'failed'] as const) {
    const nyere = { ...feil, id: 'b', status };
    assert.equal(kanPrøveIgjen(feil, [nyere, feil]), false);
  }
  assert.match(ferdigTekst(jobb('c', { download_stats: { success: 1, failed: 2 } })), /2 spor feilet/);
});
