import test from 'node:test';
import assert from 'node:assert/strict';
import { feltHandling } from '../src/feltSynk.mjs';

test('mens du skriver, skrives ikke feltet over med eldre tekst fra appen', () => {
  // iPhone: autokorrektur/ordforslag har lagt til « verden» i feltet, appen har ikke fått det ennå
  assert.equal(feltHandling({ fokus: true, dom: 'Hei verden', tekst: 'Hei', vist: 'Hei' }), 'send');
});

test('lik tekst: ingenting skjer', () => {
  assert.equal(feltHandling({ fokus: true, dom: 'Hei', tekst: 'Hei', vist: 'Hei' }), 'ingen');
  assert.equal(feltHandling({ fokus: false, dom: 'Hei', tekst: 'Hei', vist: null }), 'ingen');
});

test('tekst endret utenfra (angre, tekststil, annen enhet) skrives inn, også med fokus', () => {
  assert.equal(feltHandling({ fokus: true, dom: 'Hei verden', tekst: 'Hei', vist: 'Hei verden' }), 'skriv');
  assert.equal(feltHandling({ fokus: true, dom: 'abc', tekst: '**abc**', vist: 'abc' }), 'skriv');
});

test('uten fokus følger feltet alltid appen', () => {
  assert.equal(feltHandling({ fokus: false, dom: 'Gammel', tekst: 'Ny', vist: 'Ny' }), 'skriv');
  assert.equal(feltHandling({ fokus: false, dom: '', tekst: 'Ny', vist: null }), 'skriv');
});
