// Temamusikk med Jellyfin som motor, mot en falsk Jellyfin: ThemeSongs med brukerens Jellyfin-bruker (tilgang),
// serien sin sang på sesonger og episoder, strømming gjennom Skjold (fil eller /Audio/{id}/stream med Range, uten
// Jellyfin-nøkkel ut) og pluginen «Theme Songs» (status, installering, ingen kilde lagt til av seg selv).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-theme-'));

const id = (n: number) => String(n).padStart(32, '0');
const SERIES = id(1);
const SEASON = id(2);
const EPISODE = id(3);
const FILM = id(4); // temasang bare i Jellyfin (stien finnes ikke her) → strømmes fra /Audio
const QUIET = id(5); // film uten temasang
const SERIES_THEME = id(11);
const FILM_THEME = id(12);
const localTheme = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-theme-media-')), 'theme.mp3');
fs.writeFileSync(localTheme, 'lokal-sang');
const REMOTE = Buffer.from('fjern-sang-'.repeat(20));

const items: Record<string, any> = {
  [SERIES]: { Id: SERIES, Type: 'Series', Name: 'Vinterhavn' },
  [SEASON]: { Id: SEASON, Type: 'Season', Name: 'Sesong 1', SeriesId: SERIES, SeriesName: 'Vinterhavn' },
  [EPISODE]: { Id: EPISODE, Type: 'Episode', Name: 'Pilot', SeriesId: SERIES, SeriesName: 'Vinterhavn' },
  [FILM]: { Id: FILM, Type: 'Movie', Name: 'Nordlys' },
  [QUIET]: { Id: QUIET, Type: 'Movie', Name: 'Stille' },
};
const themes: Record<string, any[]> = {
  [SERIES]: [{ Id: SERIES_THEME, Name: 'theme', Type: 'Audio', Path: localTheme }],
  [FILM]: [{ Id: FILM_THEME, Name: 'Nordlys', Type: 'Audio', Path: '/media/Filmer/Nordlys/theme-music/Nordlys.mp3' }],
};
/** Jellyfin-brukeren til «ola» ser ikke filmbiblioteket */
const noFilms = new Set([FILM, QUIET]);

const seen: { method: string; path: string; auth: string; range?: string; query: URLSearchParams }[] = [];
let packages: any[] = [];
const installs: string[] = [];

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const p = url.pathname;
  seen.push({ method: rq.method ?? 'GET', path: p, auth: String(rq.headers.authorization ?? ''), range: rq.headers.range, query: url.searchParams });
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
    const user = url.searchParams.get('userId');
    const ts = p.match(/^\/Items\/([0-9a-f]{32})\/ThemeSongs$/);
    if (ts) {
      if (user === 'jfola' && noFilms.has(ts[1]!)) return send({ message: 'nope' }, 404);
      assert.equal(url.searchParams.get('inheritFromParent'), 'true');
      return send({ OwnerId: ts[1], Items: themes[ts[1]!] ?? [], TotalRecordCount: (themes[ts[1]!] ?? []).length });
    }
    const it = p.match(/^\/Items\/([0-9a-f]{32})$/);
    if (it) {
      if (!user) return send({ message: 'userId mangler' }, 400);
      if (user === 'jfola' && noFilms.has(it[1]!)) return send({ message: 'nope' }, 404);
      return items[it[1]!] ? send(items[it[1]!]) : send({ message: 'nope' }, 404);
    }
    if (p === `/Audio/${FILM_THEME}/stream`) {
      assert.equal(url.searchParams.get('static'), 'true');
      const m = /bytes=(\d+)-(\d+)/.exec(String(rq.headers.range ?? ''));
      if (m) {
        const [a, b] = [Number(m[1]), Number(m[2])];
        rs.writeHead(206, { 'content-type': 'audio/mpeg', 'content-range': `bytes ${a}-${b}/${REMOTE.length}`, 'content-length': String(b - a + 1), 'accept-ranges': 'bytes', 'x-jellyfin-hemmelig': 'nei' });
        return rs.end(REMOTE.subarray(a, b + 1));
      }
      rs.writeHead(200, { 'content-type': 'audio/mpeg', 'content-length': String(REMOTE.length), 'accept-ranges': 'bytes' });
      return rs.end(REMOTE);
    }
    if (p === '/Plugins') return send(installs.length ? [{ Id: 'afe1de9c63e446928d8c7c964df19eb2', Name: 'Theme Songs', Version: '10.11.0.2', Status: 'Restart' }] : []);
    if (p === '/Packages') return send(packages);
    if (p.startsWith('/Packages/Installed/') && rq.method === 'POST') {
      installs.push(`${decodeURIComponent(p.slice('/Packages/Installed/'.length))}|${url.searchParams.get('assemblyGuid')}|${url.searchParams.get('version')}|${url.searchParams.get('repositoryUrl')}`);
      return send(undefined, 204);
    }
    if (p === '/Repositories') return send([{ Name: 'Jellyfin Stable', Url: 'https://repo.jellyfin.org/files/plugin/manifest.json', Enabled: true }]);
    send({ message: 'nope' }, 404);
  });
});

let app: FastifyInstance;
let admin = '';
let ola = '';
const req = async (method: string, url: string, token: string | null = admin, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method: method as any, url, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });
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
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.3', managed: false });
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  const { createUser, issueToken, userFromToken, tokenFromRequest, requireAdmin } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  admin = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
  ola = issueToken(createUser('ola', 'passord', false), 'Telefon', 'ios');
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
  const { registerTheme, registerThemeSongsRoutes } = await import('../src/engine/jellyfin/theme.js');
  installInterceptor(app);
  registerTheme();
  // De innebygde rutene finnes alltid (motoren tar dem over i preHandler)
  await app.register((await import('../src/routes/theme.js')).default);
  await app.register(async (r) => registerThemeSongsRoutes(r, (q: any) => requireAdmin(q)));
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
});

test('series, season and episode share the series\' theme song (asked with the user\'s Jellyfin user)', async () => {
  const s = await req('GET', `/api/items/${SERIES}/theme`);
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.available, true);
  assert.equal(s.body.ownerId, SERIES);
  assert.equal(s.body.title, 'Vinterhavn');
  assert.ok(s.body.url.startsWith(`/api/items/${SERIES}/theme/audio?v=`));
  for (const x of [SEASON, EPISODE]) assert.deepEqual((await req('GET', `/api/items/${x}/theme`)).body, s.body);
  const ask = seen.find((r) => r.path === `/Items/${SERIES}/ThemeSongs`)!;
  assert.equal(ask.query.get('userId'), 'jfadmin');
  assert.match(ask.auth, /Token="jf-key"/);
  assert.ok(!seen.some((r) => r.path === `/Items/${SEASON}/ThemeSongs`)); // sesongen bruker serien
});

test('a theme file on the same disk is sent directly, with Range', async () => {
  const { body } = await req('GET', `/api/items/${EPISODE}/theme`);
  const n = seen.length;
  const r = await req('GET', body.url);
  assert.equal(r.status, 200);
  assert.equal(r.headers['content-type'], 'audio/mpeg');
  assert.equal(r.raw.toString(), 'lokal-sang');
  assert.ok(!seen.slice(n).some((x) => x.path.startsWith('/Audio/')));
  const part = await req('GET', body.url, admin, { range: 'bytes=0-4' });
  assert.equal(part.status, 206);
  assert.equal(part.raw.toString(), 'lokal');
});

test('otherwise streamed from Jellyfin\'s /Audio/{id}/stream: Range passed on, only audio headers back, cacheable', async () => {
  const { body } = await req('GET', `/api/items/${FILM}/theme`);
  assert.equal(body.available, true);
  const r = await req('GET', body.url, admin, { range: 'bytes=0-9' });
  assert.equal(r.status, 206);
  assert.equal(r.headers['content-range'], `bytes 0-9/${REMOTE.length}`);
  assert.equal(r.raw.toString(), REMOTE.subarray(0, 10).toString());
  assert.equal(r.headers['x-jellyfin-hemmelig'], undefined);
  assert.match(String(r.headers['cache-control']), /private, max-age=86400/);
  const audio = seen.filter((x) => x.path === `/Audio/${FILM_THEME}/stream`).at(-1)!;
  assert.equal(audio.range, 'bytes=0-9');
  assert.match(audio.auth, /Token="jf-key"/);
  assert.ok(!JSON.stringify(r.headers).includes('jf-key'));
  const full = await req('GET', body.url);
  assert.equal(full.status, 200);
  assert.equal(full.raw.length, REMOTE.length);
});

test('no theme → available false; a user without access to the library → 404', async () => {
  assert.deepEqual((await req('GET', `/api/items/${QUIET}/theme`)).body, { available: false });
  assert.equal((await req('GET', `/api/items/${QUIET}/theme/audio`)).status, 404);
  assert.equal((await req('GET', `/api/items/${FILM}/theme`, ola)).status, 404);
  assert.equal((await req('GET', `/api/items/${FILM}/theme/audio`, ola)).status, 404);
  assert.equal((await req('GET', `/api/items/${SERIES}/theme`, ola)).body.available, true);
  assert.equal((await req('GET', `/api/items/${FILM}/theme`, null)).status, 401);
});

test('lookups are cached briefly per user and owner', async () => {
  const count = () => seen.filter((x) => x.path === `/Items/${SERIES}/ThemeSongs`).length;
  const before = count();
  await req('GET', `/api/items/${EPISODE}/theme`);
  await req('GET', `/api/items/${SERIES}/theme`);
  assert.equal(count(), before);
});

test('Theme Songs plugin: not in any repository → status says so, install refuses and adds no repository', async () => {
  const s = await req('GET', '/api/plugins/theme-songs');
  assert.equal(s.status, 200, JSON.stringify(s.body));
  assert.equal(s.body.installed, false);
  assert.equal(s.body.inCatalog, false);
  assert.match(s.body.repository.url, /danieladov\/JellyfinPluginManifest/);
  const i = await req('POST', '/api/plugins/theme-songs/install');
  assert.equal(i.status, 409);
  assert.match(i.body.error, /Plugin-kilder/);
  assert.ok(!seen.some((x) => x.path === '/Repositories' && x.method !== 'GET'));
  assert.equal(installs.length, 0);
  assert.equal((await req('GET', '/api/plugins/theme-songs', ola)).status, 403);
});

test('Theme Songs plugin in the catalogue → one-click install of the newest version', async () => {
  packages = [
    { guid: 'f21bbed8-3a97-4d8b-88b2-48aaa65427cb', name: 'Merge Versions', versions: [{ version: '12.0.1.0' }] },
    { guid: 'afe1de9c-63e4-4692-8d8c-7c964df19eb2', name: 'Theme Songs', versions: [{ version: '10.11.0.2', repositoryUrl: 'https://kilde.eksempel.no/manifest.json', repositoryName: 'Theme Songs (danieladov)' }] },
  ];
  const s = await req('GET', '/api/plugins/theme-songs');
  assert.equal(s.body.inCatalog, true);
  assert.equal(s.body.version, '10.11.0.2');
  const i = await req('POST', '/api/plugins/theme-songs/install');
  assert.equal(i.status, 200, JSON.stringify(i.body));
  assert.deepEqual(installs, ['Theme Songs|afe1de9c-63e4-4692-8d8c-7c964df19eb2|10.11.0.2|https://kilde.eksempel.no/manifest.json']);
  const after = await req('GET', '/api/plugins/theme-songs');
  assert.equal(after.body.installed, true);
  assert.equal(after.body.status, 'restart');
});
