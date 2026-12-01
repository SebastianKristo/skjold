// «Anbefalt»-radene på biblioteksidene: de rene valgene (sjangre, regissør, årstid) og A–Å-skinnen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-rows-'));

const { pickGenres, pickPerson, seasonalTheme, matchesTheme, uniqueBy, finishRows, ROW_LIMIT, pickRediscover, assembleRows, genreColor, rowLayout, genreRowCount } =
  await import('../src/libraryRows.js');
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

const it = (id: string) => ({ id });
const parts = () => ({
  libName: 'Tv Serier',
  continue: [it('c')],
  episodes: [it('e')],
  released: [it('r')],
  added: [it('a')],
  genres: [{ name: 'Comedy', items: [it('g1')] }, { name: 'Drama', items: [it('g2')] }],
  director: null,
  unwatched: [it('u')],
  theme: null,
  watched: [it('w')],
  start: [it('s')],
  rediscover: [it('d')],
  topRated: [it('t')],
  watchedEpisodes: [it('we')],
});

test('assembleRows standard: the rows web, Mac and Android TV show (unchanged)', () => {
  const rows = assembleRows('show', 'standard', parts());
  assert.deepEqual(rows.map((r) => r.key), ['continue', 'episodes', 'released', 'added', 'genre-Comedy', 'genre-Drama', 'unwatched', 'watched']);
  assert.deepEqual(rows.map((r) => r.title), [
    'Fortsett å se', 'Nye episoder', 'Nylig utgitte serier', 'Nylig lagt til i Tv Serier', 'Topp serier i comedy', 'Topp serier i drama', 'Topp usette serier', 'Nylig sett',
  ]);
  assert.equal(rows.find((r) => r.key === 'added')!.seeAll, '?tab=library&sort=added&order=desc');
  assert.ok(!rows.some((r) => ['start', 'rediscover', 'top-rated', 'watched-episodes'].includes(r.key)), 'no extended rows');
});

test('assembleRows extended (shows): Begynn å se, Gjenoppdag, Mer i <sjanger>, Topprangerte, Nylig sette episoder', () => {
  const rows = assembleRows('show', 'extended', parts());
  assert.deepEqual(rows.map((r) => r.key), ['continue', 'episodes', 'added', 'start', 'rediscover', 'genre-Comedy', 'genre-Drama', 'top-rated', 'watched-episodes']);
  assert.deepEqual(rows.map((r) => r.title), [
    'Fortsett å se', 'Nylig utgitte episoder', 'Nylig lagt til i Tv Serier', 'Begynn å se', 'Gjenoppdag', 'Mer i Comedy', 'Mer i Drama', 'Topprangerte serier', 'Nylig sette episoder',
  ]);
  assert.equal(rows.find((r) => r.key === 'top-rated')!.seeAll, '?tab=library&sort=rating&order=desc');
  assert.equal(rows.find((r) => r.key === 'genre-Comedy')!.seeAll, '?tab=library&sort=rating&order=desc&genre=Comedy');
});

test('assembleRows extended (movies): released, no Begynn å se, Nylig sett last; empty rows dropped', () => {
  const p = { ...parts(), libName: 'Filmer', rediscover: [] };
  const rows = assembleRows('movie', 'extended', p);
  assert.deepEqual(rows.map((r) => r.key), ['continue', 'released', 'added', 'genre-Comedy', 'genre-Drama', 'top-rated', 'watched']);
  assert.equal(rows[1]!.title, 'Nylig utgitte filmer');
  assert.equal(rows.at(-2)!.title, 'Topprangerte filmer');
});

test('rowLayout / genreRowCount: unknown values fall back to standard', () => {
  assert.equal(rowLayout('extended'), 'extended');
  assert.equal(rowLayout(undefined), 'standard');
  assert.equal(rowLayout('plex'), 'standard');
  assert.equal(genreRowCount('standard'), 2);
  assert.equal(genreRowCount('extended'), 3);
});

test('pickRediscover: only titles not seen for 30 days; started ones first, then rating', () => {
  const now = new Date('2026-12-01T12:00:00Z');
  const ago = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();
  const ids = pickRediscover(
    [
      { id: 'nylig', lastPlayed: ago(3), partial: true, rating: 9 },
      { id: 'gammel-god', lastPlayed: ago(200), partial: false, rating: 8.5 },
      { id: 'gammel-svak', lastPlayed: ago(90), partial: false, rating: 6 },
      { id: 'glemt', lastPlayed: ago(45), partial: true, rating: 5 },
      { id: 'ukjent', lastPlayed: null, partial: true, rating: 9 },
      { id: 'glemt', lastPlayed: ago(45), partial: true, rating: 5 },
    ],
    now,
  );
  assert.deepEqual(ids, ['glemt', 'gammel-god', 'gammel-svak']);
});

test('genreColor: fixed muted colour for known genres (English and Norwegian), stable for the rest', () => {
  assert.equal(genreColor('Action'), '#386270');
  assert.equal(genreColor('Komedie'), genreColor('Comedy'));
  assert.equal(genreColor('  krim '), genreColor('Crime'));
  const a = genreColor('Polarekspedisjoner');
  assert.match(a, /^#[0-9A-F]{6}$/);
  assert.equal(genreColor('Polarekspedisjoner'), a, 'same name, same colour');
});
