import test from 'node:test';
import assert from 'node:assert/strict';
import { SORTS, sorteringsvalg } from '../src/spillelisteSortering.ts';

test('iOS markerer ett valg og beholder samme ikon på alle seks rader', () => {
  const valg = sorteringsvalg('custom', true);
  assert.deepEqual(valg.map(x => x.key), ['custom', 'recent', 'title', 'artist', 'album', 'duration']);
  assert.equal(new Set(valg.map(x => x.icon)).size, 6);
  for (const { key } of SORTS) {
    const rader = sorteringsvalg(key, true);
    assert.deepEqual(rader.filter(x => x.active).map(x => x.key), [key]);
    assert.deepEqual(rader.map(x => x.icon), valg.map(x => x.icon));
  }
});

test('Android og web beholder haken som eneste radikon', () => {
  const valg = sorteringsvalg('artist', false);
  assert.deepEqual(valg.map(x => x.icon), [undefined, undefined, undefined, 'check', undefined, undefined]);
});
