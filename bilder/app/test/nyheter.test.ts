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
  assert.deepEqual(NYHETER.slice(0, 35).map(n => [n.id, n.versjon]), [
    ['kart-glimt-lokal-ai', '0.2.51'],
    ['tidligere-bilder', '0.2.50'],
    ['kart-folger-arket', '0.2.49'],
    ['rolig-tidslinje', '0.2.49'],
    ['ett-skjold-domene', '0.2.47'],
    ['svart-bildebakgrunn', '0.2.46'],
    ['jevn-bildezoom', '0.2.45'],
    ['web-sok-og-piler', '0.2.44'],
    ['web-tidslinje', '0.2.43'],
    ['ipad-rulling-visning', '0.2.41'],
    ['android-fold-topp', '0.2.41'],
    ['ios-kart-profil', '0.2.41'],
    ['ios-bilde-og-wifi', '0.2.40'],
    ['android-bilder-auto', '0.2.36'], ['ipad-uten-sidepanel', '0.2.34'], ['minner-og-opplasting', '0.2.33'],
    ['bildesteder-kart', '0.2.33'], ['fold-bilder', '0.2.33'],
    ['bildezoom', '0.2.32'], ['android-flervalg', '0.2.32'],
    ['ferdig-skjold-ring', '0.2.31'], ['profilmeny', '0.2.29'], ['android-avbryt-valg', '0.2.29'], ['tekst-i-bilder', '0.2.28'], ['oppdateringer', '0.2.27'], ['flyt-filmstripe', '0.2.27'], ['bilder-til-toppen', '0.2.26'], ['sveip-bildeinfo', '0.2.26'], ['dra-bildeinfo', '0.2.25'], ['iphone-bildeinfo', '0.2.24'], ['hurtigrulling', '0.2.23'], ['minnekort', '0.2.22'], ['motivsok', '0.2.21'],
    ['kart-android', '0.2.20'], ['backup-i-tidslinjen', '0.2.20'],
  ]);
  const tidligere = NYHETER.slice(35);
  assert.equal(tidligere[0]!.id, 'fortsett-backup');
  assert.equal(tidligere[0]!.versjon, '0.2.10');
  assert.equal(tidligere[1]!.id, 'raskere-blading');
  assert.equal(tidligere[1]!.versjon, '0.2.9');
  assert.equal(tidligere[2]!.id, 'android-faner');
  assert.equal(tidligere[2]!.versjon, '0.2.8');
  assert.equal(tidligere[3]!.id, 'android-backup-lesing');
  assert.equal(tidligere[3]!.versjon, '0.2.7');
  assert.equal(tidligere[4]!.id, 'backup-nettbytte');
  assert.equal(tidligere[4]!.versjon, '0.2.6');
  assert.equal(tidligere[5]!.id, 'bekreftet-backup');
  assert.equal(tidligere[5]!.versjon, '0.2.5');
  // Deretter favorittene i appvelgeren, delte lenker, filteret i Søk, «Del med en person», så filter og
  // sortering, låste mapper og delingen av selve filene.
  assert.equal(tidligere[6]!.id, 'appvelger-favoritter');
  assert.equal(tidligere[6]!.versjon, '0.2.3');
  assert.equal(tidligere[7]!.id, 'delt-lenke-side');
  assert.equal(tidligere[8]!.id, 'filter-i-sok');
  assert.equal(tidligere[8]!.tittel, 'Filter og sortering ligger nå i Søk');
  assert.equal(tidligere[9]!.id, 'del-med-person');
  assert.equal(tidligere[10]!.id, 'filter-og-sortering');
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
