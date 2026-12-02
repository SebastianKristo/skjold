// Kjør med `npm test` (Node fjerner TypeScript-typene selv).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { episodeName, episodeTitle, isGenericEpisodeTitle } from '../src/utils/episodeTitle.ts';

test('nummer først, så navnet', () => {
  assert.equal(episodeTitle({ title: 'Brevet', episodeNumber: 3 }), '3. Brevet');
  assert.equal(episodeTitle({ title: 'Brevet', episodeNumber: 3, titleIsGeneric: false }), '3. Brevet');
  assert.equal(episodeTitle({ title: 'A / B', episodeNumber: 1, episodeEnd: 2 }), '1–2. A / B');
});

test('generisk navn gir bare «Episode N», aldri «3. Episode 3»', () => {
  assert.equal(episodeTitle({ title: 'Episode 3', episodeNumber: 3 }), 'Episode 3');
  assert.equal(episodeTitle({ title: 'Episode 3', episodeNumber: 3, titleIsGeneric: true }), 'Episode 3');
  assert.equal(episodeTitle({ title: 'Del 3', episodeNumber: 3 }), 'Episode 3');
  assert.equal(episodeTitle({ title: '', episodeNumber: 4 }), 'Episode 4');
  assert.equal(episodeTitle({ title: 'Pilot', episodeNumber: null }), 'Pilot');
});

test('serverens flagg vinner over regelen lokalt', () => {
  assert.equal(isGenericEpisodeTitle({ title: 'Episode 3', titleIsGeneric: false }), false);
  assert.equal(isGenericEpisodeTitle({ title: 'Ep. 2' }), true);
  assert.equal(episodeName({ title: 'Episode 3' }), null);
  assert.equal(episodeName({ title: ' Brevet ' }), 'Brevet');
});
