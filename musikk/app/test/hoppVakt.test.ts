// Kjør: node --experimental-strip-types --test test/*.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HoppVakt } from '../src/cast/hoppVakt.ts';

// Lyrion på nettet telefonen er på, som ikke får hentet sangene: index går 0 → 1 → 2 uten at noe spiller.
test('hoppvakten slår til når to sanger på rad hoppes over uten å spille', () => {
  const v = new HoppVakt();
  assert.equal(v.mat({ index: 0, positionSec: 0 }, 0), false);
  assert.equal(v.mat({ index: 1, positionSec: 0 }, 1500), false);
  assert.equal(v.mat({ index: 2, positionSec: 0 }, 3000), true);
});

test('flere sanger hoppet over mellom to avlesninger teller alle', () => {
  const v = new HoppVakt();
  v.mat({ index: 0, positionSec: 0 }, 0);
  assert.equal(v.mat({ index: 3, positionSec: 0 }, 2000), true);
});

test('sanger som spiller, og hopp du gjør selv, er ikke feil', () => {
  const v = new HoppVakt();
  v.mat({ index: 0, positionSec: 0 }, 0);
  v.mat({ index: 0, positionSec: 40 }, 2000);
  assert.equal(v.mat({ index: 1, positionSec: 0 }, 4000), false);
  v.manuell();
  v.mat({ index: 1, positionSec: 0 }, 4500);
  v.manuell();
  v.mat({ index: 2, positionSec: 0 }, 5000);
  v.manuell();
  assert.equal(v.mat({ index: 3, positionSec: 0 }, 5500), false);
});

test('gamle hopp (utenfor 30 sekunder) teller ikke', () => {
  const v = new HoppVakt();
  v.mat({ index: 0, positionSec: 0 }, 0);
  v.mat({ index: 1, positionSec: 0 }, 1000);
  assert.equal(v.mat({ index: 2, positionSec: 0 }, 60_000), false);
});
