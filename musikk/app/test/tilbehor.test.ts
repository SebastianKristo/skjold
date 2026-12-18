import test from 'node:test';
import assert from 'node:assert/strict';
import { byttLys, lyser, flyttFavoritt, sammeFavoritter, favoritter, stripeFarge } from '../src/skjold/tilbehor.ts';

test('beholder kanalnummer selv ved tomme plasser og utelater adresser', () => {
  assert.deepEqual(favoritter({ items: [null, {n: 0}, {n: 4, title: ' Jazz ', url: 'utelates'}, {n: 50, title: ''}] }),
    [{n: 4, title: 'Jazz'}, {n: 50, title: 'Kanal 50'}]);
  assert.deepEqual(favoritter(null), []);
});
test('farge til Touch krever seks heksadesimale tegn', () => {
  assert.equal(stripeFarge(' f0c46a '), '#F0C46A');
  assert.equal(stripeFarge('#12345Z'), null);
  assert.equal(stripeFarge('123'), null);
});

test('Touch viser riktig tilstand og beholder siste virksomme effekt', () => {
  assert.equal(lyser({ on: true, modus: 'av' }), false);
  assert.deepEqual(byttLys('av', true), { on: true, modus: 'rolig' });
  assert.deepEqual(byttLys('komet', false), { on: false });
  assert.deepEqual(byttLys('komet', true), { on: true });
});

test('flytt med gamle kanalnumre uten å endre den viste listen', () => {
  const liste = [{ n: 2, title: 'A' }, { n: 5, title: 'B' }, { n: 6, title: 'C' }];
  assert.deepEqual(flyttFavoritt(liste, 5, -1), [5, 2, 6]);
  assert.deepEqual(flyttFavoritt(liste, 5, 1), [2, 6, 5]);
  assert.equal(flyttFavoritt(liste, 2, -1), null);
  assert.equal(flyttFavoritt(liste, 6, 1), null);
  assert.equal(flyttFavoritt(liste, 4, 1), null);
  assert.equal(flyttFavoritt([liste[0],liste[0]], 2, 1), null);
  assert.equal(sammeFavoritter(liste, liste.map(f => ({...f}))), true);
  assert.equal(sammeFavoritter(liste, liste.slice().reverse()), false);
  assert.equal(sammeFavoritter(liste, liste.slice(1)), false);
});
