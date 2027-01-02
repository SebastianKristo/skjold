import test from 'node:test';
import assert from 'node:assert/strict';
import { naaLayout } from '../src/naaLayout.ts';

test('Akkurat nå legger to spor under miksen på mobil', () => {
  assert.deepEqual(naaLayout(390, 40), { stablet:true, kort:358, kolonner:1, rader:2, høyde:144 });
});

test('Akkurat nå bruker tilgjengelig bredde på nettbrett og PC', () => {
  for (const [bredde, forventet] of [[768,1], [1024,2], [1920,4], [2400,5]]) {
    const { stablet, kort, kolonner, rader } = naaLayout(bredde, 40);
    assert.equal(stablet, false);
    assert.equal(kolonner, forventet);
    assert.equal(rader, 3);
    assert.ok(kort + kolonner * 300 <= bredde - 32);
  }
});

test('Korte mikser har ingen tomme kolonner med spor', () => {
  for (const n of [0,1,2,3,4,5,6,7,12,14,15]) {
    const { kolonner, rader } = naaLayout(2400,n);
    assert.ok(kolonner * rader >= n);
    if (n) assert.ok((kolonner - 1) * rader < n);
  }
});
