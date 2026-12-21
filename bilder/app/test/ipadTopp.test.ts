import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ipadTopp } from '../src/ipadTopp.ts';

test('iPad reserverer plass til fanene ved rotasjon og endring av vindusbredde', () => {
  for (const width of [834, 949]) assert.deepEqual(ipadTopp(width), { toRader: true, hoyde: 132 });
  for (const width of [950, 1024, 1210]) assert.deepEqual(ipadTopp(width), { toRader: false, hoyde: 80 });
});
