import { test } from 'node:test';
import assert from 'node:assert/strict';
import { klypeNivaa, klypePosisjon } from '../src/klyp.ts';

test('klyp fra tre til fem kolonner og tilbake uten mellomstopp', () => {
  const n = [2, 3, 4, 5, 6, 7];
  assert.equal(klypeNivaa(n, 1, 0.6), 3);
  assert.equal(klypeNivaa(n, 3, 5 / 3), 1);
  assert.equal(klypeNivaa(n, 0, 2), 0);
  assert.equal(klypeNivaa(n, 5, 0.1), 5);
  assert.equal(klypeNivaa([3, 3, 5, 6], 1, 1.4), 1);
  assert.equal(klypeNivaa(n, 3, 1.04), 3);
});

test('samme del av bildet blir ved fingeren, avgrenset av toppen og bunnen', () => {
  assert.equal(klypePosisjon(800, 0.25, 80, 220, 1500), 600);
  assert.equal(klypePosisjon(80, 0.25, 80, 220, 1500), 0);
  assert.equal(klypePosisjon(1800, 0.25, 80, 220, 1500), 1500);
});
