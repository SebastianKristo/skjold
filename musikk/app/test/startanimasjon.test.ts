import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glod, INN, LAG, myk, plassering, ROLIG_UT, skala, tekst, UT } from '../src/startanimasjon.ts';
import { MUSIC_START } from '../src/logos.ts';

test('Skjoldet har samme mål som systemets startbilde og lander før uttoning', () => {
  assert.equal(INN + UT, 1350);
  assert.equal(ROLIG_UT, 180);
  assert.ok(Math.abs(skala(0, 0) * 1.36 - .884) < 1e-9);
  assert.equal(skala(310, 0), 1.045);
  assert.ok(Math.abs(skala(486, 0) - 1) < 1e-9);
  assert.equal(myk(.5), .5);
  assert.ok(Math.abs(skala(INN, 1) - 1.08) < 1e-9);
  assert.equal(glod[0], 1);
  assert.equal(glod[37], .63 * .8);
  assert.equal(glod[100], 0);
});

test('Pilen og bølgene følger Musikk i Oppstart.html', () => {
  assert.equal(LAG.length, MUSIC_START.length);
  assert.equal(plassering(0, 0).opacity, 1);
  for (const [i, ms] of [[1, 135], [2, 195], [3, 255]]) {
    assert.equal(plassering(ms, i).opacity, 0);
    assert.equal(plassering(ms + 70, i).opacity, .5);
    assert.equal(plassering(ms + 140, i).opacity, 1);
    assert.equal(plassering(ms + 420, i).transform[3].scale, 1);
  }
  assert.equal(tekst(459), 0);
  assert.equal(tekst(607.5), .875);
  assert.equal(tekst(756), 1);
});
