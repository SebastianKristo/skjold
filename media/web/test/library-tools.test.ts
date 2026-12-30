import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchFilm, issues, identity } from '../src/libraryTools/filter.ts';
import type { ItemSummary } from '../src/api/types.ts';

const film = {
  id: 'a',
  type: 'movie',
  year: 1994,
  runtime: 5340,
  title: 'Eksempel',
  rating: 8.1,
  genres: ['Action'],
  userData: { played: false },
} as ItemSummary;

test('Kombinerer sjanger, tiår, minutter og vurdering', () => {
  assert.ok(matchFilm(film, 'Actionfilmer fra 90-tallet under 90 minutter vurdering over 8,0'));
  assert.ok(!matchFilm(film, 'Filmer under 89 minutter'));
  assert.ok(!matchFilm(film, 'Filmer fra 80-tallet'));
});
test('Skiller tilgjengelig og manglende norsk tekst', () => {
  const missing = new Set(['a']);
  assert.ok(!matchFilm(film, 'Filmer jeg ikke har sett med norsk tekst', missing));
  assert.ok(matchFilm(film, 'Mangler norsk tekst', missing));
  assert.ok(matchFilm(film, 'Filmer jeg ikke har sett med norsk tekst', new Set()));
});
test('Duplikatvarsel skiller nyinnspillinger', () => {
  const seen = new Map([[identity(film), 2]]);
  assert.ok(issues(film, seen, new Set()).includes('Mulig duplikat'));
  assert.ok(!issues({ ...film, year: 2000 }, seen, new Set()).includes('Mulig duplikat'));
});
