// Tester for rullingen i tidslinjen (anker, anslag og én oppdatering per frame). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ankerFor, anslattHoyde, lagFrameKo, merkeVed, posisjonFor } from '../src/rulling.ts';

const merker = [{ key: '2026-11', y: 100 }, { key: '2026-10', y: 600 }, { key: '2026-09', y: 1600 }];

test('rulling: finner måneden du står i', () => {
  assert.equal(merkeVed(merker, 0), -1, 'over første måned');
  assert.equal(merkeVed(merker, 100), 0);
  assert.equal(merkeVed(merker, 599), 0);
  assert.equal(merkeVed(merker, 600), 1);
  assert.equal(merkeVed(merker, 5000), 2);
});

test('rulling: det du ser, står fast når en måned over deg får ny høyde', () => {
  const a = ankerFor(merker, 2600, 1100);
  assert.deepEqual(a, { key: '2026-10', andel: 0.5 });
  assert.equal(ankerFor(merker, 2600, 20), null, 'øverst flyttes ingenting');
  // November ble 300 høyere da den ble lastet: oktober starter nå på 900.
  const nye = [{ key: '2026-11', y: 100 }, { key: '2026-10', y: 900 }, { key: '2026-09', y: 1900 }];
  assert.equal(posisjonFor(nye, 2900, 800, a!), 1400);
  // Oktober selv ble lavere: samme andel av måneden.
  const lavere = [{ key: '2026-11', y: 100 }, { key: '2026-10', y: 600 }, { key: '2026-09', y: 1200 }];
  assert.equal(posisjonFor(lavere, 2200, 800, a!), 900);
  assert.equal(posisjonFor(nye, 2900, 800, { key: 'borte', andel: 0 }), null);
  // Aldri forbi bunnen.
  assert.equal(posisjonFor(merker, 1700, 800, { key: '2026-09', andel: 1 }), 900);
});

test('rulling: anslaget tar med halvfulle rader når hver dag har egne rader', () => {
  const flat = anslattHoyde(40, 4, 100, 40, true, false);
  const egne = anslattHoyde(40, 4, 100, 40, true, true);
  assert.equal(flat, 10 * 100 + 6 * 40);
  assert.ok(egne > flat);
  assert.equal(anslattHoyde(8, 4, 100, 40, false, true), 200, 'uten dager: bare rader');
});

test('rulling: mange bevegelser blir én per frame, og den siste vinner', () => {
  const kjort: number[] = [];
  const frames: (() => void)[] = [];
  const ko = lagFrameKo<number>((v) => kjort.push(v), (cb) => frames.push(cb));
  ko.legg(1); ko.legg(2); ko.legg(3);
  assert.equal(frames.length, 1);
  assert.deepEqual(kjort, []);
  frames.shift()!();
  assert.deepEqual(kjort, [3]);
  ko.legg(4);
  ko.kjor(); // fingeren slippes: med en gang
  assert.deepEqual(kjort, [3, 4]);
  frames.shift()!();
  assert.deepEqual(kjort, [3, 4], 'ingen dobbel kjøring');
  ko.legg(5); ko.avbryt(); frames.shift()!();
  assert.deepEqual(kjort, [3, 4]);
});
