import { test } from 'node:test';
import assert from 'node:assert/strict';
import { systemAksent } from '../src/palettLogikk.ts';

test('Begge fanelinjer bruker samme Material-beholder og tilhørende kontrastfarge', () => {
  const f = systemAksent('#91DACA', '#123c36', '#aafeee');
  assert.equal(f?.accentSoft, '#123c36');
  assert.equal(f?.accentLight, '#aafeee');
  assert.equal(f?.accent, '#91DACA');
});

test('Bruk Skjold-farger når systemet mangler en farge', () => {
  for (const feil of [null, undefined, {}, '', 'red', '#xyzxyz']) {
    assert.equal(systemAksent('#80ff91', feil, '#affeee'), null);
  }
});
