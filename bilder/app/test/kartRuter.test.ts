import { test } from 'node:test';
import assert from 'node:assert/strict';
import { punkt, kamera, kartRuter, startKart, breddegrad, kameraFra, utsnittFra } from '../src/kartRuter.ts';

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

test('utsnittFra: kameraet gir samme utsnitt som systemkartet ville sagt', () => {
  const k = kamera(punkt(60.8, 10.7).x, punkt(60.8, 10.7).y, 9);
  const u = utsnittFra(k, 400, 600);
  assert.ok(Math.abs(u.latitude - 60.8) < 1e-9 && Math.abs(u.longitude - 10.7) < 1e-9);
  // 400 punkter av en verden på 256 · 2^9 punkter.
  assert.ok(Math.abs(u.longitudeDelta - 360 * 400 / (256 * 512)) < 1e-12);
  assert.ok(u.latitudeDelta > 0 && u.latitudeDelta < u.longitudeDelta * 1.5);
  assert.ok(Math.abs(breddegrad(punkt(-33.9, 0).y) + 33.9) < 1e-9);
});

test('utsnittFra og kameraFra går rundt', () => {
  for (const [lat, lon, z] of [[60.8, 10.7, 9], [-33.9, 151.2, 14], [0, -179.5, 3], [71, 25.8, 18]] as const) {
    const k = kamera(punkt(lat, lon).x, punkt(lat, lon).y, z);
    const tilbake = kameraFra(utsnittFra(k, 412, 700), 412);
    assert.equal(tilbake.z, z);
    assert.ok(Math.abs(tilbake.x - k.x) < 1e-9 && Math.abs(tilbake.y - k.y) < 1e-9);
  }
  // Et utsnitt som ikke treffer et helt zoomtrinn, får trinnet som viser hele utsnittet.
  assert.equal(kameraFra({ latitude: 60, longitude: 10, longitudeDelta: 1.0 }, 400).z, 9);
  assert.equal(kameraFra({ latitude: 60, longitude: 10, longitudeDelta: 400 }, 400).z, 1);
});

test('utsnittFra: et grep som pågår flytter og zoomer utsnittet', () => {
  const k = kamera(0.5, 0.5, 5);
  const ro = utsnittFra(k, 400, 600);
  // Dra kartet 256 punkter mot høyre: midten flytter seg én rute mot vest.
  const dratt = utsnittFra(k, 400, 600, 256, 0, 1);
  assert.ok(Math.abs(dratt.longitude - (ro.longitude - 360 / 32)) < 1e-9);
  assert.equal(dratt.longitudeDelta, ro.longitudeDelta);
  // Knip ut til dobbel størrelse: halve utsnittet, samme midte.
  const knepet = utsnittFra(k, 400, 600, 0, 0, 2);
  assert.ok(Math.abs(knepet.longitudeDelta - ro.longitudeDelta / 2) < 1e-12);
  assert.ok(Math.abs(knepet.longitude - ro.longitude) < 1e-9);
});
