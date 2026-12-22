import test from 'node:test';
import assert from 'node:assert/strict';
import { spillerRamme, synligMini, lukkSpiller, slippSpiller, sveipNed } from '../src/lukkSpiller.ts';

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

test('spilleren følger fingeren og lander på kapselen uten å gli forbi den', () => {
  for (const [width, height, x, y, w, h] of [[402, 874, 16, 742, 370, 48], [360, 800, 11, 626, 338, 64], [760, 840, 158, 730, 540, 64]]) {
    const bar = { x, y, w, h };
    assert.ok(synligMini(bar, width, height));
    assert.ok(!synligMini(bar, height, width));
    for (const dy of [0, 100, y, height]) {
      const start = Math.min(dy, y);
      assert.deepEqual(spillerRamme(width, height, bar, dy, 0), { left: 0, top: start, width, height });
      assert.equal(spillerRamme(width, height, bar, dy, 0.5).top, (start + y) / 2);
      assert.deepEqual(spillerRamme(width, height, bar, dy, 1), { left: x, top: y, width: w, height: h });
    }
  }
});
