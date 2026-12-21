import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kartVarme } from '../src/kartVarme.ts';

const kart = { latitude: 60, longitude: 10, longitudeDelta: 4 };
const m = { id: 'a', lat: 60, lon: 10 };
test('Kartet samler nærliggende bilder og beholder rekkefølgen og antallet', () => {
  const b = { ...m, id: 'b', lon: 10.001 };
  const c = { ...m, id: 'c', lat: 61 };
  const utsnitt = kartVarme([m, b, c], kart, 400, 200);
  assert.deepEqual(utsnitt.bilder, [m, b]);
  assert.equal(utsnitt.punkter.length, 1);
  assert.equal(utsnitt.punkter[0].antall, 2);
  assert.equal(utsnitt.punkter[0].bilde.id, 'a');
  assert.equal(utsnitt.punkter[0].y, 100);
  assert.equal(kartVarme([m, b], { ...kart, longitudeDelta: 0.001 }, 400, 200).bilder.length, 1);
});
test('Kartutsnitt over datolinjen viser bilder på begge sider', () => {
  const bilder = [m, { ...m, lon: 179.5 }, { ...m, lon: -179.5 }];
  const r = kartVarme(bilder, { ...kart, longitude: 180 }, 400, 200);
  assert.deepEqual(r.punkter.map(p => p.x), [150, 250]);
});
