import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flytt, gestvalg, grep, hel, klyp } from '../src/bildezoom.ts';

test('ett sammenhengende grep kan zoome flere ganger inn og ut rundt et punkt i bevegelse', () => {
  for (const width of [360, 720, 1024]) {
    const f = { width, height: 720, w: width, h: 720 };
    let u = hel;
    let fra = grep([{ x: 100, y: 330 }, { x: 200, y: 330 }]);
    for (const d of [110, 150, 220, 380, 250, 160, 100]) {
      const til = { x: 150 + (d - 100) / 10, y: 330, d };
      u = flytt(u, f, fra, til, klyp(u.s, fra.d, d, false));
      assert.ok(Math.abs(u.s - d / 100) < 1e-6);
      assert.ok(Math.abs((150 - width / 2) * u.s + u.x + width / 2 - til.x) < 1e-6);
      assert.ok(Math.abs(-30 * u.s + u.y + 360 - til.y) < 1e-6);
      fra = til;
    }
  }
});

test('Fold beholder grepet ved 1× til siste finger er løftet', () => {
  assert.equal(gestvalg(false, 1, false, 2), 'vent');
  assert.equal(gestvalg(false, 2, false, 0), 'zoom');
  assert.equal(gestvalg(true, 1, false, 145), 'zoom');
  assert.equal(gestvalg(true, 0, false, 145), 'slutt');
  assert.equal(gestvalg(false, 1, false, 15), 'sveip');
  assert.equal(gestvalg(false, 1, true, 15), 'zoom');
});

test('motstand ved grensen kan snus straks og fjernes ved redusert bevegelse', () => {
  const s = klyp(5, 100, 200, false);
  assert.ok(s > 5 && s <= 5.25);
  assert.ok(klyp(s, 200, 199, false) < s);
  assert.equal(klyp(1, 100, 50, true), 1);
  assert.equal(klyp(5, 100, 190, true), 5);
  assert.equal(klyp(2, 0, 40, false), 2);
});

test('panorering stopper ved bildekanten og etterlater ingen åpning', () => {
  const f = { width: 400, height: 800, w: 400, h: 200 };
  const fra = grep([{ x: 0, y: 0 }]);
  assert.deepEqual(flytt(hel, f, fra, { x: 400, y: 500, d: 0 }, 2), { s: 2, x: 200, y: 0 });
});
