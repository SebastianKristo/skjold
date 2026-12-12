// «Fjern fra Nylig sett» (hiddenWatched.ts): bare «Nylig sett»-radene endres, og titler som sees igjen kommer tilbake.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-hidden-'));

const { filterHiddenWatched, hideWatched, unhideWatched, hasHiddenWatched } = await import('../src/hiddenWatched.js');

const card = (id: string, lastPlayedAt: string | null, showId: string | null = null) => ({ id, showId, userData: { lastPlayedAt } });
const rows = () => [
  { key: 'continue', title: 'Fortsett å se', items: [card('m1', '2026-12-01T10:00:00Z')] },
  { key: 'watched', title: 'Nylig sett', items: [card('m1', '2026-12-01T10:00:00Z'), card('m2', '2026-12-02T10:00:00Z')] },
  { key: 'watched-episodes', title: 'Nylig sette episoder', items: [card('e1', '2026-12-03T10:00:00Z', 's1'), card('e9', '2026-12-03T11:00:00Z', 's2')] },
];

test('fjerner bare fra «Nylig sett»-radene, for denne brukeren', () => {
  assert.equal(hasHiddenWatched('u1'), false);
  hideWatched('u1', ['m1'], new Date('2026-12-05T00:00:00Z'));
  const out = filterHiddenWatched('u1', rows());
  assert.deepEqual(out.find((r) => r.key === 'continue')!.items.map((i) => i.id), ['m1']);
  assert.deepEqual(out.find((r) => r.key === 'watched')!.items.map((i) => i.id), ['m2']);
  assert.deepEqual(filterHiddenWatched('u2', rows()).find((r) => r.key === 'watched')!.items.map((i) => i.id), ['m1', 'm2']);
});

test('en episode tar med seg serien, og tom rad faller bort', () => {
  hideWatched('u3', ['e1', 's1'], new Date('2026-12-05T00:00:00Z'));
  hideWatched('u3', ['e9', 's2'], new Date('2026-12-05T00:00:00Z'));
  const other = card('e2', '2026-12-04T09:00:00Z', 's1'); // eldre episode i samme serie
  const out = filterHiddenWatched('u3', [{ key: 'watched-episodes', title: 'Nylig sette episoder', items: [card('e1', '2026-12-03T10:00:00Z', 's1'), other, card('e9', '2026-12-03T11:00:00Z', 's2')] }]);
  assert.equal(out.length, 0);
});

test('sett igjen etter fjerningen: tittelen kommer tilbake', () => {
  hideWatched('u4', ['m1'], new Date('2026-12-05T00:00:00Z'));
  const seenAgain = [{ key: 'watched', title: 'Nylig sett', items: [card('m1', '2026-12-06T20:00:00Z')] }];
  assert.deepEqual(filterHiddenWatched('u4', seenAgain)[0]!.items.map((i) => i.id), ['m1']);
  // uten tidspunkt holdes den skjult, til motoren melder at den er sett igjen
  const noDate = [{ key: 'watched', title: 'Nylig sett', items: [card('m1', null)] }];
  assert.equal(filterHiddenWatched('u4', noDate).length, 0);
  unhideWatched('u4', ['m1']);
  assert.equal(filterHiddenWatched('u4', noDate).length, 1);
});
