import test from 'node:test';
import assert from 'node:assert/strict';
import { favoritter, stripeFarge } from '../src/skjold/tilbehor.ts';

test('beholder kanalnummer selv ved tomme plasser og utelater adresser', () => {
  assert.deepEqual(favoritter({ items: [null, {n: 0}, {n: 4, title: ' Jazz ', url: 'utelates'}, {n: 50, title: ''}] }),
    [{n: 4, title: 'Jazz'}, {n: 50, title: 'Kanal 50'}]);
  assert.deepEqual(favoritter(null), []);
});
test('farge til Touch krever seks heksadesimale tegn', () => {
  assert.equal(stripeFarge(' f0c46a '), '#F0C46A');
  assert.equal(stripeFarge('#12345Z'), null);
  assert.equal(stripeFarge('123'), null);
});
