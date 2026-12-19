import test from 'node:test';
import assert from 'node:assert/strict';
import { fangTopp, motstand, TERSKEL, volumtikk } from '../src/skjold/drag.ts';

test('Motstand lar oppdateringsdrag passere og flater ut ved terskelen', () => {
  assert.equal(motstand(-10), 0);
  assert.equal(motstand(0), 0);
  assert.ok(motstand(20) > 0 && motstand(20) < 20);
  assert.ok(motstand(20) < motstand(TERSKEL));
  assert.equal(motstand(TERSKEL + 40), motstand(TERSKEL));
});

test('Volum gir tikk i begge retninger uten å vibrere ved små eller raske bevegelser', () => {
  assert.equal(volumtikk(10, 12, 100), false);
  assert.equal(volumtikk(10, 13, 54), false);
  assert.equal(volumtikk(10, 13, 55), true);
  assert.equal(volumtikk(10, 7, 55), true);
});

test('Spilleren flytter seg stadig mindre fram mot kneppet', () => {
  const synlig = (y: number) => y - motstand(y);
  assert.ok(synlig(TERSKEL) < TERSKEL * 0.2);
  assert.ok(synlig(TERSKEL) - synlig(TERSKEL / 2) < synlig(TERSKEL / 2));
});

test('spilleren trekkes til toppen bare på vei opp i siste del av rullingen', () => {
  assert.equal(fangTopp(TERSKEL, TERSKEL + 12), true);
  assert.equal(fangTopp(52, 420), true);
  assert.equal(fangTopp(TERSKEL + 1, 420), false);
  assert.equal(fangTopp(75, 43), false);
  assert.equal(fangTopp(75, 75), false);
  assert.equal(fangTopp(0, 34), false);
  assert.equal(fangTopp(-10, 20), false);
});
