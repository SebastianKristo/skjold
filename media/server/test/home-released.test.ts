// «Nylig utgitte episoder» og «Nylig utgitte filmer» på Hjem (GET /api/home): tidsvinduet, utvalget og builtin-motoren.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-released-'));

const { releasedWindow, pickReleased, RELEASED_DAYS, ROW_LIMIT } = await import('../src/libraryRows.js');
const { run } = await import('../src/db.js');
const { home } = await import('../src/recommend.js');

const NOW = new Date('2026-12-02T10:00:00Z');

test('releasedWindow: 60 dager tilbake til slutten av i dag', () => {
  assert.equal(RELEASED_DAYS, 60);
  const w = releasedWindow(NOW);
  assert.equal(w.maxDay, '2026-12-02');
  assert.equal(w.minDay, '2026-10-03');
  assert.equal(w.min, '2026-10-03T00:00:00.000Z');
  assert.equal(w.max, '2026-12-02T23:59:59.999Z');
});

test('pickReleased: nyeste først, ingen kommende, ingen uten dato, ingen eldre enn vinduet', () => {
  const list = [
    { id: 'a', premiereDate: '2026-11-20T00:00:00.0000000Z' },
    { id: 'idag', premiereDate: '2026-12-02T00:00:00.0000000Z' },
    { id: 'idag-kveld', premiereDate: '2026-12-02T21:00:00Z' },
    { id: 'imorgen', premiereDate: '2026-12-03T00:00:00Z' },
    { id: 'gammel', premiereDate: '2026-09-01' },
    { id: 'kant', premiereDate: '2026-10-03' },
    { id: 'uten', premiereDate: null },
    { id: 'a', premiereDate: '2026-11-20' },
  ];
  assert.deepEqual(pickReleased(list, NOW).map((x) => x.id), ['idag', 'idag-kveld', 'a', 'kant']);
});

test('pickReleased: samme serie samme dag vises hver for seg, og raden kappes', () => {
  const eps = Array.from({ length: 30 }, (_, i) => ({ id: `e${i}`, showId: 's1', premiereDate: '2026-12-01' }));
  const out = pickReleased(eps, NOW);
  assert.equal(out.length, ROW_LIMIT);
  assert.deepEqual(out.slice(0, 3).map((x) => x.id), ['e0', 'e1', 'e2']);
});

test('builtin /api/home: recentlyReleasedEpisodes og recentlyReleasedMovies', () => {
  const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
  run("INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at) VALUES ('u1', 'ola', 'x', 1, '{}', '2026-01-01')");
  run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('l1', 'Alt', 'movies', '[]', '2026-01-01')");
  const item = (id: string, type: string, premiere: string | null, show: string | null = null, ep: number | null = null) =>
    run(
      `INSERT INTO items (id, library_id, type, title, premiere_date, show_id, season_number, episode_number, added_at, updated_at)
       VALUES (?, 'l1', ?, ?, ?, ?, ?, ?, '2026-01-01', '2026-01-01')`,
      id, type, id, premiere, show, show ? 1 : null, ep,
    );
  item('s1', 'show', day(-400));
  item('e1', 'episode', day(-7), 's1', 1);
  item('e2', 'episode', day(0), 's1', 2);
  item('e3', 'episode', day(3), 's1', 3); // kommende
  item('e0', 'episode', day(-90), 's1', 0); // for gammel
  item('m1', 'movie', day(-2));
  item('m2', 'movie', day(-30));
  item('m3', 'movie', day(10)); // kommende
  item('m4', 'movie', null);
  run("INSERT INTO user_data (user_id, item_id, played) VALUES ('u1', 'e1', 1)");

  const h = home('u1');
  assert.deepEqual(h.recentlyReleasedEpisodes.map((x) => x.id), ['e2', 'e1']);
  assert.equal(h.recentlyReleasedEpisodes[1]!.userData.played, true); // sette tas med (✓)
  assert.equal(h.recentlyReleasedEpisodes[0]!.episodeNumber, 2);
  assert.deepEqual(h.recentlyReleasedMovies.map((x) => x.id), ['m1', 'm2']);
  // eksisterende felt er uendret
  for (const k of ['continueWatching', 'nextUp', 'recentMovies', 'recentShows', 'featured', 'rows'] as const) assert.ok(Array.isArray(h[k]), k);
});
