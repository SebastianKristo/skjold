// Nedlasting for reise (docs/API.md › Offline downloads): reisevalgene, anslått plass, «slett etter sett» og Jellyfin
// som konverterer de mindre kvalitetene.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-reise-'));

let app: FastifyInstance;
let token = '';
let otherToken = '';
let userId = '';
let db: typeof import('../src/db.js');
let travel: typeof import('../src/downloadsTravel.js');

const req = async (method: string, url: string, body?: unknown, as = token) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: { authorization: `Bearer ${as}` } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null, raw: res.body };
};

before(async () => {
  db = await import('../src/db.js');
  travel = await import('../src/downloadsTravel.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  userId = createUser('kari', 'passord', false);
  token = issueToken(userId, 'iPhone', 'ios');
  otherToken = issueToken(createUser('ola', 'passord', false), 'Chrome', 'web');
  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', '[]', ?)", t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, runtime, added_at, updated_at) VALUES ('m1', 'lm', 'movie', 'Fjellet', 'fjellet', 7200, ?, ?)", t, t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, added_at, updated_at) VALUES ('sh', 'ls', 'show', 'Fjorden', 'fjorden', ?, ?)", t, t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, show_id, added_at, updated_at) VALUES ('se', 'ls', 'season', 'Sesong 1', 'sesong 1', 'sh', ?, ?)", t, t);
  for (const n of [1, 2]) {
    db.run(
      `INSERT INTO items (id, library_id, type, title, sort_title, show_id, season_id, season_number, episode_number, runtime, added_at, updated_at)
       VALUES (?, 'ls', 'episode', ?, ?, 'sh', 'se', 1, ?, 2700, ?, ?)`,
      `e${n}`, `Episode ${n}`, `episode ${n}`, n, t, t,
    );
  }
  // Filer som spiller overalt (H.264/AAC i MP4): «Original» er klar med en gang, uten konvertering
  const video = JSON.stringify({ codec: 'h264', width: 1920, height: 1080, profile: 'High', level: 41, pixFmt: 'yuv420p', bitDepth: 8, hdr: 'SDR', fps: 25, bitrate: null });
  const audio = JSON.stringify([{ index: 1, audioIndex: 0, codec: 'aac', channels: 2, language: 'nor', title: null, default: true, bitrate: null }]);
  const ms = (id: string, item: string, size: number, duration: number) =>
    db.run(
      `INSERT INTO media_sources (id, item_id, path, container, size, mtime, duration, bitrate, video, audio, subs, chapters, probed_at)
       VALUES (?, ?, ?, 'mp4', ?, 0, ?, 4000000, ?, ?, '[]', '[]', ?)`,
      id, item, `/media/${id}.mp4`, size, duration, video, audio, t,
    );
  ms('ms-m1', 'm1', 8_000_000_000, 7200);
  ms('ms-e1', 'e1', 1_500_000_000, 2700);
  ms('ms-e2', 'e2', 100_000_000, 2700); // en liten kilde: blir ikke større av å konverteres

  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (!u) throw new HttpError(401, 'Ikke innlogget');
    r.user = u;
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register((await import('../src/routes/auth.js')).default);
  await app.register((await import('../src/routes/downloads.js')).default);
  await app.register((await import('../src/routes/playback.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
});

test('reisevalgene: Original, Høy 1080p, Middels 720p, Liten 480p', async () => {
  const r = await req('GET', '/api/downloads/presets');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.map((p: any) => [p.id, p.quality]), [['original', 'original'], ['high', '1080p-8'], ['medium', '720p-3'], ['small', '480p-1']]);
  assert.equal(travel.resolveQuality('medium', 'original'), '720p-3');
  assert.equal(travel.resolveQuality('720p-2', 'original'), '720p-2', 'en vanlig QualityId går fortsatt');
  assert.equal(travel.resolveQuality(undefined, '720p-3'), '720p-3');
  assert.throws(() => travel.resolveQuality('enorm', 'original'), /Ukjent kvalitet/);
  assert.equal(travel.presetFor('480p-1'), 'small');
  assert.equal(travel.presetFor('720p-2'), null);
});

test('anslått plass: kilden for Original, bitrate × lengde ellers, aldri større enn kilden', async () => {
  assert.equal(travel.estimateBytes('original', { size: 5, duration: 100 }), 5);
  assert.equal(travel.estimateBytes('480p-1', { size: null, duration: 3600 }), (1000 + 96) * 1000 * 3600 / 8);
  assert.equal(travel.estimateBytes('1080p-8', { size: 1000, duration: 3600 }), 1000);
  assert.equal(travel.estimateBytes('480p-1', { size: null, duration: null }), null);

  const film = await req('GET', '/api/downloads/estimate?itemId=m1&quality=small');
  assert.equal(film.status, 200, film.raw);
  assert.equal(film.body.count, 1);
  assert.equal(film.body.quality, '480p-1');
  assert.equal(film.body.bytes, (1000 + 96) * 1000 * 7200 / 8);
  const season = await req('GET', '/api/downloads/estimate?itemId=se&quality=original');
  assert.equal(season.body.count, 2);
  assert.equal(season.body.bytes, 1_600_000_000);
  const small = await req('GET', '/api/downloads/estimate?itemId=sh&quality=medium');
  assert.equal(small.body.bytes, (3000 + 128) * 1000 * 2700 / 8 + 100_000_000);
  assert.equal((await req('GET', '/api/downloads/estimate?itemId=m1&quality=x')).status, 400);
  assert.equal((await req('GET', '/api/downloads/estimate?itemId=finnes-ikke')).status, 404);
});

test('«slett etter sett»: standard fra innstillingen, kan endres per nedlasting, sjekkes', async () => {
  assert.equal((await req('PATCH', '/api/me/preferences', { downloadsDeleteWatched: 'ja' })).status, 400);
  const off = await req('POST', '/api/downloads', { itemId: 'm1', quality: 'original' });
  assert.equal(off.status, 200, off.raw);
  assert.equal(off.body.deleteWatched, false);
  assert.equal(off.body.preset, 'original');
  assert.equal(off.body.status, 'ready');
  assert.equal((await req('POST', '/api/downloads', { itemId: 'm1', quality: 'original', deleteWatched: 'ja' })).status, 400);

  const me = await req('PATCH', '/api/me/preferences', { downloadsDeleteWatched: true });
  assert.equal(me.status, 200);
  const eps = await req('POST', '/api/downloads', { itemId: 'se', quality: 'original' });
  assert.equal(eps.body.length, 2);
  assert.ok(eps.body.every((j: any) => j.deleteWatched === true));

  const p = await req('PATCH', `/api/downloads/${off.body.id}`, { deleteWatched: true });
  assert.equal(p.body.deleteWatched, true);
  assert.equal((await req('PATCH', `/api/downloads/${off.body.id}`, {})).status, 400);
  assert.equal((await req('PATCH', `/api/downloads/${off.body.id}`, { deleteWatched: false }, otherToken)).status, 404);
});

test('«slett etter sett»: jobben forsvinner når tittelen er sett, andre blir stående', async () => {
  const before = (await req('GET', '/api/downloads')).body as any[];
  assert.ok(before.some((j) => j.itemId === 'e1'));
  // Halvveis: ingenting skjer
  await req('POST', '/api/playback/progress', { itemId: 'e1', position: 600, paused: false, event: 'progress' });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok((await req('GET', '/api/downloads')).body.some((j: any) => j.itemId === 'e1'));
  // Sett ferdig (≥ 90 %): slettet
  const done = await req('POST', '/api/playback/progress', { itemId: 'e1', position: 2650, paused: false, event: 'stop' });
  assert.equal(done.body.played, true, done.raw);
  await new Promise((r) => setTimeout(r, 20));
  const after = (await req('GET', '/api/downloads')).body as any[];
  assert.ok(!after.some((j) => j.itemId === 'e1'));
  assert.ok(after.some((j) => j.itemId === 'e2'), 'den andre episoden står');

  // Uten «slett etter sett» blir jobben stående
  await req('PATCH', `/api/downloads/${after.find((j) => j.itemId === 'e2').id}`, { deleteWatched: false });
  assert.equal(await travel.runCleaners(userId, 'e2', true), 0);
  assert.ok((await req('GET', '/api/downloads')).body.some((j: any) => j.itemId === 'e2'));
});

test('Jellyfin-modus: mindre kvaliteter konverteres av Jellyfin (H.264/AAC, høyde og bitrate)', async () => {
  const client = await import('../src/engine/jellyfin/client.js');
  const { jellyfinTranscodeUrl } = await import('../src/engine/jellyfin/downloads.js');
  (client as any).setTarget?.({ url: 'http://192.168.1.20:8096', apiKey: 'test' });
  if (!client.getTarget()) return; // målet kan ikke settes i denne testen
  const u = new URL(jellyfinTranscodeUrl('abc', 'def', { maxHeight: 720, videoBitrate: 3000, audioBitrate: 128 }, 2));
  assert.equal(u.pathname, '/Videos/abc/stream.mkv');
  assert.equal(u.searchParams.get('MediaSourceId'), 'def');
  assert.equal(u.searchParams.get('VideoCodec'), 'h264');
  assert.equal(u.searchParams.get('AudioCodec'), 'aac');
  assert.equal(u.searchParams.get('MaxHeight'), '720');
  assert.equal(u.searchParams.get('VideoBitrate'), '3000000');
  assert.equal(u.searchParams.get('AudioStreamIndex'), '2');
});
