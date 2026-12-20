import { test } from 'node:test';
import assert from 'node:assert/strict';
import { punkt, kamera, kartRuter, startKart } from '../src/kartRuter.ts';

test('kart: verdensmidten, datolinjen og ytterkantene', () => {
  assert.deepEqual(punkt(0, 0), { x: 0.5, y: 0.5 });
  assert.equal(punkt(90, 0).y, 0);
  assert.deepEqual(kamera(-0.25, 2, 20), { x: 0.75, y: 1, z: 19 });
  assert.deepEqual(kartRuter(kamera(0, 0, 2), 256, 256).map(r => r.id), ['2/3/0', '2/0/0']);
});

test('kart: start med bilder i både nord og sør innenfor skjermen', () => {
  const k = startKart({ minLat: 58, maxLat: 70, minLon: 5, maxLon: 24 }, 390, 844);
  for (const p of [punkt(58, 5), punkt(70, 24)]) {
    assert.ok(Math.abs(k.x - p.x) * 256 * 2 ** k.z < 195);
    assert.ok(Math.abs(k.y - p.y) * 256 * 2 ** k.z < 422);
  }
  assert.equal(kartRuter(k, 0, 0).length, 0);
});
