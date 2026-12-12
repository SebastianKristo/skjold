import test from 'node:test';
import assert from 'node:assert/strict';
import { kommentarerPa, erKommentar } from '../src/kommentarer.mjs';

test('kommentarerPa gir alltid en liste', () => {
  assert.deepEqual(kommentarerPa(undefined), []);
  assert.deepEqual(kommentarerPa({}), []);
  assert.deepEqual(kommentarerPa({ comments: {} }), []);
  assert.deepEqual(kommentarerPa({ comments: 'tekst' }), []);
  const k = { id: 'a', text: 'Hei' };
  assert.deepEqual(kommentarerPa({ comments: [null, k, 3] }), [k]);
});

test('erKommentar kjenner igjen kommentarvarsler', () => {
  assert.equal(erKommentar({ kind: 'kommentar' }), true);
  assert.equal(erKommentar({ t: 'kommenterte: «Sjekk oppgave 2b»' }), true);
  assert.equal(erKommentar({ t: 'nevnte deg i «Elektriske kretser»' }), false);
  assert.equal(erKommentar({ t: 'delte «Øving 7» med deg' }), false);
  assert.equal(erKommentar(null), false);
});
