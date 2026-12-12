// Systemalbumene fra telefonen får norske navn i appen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { albumNavn } from '../src/normalize.ts';

test('systemalbumene får norske navn', () => {
  assert.equal(albumNavn('Recents'), 'Nylige');
  assert.equal(albumNavn('Favorites'), 'Favoritter');
  assert.equal(albumNavn('Screenshots'), 'Skjermbilder');
  assert.equal(albumNavn('Live Photos'), 'Levende bilder');
  assert.equal(albumNavn('Camera Roll'), 'Kamerarull');
});

test('store og små bokstaver og mellomrom rundt teller ikke', () => {
  assert.equal(albumNavn('  recents '), 'Nylige');
  assert.equal(albumNavn('SCREENSHOTS'), 'Skjermbilder');
});

test('egne album og navn som bare ligner, står som de er', () => {
  assert.equal(albumNavn('Sommer i Lofoten'), 'Sommer i Lofoten');
  assert.equal(albumNavn('Recents 2024'), 'Recents 2024');
  assert.equal(albumNavn(''), '');
});
