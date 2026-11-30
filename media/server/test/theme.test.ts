// Temamusikk med den innebygde motoren: theme.mp3 / theme-music/ ved siden av mediene, serien sin sang på sesonger og
// episoder, strømming med Range, av/på for serveren og barnefilteret (profiles/hooks.ts).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-theme-'));
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-theme-media-'));

let app: FastifyInstance;
let token = '';
let kidToken = '';
let theme: typeof import('../src/theme.js');
let settings: typeof import('../src/settings.js');

const AUDIO = Buffer.from('ID3' + 'x'.repeat(997)); // 1000 byte «mp3»

const req = async (url: string, opts: { token?: string | null; headers?: Record<string, string> } = {}) => {
  const tk = opts.token === undefined ? token : opts.token;
  const res = await app.inject({ method: 'GET', url, headers: { ...(tk ? { authorization: `Bearer ${tk}` } : {}), ...(opts.headers ?? {}) } });
  let body: any = null;
  try {
    body = JSON.parse(res.body);
  } catch {
    /* lyd */
  }
  return { status: res.statusCode, body, raw: res.rawPayload, headers: res.headers };
};

const mk = (...parts: string[]) => {
  const p = path.join(media, ...parts);
  fs.mkdirSync(p, { recursive: true });
  return p;
};

before(async () => {
  const db = await import('../src/db.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  theme = await import('../src/theme.js');
  settings = await import('../src/settings.js');
  token = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  const kid = createUser('mia', 'passord', false);
  db.run("UPDATE users SET is_kid = 1, max_rating = '7' WHERE id = ?", kid);
  kidToken = issueToken(kid, 'Nettbrett', 'ios');

  // Serien har theme.mp3 i seriemappen; filmen har theme-music/; den andre filmen ingenting; to løse filmer deler mappe
  const showDir = mk('Serier', 'Vinterhavn (2020)');
  fs.writeFileSync(path.join(showDir, 'theme.mp3'), AUDIO);
  const movieDir = mk('Filmer', 'Nordlys (2019)');
  fs.writeFileSync(path.join(mk('Filmer', 'Nordlys (2019)', 'theme-music'), 'B-sang.ogg'), 'ogg-b');
  fs.writeFileSync(path.join(movieDir, 'theme-music', 'A-sang.ogg'), 'ogg-a');
  const plainDir = mk('Filmer', 'Stille (2021)');
  const looseDir = mk('Løse');
  fs.writeFileSync(path.join(looseDir, 'theme.mp3'), AUDIO);

  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', '[]', ?)", t);
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
  const item = (id: string, lib: string, type: string, title: string, p: string | null, extra: Record<string, string | null> = {}) =>
    db.run(
      'INSERT INTO items (id, library_id, type, title, sort_title, path, parent_id, show_id, official_rating, added_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, lib, type, title, title.toLowerCase(), p, extra.parent ?? null, extra.show ?? null, extra.rating ?? null, t, t,
    );
  item('show1', 'ls', 'show', 'Vinterhavn', showDir, { rating: '15' });
  item('season1', 'ls', 'season', 'Sesong 1', path.join(showDir, 'Season 01'), { parent: 'show1', show: 'show1' });
  item('ep1', 'ls', 'episode', 'Pilot', path.join(showDir, 'Season 01'), { parent: 'season1', show: 'show1' });
  item('movie1', 'lm', 'movie', 'Nordlys', movieDir, { rating: 'A' });
  item('movie2', 'lm', 'movie', 'Stille', plainDir, { rating: 'A' });
  item('loose1', 'lm', 'movie', 'Løs én', looseDir, { rating: 'A' });
  item('loose2', 'lm', 'movie', 'Løs to', looseDir, { rating: 'A' });

  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (u) r.user = u;
    else throw new HttpError(401, 'Ikke innlogget');
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register((await import('../src/profiles/hooks.js')).default);
  await app.register((await import('../src/routes/theme.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
});

test('findThemeFile: theme.<ext> in the folder (any case), else the first song in theme-music/, else nothing', () => {
  const dir = mk('oppslag');
  assert.equal(theme.findThemeFile(dir), null);
  fs.writeFileSync(path.join(mk('oppslag', 'Theme-Music'), 'z.flac'), 'x');
  fs.writeFileSync(path.join(dir, 'Theme-Music', 'notat.txt'), 'x');
  assert.equal(theme.findThemeFile(dir), path.join(dir, 'Theme-Music', 'z.flac'));
  fs.writeFileSync(path.join(dir, 'THEME.M4A'), 'x');
  assert.equal(theme.findThemeFile(dir), path.join(dir, 'THEME.M4A'));
  fs.writeFileSync(path.join(dir, 'theme.mp3'), 'x');
  assert.equal(theme.findThemeFile(dir), path.join(dir, 'theme.mp3')); // mp3 først
  assert.equal(theme.findThemeFile(path.join(media, 'finnes-ikke')), null);
});

test('show: theme.mp3 next to the show; seasons and episodes use the show\'s song', async () => {
  const s = await req('/api/items/show1/theme');
  assert.equal(s.status, 200);
  assert.equal(s.body.available, true);
  assert.equal(s.body.ownerId, 'show1');
  assert.equal(s.body.title, 'Vinterhavn');
  assert.match(s.body.url, /^\/api\/items\/show1\/theme\/audio\?v=\w+$/);
  for (const id of ['season1', 'ep1']) {
    const r = await req(`/api/items/${id}/theme`);
    assert.deepEqual(r.body, s.body, id);
  }
});

test('audio: whole file, Range → 206, ETag → 304, cache headers', async () => {
  const { body } = await req('/api/items/ep1/theme');
  const full = await req(body.url);
  assert.equal(full.status, 200);
  assert.equal(full.headers['content-type'], 'audio/mpeg');
  assert.equal(full.headers['accept-ranges'], 'bytes');
  assert.match(String(full.headers['cache-control']), /private, max-age=86400/);
  assert.equal(full.raw.length, 1000);
  const part = await req(body.url, { headers: { range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers['content-range'], 'bytes 0-99/1000');
  assert.equal(part.raw.length, 100);
  const again = await req(body.url, { headers: { 'if-none-match': String(full.headers.etag) } });
  assert.equal(again.status, 304);
});

test('film: first song in theme-music/; no song → available false and 404 on the audio', async () => {
  const m = await req('/api/items/movie1/theme');
  assert.equal(m.body.available, true);
  const a = await req(m.body.url);
  assert.equal(a.status, 200);
  assert.equal(a.headers['content-type'], 'audio/ogg');
  assert.equal(a.raw.toString(), 'ogg-a');

  const none = await req('/api/items/movie2/theme');
  assert.equal(none.status, 200);
  assert.deepEqual(none.body, { available: false });
  assert.equal((await req('/api/items/movie2/theme/audio')).status, 404);
});

test('films sharing one folder never get that folder\'s theme.mp3', async () => {
  assert.deepEqual((await req('/api/items/loose1/theme')).body, { available: false });
});

test('access: no token → 401, unknown item → 404, kids profile above its age limit → 403 on both routes', async () => {
  assert.equal((await req('/api/items/show1/theme', { token: null })).status, 401);
  assert.equal((await req('/api/items/show1/theme/audio', { token: null })).status, 401);
  assert.equal((await req('/api/items/finnes-ikke/theme')).status, 404);
  assert.equal((await req('/api/items/show1/theme', { token: kidToken })).status, 403);
  assert.equal((await req('/api/items/ep1/theme/audio', { token: kidToken })).status, 403);
  assert.equal((await req('/api/items/movie1/theme', { token: kidToken })).body.available, true);
  // Lyden kan hentes med ?token= (slik <audio> i nettleseren gjør)
  const viaQuery = await req(`/api/items/movie1/theme/audio?token=${kidToken}`, { token: null });
  assert.equal(viaQuery.status, 200);
});

test('server setting «Temamusikk» off → available false for everyone and 404 on the audio', async () => {
  settings.updateSettings({ themeMusicEnabled: false });
  try {
    assert.deepEqual((await req('/api/items/show1/theme')).body, { available: false });
    assert.equal((await req('/api/items/show1/theme/audio')).status, 404);
  } finally {
    settings.updateSettings({ themeMusicEnabled: true });
  }
  assert.equal((await req('/api/items/show1/theme')).body.available, true);
});
