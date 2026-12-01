// Delvis skanning i Jellyfin-modus (src/engine/jellyfin/partialScan.ts): stier fra Sonarr/Radarr-webhooken, køen og
// pollingen av nettverksdisker gir POST /Library/Media/Updated i stedet for POST /Library/Refresh.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-delvis-'));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-delvis-media-'));
const MOVIES = path.join(tmp, 'movies');
const SHOWS = path.join(tmp, 'tv');
fs.mkdirSync(MOVIES);
fs.mkdirSync(SHOWS);

let ps: typeof import('../src/engine/jellyfin/partialScan.js');
let queue: typeof import('../src/arr/queue.js');
let updateSettings: typeof import('../src/settings.js').updateSettings;
const calls: { method: string; path: string; body: any }[] = [];
let jellyfin: http.Server;
let radarr: http.Server;
let app: FastifyInstance;

const wait = async (cond: () => boolean, ms = 3000) => {
  for (let t = 0; !cond() && t < ms; t += 20) await new Promise((r) => setTimeout(r, 20));
};
const scans = () => calls.filter((c) => c.path === '/Library/Refresh' || c.path === '/Library/Media/Updated');

before(async () => {
  jellyfin = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => (body += c));
    rq.on('end', () => {
      const p = new URL(rq.url ?? '/', 'http://x').pathname;
      calls.push({ method: rq.method ?? '', path: p, body: body ? JSON.parse(body) : null });
      const send = (d: unknown, s = 200) => {
        rs.writeHead(s, { 'content-type': 'application/json' });
        rs.end(d === undefined ? '' : JSON.stringify(d));
      };
      if (p === '/Library/VirtualFolders')
        return send([
          { Name: 'Filmer', ItemId: 'm1', CollectionType: 'movies', Locations: [MOVIES], LibraryOptions: { EnableRealtimeMonitor: true } },
          { Name: 'Serier', ItemId: 's1', CollectionType: 'tvshows', Locations: [SHOWS], LibraryOptions: { EnableRealtimeMonitor: true } },
        ]);
      if (p === '/Library/Refresh' || p === '/Library/Media/Updated') return send(undefined, 204);
      send({ message: 'nope' }, 404);
    });
  });
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  // Radarr som bare kjenner film 7 (mappen slik Radarr ser den)
  radarr = http.createServer((rq, rs) => {
    rs.writeHead(rq.url === '/api/v3/movie/7' ? 200 : 404, { 'content-type': 'application/json' });
    rs.end(JSON.stringify(rq.url === '/api/v3/movie/7' ? { id: 7, title: 'Fjordlys', path: '/data/movies/Fjordlys (2024)' } : {}));
  });
  await new Promise<void>((r) => radarr.listen(0, '127.0.0.1', r));

  ({ updateSettings } = await import('../src/settings.js'));
  updateSettings(
    { engineMode: 'jellyfin', jellyfinManaged: false, radarrUrl: `http://127.0.0.1:${(radarr.address() as AddressInfo).port}`, radarrApiKey: 'nokkel', libraryAutoScan: true, partialScan: true } as any,
    { internal: true },
  );
  const { engineState } = await import('../src/engine/state.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.0' });
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  ps = await import('../src/engine/jellyfin/partialScan.js');
  // Skanningene spores (scanTracker.ts), men rundene kjøres ikke her
  (await import('../src/engine/jellyfin/scanTracker.js')).scanTiming.tickMs = 1e9;
  queue = await import('../src/arr/queue.js');
});

after(async () => {
  await app?.close();
  jellyfin?.close();
  radarr?.close();
});

beforeEach(() => {
  calls.length = 0;
  updateSettings({ partialScan: true, libraryAutoScan: true } as any, { internal: true });
});

// ───────────── Rene deler

test('stier: normalisering og SKJOLD_PATH_MAP', () => {
  assert.equal(ps.normPath('/media//tv/'), '/media/tv');
  assert.equal(ps.normPath('D:\\TV\\Serie'), 'D:/TV/Serie');
  assert.deepEqual(ps.parsePathMap('/tv=/media/tv; /data/movies=/media/movies ,feil'), [
    { from: '/data/movies', to: '/media/movies' },
    { from: '/tv', to: '/media/tv' },
  ]);
});

test('stier: Sonarr/Radarr-stier oversettes til Jellyfins bibliotekmapper', () => {
  const roots = ['/media/movies', '/media/tv'];
  // Samme sti
  assert.equal(ps.toJellyfinPath('/media/tv/Vinterhavn/Season 01/e1.mkv', roots), '/media/tv/Vinterhavn/Season 01/e1.mkv');
  // Mappe med samme navn som bibliotekmappen
  assert.equal(ps.toJellyfinPath('/tv/Vinterhavn/Season 01/e1.mkv', roots), '/media/tv/Vinterhavn/Season 01/e1.mkv');
  assert.equal(ps.toJellyfinPath('/mnt/user/data/Movies/Fjordlys (2024)', roots), '/media/movies/Fjordlys (2024)');
  // Én felles bibliotekmappe for alt
  assert.equal(ps.toJellyfinPath('/data/media/tv/Vinterhavn', ['/media']), '/media/tv/Vinterhavn');
  // Eksplisitt kobling vinner
  assert.equal(ps.toJellyfinPath('/serier/Vinterhavn', roots, ps.parsePathMap('/serier=/media/tv')), '/media/tv/Vinterhavn');
  // Flere røtter med samme navn: flest like mappenavn bakover
  assert.equal(ps.toJellyfinPath('/nas/4k/movies/Film', ['/media/hd/movies', '/media/4k/movies']), '/media/4k/movies/Film');
  // Ukjent → null (full skanning)
  assert.equal(ps.toJellyfinPath('/downloads/complete/Film', roots), null);
  assert.equal(ps.toJellyfinPath('relativ/sti', roots), null);
});

test('webhook: hendelse → stier', () => {
  // Radarr v3: relativ sti + filmmappe
  assert.deepEqual(ps.webhookChanges({ eventType: 'Download', movie: { folderPath: '/movies/Fjordlys (2024)' }, movieFile: { relativePath: 'Fjordlys (2024).mkv' } }), [
    { path: '/movies/Fjordlys (2024)/Fjordlys (2024).mkv', type: 'Created' },
  ]);
  // Sonarr: oppgradering (gammel fil slettet, ny lagt til)
  assert.deepEqual(
    ps.webhookChanges({ eventType: 'Download', isUpgrade: true, series: { path: '/tv/Vinterhavn' }, episodeFile: { path: '/tv/Vinterhavn/Season 01/S01E01 1080p.mkv' }, deletedFiles: [{ path: '/tv/Vinterhavn/Season 01/S01E01 720p.mkv' }] }),
    [
      { path: '/tv/Vinterhavn/Season 01/S01E01 720p.mkv', type: 'Deleted' },
      { path: '/tv/Vinterhavn/Season 01/S01E01 1080p.mkv', type: 'Created' },
    ],
  );
  // Sonarr v4 ImportComplete (hel sesongpakke)
  assert.equal(ps.webhookChanges({ eventType: 'ImportComplete', series: { path: '/tv/V' }, episodeFiles: [{ relativePath: 'S1/e1.mkv' }, { relativePath: 'S1/e2.mkv' }] }).length, 2);
  // Omdøping
  assert.deepEqual(ps.webhookChanges({ eventType: 'Rename', series: { path: '/tv/V' }, renamedEpisodeFiles: [{ previousPath: '/tv/V/a.mkv', path: '/tv/V/b.mkv' }] }), [
    { path: '/tv/V/a.mkv', type: 'Deleted' },
    { path: '/tv/V/b.mkv', type: 'Created' },
  ]);
  // Omdøping uten fil-liste: hele seriemappen
  assert.deepEqual(ps.webhookChanges({ eventType: 'Rename', series: { path: '/tv/V' } }), [{ path: '/tv/V', type: 'Modified' }]);
  assert.deepEqual(ps.webhookChanges({ eventType: 'EpisodeFileDelete', series: { path: '/tv/V' }, episodeFile: { relativePath: 'S1/e1.mkv' } }), [{ path: '/tv/V/S1/e1.mkv', type: 'Deleted' }]);
  assert.deepEqual(ps.webhookChanges({ eventType: 'MovieDelete', movie: { folderPath: '/movies/F' } }), [{ path: '/movies/F', type: 'Deleted' }]);
  assert.deepEqual(ps.webhookChanges({ eventType: 'SeriesDelete', series: { path: '/tv/V' } }), [{ path: '/tv/V', type: 'Deleted' }]);
  // Ingen sti → tom liste (full skanning)
  assert.deepEqual(ps.webhookChanges({ eventType: 'Download', series: { title: 'V' } }), []);
  assert.deepEqual(ps.webhookChanges({ eventType: 'Test' }), []);
});

test('øyeblikksbilder: ny, endret og slettet → bare det som endret seg', () => {
  const prev = new Map([
    ['/tv/A', 1], ['/tv/A/Season 01', 1], ['/tv/A/Season 02', 1],
    ['/tv/B', 1], ['/tv/B/Season 01', 1],
    ['/tv/Gammel', 1], ['/tv/Gammel/Season 01', 1],
  ]);
  const next = new Map([
    ['/tv/A', 2], ['/tv/A/Season 01', 2], ['/tv/A/Season 02', 1], ['/tv/A/Season 03', 2], // ny episode i S1, ny sesong 3
    ['/tv/B', 2], ['/tv/B/Season 01', 1], // noe annet i seriemappen (f.eks. en løs episode)
    ['/tv/Ny', 3], ['/tv/Ny/Season 01', 3], // ny serie
  ]);
  assert.deepEqual(ps.diffSnapshot(prev, next), [
    { path: '/tv/A/Season 01', type: 'Modified' },
    { path: '/tv/A/Season 03', type: 'Created' },
    { path: '/tv/B', type: 'Modified' },
    { path: '/tv/Gammel', type: 'Deleted' },
    { path: '/tv/Ny', type: 'Created' },
  ]);
  assert.deepEqual(ps.diffSnapshot(prev, new Map(prev)), []);
});

test('øyeblikksbilder: leser bare to nivåer, hopper over skjulte mapper og andre filer', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-snap-'));
  fs.mkdirSync(path.join(root, 'Vinterhavn', 'Season 01', 'dypt'), { recursive: true });
  fs.writeFileSync(path.join(root, 'Vinterhavn', 'Season 01', 'e1.mkv'), '');
  fs.writeFileSync(path.join(root, 'Vinterhavn', 'tvshow.nfo'), '');
  fs.mkdirSync(path.join(root, '@eaDir'));
  fs.writeFileSync(path.join(root, 'løs.mkv'), '');
  const snap = await ps.readSnapshot(root, true);
  assert.deepEqual([...snap.keys()].sort(), [path.join(root, 'Vinterhavn'), path.join(root, 'Vinterhavn', 'Season 01'), path.join(root, 'løs.mkv')].sort());
  assert.equal((await ps.readSnapshot(root, false)).size, 2);
});

test('lokal sti: samme sti, ellers Skjolds egen bibliotekmappe med samme navn', () => {
  const exists = (p: string) => ['/media/tv', '/media/movies'].includes(p);
  assert.equal(ps.localRootFor('/media/tv', exists, []), '/media/tv');
  assert.equal(ps.localRootFor('/data/tv', exists, ['/media/tv', '/media/movies']), '/media/tv');
  assert.equal(ps.localRootFor('/data/anime', exists, ['/media/tv']), null);
});

// ───────────── Mot Jellyfin (mock)

test('Jellyfin: webhook-stier gir Media/Updated, ikke Library/Refresh', async () => {
  await queue.arrHooks.refreshLibrary(['sonarr'], {
    changes: ps.webhookChanges({ eventType: 'Download', series: { path: '/tv/Vinterhavn' }, episodeFile: { path: '/tv/Vinterhavn/Season 01/e1.mkv' } }),
  });
  assert.deepEqual(scans().map((c) => c.path), ['/Library/Media/Updated']);
  assert.deepEqual(scans()[0]!.body, { Updates: [{ Path: `${SHOWS}/Vinterhavn/Season 01/e1.mkv`, UpdateType: 'Created' }] });
});

test('Jellyfin: delvis skanning av, ukjent sti eller ingen sti → full skanning som før', async () => {
  const changes = [{ path: '/tv/Vinterhavn', type: 'Modified' as const }];
  updateSettings({ partialScan: false } as any, { internal: true });
  await queue.arrHooks.refreshLibrary(['sonarr'], { changes });
  updateSettings({ partialScan: true } as any, { internal: true });
  await queue.arrHooks.refreshLibrary(['sonarr'], { changes: [{ path: '/downloads/x.mkv', type: 'Created' }] });
  await queue.arrHooks.refreshLibrary(['sonarr'], { changes: null });
  assert.deepEqual(scans().map((c) => c.path), ['/Library/Refresh', '/Library/Refresh', '/Library/Refresh']);
});

test('Jellyfin: ferdig nedlasting i køen skanner bare filmmappen', async () => {
  const done = { id: 1, kind: 'radarr', title: 'Fjordlys', movieId: 7, status: 'completed' } as any;
  await queue.arrHooks.refreshLibrary(['radarr'], { finished: [done] });
  assert.deepEqual(scans().map((c) => c.body), [{ Updates: [{ Path: `${MOVIES}/Fjordlys (2024)`, UpdateType: 'Modified' }] }]);
  // Ukjent film (Radarr svarer 404) → full skanning
  calls.length = 0;
  await queue.arrHooks.refreshLibrary(['radarr'], { finished: [{ ...done, movieId: 8 }] });
  assert.deepEqual(scans().map((c) => c.path), ['/Library/Refresh']);
});

test('Jellyfin: webhook-ruten samler hendelsene og sender stiene videre', async () => {
  const { run } = await import('../src/db.js');
  run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', 'arrWebhookSecret', 'hemmelig');
  const webhook = await import('../src/arr/webhook.js');
  webhook.webhookTiming.debounceMs = 100;
  const Fastify = (await import('fastify')).default;
  app = Fastify();
  webhook.registerArrWebhook(app);
  await app.ready();
  for (const n of [1, 2]) {
    const r = await app.inject({ method: 'POST', url: '/api/arr/webhook/radarr/hemmelig', payload: { eventType: 'Download', movie: { folderPath: `/movies/Film ${n}` }, movieFile: { relativePath: `Film ${n}.mkv` } } });
    assert.equal(r.statusCode, 200);
  }
  await wait(() => scans().length > 0);
  assert.deepEqual(scans().map((c) => c.body), [
    { Updates: [{ Path: `${MOVIES}/Film 1/Film 1.mkv`, UpdateType: 'Created' }, { Path: `${MOVIES}/Film 2/Film 2.mkv`, UpdateType: 'Created' }] },
  ]);
});

test('Jellyfin: nettverksdisker polles – nye mapper gir Media/Updated, status vises', async () => {
  ps.partialDeps.watchMode = () => ({ poll: true, fsType: 'nfs4', reason: 'Nettverksdisk' });
  ps.partialTiming.delayMs = 10;
  ps.resetPartialScan();
  fs.mkdirSync(path.join(SHOWS, 'Vinterhavn', 'Season 01'), { recursive: true });
  fs.mkdirSync(path.join(MOVIES, 'Fjordlys (2024)'), { recursive: true });
  assert.deepEqual(await ps.pollOnce(), [], 'første runde lager bare øyeblikksbildet');
  assert.deepEqual(ps.pollStatus(SHOWS), { status: 'active', fsType: 'nfs4', message: null, pollSec: Math.round(ps.partialTiming.pollMs / 1000), reason: 'Nettverksdisk' });
  // Ny sesong og ny film; mtime settes fram så endringen ses også på filsystemer med grov tidsoppløsning
  fs.mkdirSync(path.join(SHOWS, 'Vinterhavn', 'Season 02'));
  fs.utimesSync(path.join(SHOWS, 'Vinterhavn'), new Date(), new Date(Date.now() + 5000));
  fs.mkdirSync(path.join(MOVIES, 'Stormkast (2025)'));
  const found = await ps.pollOnce();
  assert.deepEqual(found, [
    { path: `${MOVIES}/Stormkast (2025)`, type: 'Created' },
    { path: `${SHOWS}/Vinterhavn/Season 02`, type: 'Created' },
  ]);
  await wait(() => scans().length > 0);
  assert.deepEqual(scans().map((c) => c.path), ['/Library/Media/Updated']);
  assert.equal(scans()[0]!.body.Updates.length, 2);
  // «Skann biblioteker automatisk» av: ingen polling og ingen status
  updateSettings({ libraryAutoScan: false } as any, { internal: true });
  assert.equal(ps.pollStatus(SHOWS), null);
  assert.deepEqual(await ps.pollOnce(), []);
});
