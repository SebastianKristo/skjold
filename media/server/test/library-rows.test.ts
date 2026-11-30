// «Anbefalt»-radene på biblioteksidene: de rene valgene (sjangre, regissør, årstid) og A–Å-skinnen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-rows-'));

const { pickGenres, pickPerson, seasonalTheme, matchesTheme, uniqueBy, finishRows, ROW_LIMIT } = await import('../src/libraryRows.js');
const { letterOf, letterIndex } = await import('../src/util/letters.js');

const lib = [
  { name: 'Drama', count: 40 },
  { name: 'Action', count: 25 },
  { name: 'Komedie', count: 12 },
  { name: 'Western', count: 2 },
];

test('pickGenres: what the user watches most, recent titles weigh more', () => {
  const watched = [{ genres: ['Komedie'] }, { genres: ['Komedie', 'Action'] }, { genres: ['Drama'] }];
  assert.deepEqual(pickGenres(watched, lib), ['Komedie', 'Action']);
});

test('pickGenres: genres with too few titles are skipped, the largest fill in', () => {
  assert.deepEqual(pickGenres([{ genres: ['Western'] }], lib), ['Drama', 'Action']);
  assert.deepEqual(pickGenres([], lib, 3), ['Drama', 'Action', 'Komedie']);
  assert.deepEqual(pickGenres([], []), []);
});

test('pickPerson: a watched director with enough titles, else the one with most titles', () => {
  const library = [
    { id: 'n', name: 'Christopher Nolan', count: 6 },
    { id: 'v', name: 'Denis Villeneuve', count: 4 },
    { id: 'x', name: 'Én film', count: 1 },
  ];
  assert.deepEqual(pickPerson([{ id: 'v', name: 'Denis Villeneuve', count: 2 }], library), { id: 'v', name: 'Denis Villeneuve' });
  // watched, but only one title in the library → fallback
  assert.deepEqual(pickPerson([{ id: 'x', name: 'Én film', count: 1 }], library), { id: 'n', name: 'Christopher Nolan' });
  assert.equal(pickPerson([], [{ id: 'x', name: 'Én film', count: 2 }]), null);
});

test('seasonalTheme: Juletid from 20 November to 6 January, halloween in late October', () => {
  assert.equal(seasonalTheme(new Date(2026, 10, 19)), null);
  assert.equal(seasonalTheme(new Date(2026, 10, 20))?.key, 'juletid');
  assert.equal(seasonalTheme(new Date(2026, 11, 31))?.title, 'Juletid');
  assert.equal(seasonalTheme(new Date(2027, 0, 6))?.key, 'juletid');
  assert.equal(seasonalTheme(new Date(2027, 0, 7)), null);
  assert.equal(seasonalTheme(new Date(2026, 9, 31))?.key, 'halloween');
  assert.equal(seasonalTheme(new Date(2026, 6, 1)), null);
});

test('matchesTheme: Christmas words in title/overview, genres or tags – whole words only', () => {
  const jul = seasonalTheme(new Date(2026, 11, 1))!;
  assert.ok(matchesTheme(jul, { title: 'Home Alone', overview: 'A boy is left home at Christmas.' }));
  assert.ok(matchesTheme(jul, { title: 'Reisen til julestjernen' }));
  assert.ok(matchesTheme(jul, { title: 'Snekker Andersen og Julenissen' }));
  assert.ok(matchesTheme(jul, { title: 'Love Actually', tags: ['christmas'] }));
  assert.ok(matchesTheme(jul, { title: 'Noe', genres: ['Holiday'] }));
  assert.ok(!matchesTheme(jul, { title: 'Julie & Julia', overview: 'Cooking in July.' }));
  assert.ok(!matchesTheme(jul, { title: 'Heat', genres: ['Action'] }));
});

test('uniqueBy and finishRows: one per show, empty rows dropped, rows capped', () => {
  assert.deepEqual(uniqueBy([{ s: 'a' }, { s: 'b' }, { s: 'a' }, { s: null }], (x) => x.s).map((x) => x.s), ['a', 'b']);
  const rows = finishRows([{ key: 'a', title: 'A', items: [] }, null, { key: 'b', title: 'B', items: Array.from({ length: 50 }, (_, i) => i) }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.items.length, ROW_LIMIT);
});

test('letterOf / letterIndex: #, A–Z and Æ Ø Å', () => {
  assert.equal(letterOf('matrix'), 'M');
  assert.equal(letterOf('12 angry men'), '#');
  assert.equal(letterOf('ørnen'), 'Ø');
  assert.equal(letterOf('Ärzte'), 'Æ');
  assert.equal(letterOf('Åpen'), 'Å');
  assert.equal(letterOf('Élite'), 'E');
  assert.equal(letterOf(''), '#');
  assert.deepEqual(letterIndex(['1917', 'alien', 'avatar', 'heat', 'ørnen']), [
    { letter: '#', offset: 0, count: 1 },
    { letter: 'A', offset: 1, count: 2 },
    { letter: 'H', offset: 3, count: 1 },
    { letter: 'Ø', offset: 4, count: 1 },
  ]);
});
