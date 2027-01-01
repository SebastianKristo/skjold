import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { RING_COLORS, ringArcs, ringGap, ringInner, ringThickness, visRing } from '../src/skjoldRing.ts';

const skjold = { id: 1, ring: true };
const passord = { id: 1, ring: false };

test('ringen har målene fra fasiten', () => {
  for (const [px, tykk, luft, inni] of [[32, 2, 1.5, 25], [36, 2, 1.5, 29], [96, 5, 3, 80]])
    assert.deepEqual([ringThickness(px), ringGap(px), ringInner(px)], [tykk, luft, inni]);
});

test('fem buer på 65 grader, den første sentrert øverst', () => {
  const buer = ringArcs(36);
  assert.deepEqual(buer.map((b) => b.color), ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1']);
  assert.equal(RING_COLORS.length, 5);
  assert.deepEqual(buer.map((b) => b.rotate), [-122.5, -50.5, 21.5, 93.5, 165.5]);
  const [strek, tom] = buer[0].dash.split(' ').map(Number);
  assert.ok(Math.abs((strek / (strek + tom)) * 360 - 65) < 1e-9);
  assert.equal(buer[0].r, 17);
});

test('eget bilde: ring bare når økten er startet med Skjold', () => {
  assert.equal(visRing(skjold, skjold), true);
  assert.equal(visRing(passord, passord), false);
  // Feltet mangler, utlogget eller ukjent.
  assert.equal(visRing({ id: 1 }, { id: 1 }), false);
  assert.equal(visRing(skjold, null), false);
  assert.equal(visRing(null, skjold), false);
  // Bare nøyaktig true teller.
  assert.equal(visRing(skjold, { id: 1, ring: 'true' as never }), false);
});

test('brukerlisten: Skjold-kontoer har ring bare når egen økt er en Skjold-økt', () => {
  const kollega = { id: 2, ring: true }, lokal = { id: 3, ring: false };
  assert.equal(visRing(kollega, skjold), true);
  assert.equal(visRing(lokal, skjold), false);
  assert.equal(visRing({ id: 4 }, skjold), false);
  assert.equal(visRing(kollega, passord), false);
  // Din egen rad kommer fra listen, der `ring` bare sier at kontoen er koblet til Skjold.
  assert.equal(visRing({ id: 1, ring: true }, passord), false);
});

test('ingen skjerm slår på ringen selv', () => {
  const rot = new URL('../', import.meta.url);
  for (const mappe of ['src', 'app']) for (const fil of readdirSync(new URL(mappe + '/', rot), { recursive: true, encoding: 'utf8' })) {
    if (!fil.endsWith('.tsx')) continue;
    const kode = readFileSync(new URL(`${mappe}/${encodeURI(fil).replace(/\[/g, '%5B').replace(/\]/g, '%5D')}`, rot), 'utf8');
    assert.doesNotMatch(kode, /<Avatar\b[^>]*\sring\b/, fil);
    // SkjoldRing tegnes bare der useVisRing har svart.
    if (/<SkjoldRing\b/.test(kode)) assert.match(kode, /useVisRing\(/, fil);
  }
});
