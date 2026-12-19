// Krasjloggen: hva som lagres om en feil, og teksten som kopieres (src/krasjloggLogikk.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { krasjTekst, lagKrasj, lesKrasj } from '../src/krasjloggLogikk.ts';

const NA = new Date('2026-12-14T12:00:00Z');

test('en vanlig feil gir navn, melding og de første linjene av stakken', () => {
  const e = new TypeError("Cannot read property 'length' of undefined");
  const k = lagKrasj(e, 'Søk', '0.2.1', 'ios', NA);
  assert.equal(k.navn, 'TypeError');
  assert.equal(k.melding, "Cannot read property 'length' of undefined");
  assert.equal(k.hvor, 'Søk');
  assert.equal(k.tid, '2026-12-14T12:00:00.000Z');
  assert.ok(k.stakk.split('\n').length <= 8);
  const t = krasjTekst(k);
  assert.ok(t.startsWith('Skjold Bilder 0.2.1 (ios), 2026-12-14T12:00:00.000Z, Søk\nTypeError: Cannot read'));
});

test('tåler alt som kastes: tekst, null og objekter', () => {
  assert.equal(lagKrasj('noe gikk galt', 'global', '1', 'android', NA).melding, 'noe gikk galt');
  assert.equal(lagKrasj(null, 'global', '1', 'android', NA).melding, 'null');
  assert.equal(lagKrasj(undefined, 'global', '1', 'android', NA).melding, 'undefined');
  assert.equal(lagKrasj({ kode: 3 }, 'global', '1', 'android', NA).melding, '{"kode":3}');
  const sirkel: Record<string, unknown> = {}; sirkel.meg = sirkel;
  assert.equal(lagKrasj(sirkel, 'global', '1', 'android', NA).navn, 'Feil');
});

test('lange meldinger kortes ned', () => {
  const k = lagKrasj(new Error('x'.repeat(5000)), 'rot', '1', 'ios', NA);
  assert.ok(k.melding.length <= 600);
  assert.ok(k.melding.endsWith('…'));
});

test('lesKrasj godtar bare en hel oppføring', () => {
  const k = lagKrasj(new Error('a'), 'rot', '1', 'ios', NA);
  assert.deepEqual(lesKrasj(JSON.parse(JSON.stringify(k))), k);
  assert.equal(lesKrasj(null), null);
  assert.equal(lesKrasj('tekst'), null);
  assert.equal(lesKrasj({ ...k, melding: 3 }), null);
});

test('TestFlight beholder funksjonsnavn og posisjon uten å gjenta melding og byggesti', () => {
  const e = new Error('Rullefeil');
  e.stack = 'Error: Rullefeil\n  at set (/Users/runner/Build/Produkter/main.jsbundle:18114:97)';
  const k = lagKrasj(e, 'global', '0.2.10', 'ios', NA);
  assert.equal(k.stakk, 'at set (main.jsbundle:18114:97)');
  assert.equal(krasjTekst(k).split('Rullefeil').length, 2);
});
