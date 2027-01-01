import { test } from 'node:test';
import assert from 'node:assert/strict';
import { kanSynge, vokalnivå, vokalFraY } from '../src/karaoke.ts';

test('bibliotekslyd og YouTube i egen spiller', () => {
  const t = { id: 'nd:1', sourceId: 'nd', title: 'Test', artist: 'Test' };
  assert.ok(kanSynge(t, false, false));
  assert.ok(!kanSynge(t, true, false));
  assert.ok(!kanSynge(t, false, true));
  assert.ok(!kanSynge(undefined, false, false));
  assert.ok(!kanSynge({ ...t, url: '/api/radio' }, false, false));
  assert.ok(!kanSynge({ ...t, id: 'youtube:123', sourceId: 'youtube' }, false, false));
  // Serveren henter lyden fra YouTube og demper vokalen der.
  assert.ok(kanSynge({ ...t, id: 'youtube:abcdefghijk', sourceId: undefined } as never, false, false));
});
test('hele prosent og trygg retur til originalen', () => {
  assert.deepEqual([-1, 0, 0.496, 1, 2, NaN].map(vokalnivå), [0, 0, 50, 100, 100, 100]);
});

test('loddrett vokalkontroll følger fingeren og stopper ved endene', () => {
  assert.deepEqual([-10, 0, 60, 90, 120, 170].map(y => vokalFraY(y, 120)), [100, 100, 50, 25, 0, 0]);
  assert.equal(vokalFraY(0, 0), 100);
  assert.equal(vokalFraY(NaN, 100), 100);
});

test('sangteksten fortsetter bak mikrofonen uten at toningen fanger trykk', async () => {
  const { readFileSync } = await import('node:fs');
  const spiller = readFileSync(new URL('../app/player.tsx', import.meta.url), 'utf8');
  const visning = spiller.slice(spiller.indexOf('function BigLyrics('), spiller.indexOf('function Sanglinjer('));
  assert.match(visning, /<Sanglinjer kompakt \/>\s*<LinearGradient pointerEvents="none"[\s\S]*bottom: 0[\s\S]*pointerEvents="box-none"[\s\S]*bottom: insets.bottom/);
  assert.doesNotMatch(visning, /marginBottom/);
});

test('iOS-spaken har en fast fot og kan velge hele vokalområdet', async () => {
  const { spakNivå, spakHøyde, spakFot } = await import('../src/karaoke.ts');
  const bane = spakHøyde - spakFot;
  assert.deepEqual([-4, 0, bane / 2, bane, spakHøyde].map(spakNivå), [100, 100, 50, 0, 0]);
});
