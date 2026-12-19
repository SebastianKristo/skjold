// Tester for sidepanelet på nettbrett (festede snarveier og sammenlagte seksjoner). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ipadTopp, lesSidepanel, STANDARD_FESTEDE, STANDARD_SIDEPANEL, veksle } from '../src/sidepanelLogikk.ts';

const KJENTE = ['favoritter', 'lagt-til', 'kart', 'personer', 'minner', 'redigert', 'sett'];

test('sidepanel: veksle legger til sist og tar bort', () => {
  assert.deepEqual(veksle(['a', 'b'], 'c'), ['a', 'b', 'c']);
  assert.deepEqual(veksle(['a', 'b', 'c'], 'b'), ['a', 'c']);
});

test('sidepanel: tomme eller ødelagte valg gir standarden', () => {
  assert.deepEqual(lesSidepanel(null, KJENTE), STANDARD_SIDEPANEL);
  assert.deepEqual(lesSidepanel('tull', KJENTE).festede, STANDARD_FESTEDE);
  assert.equal(lesSidepanel({ skjult: 'ja' }, KJENTE).skjult, false);
});

test('sidepanel: ukjente snarveier ryddes bort, rekkefølgen beholdes', () => {
  const v = lesSidepanel({ skjult: true, lukket: ['album', 3], festede: ['sett', 'borte', 'kart'] }, KJENTE);
  assert.equal(v.skjult, true);
  assert.deepEqual(v.lukket, ['album']);
  assert.deepEqual(v.festede, ['sett', 'kart']);
  assert.deepEqual(lesSidepanel({ festede: [] }, KJENTE).festede, [], 'alle tatt bort er et gyldig valg');
});

test('iPad gir fanene egen rad i smale vinduer og fjerner den når panelet er åpent', () => {
  assert.deepEqual(ipadTopp(834, false), { toRader: true, hoyde: 132 });
  assert.deepEqual(ipadTopp(1210, false), { toRader: false, hoyde: 80 });
  assert.equal(ipadTopp(834, true).toRader, false);
});
