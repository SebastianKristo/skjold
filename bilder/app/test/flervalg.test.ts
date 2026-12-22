import { test } from 'node:test';
import assert from 'node:assert/strict';
import { select } from '../src/store.ts';

test('Langtrykk og deretter avhuking av siste bilde lukker flervalg', () => {
  select.start('a');
  select.toggle('a');
  assert.equal(select.state().active, false);
  assert.deepEqual(select.ids(), []);
});

test('Velg kan åpnes tomt, og flervalg fortsetter så lenge ett bilde står igjen', () => {
  select.start();
  assert.equal(select.state().active, true);
  select.setMany(['a', 'b'], true);
  select.toggle('a');
  assert.equal(select.state().active, true);
  select.setMany(['b'], false);
  assert.equal(select.state().active, false);
});

test('Dra for å velge bytter utvalget samlet og avslutter ved siste hake', () => {
  select.start('a');
  select.endre(['b'], ['a']);
  assert.equal(select.state().active, true);
  select.endre([], ['b']);
  assert.equal(select.state().active, false);
});
