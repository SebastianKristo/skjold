// Tester for filtrene og sorteringen over rutenettet (ren logikk). Kjøres med npm test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { antallTekst, beskrivelse, erAktiv, FILTRE, folgerDato, normaliser, perDag, SORTERINGER, sporring, STANDARD } from '../src/bibliotekFilterLogikk.ts';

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
