import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beholdAapen, panelAndel } from '../src/backup/drag.ts';

test('backup: følger fingeren fra åpen eller lukket stilling uten å gå utenfor panelet', () => {
  assert.equal(panelAndel(0, 40, 100), 0.4);
  assert.equal(panelAndel(1, -60, 100), 0.4);
  assert.equal(panelAndel(0, -20, 100), 0);
  assert.equal(panelAndel(0, 180, 100), 1);
});

test('backup: slipp halvveis eller sveip raskt begge veier', () => {
  assert.equal(beholdAapen(0.35, 0), false);
  assert.equal(beholdAapen(0.55, 0), true);
  assert.equal(beholdAapen(0.16, 750), true);
  assert.equal(beholdAapen(0.85, -750), false);
});
