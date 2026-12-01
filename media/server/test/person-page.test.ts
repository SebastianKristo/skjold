// Personsiden (src/personPage.ts): filmografi og «Kjent for» fra TMDB combined_credits.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildFilmography, isSelfCredit, libraryOf, localKey, pickKnownFor, slimCredits } from '../src/personPage.js';

const raw = {
  cast: [
    { id: 1, media_type: 'movie', title: 'Prosjektet', release_date: '2022-03-11', character: 'Unge Adam', genre_ids: [878], poster_path: '/a.jpg', vote_count: 5000, popularity: 40, order: 1 },
    { id: 2, media_type: 'tv', name: 'Gudene', first_air_date: '2023-12-19', character: 'Percy', genre_ids: [10765], episode_count: 16, poster_path: '/b.jpg', vote_count: 900, popularity: 80 },
    { id: 2, media_type: 'tv', name: 'Gudene', first_air_date: '2023-12-19', character: 'Percy (stemme)', genre_ids: [10765], episode_count: 2 },
    { id: 3, media_type: 'tv', name: 'Kveldsshow', first_air_date: '2014-02-17', character: 'Self - Guest', genre_ids: [10767, 35], episode_count: 1, vote_count: 9000 },
    { id: 4, media_type: 'tv', name: 'Nyhetene', first_air_date: '1952-01-14', character: '', genre_ids: [10763], vote_count: 300 },
    { id: 5, media_type: 'movie', title: 'Bak kamera', release_date: '2024-06-01', character: 'Himself', genre_ids: [99], vote_count: 10 },
    { id: 6, media_type: 'tv', name: 'Gjesterolle', first_air_date: '2020-01-01', character: 'Gutt', genre_ids: [18], episode_count: 1, vote_count: 4000, popularity: 10 },
    { id: 7, media_type: 'movie', title: 'Kommer snart', release_date: '', character: 'Glider (voice)', genre_ids: [16], vote_count: 0 },
    { media_type: 'movie', title: 'Uten id' },
    { id: 8, media_type: 'person', title: 'Feil type' },
  ],
  crew: [
    { id: 9, media_type: 'movie', title: 'Kortfilmen', release_date: '2021-05-05', job: 'Director', department: 'Directing', genre_ids: [], vote_count: 3 },
    { id: 9, media_type: 'movie', title: 'Kortfilmen', release_date: '2021-05-05', job: 'Writer', department: 'Writing', genre_ids: [], vote_count: 3 },
  ],
};

test('slimCredits: bare filmer og serier med id og tittel; datoen fra release_date / first_air_date', () => {
  const c = slimCredits(raw)!;
  assert.equal(c.cast.length, 8);
  assert.equal(c.cast[1]!.date, '2023-12-19');
  assert.equal(c.cast[7]!.date, null);
  assert.equal(slimCredits(null), null);
});

test('isSelfCredit: «Self»/«Himself» og talkshow/nyheter er opptredener', () => {
  assert.equal(isSelfCredit({ character: 'Self - Guest', genre_ids: [] }), true);
  assert.equal(isSelfCredit({ character: 'Himself (archive footage)', genre_ids: [99] }), true);
  assert.equal(isSelfCredit({ character: null, genre_ids: [10763] }), true);
  assert.equal(isSelfCredit({ character: 'Percy', genre_ids: [10765] }), false);
  assert.equal(isSelfCredit({ character: 'Selfish Steve', genre_ids: [] }), false);
});

test('buildFilmography: én rad per tittel og type, roller slått sammen, nyeste først, itemId fra serveren', () => {
  const local = new Map([[localKey('show', 2), 'lokal-serie'], [localKey('movie', 1), 'lokal-film']]);
  const f = buildFilmography(slimCredits(raw)!, local);
  const acting = f.filter((x) => x.kind === 'acting');
  assert.deepEqual(acting.map((x) => [x.title, x.year, x.role, x.itemId]), [
    ['Gudene', 2023, 'Percy / Percy (stemme)', 'lokal-serie'],
    ['Prosjektet', 2022, 'Unge Adam', 'lokal-film'],
    ['Gjesterolle', 2020, 'Gutt', null],
    ['Kommer snart', null, 'Glider (voice)', null],
  ]);
  assert.equal(acting[0]!.episodeCount, 16);
  assert.deepEqual(f.filter((x) => x.kind === 'self').map((x) => [x.title, x.year]), [['Bak kamera', 2024], ['Kveldsshow', 2014], ['Nyhetene', 1952]]);
  assert.deepEqual(f.filter((x) => x.kind === 'crew').map((x) => [x.department, x.role]), [['Regi', 'Regissør'], ['Manus', 'Manus']]);
});

test('pickKnownFor: flest stemmer i faget, uten opptredener; gjesteroller teller mindre; plakaten gjennom Skjold', () => {
  const local = new Map([[localKey('movie', 1), 'lokal-film']]);
  const k = pickKnownFor(slimCredits(raw)!, 'Acting', local);
  assert.deepEqual(k.map((x) => x.title), ['Prosjektet', 'Gudene', 'Gjesterolle', 'Kommer snart']);
  assert.equal(k[0]!.itemId, 'lokal-film');
  assert.equal(k[1]!.mediaType, 'show');
  assert.match(k[0]!.posterUrl!, /^\/api\/images\/remote\/[\w-]+\?u=https%3A%2F%2Fimage\.tmdb\.org%2Ft%2Fp%2Fw342%2Fa\.jpg$/);
  assert.equal(k[3]!.posterUrl, null);
  // En regissør: titlene i regiavdelingen
  assert.deepEqual(pickKnownFor(slimCredits(raw)!, 'Directing', local).map((x) => x.title), ['Kortfilmen']);
});

test('libraryOf: biblioteket ut fra stien (hele mappenavn, ikke prefiks)', () => {
  const vfs = [{ Name: 'Filmer', Locations: ['/media/film'] }, { Name: 'Filmer 4K', Locations: ['/media/film4k/'] }];
  assert.equal(libraryOf(vfs, '/media/film/Alien/Alien.mkv')?.Name, 'Filmer');
  assert.equal(libraryOf(vfs, '/media/film4k/Alien/Alien.mkv')?.Name, 'Filmer 4K');
  assert.equal(libraryOf(vfs, '/media/filmer/x.mkv'), null);
  assert.equal(libraryOf(vfs, null), null);
});
