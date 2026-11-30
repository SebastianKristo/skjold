// «Godkjenn innlogging»: tolking av svarene fra serveren, koden og hvor ofte appen spør.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nesteSporring, normGodkjenn, normKoble, nyeForesporsler, rensKode } from '../src/godkjennLogikk.ts';

test('godkjenn: svaret fra serveren', () => {
  const s = normGodkjenn({ ventende: [{ rid: 'r1', navn: 'Safari på iPad', sted: 'Oslo, NO', t: 1, valg: [12, '34', 56] }, { rid: '', valg: [1] }, { rid: 'r3', valg: [] }] });
  assert.deepEqual(s, { ventende: [{ rid: 'r1', navn: 'Safari på iPad', sted: 'Oslo, NO', t: 1, valg: [12, 34, 56] }], trengerNyInnlogging: false, tilgjengelig: true });
  assert.deepEqual(normGodkjenn({ ventende: [], trengerNyInnlogging: true, tilgjengelig: false }), { ventende: [], trengerNyInnlogging: true, tilgjengelig: false });
  assert.deepEqual(normGodkjenn(null).ventende, []);
});

test('godkjenn: hvor ofte appen spør', () => {
  assert.equal(nesteSporring(null), 30_000);
  assert.equal(nesteSporring({ ventende: [], trengerNyInnlogging: true, tilgjengelig: true }), 60_000);
  assert.equal(nesteSporring({ ventende: [], trengerNyInnlogging: false, tilgjengelig: true }), 12_000);
  assert.equal(nesteSporring(normGodkjenn({ ventende: [{ rid: 'r', valg: [1, 2, 3] }] })), 4_000);
});

test('godkjenn: nye forespørsler gir vinduet én gang', () => {
  const a = normGodkjenn({ ventende: [{ rid: 'a', valg: [1, 2, 3] }] });
  const ab = normGodkjenn({ ventende: [{ rid: 'a', valg: [1, 2, 3] }, { rid: 'b', valg: [4, 5, 6] }] });
  assert.deepEqual(nyeForesporsler(null, a, []).map((x) => x.rid), ['a']);
  assert.deepEqual(nyeForesporsler(a, ab, []).map((x) => x.rid), ['b']);
  assert.deepEqual(nyeForesporsler(a, ab, ['b']), []);
});

test('skriv inn kode', () => {
  assert.equal(rensKode('abcd efgh'), 'ABCD-EFGH');
  assert.equal(rensKode('ab-c'), 'ABC');
  assert.equal(rensKode('ABCDEFGHIJ'), 'ABCD-EFGH');
  const k = normKoble({ navn: 'Media hjemme', type: 'Skjold Media', adresser: ['http://192.168.1.20:7979'], innlogging: 1 }, 'ABCD-EFGH');
  assert.equal(k.kode, 'ABCD-EFGH'); assert.equal(k.innlogging, true); assert.equal(k.fjerntilgang, false);
});
