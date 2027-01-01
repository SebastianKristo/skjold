import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visPause } from '../src/pauseknapp.ts';

const lokal = { playing: false, output: null };
test('pause vises fra første trykk gjennom innlasting til lyden starter', () => {
  const første = visPause(lokal, true, true, true);
  assert.equal(første, true);
  assert.equal(visPause(lokal, første, true, true), true);
  assert.equal(visPause({ ...lokal, playing: true }, false, true, true), true);
});
test('pause under oppstart, avsluttet sang og ny tilkobling gir spill-knapp', () => {
  assert.equal(visPause(lokal, true, false, true), false);
  assert.equal(visPause(lokal, false, true, true), false);
  assert.equal(visPause({ ...lokal, reconnecting: true }, true, true, true), false);
});
test('nett og fjernspiller følger faktisk status', () => {
  assert.equal(visPause(lokal, true, true, false), false);
  assert.equal(visPause({ ...lokal, output: {} }, true, true, true), false);
  assert.equal(visPause({ playing: true, output: {} }, false, false, true), true);
});
