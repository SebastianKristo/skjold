// «Legg til temasang …» med den innebygde motoren: opplasting til mappen til serien/filmen (sesonger og episoder bruker
// serien), henting fra en direkte lenke (mot en falsk lokal server, med testbryteren for SSRF-vernet), sikkerhetskopi,
// skrivebeskyttet mappe → 409, for stor fil → 413, fjerning og at bare administratorer slipper til. Pluss lydsjekken.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-theme-upload-'));
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-theme-upload-media-'));
const showDir = path.join(media, 'Serier', '12 12 12');
const movieDir = path.join(media, 'Filmer', 'Nordlys (2019)');
const looseDir = path.join(media, 'Løse');
for (const d of [path.join(showDir, 'Season 01'), movieDir, looseDir]) fs.mkdirSync(d, { recursive: true });

const MP3 = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(400, 3)]);
const FLAC = Buffer.concat([Buffer.from('fLaC\x00\x00\x00\x22', 'latin1'), Buffer.alloc(400, 4)]);

let app: FastifyInstance;
let admin = '';
let ola = '';
let base = '';
let themeFiles: typeof import('../src/themeFiles.js');

const files = http.createServer((rq, rs) => {
  if (rq.url === '/last-ned?fil=1') {
    // Filtjenester sender ofte octet-stream: godtas bare når adressen har en lydendelse
    rs.writeHead(200, { 'content-type': 'application/octet-stream' });
    return rs.end(FLAC);
  }
  if (rq.url === '/sang.flac') {
    rs.writeHead(302, { location: '/egentlig/sang.flac' });
    return rs.end();
  }
  if (rq.url === '/egentlig/sang.flac') {
    rs.writeHead(200, { 'content-type': 'application/octet-stream' });
    return rs.end(FLAC);
  }
  rs.writeHead(404);
  rs.end();
});

const req = async (method: string, url: string, opts: { token?: string | null; body?: Buffer | object; type?: string } = {}) => {
  const token = opts.token === undefined ? admin : opts.token;
  const headers: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};
  if (opts.body !== undefined) headers['content-type'] = opts.type ?? (Buffer.isBuffer(opts.body) ? 'audio/mpeg' : 'application/json');
  const res = await app.inject({ method: method as any, url, headers, payload: opts.body === undefined ? undefined : Buffer.isBuffer(opts.body) ? opts.body : JSON.stringify(opts.body) });
  let body: any = null;
  try {
    body = JSON.parse(res.body);
  } catch {
    /* lyd */
  }
  return { status: res.statusCode, body, raw: res.rawPayload, headers: res.headers };
};

before(async () => {
  await new Promise<void>((r) => files.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(files.address() as AddressInfo).port}`;
  const db = await import('../src/db.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  themeFiles = await import('../src/themeFiles.js');
  admin = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  ola = issueToken(createUser('ola', 'passord', false), 'Telefon', 'ios');
  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', '[]', ?)", t);
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
  const item = (id: string, lib: string, type: string, title: string, p: string, extra: Record<string, string> = {}) =>
    db.run(
      'INSERT INTO items (id, library_id, type, title, sort_title, path, parent_id, show_id, added_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, lib, type, title, title.toLowerCase(), p, extra.parent ?? null, extra.show ?? null, t, t,
    );
  item('show1', 'ls', 'show', '12 12 12', showDir);
  item('season1', 'ls', 'season', 'Sesong 1', path.join(showDir, 'Season 01'), { parent: 'show1', show: 'show1' });
  item('ep1', 'ls', 'episode', 'Pilot', path.join(showDir, 'Season 01'), { parent: 'season1', show: 'show1' });
  item('movie1', 'lm', 'movie', 'Nordlys', movieDir);
  item('loose1', 'lm', 'movie', 'Løs én', looseDir);
  item('loose2', 'lm', 'movie', 'Løs to', looseDir);

  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (u) r.user = u;
    else throw new HttpError(401, 'Ikke innlogget');
  });
  await app.register((await import('../src/routes/theme.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  files.close();
  const { allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  allowPrivateHostsForTests(false);
});

test('sniffAudio knows the formats by their first bytes, not by the name', () => {
  const pad = (s: string, n = 64) => Buffer.concat([Buffer.from(s, 'latin1'), Buffer.alloc(n)]);
  assert.equal(themeFiles.sniffAudio(MP3), 'mp3');
  assert.equal(themeFiles.sniffAudio(pad('\xff\xfb\x90\x64')), 'mp3');
  assert.equal(themeFiles.sniffAudio(pad('\xff\xf1\x50\x80')), null); // ADTS/AAC
  assert.equal(themeFiles.sniffAudio(FLAC), 'flac');
  assert.equal(themeFiles.sniffAudio(pad('OggS\x00\x02' + '\x00'.repeat(22) + 'OpusHead')), 'opus');
  assert.equal(themeFiles.sniffAudio(pad('OggS\x00\x02' + '\x00'.repeat(22) + '\x01vorbis')), 'ogg');
  assert.equal(themeFiles.sniffAudio(pad('RIFF\x00\x00\x00\x00WAVEfmt ')), 'wav');
  assert.equal(themeFiles.sniffAudio(pad('\x00\x00\x00\x20ftypM4A ')), 'm4a');
  assert.equal(themeFiles.sniffAudio(pad('<!doctype html>')), null);
  assert.equal(themeFiles.audioExtOf('/filer/Sang.MP3?x=1'), 'mp3');
  assert.equal(themeFiles.audioExtOf('/watch?v=abc'), null);
});

test('admin status for a season: the show folder, no file yet, can write; plain users get nothing extra', async () => {
  const s = await req('GET', '/api/items/season1/theme?admin=1');
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.available, false);
  assert.deepEqual({ ...s.body.admin, reason: undefined }, { ownerId: 'show1', ownerType: 'show', ownerTitle: '12 12 12', folder: showDir, file: null, canEdit: true, problem: null, reason: undefined, enabled: true });
  assert.match(s.body.admin.reason, /Ingen temasang funnet/);
  assert.deepEqual((await req('GET', '/api/items/season1/theme?admin=1', { token: ola })).body, { available: false });
});

test('non-admins get 403', async () => {
  assert.equal((await req('PUT', '/api/items/show1/theme', { token: ola, body: MP3 })).status, 403);
  assert.equal((await req('POST', '/api/items/show1/theme', { token: ola, body: { url: `${base}/sang.flac` } })).status, 403);
  assert.equal((await req('DELETE', '/api/items/show1/theme', { token: ola })).status, 403);
  assert.deepEqual(fs.readdirSync(showDir), ['Season 01']);
});

test('upload on an episode → theme.mp3 in the show folder; the song is there at once', async () => {
  const r = await req('PUT', '/api/items/ep1/theme', { body: MP3 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.saved, 'theme.mp3');
  assert.equal(r.body.available, true);
  assert.equal(r.body.ownerId, 'show1');
  assert.equal(r.body.admin.file, 'theme.mp3');
  assert.deepEqual(fs.readFileSync(path.join(showDir, 'theme.mp3')), MP3);
  assert.deepEqual((await req('GET', r.body.url)).raw, MP3);
});

test('a direct link (redirect, octet-stream with .flac) → theme.flac, the old theme.mp3 kept as theme.mp3.bak', async () => {
  const { allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  allowPrivateHostsForTests(true);
  const r = await req('POST', '/api/items/show1/theme', { body: { url: `${base}/sang.flac` } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.saved, 'theme.flac');
  assert.equal(r.body.backup, 'theme.mp3.bak');
  assert.deepEqual(fs.readdirSync(showDir).sort(), ['Season 01', 'theme.flac', 'theme.mp3.bak']);
  assert.equal((await req('GET', r.body.url)).headers['content-type'], 'audio/flac');
  // octet-stream uten lydendelse i adressen: ikke en lydfil
  const odd = await req('POST', '/api/items/show1/theme', { body: { url: `${base}/last-ned?fil=1` } });
  assert.equal(odd.status, 400);
  assert.match(odd.body.error, /peker ikke til en lydfil/);
});

test('too big → 413 in Norwegian; wrong type → 415', async () => {
  const big = await req('PUT', '/api/items/show1/theme', { body: Buffer.alloc(themeFiles.THEME_UPLOAD_MAX_BYTES + 100 * 1024, 1) });
  assert.equal(big.status, 413);
  assert.match(big.body.error, /for stor \(maks 30 MB\)/);
  const txt = await req('PUT', '/api/items/show1/theme', { body: Buffer.from('hei'), type: 'text/plain' });
  assert.equal(txt.status, 415);
});

test('read-only folder → 409 with a clear message, nothing written', async () => {
  const orig = themeFiles.themeFileDeps.checkWritable;
  themeFiles.themeFileDeps.checkWritable = (dir: string) => {
    if (dir === movieDir) throw Object.assign(new Error('read-only'), { code: 'EROFS' });
    return orig(dir);
  };
  try {
    const r = await req('PUT', '/api/items/movie1/theme', { body: MP3 });
    assert.equal(r.status, 409);
    assert.match(r.body.error, /^Skjold får ikke skrive i mappen til filmen \(.+Nordlys \(2019\)\)\. Mediemappen er montert skrivebeskyttet/);
    assert.deepEqual(fs.readdirSync(movieDir), []);
    const s = await req('GET', '/api/items/movie1/theme?admin=1');
    assert.equal(s.body.admin.canEdit, false);
  } finally {
    themeFiles.themeFileDeps.checkWritable = orig;
  }
  const loose = await req('PUT', '/api/items/loose1/theme', { body: MP3 });
  assert.equal(loose.status, 409);
  assert.match(loose.body.error, /samme mappe som andre filmer/);
});

test('remove → theme.* deleted (backup stays), no song; again → 404', async () => {
  const r = await req('DELETE', '/api/items/ep1/theme');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.removed, ['theme.flac']);
  assert.equal(r.body.available, false);
  assert.deepEqual(fs.readdirSync(showDir).sort(), ['Season 01', 'theme.mp3.bak']);
  assert.equal((await req('DELETE', '/api/items/show1/theme')).status, 404);
});
