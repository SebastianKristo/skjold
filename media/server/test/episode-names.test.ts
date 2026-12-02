import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-epnavn-test-'));

const { isGenericEpisodeTitle, episodeNameLanguages, mergeEpisodeNames, episodeNameFrom, forgetEpisodeNames } = await import('../src/metadata/tmdbEpisodeNames.js');
const { fillEpisodeNames, genericEpisodesIn, forgetSeriesTmdb } = await import('../src/engine/jellyfin/episodeNames.js');
const { summary } = await import('../src/engine/jellyfin/map.js');
const { updateSettings } = await import('../src/settings.js');

const SHOW = 'a'.repeat(32);
const ep = (n: number, title = `Episode ${n}`, season = 1) => ({
  id: String(n).padStart(32, '0'), type: 'episode', title, titleIsGeneric: isGenericEpisodeTitle(title),
  showId: SHOW, seasonNumber: season, episodeNumber: n, episodeEnd: null,
});

// TMDB: norsk og bokmål har bare «Episode N», engelsk har ekte navn (unntatt episode 3)
const calls: string[] = [];
let delayMs = 0;
const season = (lang: string) => ({
  episodes: [1, 2, 3].map((n) => ({
    episode_number: n,
    name: lang.startsWith('en') && n !== 3 ? ['', 'The Letter', 'The Key'][n - 1] : `Episode ${n}`,
  })),
});
(globalThis as any).fetch = async (input: any) => {
  const url = new URL(String(input));
  calls.push(`${url.pathname}?${url.searchParams.get('language')}`);
  if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
  if (url.pathname === '/3/tv/900/season/1') return new Response(JSON.stringify(season(url.searchParams.get('language') ?? '')), { status: 200 });
  return new Response('{}', { status: 404 });
};

beforeEach(() => {
  calls.length = 0;
  delayMs = 0;
  forgetEpisodeNames();
  forgetSeriesTmdb();
  updateSettings({ tmdbApiKey: 'test-key', metadataLanguage: 'nb-NO' });
});

test('generiske episodetitler kjennes igjen', () => {
  for (const t of ['Episode 1', 'episode 12', 'Ep. 3', 'Ep 3', 'Del 4', 'Part 2', 'Episode 7', '', '  ', null, undefined]) {
    assert.equal(isGenericEpisodeTitle(t), true, String(t));
  }
  for (const t of ['Brevet', 'Episode 1: Brevet', 'Del 2 av 3', 'Pilot', 'Episoden der alt skjer']) assert.equal(isGenericEpisodeTitle(t), false, t);
});

test('språkrekkefølge: serverens språk, norsk for nb/nn, så engelsk', () => {
  assert.deepEqual(episodeNameLanguages('nb-NO'), ['nb-NO', 'no-NO', 'en-US']);
  assert.deepEqual(episodeNameLanguages('sv-SE'), ['sv-SE', 'en-US']);
  assert.deepEqual(episodeNameLanguages('en-US'), ['en-US']);
});

test('navn slås sammen: første språk vinner, generiske hoppes over, dobbeltepisoder får «A / B»', () => {
  const m = mergeEpisodeNames(new Map(), [{ episode_number: 1, name: 'Brevet' }, { episode_number: 2, name: 'Episode 2' }]);
  mergeEpisodeNames(m, [{ episode_number: 1, name: 'The Letter' }, { episode_number: 2, name: 'The Key' }]);
  assert.deepEqual([...m], [[1, 'Brevet'], [2, 'The Key']]);
  assert.equal(episodeNameFrom(m, 1, 2), 'Brevet / The Key');
  assert.equal(episodeNameFrom(m, 3), null);
});

test('summary: titleIsGeneric for episoder, tom tittel blir «Episode N»', () => {
  const base = { Id: 'b'.repeat(32), Type: 'Episode', SeriesId: SHOW, ParentIndexNumber: 1, IndexNumber: 4 };
  assert.equal(summary({ ...base, Name: 'Episode 4' }).titleIsGeneric, true);
  assert.equal(summary({ ...base, Name: 'Brevet' }).titleIsGeneric, false);
  const empty = summary({ ...base, Name: '' });
  assert.equal(empty.title, 'Episode 4');
  assert.equal(empty.titleIsGeneric, true);
  assert.equal(summary({ Id: 'c'.repeat(32), Type: 'Movie', Name: 'Episode 1' }).titleIsGeneric, undefined);
});

test('ekte navn fylles inn overalt i svaret, én TMDB-henting per sesong og språk', async () => {
  const out = {
    continueWatching: [ep(1)],
    rows: [{ title: 'Neste', items: [ep(2), ep(3)] }],
    detail: { ...ep(2), nextUp: ep(1) },
    named: ep(1, 'Allerede navngitt'),
  };
  assert.equal(genericEpisodesIn(out).length, 5);
  let lookups = 0;
  await fillEpisodeNames(out, { tmdbIdFor: async () => (lookups++, 900), waitMs: 2000 });
  assert.equal(lookups, 1);
  assert.deepEqual(calls, ['/3/tv/900/season/1?nb-NO', '/3/tv/900/season/1?no-NO', '/3/tv/900/season/1?en-US']);
  assert.equal(out.continueWatching[0]!.title, 'Episode 1'); // engelsk hadde heller ikke navn på episode 1
  assert.equal(out.continueWatching[0]!.titleIsGeneric, true);
  assert.equal(out.rows[0]!.items[0]!.title, 'The Letter');
  assert.equal(out.rows[0]!.items[0]!.titleIsGeneric, false);
  assert.equal(out.rows[0]!.items[1]!.title, 'Episode 3');
  assert.equal(out.detail.title, 'The Letter');
  assert.equal(out.named.title, 'Allerede navngitt');

  // Neste gang kommer navnet fra bufferen, uten nye kall
  calls.length = 0;
  const again = [ep(2)];
  await fillEpisodeNames(again, { tmdbIdFor: async () => 900 });
  assert.deepEqual(calls, []);
  assert.equal(again[0]!.title, 'The Letter');
});

test('svaret venter bare en kort frist; navnet kommer neste gang', async () => {
  delayMs = 150;
  const first = [ep(2)];
  const t0 = Date.now();
  await fillEpisodeNames(first, { tmdbIdFor: async () => 900, waitMs: 30 });
  assert.ok(Date.now() - t0 < 140, 'ventet for lenge');
  assert.equal(first[0]!.title, 'Episode 2');
  await new Promise((r) => setTimeout(r, 600)); // bakgrunnshentingen blir ferdig
  const second = [ep(2)];
  await fillEpisodeNames(second, { tmdbIdFor: async () => 900, waitMs: 30 });
  assert.equal(second[0]!.title, 'The Letter');
});

test('uten TMDB-nøkkel, eller uten TMDB-id, er alt som før', async () => {
  updateSettings({ tmdbApiKey: '' });
  const a = [ep(2)];
  let lookups = 0;
  await fillEpisodeNames(a, { tmdbIdFor: async () => (lookups++, 900) });
  assert.equal(lookups, 0);
  assert.equal(a[0]!.title, 'Episode 2');
  assert.deepEqual(calls, []);

  updateSettings({ tmdbApiKey: 'test-key' });
  const b = [ep(2)];
  await fillEpisodeNames(b, { tmdbIdFor: async () => null });
  assert.equal(b[0]!.title, 'Episode 2');
  assert.deepEqual(calls, []);

  // Sesongen finnes ikke hos TMDB
  const c = [ep(1, 'Episode 1', 7)];
  await fillEpisodeNames(c, { tmdbIdFor: async () => 900 });
  assert.equal(c[0]!.title, 'Episode 1');
});
