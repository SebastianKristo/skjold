import test from 'node:test';
import assert from 'node:assert/strict';
import { lukkSpiller, slippSpiller, sveipNed } from '../src/lukkSpiller.ts';

test('direkteåpnet spiller erstattes med hjem, vanlig åpning beholder forrige side', () => {
  for (const historikk of [false, true]) {
    const kall: string[] = [];
    lukkSpiller({ canGoBack: () => historikk, back: () => kall.push('tilbake'), replace: sti => kall.push(sti) });
    assert.deepEqual(kall, [historikk ? 'tilbake' : '/']);
  }
});
test('Android lar kø, tekst og vannrett spoling være i fred', () => {
  assert.equal(sveipNed(4, 30, true), true);
  assert.equal(sveipNed(4, 30, false), false);
  assert.equal(sveipNed(50, 30, true), false);
  assert.equal(sveipNed(0, -20, true), false);
  assert.equal(slippSpiller(18, 2, 800), false);
  assert.equal(slippSpiller(48, 1, 800), true);
  assert.equal(slippSpiller(110, 0, 800), true);
  assert.equal(slippSpiller(66, 0, 400), true);
});
