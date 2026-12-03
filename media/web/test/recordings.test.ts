// Opptaksmaskinen: tidslinjen per dag, varighet, størrelse, plass og tidsrom (src/pages/recordings/model.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  commercialsText,
  dayLabel,
  durationText,
  groupByDay,
  manualWindow,
  perHourText,
  sizeText,
  spaceText,
  untilText,
  windowText,
} from '../src/pages/recordings/model.ts';

const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();

test('dagene i tidslinjen: «I dag», «I morgen», så ukedag og dato', () => {
  const now = at(2, 12);
  assert.equal(dayLabel(at(2, 23), now), 'I dag');
  assert.equal(dayLabel(at(3, 0, 30), now), 'I morgen');
  assert.equal(dayLabel(at(5, 19), now), 'Lørdag 5. des.');
  const g = groupByDay([{ start: new Date(at(3, 6)).toISOString() }, { start: new Date(at(2, 19)).toISOString() }, { start: new Date(at(2, 21)).toISOString() }], now);
  assert.deepEqual(g.map((x) => [x.label, x.items.length]), [['I dag', 2], ['I morgen', 1]]);
});

test('varighet, størrelse og «plass til ca. N timer»', () => {
  assert.equal(durationText(45 * 60), '45 min');
  assert.equal(durationText(3600), '1 t');
  assert.equal(durationText(5400), '1 t 30 min');
  assert.equal(sizeText(1_575_000_000), '1,6 GB');
  assert.equal(sizeText(850_000_000), '850 MB');
  assert.equal(sizeText(66e9), '66 GB');
  assert.equal(perHourText(1_575_000_000), '≈ 1,6 GB/t');
  assert.equal(spaceText(42, '720p'), 'Plass til ca. 42 timer i 720p');
  assert.equal(spaceText(0.5, '720p'), 'Plass til under én time i 720p');
  assert.equal(spaceText(null, '720p'), null);
});

test('tidsrom, manuelle vinduer over midnatt, nedtelling og reklame', () => {
  assert.equal(windowText('18:00', '23:59'), 'Kvelder (18:00–23:59)');
  assert.equal(windowText(null, null), 'Hele døgnet');
  assert.equal(windowText('22:00', '02:00'), '22:00–02:00');
  const w = manualWindow('2026-12-02', '23:30', '00:30');
  assert.equal(Date.parse(w.end) - Date.parse(w.start), 3600_000);
  assert.equal(untilText(new Date(at(2, 14, 14)).toISOString(), at(2, 12)), 'om 2 t 14 min');
  assert.equal(commercialsText({ status: 'done', count: 4 }), 'Reklame merket: 4 pauser');
  assert.equal(commercialsText({ status: 'done', count: 0 }), 'Ingen reklame funnet');
  assert.equal(commercialsText({ status: 'off', count: 0 }), null);
});

test('komprimering: ventet størrelse og status på opptaket', async () => {
  const { expectText, compressText } = await import('../src/pages/recordings/model.ts');
  assert.equal(expectText(840e6, 40 * 60), '≈ 560 MB for 40 min');
  assert.equal(expectText(1.5e9, 3600), '≈ 1,5 GB for 1 t');
  assert.equal(expectText(null, 60), '');
  assert.equal(compressText(null), null);
  assert.equal(compressText({ status: 'pending', progress: null, originalSize: null, size: null }), 'Venter på komprimering');
  assert.equal(compressText({ status: 'running', progress: 0.42, originalSize: null, size: null }), 'Komprimerer … 42 %');
  assert.equal(compressText({ status: 'done', progress: 1, originalSize: 2.1e9, size: 540e6 }), '2,1 GB → 540 MB');
  assert.equal(compressText({ status: 'failed', progress: null, originalSize: null, size: null }), 'Komprimeringen feilet – originalen er beholdt');
});
