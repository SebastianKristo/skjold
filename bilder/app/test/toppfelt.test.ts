// Tester for frem og tilbake i toppfeltet på iPad (oppsettet fra Filer-appen). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { besok, forrige, kanFrem, kanTilbake, neste, sideNokkel, TOM_HISTORIKK } from '../src/toppfeltLogikk.ts';

test('toppfelt: adressen har parameterne i fast rekkefølge, uten dem som står i stien', () => {
  assert.equal(sideNokkel('/album/abc', { id: 'abc' }), '/album/abc');
  assert.equal(sideNokkel('/sted/Oslo', { city: 'Oslo', b: '2', a: '1' }), '/sted/Oslo?a=1&b=2');
  assert.equal(sideNokkel('/', {}), '/');
});

test('toppfelt: tilbake og frem', () => {
  let h = TOM_HISTORIKK;
  for (const s of ['/', '/album', '/album/abc']) h = besok(h, s);
  assert.equal(kanTilbake(h), true);
  assert.equal(forrige(h), '/album');
  h = besok(h, '/album');
  assert.equal(kanFrem(h), true);
  assert.equal(neste(h), '/album/abc');
  h = besok(h, '/samlinger');
  assert.deepEqual(h.liste, ['/', '/album', '/samlinger']);
  assert.equal(kanFrem(h), false);
});
