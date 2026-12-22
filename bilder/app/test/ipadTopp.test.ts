import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ipadTopp, ipadSnarvei } from '../src/ipadTopp.ts';

test('iPad reserverer plass til fanene ved rotasjon og endring av vindusbredde', () => {
  for (const width of [700, 759]) assert.deepEqual(ipadTopp(width), { toRader: true, hoyde: 132 });
  for (const width of [760, 768, 834, 949, 950, 1024, 1210]) assert.deepEqual(ipadTopp(width), { toRader: false, hoyde: 80 });
});

test('alle fem snarveiene fyller radene i delt visning, stående og liggende', () => {
  for (const bredde of [700, 834, 950, 1210, 1366]) {
    const plass = bredde - 32;
    const ruter = Array.from({ length: 5 }, (_, i) => ipadSnarvei(plass, i, 10));
    for (const rad of plass >= 900 ? [ruter] : [ruter.slice(0, 3), ruter.slice(3)]) {
      assert.ok(rad.every(b => b >= 170));
      assert.equal(rad.reduce((a, b) => a + b, 0) + (rad.length - 1) * 10, plass);
    }
  }
});
