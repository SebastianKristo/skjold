import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bildesteder, kartbilde, klodeZoom, kartRader, kartreise, horisont, kartpanel } from '../src/kartSteder.ts';

const a = { id: 'a', lat: 60, lon: 179.9 };
const b = { ...a, id: 'b', lon: -179.9 };
test('Nære bilder samles over rutegrensen og datolinjen og deles ved zoom', () => {
  const kart = (zoom: number) => bildesteder([a, b], m => ({ x: m === a ? 71 : 71 + zoom, y: 30 }));
  assert.deepEqual(kart(3).steder[0].bilder, [a, b]);
  assert.equal(kart(3).steder[0].forside, a);
  assert.equal(kart(90).steder.length, 2);
});
test('Skjulte bilder på baksiden utelates og samme posisjon beholder hele gruppen', () => {
  const data = Array.from({ length: 5000 }, (_, i) => ({ ...a, id: String(i) }));
  const kart = bildesteder([...data, b], m => m === b ? null : { x: 0, y: 0 });
  assert.equal(kart.steder.length, 1);
  assert.deepEqual(kart.synlige, data);
  assert.deepEqual(kart.steder[0].bilder, data);
  assert.deepEqual(bildesteder([], () => null).steder, []);
});
test('Beholder video, dato og favoritt i bildeviseren også med eldre servere uten metadata', () => {
  const video = { ...a, type: 'video' as const, durationMs: 1700, takenAt: '2026-03-01', isFavorite: true };
  assert.deepEqual(kartbilde(video), { ...video, isTrashed: false, isArchived: false });
  assert.equal(kartbilde(a).type, 'image');
});

test('Atmosfæren treffer jordkanten ved ulike breddegrader og skjermformater', () => {
  for (const [w, h] of [[390, 820], [1280, 680], [800, 800]]) {
    for (const lat of [-60, 0, 42, 65]) {
      const verden = 512 * 2 ** klodeZoom(w, h, lat);
      assert.ok(Math.abs(horisont(verden, lat, h * 1.5) - Math.min(w, h) * 0.42) < 0.001);
    }
  }
});

test('Sidepanelet vises ved byutsnitt med bilder og skjules når man zoomer ut', () => {
  assert.equal(kartpanel('venter', 9, 60, 289), 'venter');
  assert.equal(kartpanel('venter', 9.6, 60, 289), 'automatisk');
  assert.equal(kartpanel('venter', 10.6, 0, 289), 'automatisk');
  assert.equal(kartpanel('venter', 10, 60, 0), 'venter');
  assert.equal(kartpanel('automatisk', 9.3, 60, 0), 'automatisk');
  assert.equal(kartpanel('automatisk', 8, 60, 289), 'venter');
});

test('Manuell lukking varer til man zoomer ut igjen, manuelt åpnet panel blir stående', () => {
  assert.equal(kartpanel('lukket', 12, 60, 50), 'lukket');
  const ut = kartpanel('lukket', 7, 60, 500);
  assert.equal(ut, 'venter');
  assert.equal(kartpanel(ut, 10, 60, 50), 'automatisk');
  assert.equal(kartpanel('manuelt', 2, 60, 500), 'manuelt');
});

test('Kartreisen starter og lander mykt og tar like lang tid begge veier', () => {
  const { duration, easing } = kartreise(2, 11);
  assert.equal(duration, kartreise(11, 2).duration);
  assert.ok(duration > kartreise(2, 5).duration);
  assert.ok(kartreise(18, -2).duration <= 2400);
  assert.equal(easing(0), 0);
  assert.equal(easing(1), 1);
  assert.ok(easing(0.01) < 0.001 && easing(0.99) > 0.999);
  for (let i = 1; i <= 100; i++) assert.ok(easing(i / 100) > easing((i - 1) / 100));
});

test('Kartpanelet plasserer år og måneder på riktig rad, med udaterte bilder sist', () => {
  const ny = Array.from({ length: 4 }, (_, i) => ({ ...a, id: String(i), takenAt: '2026-01-01T00:01:00+02:00' }));
  const eldre = { ...b, takenAt: '2025-12-31' };
  const { rader, merker, total } = kartRader([a, eldre, ...ny], 100);
  assert.deepEqual(merker, [{ key: '2026-01', y: 0 }, { key: '2025-12', y: 244 }, { key: '', y: 388 }]);
  assert.deepEqual(rader.map(r => r.bilder.length), [3, 1, 1, 1]);
  assert.deepEqual(rader.flatMap(r => r.bilder), [...ny, eldre, a]);
  assert.equal(total, 532);
  assert.equal(kartRader([], 100).total, 0);
});
