import test from 'node:test';
import assert from 'node:assert/strict';
import { erMusikkVindu } from '../src/musikkVindu.ts';

test('Bare Musikk-vinduet får skrivebordsinnloggingen', () => {
  assert.equal(erMusikkVindu({ __skjoldMac: { app: 'musikk' } }), true);
  for (const annet of [undefined, {}, { __skjoldMac: { app: 'bilder' } }, { __skjoldMac: {} }]) {
    assert.equal(erMusikkVindu(annet), false);
  }
});
