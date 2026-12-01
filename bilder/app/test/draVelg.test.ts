// Tester for «dra for å velge» (treff, område, endringer og auto-rulling). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draEndringer, kantFart, modusFor, omradeIds, treffVed, type TreffRad } from '../src/draVelg.ts';

const RUTE = 100;
// Rad 1: dag med overskrift (40) og tre bilder. Rad 2: to dager på samme linje (mellomrom 14). Så en måned (62).
const rader: TreffRad[] = [
  { y: 0, h: 140, topp: 40, deler: [{ x: 0, ids: ['a', 'b', 'c'] }] },
  { y: 140, h: 100, topp: 0, deler: [{ x: 0, ids: ['d'] }, { x: 114, ids: ['e', 'f'] }] },
  { y: 302, h: 140, topp: 40, deler: [{ x: 0, ids: ['g', 'h', 'i', 'j'] }] },
];

test('dra-velg: finner bildet under fingeren ut fra layouten', () => {
  assert.equal(treffVed(rader, 50, 60, RUTE), 'a');
  assert.equal(treffVed(rader, 150, 139, RUTE), 'b');
  assert.equal(treffVed(rader, 299, 100, RUTE), 'c');
  assert.equal(treffVed(rader, 380, 100, RUTE), 'c', 'til høyre for siste bilde: siste i raden');
  assert.equal(treffVed(rader, -5, 100, RUTE), 'a', 'til venstre: første');
  assert.equal(treffVed(rader, 50, 150, RUTE), 'd');
  assert.equal(treffVed(rader, 104, 150, RUTE), 'd', 'i mellomrommet, nærmest forrige dag');
  assert.equal(treffVed(rader, 110, 150, RUTE), 'e', 'i mellomrommet, nærmest neste dag');
  assert.equal(treffVed(rader, 220, 200, RUTE), 'f');
  assert.equal(treffVed(rader, 380, 380, RUTE), 'j');
});

test('dra-velg: ingen treff over overskrifter og mellom rader', () => {
  assert.equal(treffVed(rader, 50, 10, RUTE), null, 'dagsoverskrift');
  assert.equal(treffVed(rader, 50, 260, RUTE), null, 'månedsoverskrift mellom radene');
  assert.equal(treffVed(rader, 50, -10, RUTE), null, 'over alt');
  assert.equal(treffVed(rader, 50, 900, RUTE), null, 'under alt');
  assert.equal(treffVed([], 0, 0, RUTE), null);
});

const rekke = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
const indeks = new Map(rekke.map((id, i) => [id, i]));

test('dra-velg: området går fra start til nå, begge veier', () => {
  assert.deepEqual(omradeIds(rekke, indeks, 'b', 'e'), ['b', 'c', 'd', 'e']);
  assert.deepEqual(omradeIds(rekke, indeks, 'e', 'b'), ['b', 'c', 'd', 'e']);
  assert.deepEqual(omradeIds(rekke, indeks, 'c', 'c'), ['c']);
  assert.deepEqual(omradeIds(rekke, indeks, 'c', 'borte'), []);
});

test('dra-velg: velger området og gir tilbake det som var før når du drar tilbake', () => {
  const grunnlag = new Set(['f']); // f var valgt før draget
  let valgt = new Set(['f', 'b']); // langt trykk på b
  const bruk = (e: { paa: string[]; av: string[] }) => {
    valgt = new Set(valgt);
    e.paa.forEach((id) => valgt.add(id));
    e.av.forEach((id) => valgt.delete(id));
  };
  // Dra fra b til g.
  let forrige = new Set(['b']);
  let nytt = omradeIds(rekke, indeks, 'b', 'g');
  let e = draEndringer(forrige, nytt, grunnlag, valgt, 'paa');
  assert.deepEqual(e, { paa: ['c', 'd', 'e', 'g'], av: [] }, 'f er valgt fra før og endres ikke');
  bruk(e);
  // Tilbake til d: e og g går av, f blir stående (var valgt før).
  forrige = new Set(nytt);
  nytt = omradeIds(rekke, indeks, 'b', 'd');
  e = draEndringer(forrige, nytt, grunnlag, valgt, 'paa');
  assert.deepEqual(e, { paa: [], av: ['e', 'g'] });
  bruk(e);
  assert.deepEqual([...valgt].sort(), ['b', 'c', 'd', 'f']);
  // Forbi start, oppover: a kommer med, c og d går av.
  forrige = new Set(nytt);
  nytt = omradeIds(rekke, indeks, 'b', 'a');
  e = draEndringer(forrige, nytt, grunnlag, valgt, 'paa');
  assert.deepEqual(e, { paa: ['a'], av: ['c', 'd'] });
});

test('dra-velg: starter du på et valgt bilde, avvelger draget', () => {
  const grunnlag = new Set(['b', 'c', 'd', 'g']);
  assert.equal(modusFor(true, grunnlag, 'c'), 'av');
  assert.equal(modusFor(true, grunnlag, 'e'), 'paa');
  assert.equal(modusFor(false, grunnlag, 'c'), 'paa', 'utenfor velg-modus velger draget alltid');
  // Langt trykk på c i velg-modus: c går av. Dra til e.
  const valgt = new Set(['b', 'd', 'g']);
  const e = draEndringer(new Set(['c']), omradeIds(rekke, indeks, 'c', 'e'), grunnlag, valgt, 'av');
  assert.deepEqual(e, { paa: [], av: ['d'] });
  // Tilbake til c: d får tilbake valget sitt.
  const valgt2 = new Set(['b', 'g']);
  assert.deepEqual(draEndringer(new Set(['c', 'd', 'e']), ['c'], grunnlag, valgt2, 'av'), { paa: ['d'], av: [] });
});

test('dra-velg: auto-rulling går fortere jo nærmere kanten', () => {
  assert.equal(kantFart(400, 800, 80, 1000), 0);
  assert.equal(kantFart(80, 800, 80, 1000), 0);
  assert.ok(kantFart(60, 800, 80, 1000) < 0, 'opp nær toppen');
  assert.ok(kantFart(10, 800, 80, 1000) < kantFart(60, 800, 80, 1000), 'fortere nærmere');
  assert.equal(kantFart(-50, 800, 80, 1000), -1000, 'aldri fortere enn maks');
  assert.ok(kantFart(750, 800, 80, 1000) > 0, 'ned nær bunnen');
  assert.equal(kantFart(800, 800, 80, 1000), 1000);
  assert.ok(kantFart(650, 800, 80, 1000, 200) > 0, 'større sone nederst');
});
