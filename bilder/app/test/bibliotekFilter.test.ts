// Tester for filtrene og sorteringen i Søk (ren logikk). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterForskyvning, antallTekst, beskrivelse, erAktiv, FILTRE, folgerDato, GAMMEL_NOKKEL, LAGRET_NOKKEL, normaliser, perDag, sorterTreff, SORTERINGER, sporring, STANDARD, startValg, treffPerManed, visFiltrert } from '../src/bibliotekFilterLogikk.ts';

test('alle filtrene og sorteringene eieren ba om finnes, i fast rekkefølge', () => {
  assert.deepEqual(FILTRE.map((f) => f.navn), ['Alle', 'Bilder', 'Videoer', 'Skjermbilder', 'Levende bilder', 'Selfier', 'Favoritter', 'RAW', 'Panorama', 'Uten sted']);
  assert.deepEqual(SORTERINGER.map((s) => s.navn), ['Nyeste først', 'Eldste først', 'Sist lagt til', 'Størrelse', 'Navn']);
});

test('lagret valg normaliseres (ukjent eller gammelt blir standard)', () => {
  assert.deepEqual(normaliser(null), STANDARD);
  assert.deepEqual(normaliser({ filter: 'screenshot', sortering: 'oldest' }), { filter: 'screenshot', sortering: 'oldest' });
  assert.deepEqual(normaliser({ filter: 'tull', sortering: 7 }), STANDARD);
});

test('standardvalgene sendes ikke til serveren', () => {
  assert.deepEqual(sporring(STANDARD), { filter: undefined, sort: undefined });
  assert.deepEqual(sporring({ filter: 'screenshot', sortering: 'size' }), { filter: 'screenshot', sort: 'size' });
});

test('aktivt filter, beskrivelse og antall', () => {
  assert.equal(erAktiv(STANDARD), false);
  assert.equal(erAktiv({ filter: 'all', sortering: 'oldest' }), true);
  assert.equal(beskrivelse(STANDARD), 'Alle, nyeste først');
  assert.equal(beskrivelse({ filter: 'screenshot', sortering: 'oldest' }), 'Skjermbilder, eldste først');
  assert.equal(beskrivelse({ filter: 'all', sortering: 'name' }), 'Navn');
  assert.equal(antallTekst(1, { filter: 'screenshot', sortering: 'newest' }), '1 skjermbilde');
  assert.equal(antallTekst(12, STANDARD), '12 objekter');
});

test('størrelse og navn følger ikke datoen; dager bare for tatt-dato', () => {
  assert.deepEqual(SORTERINGER.filter((s) => folgerDato(s.id)).map((s) => s.id), ['newest', 'oldest', 'added']);
  assert.deepEqual(SORTERINGER.filter((s) => perDag(s.id)).map((s) => s.id), ['newest', 'oldest']);
});

test('valget lagres under en ny nøkkel; det gamle fra Hjem tas ikke med', () => {
  assert.notEqual(LAGRET_NOKKEL, GAMMEL_NOKKEL);
  assert.equal(GAMMEL_NOKKEL, 'bilder.filter');
  assert.deepEqual(startValg(null), STANDARD);
  assert.deepEqual(startValg({ filter: 'raw', sortering: 'size' }), { filter: 'raw', sortering: 'size' });
  assert.deepEqual(startValg({ filter: 'tull' }), STANDARD);
});

test('Søk viser tidslinjen med filteret bare uten søkeord og med noe valgt', () => {
  assert.equal(visFiltrert(STANDARD, false), false);
  assert.equal(visFiltrert({ filter: 'screenshot', sortering: 'newest' }, false), true);
  assert.equal(visFiltrert({ filter: 'all', sortering: 'oldest' }, false), true);
  assert.equal(visFiltrert({ filter: 'screenshot', sortering: 'newest' }, true), false);
});

test('søketreff sorteres som valgt; «Nyeste først» beholder rekkefølgen fra serveren', () => {
  const liste = [
    { id: 'a', takenAt: '2024-05-01T10:00:00Z', fileName: 'b.jpg', fileSize: 300, addedAt: '2025-01-02T00:00:00Z' },
    { id: 'b', takenAt: '2023-01-01T10:00:00Z', fileName: 'C.jpg', fileSize: 100, addedAt: '2025-03-01T00:00:00Z' },
    { id: 'c', takenAt: '2025-07-01T10:00:00Z', fileName: 'a.jpg', fileSize: null, addedAt: null },
  ];
  const ids = (l: { id: string }[]) => l.map((x) => x.id);
  assert.deepEqual(ids(sorterTreff(liste, 'newest')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sorterTreff(liste, 'oldest')), ['b', 'a', 'c']);
  assert.deepEqual(ids(sorterTreff(liste, 'name')), ['c', 'a', 'b']);
  // Uten verdi (eldre server) står sist.
  assert.deepEqual(ids(sorterTreff(liste, 'size')), ['a', 'b', 'c']);
  assert.deepEqual(ids(sorterTreff(liste, 'added')), ['b', 'a', 'c']);
  assert.deepEqual(ids(liste), ['a', 'b', 'c'], 'lista endres ikke');
  assert.deepEqual(SORTERINGER.filter((s) => treffPerManed(s.id)).map((s) => s.id), ['newest', 'oldest']);
});

test('sorterTreff tåler rare verdier fra serveren (størrelse som tekst, navn som mangler)', () => {
  const liste = [
    { id: 'a', takenAt: '2026-01-01T00:00:00Z', fileName: null, fileSize: '300' as unknown as number },
    { id: 'b', takenAt: 'ikke en dato', fileName: 'B.jpg', fileSize: null },
    { id: 'c', takenAt: '2025-01-01T00:00:00Z', fileName: 'a.jpg', fileSize: 1000 },
  ];
  const ids = (l: { id: string }[]) => l.map((x) => x.id);
  assert.deepEqual(ids(sorterTreff(liste, 'size')), ['c', 'a', 'b']);
  assert.deepEqual(ids(sorterTreff(liste, 'name')), ['c', 'b', 'a']);
  assert.deepEqual(ids(sorterTreff(liste, 'oldest')), ['c', 'a', 'b']);
});

test('Fold viser hele Nyeste ved start og flytter raden bare for filtre utenfor vinduet', () => {
  assert.equal(filterForskyvning('all', 206, 660, 16), 0);
  assert.equal(filterForskyvning('all', 360, 320, 16), 0);
  assert.equal(filterForskyvning('video', 410, 660, 16), 0);
  assert.equal(filterForskyvning('live', 700, 660, 16), 56);
  assert.equal(filterForskyvning('live', 700, 800, 16), 0);
});
