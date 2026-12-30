// Bibliotek fra SKJOLD_LIBRARIES som legges til etter første oppstart, bibliotekslisten bak innloggingsporten i
// Skjold OS, og mappen velgeren starter i.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-envbib-'));
process.env.STUDIO_PRIVATE = '1';
const media = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-envbib-media-'));
const dir = (n: string) => {
  fs.mkdirSync(path.join(media, n), { recursive: true });
  return path.join(media, n);
};

const { parseLibrarySpecs, planLibraries, syncBuiltinLibraries } = await import('../src/library/envLibraries.js');
const { startFolder } = await import('../src/library/startFolder.js');
const { innerHeaders } = await import('../src/routes/adminExtra.js');
const { config } = await import('../src/config.js');
const { all, run } = await import('../src/db.js');
const { syncEnvLibraries } = await import('../src/engine/jellyfin/admin.js');

const yes = () => true;
const lib = (id: string, name: string, type: 'movies' | 'shows', ...paths: string[]) => ({ id, name, type, paths });

test('listen leses, og ugyldige ledd hoppes over', () => {
  assert.deepEqual(parseLibrarySpecs('movies:Filmer:/m/film; shows:Serier:/m/tv;musikk:X:/x;movies::/y;'), [
    { type: 'movies', name: 'Filmer', path: '/m/film' },
    { type: 'shows', name: 'Serier', path: '/m/tv' },
  ]);
});

test('en ny mappe blir et nytt bibliotek, eller legges i det med samme navn', () => {
  const specs = parseLibrarySpecs('movies:Filmer:/m/film;movies:Filmer:/m/film2;shows:Serier:/m/tv');
  const plan = planLibraries(specs, [lib('1', 'filmer', 'movies', '/m/film')], ['/m/film'], true, yes);
  assert.deepEqual(plan.extend, [{ id: '1', name: 'filmer', paths: ['/m/film2'] }]);
  assert.deepEqual(plan.create, [{ name: 'Serier', type: 'shows', paths: ['/m/tv'] }]);
  assert.deepEqual(plan.seen, ['/m/film', '/m/film2', '/m/tv']);
});

test('et slettet bibliotek kommer ikke tilbake før mappen er tatt ut og lagt inn igjen', () => {
  const specs = parseLibrarySpecs('movies:Filmer:/m/film');
  assert.deepEqual(planLibraries(specs, [], ['/m/film'], true, yes).create, []);
  assert.deepEqual(planLibraries([], [], ['/m/film'], true, yes).seen, []);
  assert.equal(planLibraries(specs, [], [], true, yes).create.length, 1);
});

test('første gang: Skjold OS får de manglende, et eget oppsett røres ikke', () => {
  const specs = parseLibrarySpecs('movies:Filmer:/m/film;shows:Serier:/m/tv');
  const have = [lib('1', 'Kino', 'movies', '/m/film')];
  assert.deepEqual(planLibraries(specs, have, null, true, yes).create.map((l) => l.name), ['Serier']);
  assert.deepEqual(planLibraries(specs, have, null, false, yes).create, []);
  assert.equal(planLibraries(specs, [], null, false, yes).create.length, 2);
});

test('mapper som overlapper et bibliotek hoppes over, og en som ikke er montert prøves igjen', () => {
  const have = [lib('1', 'Alt', 'movies', '/m')];
  assert.deepEqual(planLibraries(parseLibrarySpecs('shows:Serier:/m/tv'), have, [], true, yes).create, []);
  // /m2 ligger ikke i /m
  assert.equal(planLibraries(parseLibrarySpecs('shows:Serier:/m2'), have, [], true, yes).create.length, 1);
  assert.deepEqual(planLibraries(parseLibrarySpecs('shows:Serier:/borte'), [], [], true, () => false), { create: [], extend: [], seen: [] });
});

test('innebygd motor: ny mappe ved neste oppstart', () => {
  const [film, tv] = [dir('b/movies'), dir('b/tv')];
  (config as any).initialLibraries = `movies:Filmer:${film}`;
  assert.deepEqual(syncBuiltinLibraries(), ['Filmer']);
  assert.deepEqual(syncBuiltinLibraries(), []);
  (config as any).initialLibraries = `movies:Filmer:${film};shows:Serier:${tv}`;
  assert.deepEqual(syncBuiltinLibraries(), ['Serier']);
  run('DELETE FROM libraries WHERE name = ?', 'Filmer');
  assert.deepEqual(syncBuiltinLibraries(), []);
  assert.deepEqual(all<{ name: string }>('SELECT name FROM libraries').map((l) => l.name), ['Serier']);
});

// ───────────── Jellyfin
let server: http.Server;
let folders: { Name: string; ItemId: string; CollectionType: string; Locations: string[] }[] = [];
let fail = false;
before(async () => {
  server = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => (body += c));
    rq.on('end', () => {
      const u = new URL(rq.url ?? '/', 'http://x');
      const b = body ? JSON.parse(body) : null;
      if (u.pathname === '/Library/VirtualFolders' && rq.method === 'GET') {
        rs.writeHead(200, { 'content-type': 'application/json' });
        return rs.end(JSON.stringify(folders));
      }
      if (fail) return rs.writeHead(500).end();
      if (u.pathname === '/Library/VirtualFolders' && rq.method === 'POST')
        folders.push({ Name: u.searchParams.get('name')!, ItemId: `i${folders.length}`, CollectionType: u.searchParams.get('collectionType')!, Locations: b.LibraryOptions.PathInfos.map((p: any) => p.Path) });
      if (u.pathname === '/Library/VirtualFolders/Paths' && rq.method === 'POST') folders.find((f) => f.Name === b.Name)!.Locations.push(b.PathInfo.Path);
      rs.writeHead(204).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  setTarget({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, apiKey: 'jf-key' });
});
after(() => server?.close());

test('Jellyfin: server uten bibliotek får dem, også etter første oppstart, og en feil prøves igjen', async () => {
  const [film, film2, tv] = [dir('j/movies'), dir('j/movies2'), dir('j/tv')];
  (config as any).initialLibraries = `movies:Filmer:${film}`;
  fail = true;
  await assert.rejects(syncEnvLibraries());
  fail = false;
  assert.deepEqual(await syncEnvLibraries(), ['Filmer']);
  (config as any).initialLibraries = `movies:Filmer:${film};movies:Filmer:${film2};shows:Serier:${tv}`;
  assert.deepEqual(await syncEnvLibraries(), ['Serier', 'Filmer']);
  assert.deepEqual(folders.map((f) => [f.Name, f.CollectionType, f.Locations]), [['Filmer', 'movies', [film, film2]], ['Serier', 'tvshows', [tv]]]);
  folders = folders.filter((f) => f.Name !== 'Serier');
  assert.deepEqual(await syncEnvLibraries(), []);
});

test('internt kall: token når brukeren har ett, ellers portens headere', () => {
  const req = (token: string, headers: Record<string, string>) => ({ user: { token }, headers }) as any;
  assert.deepEqual(innerHeaders(req('abc', { cookie: 'x' })), { authorization: 'Bearer abc' });
  assert.deepEqual(innerHeaders(req('', { 'x-studio-key': 'k', 'x-studio-sub': 'os-1', 'x-studio-role': 'admin', authorization: 'Bearer studio-session' })), {
    'x-studio-key': 'k', 'x-studio-sub': 'os-1', 'x-studio-role': 'admin',
  });
});

test('mappevelgeren starter i det som er montert', () => {
  const m = (...p: string[]) => p.map((mountPoint) => ({ mountPoint }));
  const system = ['/', '/proc', '/dev/shm', '/etc/hosts', '/config', '/run/secrets/media_key'];
  assert.equal(startFolder(m(...system, '/srv/lagring/media'), yes), '/srv/lagring/media');
  assert.equal(startFolder(m(...system, '/media/movies', '/media/tv'), yes), '/media');
  assert.equal(startFolder(m(...system, '/srv/a', '/mnt/b'), yes), '/');
  assert.equal(startFolder(m(...system, '/data', '/media'), yes, ['/data']), '/media');
  assert.equal(startFolder(m(...system), yes), '/');
});
