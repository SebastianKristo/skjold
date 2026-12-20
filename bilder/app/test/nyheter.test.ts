// «Hva er nytt»: når arket vises, og hva som regnes som sett (src/nyheter.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NYHETER, forEnhet, medSett, plattformerFor, startSett, usette, type Nyhet } from '../src/nyheter.ts';

const liste: Nyhet[] = [
  { id: 'a', versjon: '', tittel: 'A', tekst: 'a', illustrasjon: 'merke' },
  { id: 'b', versjon: '', tittel: 'B', tekst: 'b', illustrasjon: 'merke', plattformer: ['ios'], tekstFor: { ipad: 'b på iPad' } },
  { id: 'c', versjon: '', tittel: 'C', tekst: 'c', illustrasjon: 'merke', plattformer: ['ipad'] },
  { id: 'd', versjon: '', tittel: 'D', tekst: 'd', illustrasjon: 'merke', plattformer: ['android', 'web'] },
];

test('listen er gyldig: unike id-er og minst to nyheter per plattform', () => {
  const ids = NYHETER.map((n) => n.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of [plattformerFor('ios', false), plattformerFor('ios', true), plattformerFor('android', false), plattformerFor('web', false)]) {
    const n = forEnhet(p).length;
    assert.ok(n >= 2, `${p.join('+')}: ${n}`);
  }
  assert.deepEqual(NYHETER.slice(0, 3).map(n => [n.id, n.versjon]), [
    ['motivsok', '0.2.21'],
    ['kart-android', '0.2.20'], ['backup-i-tidslinjen', '0.2.20'],
  ]);
  assert.equal(NYHETER[3]!.id, 'fortsett-backup');
  assert.equal(NYHETER[3]!.versjon, '0.2.10');
  assert.equal(NYHETER[4]!.id, 'raskere-blading');
  assert.equal(NYHETER[4]!.versjon, '0.2.9');
  assert.equal(NYHETER[5]!.id, 'android-faner');
  assert.equal(NYHETER[5]!.versjon, '0.2.8');
  assert.equal(NYHETER[6]!.id, 'android-backup-lesing');
  assert.equal(NYHETER[6]!.versjon, '0.2.7');
  assert.equal(NYHETER[7]!.id, 'backup-nettbytte');
  assert.equal(NYHETER[7]!.versjon, '0.2.6');
  assert.equal(NYHETER[8]!.id, 'bekreftet-backup');
  assert.equal(NYHETER[8]!.versjon, '0.2.5');
  // Deretter favorittene i appvelgeren, delte lenker, filteret i Søk, «Del med en person», så filter og
  // sortering, låste mapper og delingen av selve filene.
  assert.equal(NYHETER[9]!.id, 'appvelger-favoritter');
  assert.equal(NYHETER[9]!.versjon, '0.2.3');
  assert.equal(NYHETER[10]!.id, 'delt-lenke-side');
  assert.equal(NYHETER[11]!.id, 'filter-i-sok');
  assert.equal(NYHETER[11]!.tittel, 'Filter og sortering ligger nå i Søk');
  assert.equal(NYHETER[12]!.id, 'del-med-person');
  assert.equal(NYHETER[13]!.id, 'filter-og-sortering');
  assert.ok(ids.indexOf('laast-mappe') < ids.indexOf('del-bildefilene'));
});

test('plattformer: iPad er også iOS', () => {
  assert.deepEqual(plattformerFor('ios', true), ['ipad', 'ios']);
  assert.deepEqual(plattformerFor('macos', false), ['web']);
  assert.deepEqual(forEnhet(['ios'], liste).map((n) => n.id), ['a', 'b']);
  assert.deepEqual(forEnhet(['ipad', 'ios'], liste).map((n) => n.id), ['a', 'b', 'c']);
  assert.equal(forEnhet(['ipad', 'ios'], liste)[1]!.tekst, 'b på iPad');
  assert.deepEqual(forEnhet(['web'], liste).map((n) => n.id), ['a', 'd']);
});

test('ny installasjon: alt regnes som sett, arket vises ikke', () => {
  const start = startSett(null, false, liste);
  assert.deepEqual(start, ['a', 'b', 'c', 'd']);
  assert.deepEqual(usette(start, ['ios'], liste), []);
});

test('oppdatering mens du er innlogget: arket viser nyhetene én gang', () => {
  const start = startSett(null, true, liste);
  assert.deepEqual(start, []);
  const nye = usette(start, ['android'], liste);
  assert.deepEqual(nye.map((n) => n.id), ['a', 'd']);
  const etter = medSett(start, nye.map((n) => n.id));
  assert.deepEqual(usette(etter, ['android'], liste), []);
  // En senere nyhet vises, de gamle ikke.
  const mer = [{ ...liste[0]!, id: 'ny' }, ...liste];
  assert.deepEqual(usette(etter, ['android'], mer).map((n) => n.id), ['ny']);
});

test('lagret liste skrives ikke over, og uten liste vises ingenting', () => {
  assert.equal(startSett(['a'], true, liste), null);
  assert.deepEqual(usette(null, ['ios'], liste), []);
  assert.deepEqual(medSett(['a'], ['a', 'b']), ['a', 'b']);
});
