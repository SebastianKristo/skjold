import test from 'node:test';
import assert from 'node:assert/strict';
import { hakk, klem, kunstSkala, pil, pilHint, velkomstMaal } from '../src/velkomst.ts';

test('Dra-knappen gir tre hakk og åpner innloggingen ved 80 %', () => {
  assert.deepEqual([0, 0.15, 0.16, 0.47, 0.48, 0.79, 0.8, 1].map(hakk), [0, 0, 1, 1, 2, 2, 3, 3]);
  assert.equal(klem(-1), 0);
  assert.equal(klem(2), 1);
});

test('Pilene viker etter tur og er borte når knappen er framme', () => {
  assert.deepEqual(pil(0, 0, 4), { flytt: 0, skala: 1, synlig: 1 });
  assert.ok(pil(0.2, 0, 4).synlig < 1);
  assert.equal(pil(0.2, 1, 4).synlig, 1);
  for (const nr of [0, 1, 2]) assert.ok(pil(1, nr, 4).synlig < 1e-9);
  assert.ok(Math.abs(pil(1, 2, 4).flytt - 8) < 1e-9);
});

test('Pilene blinker etter tur med 180 ms mellomrom', () => {
  assert.ok(Math.abs(pilHint(0, 0) - 0.42) < 1e-9);
  assert.ok(Math.abs(pilHint(0.16 * 2300, 0) - 1) < 1e-9);
  assert.ok(Math.abs(pilHint(0.16 * 2300 + 180, 1) - 1) < 1e-9);
  assert.ok(Math.abs(pilHint(1200, 0) - 0.42) < 1e-9);
  assert.ok(Math.abs(pilHint(0, 2) - 0.42) < 1e-9);
});

test('Kolonnen følger skjermen opp til Studio-bredden, også på Fold', () => {
  assert.equal(velkomstMaal(344, 882, false).kolonne, 344);
  assert.equal(velkomstMaal(690, 829, false).kolonne, 480);
  assert.equal(velkomstMaal(393, 852, false).felt, 0);
  assert.ok(Math.abs(velkomstMaal(393, 852, true).felt - 110 * 3.93) < 1e-9);
  // Liggende telefon: det fargede feltet tar ikke hele høyden.
  assert.ok(velkomstMaal(852, 393, true).felt <= 393 * 0.54 + 1e-9);
});

test('Bildene krymper når høyden er knapp, men ikke til ingenting', () => {
  assert.equal(kunstSkala(400, 3.93), 1);
  assert.ok(Math.abs(kunstSkala(120, 3.93) - 120 / (61 * 3.93)) < 1e-9);
  assert.equal(kunstSkala(10, 3.93), 0.35);
  assert.equal(kunstSkala(0, 3.93), 1);
});
