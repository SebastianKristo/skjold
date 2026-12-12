// Bytte mellom smalt og bredt oppsett: hvilken side appen går tilbake til. Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sideEtterBytte } from '../src/bevarSideLogikk.ts';

test('forsiden trenger ingen navigering', () => {
  assert.equal(sideEtterBytte('/', {}), null);
  assert.equal(sideEtterBytte('', {}), null);
});

test('parametere som står i stien tas ikke med en gang til', () => {
  assert.deepEqual(sideEtterBytte('/album/abc', { id: 'abc' }), { pathname: '/album/abc', params: {} });
});

test('spørringen blir med', () => {
  assert.deepEqual(sideEtterBytte('/sok', { q: 'hund', tom: '' }), { pathname: '/sok', params: { q: 'hund' } });
});

test('flere ledd i stien (catch-all)', () => {
  assert.deepEqual(sideEtterBytte('/mappe/a/b', { sti: ['a', 'b'] }), { pathname: '/mappe/a/b', params: {} });
});
