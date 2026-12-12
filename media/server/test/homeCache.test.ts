import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cachedHome, clearHomeCache, markHomeStale } from '../src/homeCache.js';

test('Hjem-bufferen svarer fra bufferen og lager på nytt etter en endring', async () => {
  clearHomeCache();
  let n = 0;
  const make = async () => ++n;
  assert.equal(await cachedHome('u1', make), 1);
  assert.equal(await cachedHome('u1', make), 1, 'fersk: fra bufferen');
  markHomeStale('u2');
  assert.equal(await cachedHome('u1', make), 1, 'en annen brukers endring rører ikke u1');
  markHomeStale('u1');
  assert.equal(await cachedHome('u1', make), 2, 'egen endring: venter på ferske data');
  markHomeStale(null);
  assert.equal(await cachedHome('u1', make), 3, 'administrator-endring: alle lages på nytt');
});

test('en bygging som startet før en endring, regnes ikke som fersk', async () => {
  clearHomeCache();
  let n = 0;
  let release!: () => void;
  const slow = () => new Promise<number>((r) => (release = () => r(++n)));
  const first = cachedHome('u', slow);
  markHomeStale('u');
  release();
  assert.equal(await first, 1);
  assert.equal(await cachedHome('u', async () => ++n), 2, 'gammel bygging gir ny henting');
});
