import test from 'node:test';
import assert from 'node:assert/strict';
import { spillerAllerede } from '../src/hjemValg.ts';

test('Hjem åpner bare spilleren for samme sang fra samme kilde under avspilling', () => {
  const spor = { id: '1', sourceId: 'a' };
  assert.equal(spillerAllerede(true, spor, { ...spor }), true);
  assert.equal(spillerAllerede(true, spor, { ...spor, sourceId: 'b' }), false);
  assert.equal(spillerAllerede(true, spor, { ...spor, id: '2' }), false);
  assert.equal(spillerAllerede(false, spor, spor), false);
  assert.equal(spillerAllerede(true, undefined, spor), false);
});
