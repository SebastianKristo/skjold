import test from 'node:test';
import assert from 'node:assert/strict';
import { lesKvote, visKvote } from '../src/kvote.ts';

test('desimalkvoter vises slik de ble skrevet', () => {
  for (const s of ['0,1', '0,3', '1,5', '2', '10,25', '1000']) assert.equal(visKvote(lesKvote(s)), s);
});
test('komma og punktum gir samme grense', () => assert.equal(lesKvote('1,5'), lesKvote('1.5')));
test('tomt felt er ingen grense', () => { assert.equal(lesKvote('  '), null); assert.equal(visKvote(null), ''); });
test('ugyldige verdier avvises', () => {
  for (const s of ['0', '-1', 'abc', '1,2,3', '1e3', '99999999999999']) assert.equal(lesKvote(s), undefined, s);
});
test('en vilkårlig grense fra serveren endres ikke av å åpne vinduet', () => {
  for (const b of [1, 123_456_789, 5_000_000_000, 1024 ** 4 + 7]) assert.equal(lesKvote(visKvote(b)), b);
});
