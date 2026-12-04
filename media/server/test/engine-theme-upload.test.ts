// «Legg til temasang …» med Jellyfin som motor, mot en falsk Jellyfin: opplasting og henting fra lenke lagres som
// theme.<endelse> i seriemappen (sesonger og episoder bruker serien), Jellyfin bes oppdatere elementet, sangen spilles
// med en gang, stien oversettes fra bibliotekmappen, skrivebeskyttet eller ukjent mappe gir 409, fjerning, og bare
// administratorer slipper til.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-theme-upload-'));
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-theme-upload-media-'));

const id = (n: number) => String(n).padStart(32, '0');
const SERIES = id(1); // «12 12 12»: ingen temasang ennå
const SEASON = id(2);
const EPISODE = id(3);
const FILM = id(4); // i egen mappe, men skrivebeskyttet
const LOOSE = id(5); // ligger rett i biblioteksmappen
const FAR = id(6); // Jellyfin ser /media/Serier/Nordlys – Skjold ser den under en annen sti
const GONE = id(7); // mappen finnes ikke for Skjold

const tvRoot = path.join(media, 'tv');
const seriesDir = path.join(tvRoot, '12 12 12');
const filmRoot = path.join(media, 'film');
const filmDir = path.join(filmRoot, 'Nordlys (2019)');
const localSerier = path.join(media, 'skjold', 'Serier');
fs.mkdirSync(path.join(seriesDir, 'Season 01'), { recursive: true });
fs.mkdirSync(filmDir, { recursive: true });
fs.mkdirSync(path.join(localSerier, 'Nordlys'), { recursive: true });

const MP3 = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(500, 7)]);
const MP3_B = Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00', 'latin1'), Buffer.alloc(800, 9)]);
const OGG = Buffer.concat([Buffer.from('OggS\x00\x02', 'latin1'), Buffer.alloc(300, 1)]);

const items: Record<string, any> = {
  [SERIES]: { Id: SERIES, Type: 'Series', Name: '12 12 12', Path: seriesDir },
  [SEASON]: { Id: SEASON, Type: 'Season', Name: 'Sesong 1', SeriesId: SERIES, SeriesName: '12 12 12', Path: path.join(seriesDir, 'Season 01') },
  [EPISODE]: { Id: EPISODE, Type: 'Episode', Name: 'Pilot', SeriesId: SERIES, SeriesName: '12 12 12', Path: path.join(seriesDir, 'Season 01', 'S01E01.mkv') },
  [FILM]: { Id: FILM, Type: 'Movie', Name: 'Nordlys', Path: path.join(filmDir, 'Nordlys (2019).mkv') },
  [LOOSE]: { Id: LOOSE, Type: 'Movie', Name: 'Løs', Path: path.join(filmRoot, 'Løs.mkv') },
  [FAR]: { Id: FAR, Type: 'Series', Name: 'Nordlys', Path: '/media/Serier/Nordlys' },
  [GONE]: { Id: GONE, Type: 'Series', Name: 'Borte', Path: '/ingensteds/Borte' },
};
/** Jellyfin-sti → Skjold-sti (for den falske «skanningen» ved Refresh) */
const toLocal = (p: string) => (p.startsWith('/media/Serier') ? path.join(localSerier, p.slice('/media/Serier'.length)) : p);
/** Temasangene Jellyfin kjenner (oppdateres bare når Skjold ber om Refresh, som i Jellyfin) */
const known: Record<string, any[]> = {};
const refreshes: { id: string; query: URLSearchParams }[] = [];

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const p = url.pathname;
  const send = (d: unknown, s = 200) => {
    rs.writeHead(s, { 'content-type': 'application/json' });
    rs.end(d === undefined ? '' : JSON.stringify(d));
  };
  let body = '';
  rq.on('data', (c) => (body += c));
  rq.on('end', () => {
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: JSON.parse(body).Name === 'ola' ? 'jfola' : 'jfadmin' });
    if (/^\/Users\/[^/]+\/Policy$/.test(p)) return send(undefined, 204);
    if (/^\/Users\/[^/]+$/.test(p)) return send({ Id: 'x', Policy: {} });
    if (p === '/Library/VirtualFolders') {
      return send([
        { Name: 'Serier', ItemId: 'ls', CollectionType: 'tvshows', Locations: [tvRoot, '/media/Serier', '/ingensteds'] },
        { Name: 'Filmer', ItemId: 'lm', CollectionType: 'movies', Locations: [filmRoot] },
      ]);
    }
    const rf = p.match(/^\/Items\/([0-9a-f]{32})\/Refresh$/);
    if (rf && rq.method === 'POST') {
      const it = items[rf[1]!];
      refreshes.push({ id: rf[1]!, query: url.searchParams });
      const local = toLocal(it.Path);
      known[rf[1]!] = fs.existsSync(local)
        ? fs.readdirSync(local).filter((n) => /^theme\.\w+$/i.test(n)).map((n, i) => ({ Id: id(900 + i), Type: 'Audio', Name: 'theme', Path: `${it.Path}/${n}`, DateModified: String(fs.statSync(path.join(local, n)).mtimeMs) }))
        : [];
      return send(undefined, 204);
    }
    const ts = p.match(/^\/Items\/([0-9a-f]{32})\/ThemeSongs$/);
    if (ts) return send({ Items: known[ts[1]!] ?? [], TotalRecordCount: (known[ts[1]!] ?? []).length });
    const it = p.match(/^\/Items\/([0-9a-f]{32})$/);
    if (it) return items[it[1]!] ? send(items[it[1]!]) : send({ message: 'nope' }, 404);
    if (p.startsWith('/Audio/')) return send({ message: 'nope' }, 404);
    send({ message: 'nope' }, 404);
  });
});

/** Filer på «nettet» (en direkte lenke administratoren limer inn) */
const files = http.createServer((rq, rs) => {
  if (rq.url === '/sang.ogg') {
    rs.writeHead(200, { 'content-type': 'audio/ogg', 'content-length': String(OGG.length) });
    return rs.end(OGG);
  }
  rs.writeHead(200, { 'content-type': 'text/html' });
  rs.end('<html>ikke lyd</html>');
});

let app: FastifyInstance;
let admin = '';
let ola = '';
let filesBase = '';
let themeFiles: typeof import('../src/themeFiles.js');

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
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => files.listen(0, '127.0.0.1', r));
  filesBase = `http://127.0.0.1:${(files.address() as AddressInfo).port}`;
  const db = await import('../src/db.js');
  // Skjolds egen bibliotekmappe for serier (Jellyfin ser den som /media/Serier)
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', ?, '2026-01-01T00:00:00Z')", JSON.stringify([localSerier]));
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.3', managed: false });
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  admin = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  ola = issueToken(createUser('ola', 'passord', false), 'Telefon', 'ios');
  themeFiles = await import('../src/themeFiles.js');
  const { themeRefreshTiming, registerThemeEdit } = await import('../src/engine/jellyfin/themeEdit.js');
  Object.assign(themeRefreshTiming, { tries: 3, intervalMs: 5 });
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
  const { installInterceptor } = await import('../src/engine/router.js');
  const { registerTheme } = await import('../src/engine/jellyfin/theme.js');
  installInterceptor(app);
  registerTheme();
  registerThemeEdit();
  await app.register((await import('../src/routes/theme.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
  files.close();
  const { allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  allowPrivateHostsForTests(false);
});

test('admin status: no song yet → reason, the folder as Jellyfin sees it, and that Skjold can write there', async () => {
  const s = await req('GET', `/api/items/${EPISODE}/theme?admin=1`);
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.available, false);
  assert.equal(s.body.admin.ownerId, SERIES);
  assert.equal(s.body.admin.ownerType, 'show');
  assert.equal(s.body.admin.folder, seriesDir);
  assert.equal(s.body.admin.canEdit, true);
  assert.equal(s.body.admin.file, null);
  assert.match(s.body.admin.reason, /Ingen temasang funnet/);
  // Uten ?admin=1, og for vanlige brukere: som før
  assert.deepEqual((await req('GET', `/api/items/${EPISODE}/theme`)).body, { available: false });
  assert.deepEqual((await req('GET', `/api/items/${EPISODE}/theme?admin=1`, { token: ola })).body, { available: false });
});

test('only admins may add or remove a theme song', async () => {
  assert.equal((await req('PUT', `/api/items/${SERIES}/theme`, { token: ola, body: MP3 })).status, 403);
  assert.equal((await req('POST', `/api/items/${SERIES}/theme`, { token: ola, body: { url: `${filesBase}/sang.ogg` } })).status, 403);
  assert.equal((await req('DELETE', `/api/items/${SERIES}/theme`, { token: ola })).status, 403);
  assert.ok(!fs.existsSync(path.join(seriesDir, 'theme.mp3')));
});

test('upload on an episode → theme.mp3 in the series folder, Jellyfin refreshes the series, and the song plays', async () => {
  const r = await req('PUT', `/api/items/${EPISODE}/theme`, { body: MP3 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.saved, 'theme.mp3');
  assert.equal(r.body.backup, null);
  assert.equal(r.body.pending, false);
  assert.equal(r.body.available, true);
  assert.equal(r.body.ownerId, SERIES);
  assert.equal(r.body.admin.file, 'theme.mp3');
  assert.deepEqual(fs.readFileSync(path.join(seriesDir, 'theme.mp3')), MP3);
  const ref = refreshes.at(-1)!;
  assert.equal(ref.id, SERIES);
  assert.equal(ref.query.get('metadataRefreshMode'), 'Default');
  const audio = await req('GET', r.body.url);
  assert.equal(audio.status, 200);
  assert.deepEqual(audio.raw, MP3);
  assert.ok(!fs.readdirSync(seriesDir).some((n) => n.endsWith('.tmp')));
});

test('replacing keeps the old song as theme.mp3.bak and gives a new address right away', async () => {
  const before = (await req('GET', `/api/items/${SERIES}/theme`)).body.url;
  const r = await req('PUT', `/api/items/${SERIES}/theme`, { body: MP3_B, type: 'application/octet-stream' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.backup, 'theme.mp3.bak');
  assert.deepEqual(fs.readFileSync(path.join(seriesDir, 'theme.mp3.bak')), MP3);
  assert.notEqual(r.body.url, before);
  assert.deepEqual((await req('GET', r.body.url)).raw, MP3_B);
});

test('not audio, or a link to a web page → 400 with a Norwegian message', async () => {
  const bad = await req('PUT', `/api/items/${SERIES}/theme`, { body: Buffer.from('<html>hei</html>'.repeat(4)), type: 'audio/mpeg' });
  assert.equal(bad.status, 400);
  assert.match(bad.body.error, /ikke en lydfil/);
  const { allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  // Uten testbryteren stopper SSRF-vernet lokale adresser
  allowPrivateHostsForTests(false);
  const priv = await req('POST', `/api/items/${SERIES}/theme`, { body: { url: `${filesBase}/sang.ogg` } });
  assert.equal(priv.status, 400);
  assert.match(priv.body.error, /lokalt eller privat nett/);
  allowPrivateHostsForTests(true);
  const page = await req('POST', `/api/items/${SERIES}/theme`, { body: { url: `${filesBase}/video` } });
  assert.equal(page.status, 400);
  assert.match(page.body.error, /peker ikke til en lydfil \(text\/html\)/);
  const ftp = await req('POST', `/api/items/${SERIES}/theme`, { body: { url: 'ftp://eksempel.no/sang.mp3' } });
  assert.equal(ftp.status, 400);
});

test('a direct link → fetched, saved as theme.ogg, the old theme.mp3 kept as backup', async () => {
  const { allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  allowPrivateHostsForTests(true);
  const r = await req('POST', `/api/items/${SEASON}/theme`, { body: { url: `${filesBase}/sang.ogg` } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.saved, 'theme.ogg');
  assert.equal(r.body.pending, false);
  assert.deepEqual(fs.readFileSync(path.join(seriesDir, 'theme.ogg')), OGG);
  assert.ok(!fs.existsSync(path.join(seriesDir, 'theme.mp3')));
  assert.ok(fs.existsSync(path.join(seriesDir, 'theme.mp3.bak')));
  assert.equal((await req('GET', r.body.url)).headers['content-type'], 'audio/ogg');
});

test('the path is translated from the library folder when Skjold sees it elsewhere', async () => {
  const s = await req('GET', `/api/items/${FAR}/theme?admin=1`);
  assert.equal(s.body.admin.canEdit, true, JSON.stringify(s.body));
  assert.equal(s.body.admin.folder, '/media/Serier/Nordlys');
  const r = await req('PUT', `/api/items/${FAR}/theme`, { body: MP3 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.ok(fs.existsSync(path.join(localSerier, 'Nordlys', 'theme.mp3')));
  assert.equal(r.body.available, true);
  assert.deepEqual((await req('GET', r.body.url)).raw, MP3); // sendt fra disken, Jellyfin har ingen /Audio her
});

test('read-only folder → 409 with the folder and what to do; the status says so too', async () => {
  const orig = themeFiles.themeFileDeps.checkWritable;
  themeFiles.themeFileDeps.checkWritable = (dir: string) => {
    if (dir === filmDir) throw Object.assign(new Error('read-only file system'), { code: 'EROFS' });
    return orig(dir);
  };
  try {
    const r = await req('PUT', `/api/items/${FILM}/theme`, { body: MP3 });
    assert.equal(r.status, 409);
    assert.equal(r.body.error, `Skjold får ikke skrive i mappen til filmen (${filmDir}). Mediemappen er montert skrivebeskyttet – legg theme.mp3 der selv, eller gi Skjold skrivetilgang.`);
    assert.ok(!fs.readdirSync(filmDir).length);
    const s = await req('GET', `/api/items/${FILM}/theme?admin=1`);
    assert.equal(s.body.admin.canEdit, false);
    assert.match(s.body.admin.problem, /skrivebeskyttet/);
  } finally {
    themeFiles.themeFileDeps.checkWritable = orig;
  }
});

test('a folder Skjold cannot see, or a film loose in the library folder → 409', async () => {
  const gone = await req('PUT', `/api/items/${GONE}/theme`, { body: MP3 });
  assert.equal(gone.status, 409);
  assert.match(gone.body.error, /finner ikke mappen til serien \(\/ingensteds\/Borte\)/);
  const loose = await req('PUT', `/api/items/${LOOSE}/theme`, { body: MP3 });
  assert.equal(loose.status, 409);
  assert.match(loose.body.error, /rett i biblioteksmappen/);
  assert.ok(!fs.existsSync(path.join(filmRoot, 'theme.mp3')));
});

test('remove → theme.* deleted, Jellyfin refreshed, no song; removing again → 404', async () => {
  const r = await req('DELETE', `/api/items/${EPISODE}/theme`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body.removed, ['theme.ogg']);
  assert.equal(r.body.available, false);
  assert.equal(r.body.pending, false);
  assert.equal(r.body.admin.file, null);
  assert.ok(!fs.existsSync(path.join(seriesDir, 'theme.ogg')));
  assert.ok(fs.existsSync(path.join(seriesDir, 'theme.mp3.bak'))); // sikkerhetskopien blir liggende
  assert.equal(refreshes.at(-1)!.id, SERIES);
  assert.equal((await req('DELETE', `/api/items/${SERIES}/theme`)).status, 404);
});
