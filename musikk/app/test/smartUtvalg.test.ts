import test from 'node:test';
import assert from 'node:assert/strict';
import { beholdUtvalg, lesHistorikk, smartUtvalg } from '../src/smartUtvalg.ts';

const naa = Date.parse('2026-12-19T12:00:00Z');
const lytt = (id: string, dager: number, sourceId = 'navidrome') => ({
  playedAt: new Date(naa - dager * 86400000).toISOString(),
  track: { id, title: id, artist: 'Artist', sourceId },
});

test('ukesvalg vektlegger gjentatt og nylig avspilling uten doble sanger', () => {
  const rad = [lytt('ny', 0), lytt('ofte', 1), lytt('ofte', 2), lytt('eldre', 6), lytt('forrige', 7)];
  assert.deepEqual(smartUtvalg(rad, 7, 2, new Set(), naa).map(t => t.id), ['ofte','ny']);
  assert.deepEqual(smartUtvalg(rad, 30, 30, new Set(['ofte','ny']), naa).map(t => t.id), ['eldre','forrige']);
});

test('hopper over radio, podkast, bøker, ugyldig tid og fremtid', () => {
  const rad = [lytt('radio', 1, 'radio'), lytt('p', 0, 'podcast'), lytt('b', 0, 'book:1'), lytt('ny', -1),
    { ...lytt('feil', 3), playedAt: 'ugyldig' }];
  assert.deepEqual(smartUtvalg(rad, 30, 30, new Set(), naa), []);
});

test('beholder én gammel fil per manglende erstatning', () => {
  const gamle = ['a','b','c'];
  const klar = new Set(gamle);
  const plan = () => beholdUtvalg(['c','d','e'], gamle, id => klar.has(id));
  assert.deepEqual(plan(), ['c','d','e','a','b']);
  klar.add('e');
  assert.deepEqual(plan(), ['c','d','e','a']);
  klar.add('d');
  assert.deepEqual(plan(), ['c','d','e']);
});

test('henter flere sider og stopper etter nettbytte', async () => {
  const side = Array.from({length: 100}, (_,i) => ({...lytt(String(i),0), playedAt: new Date(Date.now()-1000*i).toISOString()}));
  let kall = 0;
  const hent = async (before?: string) => {
    kall++;
    if (before) assert.equal(before, side[99].playedAt);
    return { items: before ? [lytt('siste',1)] : side };
  };
  assert.equal((await lesHistorikk(hent, 30, () => true)).length, 101);
  assert.equal(kall, 2);
  kall = 0;
  await lesHistorikk(hent, 7, () => !kall);
  assert.equal(kall, 1);
});
