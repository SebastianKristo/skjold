import { test } from 'node:test';
import assert from 'node:assert/strict';
import { glimtKilde, glimtTreff, glimtSti } from '../src/glimtSok.ts';

test('Glimt bruker Bilder-ID og bevarer rekkefølge og videotid', () => {
  const treff = glimtTreff([
    { id: 'film', type: 'video', at: 73.25, why: 'tale', excerpt: 'Ved sjøen' },
    { id: 'bilde', type: 'image', at: 3, is_favorite: true },
    { id: '../mappe', type: 'image' },
    { id: 'start', type: 'video', at: 0 },
  ]);
  assert.deepEqual(treff.map(glimtSti), ['/bilde/film?t=73.25', '/bilde/bilde', '/bilde/start?t=0']);
  assert.equal(treff[0].utdrag, 'Ved sjøen');
  assert.equal(treff[1].isFavorite, true);
});

test('Et lokalt søk ser aldri ut som et svar fra Glimt', () => {
  assert.equal(glimtKilde({ tolket: 'Bergen', glimt: 'tolket' }), 'Glimt · Bergen');
  assert.equal(glimtKilde({ tolket: null, glimt: 'ikke-koblet' }), 'Lokalt søk · Glimt er ikke koblet til');
  assert.equal(glimtKilde({ tolket: null, glimt: 'svarte-ikke' }), 'Lokalt søk · Glimt svarte ikke');
  assert.equal(glimtKilde({ tolket: null, glimt: 'av' }), 'Lokalt søk');
  assert.equal(glimtKilde({}), 'Lokalt søk');
});
