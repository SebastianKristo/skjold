import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kartVarme, kartIndeks, kartFlytting, trengerNyttLag, KART_MARGIN } from '../src/kartVarme.ts';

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

test('flyttet varmelag treffer som ny beregning ved panorering og zoom over datolinjen', () => {
  const fra = { ...kart, longitude: 179.7 };
  const til = { latitude: 60.1, longitude: -179.8, longitudeDelta: 2.8 };
  const data = kartIndeks([{ ...m, lon: -179.9 }]);
  const foer = data(fra, 400, 300).punkter[0];
  const etter = data(til, 400, 300).punkter[0];
  const { x, y, skala } = kartFlytting(fra, til, 400);
  assert.ok(Math.abs(200 + (foer.x - 200) * skala + x - etter.x) < 1e-8);
  assert.ok(Math.abs(150 + (foer.y - 150) * skala + y - etter.y) < 1e-8);
});

test('varmelaget kan vise nye steder langs kanten uten å telle skjulte bilder', () => {
  const utenfor = { ...m, lon: 12.01 };
  const innenfor = { ...m, id: 'b', lon: 11.99 };
  const beregn = kartIndeks([utenfor, innenfor]);
  const lag = beregn(kart, 400, 300, KART_MARGIN);
  assert.equal(lag.punkter.length, 2);
  assert.deepEqual(lag.bilder, [innenfor]);
  assert.deepEqual(beregn({ ...kart, longitude: 10.2 }, 400, 300).bilder, [utenfor, innenfor]);
});

test('11 427 bilder kan følge korte drag i 120 steg uten å bygge om laget', () => {
  const data = Array.from({ length: 11427 }, (_, i) => ({ ...m, id: String(i), lon: 9 + (i % 200) / 100 }));
  const beregn = kartIndeks(data);
  for (let i = 1; i <= 120; i++) {
    assert.equal(trengerNyttLag(kart, { ...kart, longitude: 10 + i / 240 }, 402, 459), false);
  }
  assert.equal(trengerNyttLag(kart, { ...kart, longitude: 11 }, 402, 459), true);
  assert.equal(trengerNyttLag(kart, { ...kart, longitudeDelta: 2 }, 402, 459), true);
  assert.equal(trengerNyttLag(kart, { ...kart, longitudeDelta: 7 }, 402, 459), true);
  const lag = beregn({ ...kart, longitude: 10.5 }, 402, 459, KART_MARGIN);
  assert.equal(lag.bilder.length, 11427);
  assert.equal(lag.punkter.reduce((sum, p) => sum + p.antall, 0), 11427);
});
