import test from 'node:test';
import assert from 'node:assert/strict';
import { artistSok } from '../src/artistSok.ts';

const finn = artistSok(['Ole Paus Trio', 'Øystein', 'Ole Paus', 'Åse', 'Ære'].map(name => ({ id: name, name, sourceId: 'a' })));
test('eksakt navn før lengre treff, også mens du skriver', () => {
  assert.deepEqual(finn(' OLE  p ').map(a => a.name), ['Ole Paus', 'Ole Paus Trio']);
  assert.equal(finn('Ole Paus')[0]?.name, 'Ole Paus');
  assert.deepEqual(finn(''), []);
  assert.deepEqual(finn('z'), []);
});
test('norske bokstaver og avgrensning', () => {
  assert.equal(finn('oy')[0]?.name, 'Øystein');
  assert.equal(finn('ase')[0]?.name, 'Åse');
  assert.equal(finn('aere')[0]?.name, 'Ære');
  assert.equal(artistSok(Array(30).fill(finn('oy')[0]))('øy').length, 6);
});
