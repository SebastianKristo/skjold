import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ringAndel } from '../src/backup/ring.ts';

test('profilringen viser den nye køen og fylles helt først etter bekreftelse', () => {
  assert.equal(ringAndel(0, 0, 0, 1), 0);
  assert.equal(ringAndel(13, 13, 0, 0), 0);
  assert.equal(ringAndel(13, 7, 0.5, 0), 0.5);
  assert.equal(ringAndel(13, 7, 0, 0.5), 0.5);
  assert.ok(ringAndel(1, 1, 1, 0) < 1);
  assert.equal(ringAndel(1, 0, 0, 0.98), 1);
});
