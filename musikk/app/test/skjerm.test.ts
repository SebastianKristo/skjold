import test from 'node:test';
import assert from 'node:assert/strict';
import { skjermvalg } from '../src/skjold/skjerm.ts';

test('ukjent modell og manglende felt viser ingenting', () => {
  assert.deepEqual(skjermvalg(null), { lyd: [], skjerm: [], strom: [] });
  assert.deepEqual(skjermvalg({ product: 'esp', settings: { wake: true } }), skjermvalg(null));
  assert.deepEqual(skjermvalg({ product: 's1', settings: { off: 9, dim: '0', wake: 1 } }), skjermvalg(null));
});
test('Touch beholder eldre trykkelyd og viser bare egne valg', () => {
  const s = skjermvalg({ product: 'touch', settings: { tRole: 2, tLydP: -1, tIdle: 5, dim: 1, nightLight: true } });
  assert.deepEqual(s.skjerm.map(f => f.id), ['tRole', 'tIdle', 'tLydP']);
  assert.equal(s.skjerm[1].valg[5], 'Foto');
  assert.equal(s.skjerm[2].verdi, -1);
  assert.equal(s.strom.length, 0);
});
test('S1 beholder false og lysstyrker mellom trinn', () => {
  const s = skjermvalg({ product: 's1', settings: { clock: false, ledLevel: 37, nightLight: false, vmax: 3, tRole: 1 } });
  assert.deepEqual(s.skjerm.map(f => f.verdi), [false, 37]);
  assert.equal(s.skjerm[1].verdier.includes(37), true);
  assert.equal(s.strom[0].verdi, false);
  assert.equal(s.lyd[0].valg[3], '70');
});
test('Node beholder LED-formatet og Core viser ingen skjerm', () => {
  const settings = { ledMode: 'always', clock: true };
  assert.deepEqual(skjermvalg({ product: 'node', settings }).skjerm[1].verdier, ['press', 'always', 'off']);
  assert.deepEqual(skjermvalg({ product: 'node', settings: { ledMode: 0 } }).skjerm[0].verdier, [0, 1, 2]);
  assert.equal(skjermvalg({ product: 'core', settings }).skjerm.length, 0);
});
