import test from 'node:test';
import assert from 'node:assert/strict';
import { skala, blender, VARIGHET, UT } from '../src/oppstart.ts';

test('Oppstart lander, står stille og toner ut innen 1350 ms', () => {
  assert.equal(VARIGHET, 1350);
  for (const [t, s] of [
    [0, 0.65],
    [310, 1.045],
    [486, 1],
    [UT, 1],
    [1350, 1.08],
  ]) {
    assert.ok(Math.abs(skala(t) - s) < 1e-6);
  }
});
test('Fem blader åpnes fra midten etter 135 ms med 45 ms mellomrom', () => {
  [2, 1, 3, 0, 4].forEach((lag, i) => {
    const start = 135 + i * 45;
    assert.equal(blender(start, lag).synlig, 0);
    assert.ok(blender(start + 1, lag).synlig > 0);
    assert.ok(blender(start + 300, lag).posisjon > 1);
    assert.deepEqual(blender(start + 360, lag), { synlig: 1, posisjon: 1 });
  });
});

test('Bladene følger Studio: synlige etter 120 ms, litt forbi og så på plass', () => {
  // Gult blad (lag 2) starter ved 135 ms og bruker 360 ms.
  assert.ok(Math.abs(blender(135 + 60, 2).synlig - 0.5) < 1e-6);
  assert.equal(blender(135 + 120, 2).synlig, 1);
  assert.equal(blender(135, 2).posisjon, 0);
  const q = 0.5;
  assert.ok(Math.abs(blender(135 + 180, 2).posisjon - (1 - (1 - q) ** 2 * (1 - 2.2 * q))) < 1e-9);
  assert.ok(blender(135 + 200, 2).posisjon > 1.04);
  assert.deepEqual(blender(135 + 360, 2), { synlig: 1, posisjon: 1 });
});
