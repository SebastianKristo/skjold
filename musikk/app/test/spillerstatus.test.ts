import test from 'node:test';
import assert from 'node:assert/strict';
import { spillerstatus } from '../src/skjold/spillerstatus.ts';

test('Valgt spiller følger lokal avspilling selv med gammel serverstatus', () => {
  assert.equal(spillerstatus({ playing: true }, true, false).status, 'Valgt');
  assert.equal(spillerstatus({ playing: false }, true, true).status, 'Spiller nå');
});

test('Frakoblede spillere får ikke aktiv markering', () => {
  for (const o of [{ connected: false }, { connected: true, tilgjengelig: false }]) {
    assert.deepEqual(spillerstatus({ ...o, playing: true }, false, true),
      { av: true, spiller: false, status: 'Frakoblet' });
  }
});

test('Andre spillere viser egen status', () => {
  assert.equal(spillerstatus({ connected: true }, false, true).status, 'Tilgjengelig');
  assert.equal(spillerstatus({ connected: true, playing: true }, false, false).status, 'Spiller nå');
});
