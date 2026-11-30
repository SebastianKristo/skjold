// Flere utgaver, ekstramateriale og fargetema med builtin-motoren (docs/API.md «Flere utgaver», «Trailere og
// ekstramateriale», «Fargetema»): navn på utgaver fra filnavnet, ekstrafiler fra disk, avspilling av dem og
// validering av preferansen accentTheme.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-utgaver-'));
const MEDIA = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-utgaver-media-'));

let app: FastifyInstance;
let token = '';
const req = async (method: string, url: string, body?: unknown) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: { authorization: `Bearer ${token}` } });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    parsed = null;
  }
  return { status: res.statusCode, body: parsed, raw: res.body };
};
const touch = (p: string, bytes = 'x') => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, bytes);
};

// ---------- Rene hjelpere ----------

test('parseEdition: {edition-…}, kjente ord, suffiks etter « - », ikke kvalitet og ikke ord i tittelen', async () => {
  const { parseEdition } = await import('../src/util/edition.js');
  assert.equal(parseEdition("/m/Alien (1979)/Alien (1979) {edition-Director's Cut}.mkv"), "Director's Cut");
  assert.equal(parseEdition('/m/Alien (1979) {edition-final cut}.mkv'), 'Final Cut');
  assert.equal(parseEdition('/m/Blade Runner (1982) {edition-The Workprint}.mkv'), 'The Workprint');
  assert.equal(parseEdition("Film (2010) - Director's Cut.mkv"), "Director's Cut");
  assert.equal(parseEdition('Film (2010) - Directors Cut.mkv'), "Director's Cut");
  assert.equal(parseEdition('Film.2010.Extended.Cut.1080p.BluRay.x264.mkv'), 'Extended');
  assert.equal(parseEdition('Film (2010) - Extended Edition.mkv'), 'Extended');
  assert.equal(parseEdition('Film (2010) - Theatrical.mkv'), 'Theatrical');
  assert.equal(parseEdition('Film 2010 UNRATED 720p.mkv'), 'Unrated');
  assert.equal(parseEdition('Film (2010) - 4K Remastered.mkv'), 'Remastered');
  assert.equal(parseEdition('Interstellar (2014) - IMAX.mkv'), 'IMAX');
  assert.equal(parseEdition('Film (2010) - sjefens versjon.mkv'), 'Sjefens Versjon', 'ukjent suffiks blir utgaven');
  assert.equal(parseEdition('Film (2010) - 1080p.mkv'), null, 'bare kvalitet');
  assert.equal(parseEdition('Film (2010) - 2160p HDR10 x265.mkv'), null);
  assert.equal(parseEdition('Film (2010).mkv'), null);
  assert.equal(parseEdition('Film - 2010.mkv'), null, 'årstall er ikke en utgave');
  assert.equal(parseEdition('The Extended Family (2019).mkv', 'The Extended Family'), null, 'ordet står i tittelen');
  assert.equal(parseEdition('The Extended Family (2019) - Unrated.mkv', 'The Extended Family'), 'Unrated');
});

test('labelSources: utgave som navn, ellers oppløsning (+ HDR), like navn skilles', async () => {
  const { labelSources } = await import('../src/util/edition.js');
  const v = (width: number, height: number, hdr = 'SDR') => ({ codec: 'h264', width, height, hdr });
  const two = labelSources([
    { path: "/m/Film (2010) - Director's Cut.mkv", video: v(1920, 1080) },
    { path: '/m/Film (2010).mkv', video: v(3840, 2160, 'HDR10') },
  ], { title: 'Film' });
  assert.deepEqual(two.map((s) => [s.name, s.edition]), [["Director's Cut", "Director's Cut"], ['4K HDR', null]]);
  const same = labelSources([
    { path: '/m/Film (2010) - Extended - 1080p.mkv', video: v(1920, 1080) },
    { path: '/m/Film (2010) - Extended - 2160p.mkv', video: v(3840, 2160) },
    { path: '/m/a/Film (2010).mkv', video: v(1280, 720) },
    { path: '/m/b/Film (2010).mkv', video: v(1280, 720) },
  ], { title: 'Film' });
  assert.deepEqual(same.map((s) => s.name), ['Extended · 1080p', 'Extended · 4K', '720p', '720p (2)']);
  const fallback = labelSources([{ path: '/m/x.mkv', video: null }], { fallback: () => 'Fra Jellyfin' });
  assert.equal(fallback[0]!.name, 'Fra Jellyfin');
});

test('ekstra: kind fra mappe, endelse og Jellyfins ExtraType; tittel fra filnavnet', async () => {
  const { kindFromDir, kindFromSuffix, kindFromJellyfin, extraTitle } = await import('../src/extras.js');
  assert.equal(kindFromDir('Behind The Scenes'), 'behindTheScenes');
  assert.equal(kindFromDir('deleted scenes'), 'deletedScene');
  assert.equal(kindFromDir('Featurettes'), 'featurette');
  assert.equal(kindFromDir('Interviews'), 'interview');
  assert.equal(kindFromDir('Shorts'), 'short');
  assert.equal(kindFromDir('trailers'), 'trailer');
  assert.equal(kindFromDir('Extras'), 'other');
  assert.equal(kindFromDir('Samples'), null);
  assert.equal(kindFromDir('Subs'), undefined);
  assert.equal(kindFromSuffix('Alien (1979)-trailer.mkv'), 'trailer');
  assert.equal(kindFromSuffix('Alien (1979)-behindthescenes.mp4'), 'behindTheScenes');
  assert.equal(kindFromSuffix('Alien (1979).mkv'), undefined);
  assert.equal(kindFromJellyfin('DeletedScene'), 'deletedScene');
  assert.equal(kindFromJellyfin('ThemeSong'), null);
  assert.equal(kindFromJellyfin(undefined, 'Trailer'), 'trailer');
  assert.equal(extraTitle('/m/Alien (1979)/Featurettes/Making.of_the-score.mkv', 'featurette', 'Alien'), 'Making of the-score');
  assert.equal(extraTitle('/m/Alien (1979)/Alien (1979)-trailer.mkv', 'trailer', 'Alien'), 'Trailer');
});

// ---------- Builtin-motoren over HTTP ----------

before(async () => {
  const db = await import('../src/db.js');
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ trickplayMode: 'never' } as any); // ingen trickplay-jobber mot de tomme testfilene
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  token = issueToken(createUser('ola', 'passord', false), 'Mac', 'web');
  const t = '2026-01-01T00:00:00Z';
  const movies = path.join(MEDIA, 'Filmer');
  const shows = path.join(MEDIA, 'Serier');
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', ?, ?)", JSON.stringify([movies]), t);
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', ?, ?)", JSON.stringify([shows]), t);
  // Film i egen mappe med to utgaver og ekstramateriale
  const alienDir = path.join(movies, 'Alien (1979)');
  touch(path.join(alienDir, 'Alien (1979).mkv'), 'aa');
  touch(path.join(alienDir, "Alien (1979) - Director's Cut.mkv"), 'a');
  touch(path.join(alienDir, 'Alien (1979)-trailer.mp4'));
  touch(path.join(alienDir, 'Trailers', 'Teaser.mp4'));
  touch(path.join(alienDir, 'Behind The Scenes', 'Making of.mkv'));
  touch(path.join(alienDir, 'Deleted Scenes', 'Egg room.mkv'));
  touch(path.join(alienDir, 'Featurettes', 'The score.mkv'));
  touch(path.join(alienDir, 'Interviews', 'Ridley.mkv'));
  touch(path.join(alienDir, 'Shorts', 'Kort.mkv'));
  touch(path.join(alienDir, 'Samples', 'sample.mkv'));
  touch(path.join(alienDir, 'Subs', 'en.srt'));
  // Film rett i bibliotekroten: bare egne filer med endelse, ikke andres
  touch(path.join(movies, 'Heat (1995).mkv'));
  touch(path.join(movies, 'Heat (1995)-trailer.mkv'));
  touch(path.join(movies, 'Ronin (1998)-trailer.mkv'));
  touch(path.join(movies, 'Trailers', 'Felles.mkv'));
  // Serie med ekstramappe
  touch(path.join(shows, 'Dark', 'Season 01', 'Dark S01E01.mkv'));
  touch(path.join(shows, 'Dark', 'Extras', 'Bak Dark.mkv'));
  const item = (id: string, lib: string, type: string, title: string, p: string) =>
    db.run('INSERT INTO items (id, library_id, type, title, sort_title, path, added_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', id, lib, type, title, title.toLowerCase(), p, t, t);
  item('alien', 'lm', 'movie', 'Alien', alienDir);
  item('heat', 'lm', 'movie', 'Heat', movies);
  item('dark', 'ls', 'show', 'Dark', path.join(shows, 'Dark'));
  const src = (id: string, itemId: string, p: string, size: number, w: number, h: number) =>
    db.run(
      `INSERT INTO media_sources (id, item_id, path, container, size, mtime, duration, bitrate, video, audio, subs, chapters, probed_at)
       VALUES (?, ?, ?, 'mkv', ?, 0, 7000, 1000, ?, '[]', '[]', '[]', ?)`,
      id, itemId, p, size, JSON.stringify({ codec: 'h264', width: w, height: h, profile: null, hdr: 'SDR', bitDepth: 8, fps: 24 }), t,
    );
  src('s-alien-4k', 'alien', path.join(alienDir, 'Alien (1979).mkv'), 2, 3840, 2160);
  src('s-alien-dc', 'alien', path.join(alienDir, "Alien (1979) - Director's Cut.mkv"), 1, 1920, 1080);
  src('s-heat', 'heat', path.join(movies, 'Heat (1995).mkv'), 1, 1920, 1080);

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
  await app.register((await import('../src/routes/library.js')).default);
  await app.register((await import('../src/routes/playback.js')).default);
  await app.register((await import('../src/routes/extras.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  fs.rmSync(MEDIA, { recursive: true, force: true });
});

test('detalj: hver kilde har name og edition', async () => {
  const r = await req('GET', '/api/items/alien');
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(r.body.mediaSources.map((s: any) => [s.id, s.name, s.edition]), [
    ['s-alien-4k', '4K', null],
    ['s-alien-dc', "Director's Cut", "Director's Cut"],
  ]);
});

test('GET /api/items/:id/extras (builtin): mapper og endelser ved siden av filmen, trailere først, ikke samples', async () => {
  const r = await req('GET', '/api/items/alien/extras');
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(r.body.map((e: any) => [e.kind, e.title]), [
    ['trailer', 'Teaser'],
    ['trailer', 'Trailer'],
    ['featurette', 'The score'],
    ['behindTheScenes', 'Making of'],
    ['interview', 'Ridley'],
    ['deletedScene', 'Egg room'],
    ['short', 'Kort'],
  ]);
  for (const e of r.body) {
    assert.match(e.id, /^bx[0-9a-f]{30}$/);
    assert.equal(e.thumbUrl, null);
    assert.ok('runtime' in e);
  }
  // Stabil id
  assert.deepEqual((await req('GET', '/api/items/alien/extras')).body.map((e: any) => e.id), r.body.map((e: any) => e.id));
});

test('builtin: film i bibliotekroten får bare sin egen trailer; serien får ekstramappen sin', async () => {
  const heat = await req('GET', '/api/items/heat/extras');
  assert.deepEqual(heat.body.map((e: any) => [e.kind, e.title]), [['trailer', 'Trailer']]);
  const dark = await req('GET', '/api/items/dark/extras');
  assert.deepEqual(dark.body.map((e: any) => [e.kind, e.title]), [['other', 'Bak Dark']]);
  assert.equal((await req('GET', '/api/items/finnes-ikke/extras')).status, 404);
});

test('builtin: et ekstramateriale åpnes og spilles som en film (detalj, avspilling, strøm, fremdrift)', async () => {
  const list = (await req('GET', '/api/items/alien/extras')).body;
  const teaser = list.find((e: any) => e.title === 'Teaser');
  const d = await req('GET', `/api/items/${teaser.id}`);
  assert.equal(d.status, 200, d.raw);
  assert.equal(d.body.title, 'Teaser');
  assert.equal(d.body.extraOf, 'alien');
  assert.equal(d.body.extraKind, 'trailer');
  assert.equal(d.body.mediaSources.length, 1);
  const p = await req('POST', `/api/items/${teaser.id}/playback`, { device: { name: 'web', containers: ['mp4'], videoCodecs: ['h264'], audioCodecs: ['aac'] } });
  assert.equal(p.status, 200, p.raw);
  assert.equal(p.body.mediaSourceId, teaser.id);
  assert.equal(p.body.nextEpisode, null);
  if (p.body.method === 'direct') {
    assert.equal(p.body.url, `/api/stream/${teaser.id}`);
    const s = await app.inject({ method: 'GET', url: p.body.url, headers: { authorization: `Bearer ${token}` } });
    assert.equal(s.statusCode, 200);
    assert.equal(s.body, 'x');
  }
  const prog = await req('POST', '/api/playback/progress', { itemId: teaser.id, position: 1, event: 'start' });
  assert.deepEqual(prog.body, { ok: true, played: false });
  // Fila er borte → forsvinner fra lista
  fs.rmSync(path.join(MEDIA, 'Filmer', 'Alien (1979)', 'Trailers', 'Teaser.mp4'));
  assert.ok(!(await req('GET', '/api/items/alien/extras')).body.some((e: any) => e.id === teaser.id));
  assert.equal((await req('GET', `/api/items/${teaser.id}`)).status, 404);
});

test('builtin: valgt mediaSourceId følges, ukjent id gir første kilde', async () => {
  const device = { name: 'web', containers: ['mkv'], videoCodecs: ['h264'], audioCodecs: ['aac'] };
  // Filene finnes (touch) – avspillingen må velge riktig kilde
  const dc = await req('POST', '/api/items/alien/playback', { device, mediaSourceId: 's-alien-dc' });
  assert.equal(dc.status, 200, dc.raw);
  assert.equal(dc.body.mediaSourceId, 's-alien-dc');
  const gone = await req('POST', '/api/items/alien/playback', { device, mediaSourceId: 'borte' });
  assert.equal(gone.body.mediaSourceId, 's-alien-4k');
});

test('preferansen accentTheme: standard gull, gyldige verdier lagres, ugyldige gir 400', async () => {
  const me = await req('GET', '/api/me');
  assert.equal(me.body.preferences.accentTheme, 'gull');
  const ok = await req('PATCH', '/api/me/preferences', { accentTheme: 'nordlys' });
  assert.equal(ok.status, 200, ok.raw);
  assert.equal(ok.body.preferences.accentTheme, 'nordlys');
  const bad = await req('PATCH', '/api/me/preferences', { accentTheme: 'neon', autoPlayNext: false });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /fargetema/i);
  const after = await req('GET', '/api/me');
  assert.equal(after.body.preferences.accentTheme, 'nordlys');
  assert.equal(after.body.preferences.autoPlayNext, true, 'ingenting lagres når én verdi er ugyldig');
});
