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
test('Fem blader åpnes fra midten med 90 ms mellomrom', () => {
  [2, 1, 3, 0, 4].forEach((lag, i) => {
    assert.equal(blender(i * 90, lag).synlig, 0);
    assert.ok(blender(i * 90 + 1, lag).synlig > 0);
    assert.ok(blender(i * 90 + 300, lag).posisjon > 1);
    assert.deepEqual(blender(830, lag), { synlig: 1, posisjon: 1 });
  });
});
