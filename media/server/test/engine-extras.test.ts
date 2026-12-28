// Jellyfin-motoren mot en falsk Jellyfin: utgaver (MediaSources med navn), valgt mediaSourceId til PlaybackInfo,
// GET /api/items/:id/extras fra LocalTrailers + SpecialFeatures, og avspilling av et ekstramateriale.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-extras-'));

const id = (n: number) => String(n).padStart(32, '0');
const FILM = id(1);
const DC = id(2); // the Director's Cut version (its own item id in Jellyfin)
const TRAILER = id(3);
const BTS = id(4);
const THEME = id(5);
const HIDDEN = id(6); // not visible for the user
const PERSON = id(8);
const SHOW = id(9);

const stream = (w: number, h: number) => [
  { Type: 'Video', Index: 0, Codec: 'h264', Width: w, Height: h },
  { Type: 'Audio', Index: 1, Codec: 'aac', Channels: 2, IsDefault: true, Language: 'eng' },
];
const source = (Id: string, Path: string, Name: string, w: number, h: number) => ({
  Id, Name, Path, Container: 'mp4', RunTimeTicks: 600_000_000, Size: 1000, MediaStreams: stream(w, h),
});
const items = new Map<string, any>([
  [FILM, {
    Id: FILM, Type: 'Movie', Name: 'Alien', RunTimeTicks: 600_000_000,
    MediaSources: [
      source(FILM, '/media/Alien (1979)/Alien (1979) - 2160p.mp4', '2160p', 3840, 2160),
      source(DC, "/media/Alien (1979)/Alien (1979) - Director's Cut.mp4", "Director's Cut", 1920, 1080),
    ],
  }],
  [TRAILER, { Id: TRAILER, Type: 'Trailer', ExtraType: 'Trailer', Name: 'Offisiell trailer', RunTimeTicks: 1_200_000_000, ImageTags: { Primary: 'p1' },
    MediaSources: [source(TRAILER, '/media/Alien (1979)/trailers/Offisiell trailer.mp4', 'Offisiell trailer', 1920, 1080)] }],
  [BTS, { Id: BTS, Type: 'Video', ExtraType: 'BehindTheScenes', Name: 'Slik ble romskipet laget', RunTimeTicks: 3_000_000_000, ImageTags: {},
    MediaSources: [source(BTS, '/media/Alien (1979)/behind the scenes/Romskipet.mp4', 'Romskipet', 1280, 720)] }],
]);

// Personsiden: filmen (Alien, sett) og en serie (påbegynt) med Ola i rollelisten
const people = (role: string, type = 'Actor') => [{ Id: PERSON, Name: 'Ola Nordmann', Type: type, Role: role }];
items.get(FILM).People = people('Ripley');
items.get(FILM).Path = '/media/filmer/Alien (1979)/Alien (1979).mp4';
items.get(FILM).ProductionYear = 1979;
items.get(FILM).PremiereDate = '1979-05-25T00:00:00Z';
items.get(FILM).ProviderIds = { Tmdb: '348' };
items.get(FILM).UserData = { Played: true, LastPlayedDate: '2026-11-01T20:00:00Z' };
items.set(SHOW, { Id: SHOW, Type: 'Series', Name: 'Romstasjonen', ProductionYear: 2024, PremiereDate: '2024-01-15T00:00:00Z',
  Path: '/media/serier/Romstasjonen', ChildCount: 2, RecursiveItemCount: 10, ProviderIds: {},
  UserData: { Played: false, UnplayedItemCount: 7, LastPlayedDate: '2026-11-20T20:00:00Z' }, People: people('Seg selv') });
items.set(PERSON, { Id: PERSON, Type: 'Person', Name: 'Ola Nordmann', Overview: 'Norsk skuespiller.', PremiereDate: '1980-02-03T00:00:00Z', ProviderIds: {}, ImageTags: { Primary: 'x' } });

const playbackBodies: { id: string; body: any }[] = [];
const calls: string[] = [];

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const send = (d: unknown, s = 200) => {
    rs.writeHead(s, { 'content-type': 'application/json' });
    rs.end(d === undefined ? '' : JSON.stringify(d));
  };
  let body = '';
  rq.on('data', (c) => (body += c));
  rq.on('end', () => {
    const p = url.pathname;
    calls.push(`${rq.method} ${p}?userId=${url.searchParams.get('userId') ?? ''}`);
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: 'jfuser1' });
    if (p === '/Users/AuthenticateByName') return send({ AccessToken: 'user-token' });
    if (/^\/Users\/[^/]+\/Policy$/.test(p)) return send(undefined, 204);
    if (/^\/Users\/[^/]+$/.test(p)) return send({ Id: 'jfuser1', Policy: {} });
    if (p.startsWith('/MediaSegments/')) return send({ Items: [] });
    if (p === '/Sessions/Playing' || p === '/Sessions/Playing/Progress' || p === '/Sessions/Playing/Stopped') return send(undefined, 204);
    if (p === `/Items/${FILM}/LocalTrailers`) return send([items.get(TRAILER)]);
    if (p === `/Items/${FILM}/SpecialFeatures`) {
      return send([items.get(BTS), { Id: THEME, Type: 'Audio', ExtraType: 'ThemeSong', Name: 'Tema' }, items.get(TRAILER)]);
    }
    if (/\/(LocalTrailers|SpecialFeatures)$/.test(p)) return send([]);
    if (p === '/Library/VirtualFolders') {
      return send([
        { Name: 'Filmer', ItemId: id(20), CollectionType: 'movies', Locations: ['/media/filmer'] },
        { Name: 'Serier', ItemId: id(21), CollectionType: 'tvshows', Locations: ['/media/serier'] },
      ]);
    }
    if (p === '/Items' && url.searchParams.get('personIds') === PERSON) {
      return send({ Items: [items.get(SHOW), items.get(FILM)], TotalRecordCount: 2 });
    }
    if (p === '/Items' && url.searchParams.get('fields')?.includes('MediaStreams')) {
      const base = items.get(FILM);
      return send({ Items: [
        {...base, MediaStreams:[{Type:'Subtitle', Language:'nob'}]},
        {...base, Id: DC, MediaStreams:[{Type:'Subtitle', Language:'nor', IsForced:true}]},
      ], TotalRecordCount:2 });
    }
    if (p === `/Items/${FILM}/RemoteSearch/Subtitles/nor`) return send([{Id:'tekst',Name:'Norsk tekst'}]);
    if (p === `/Items/${FILM}/RemoteSearch/Subtitles/dan`) return send({},500);
    const pi = p.match(/^\/Items\/([0-9a-f]{32})\/PlaybackInfo$/);
    if (pi) {
      const b = JSON.parse(body);
      playbackBodies.push({ id: pi[1]!, body: b });
      const it = items.get(pi[1]!);
      const ms = it.MediaSources.find((m: any) => m.Id === b.MediaSourceId) ?? it.MediaSources[0];
      return send({ PlaySessionId: 'ps1', MediaSources: [{ ...ms, SupportsDirectPlay: true, SupportsDirectStream: true }] });
    }
    const item = p.match(/^\/Items\/([0-9a-f]{32})$/);
    if (item && item[1] === HIDDEN) return send({ message: 'nope' }, 404);
    if (item && items.has(item[1]!)) return send(items.get(item[1]!));
    send({ message: 'nope' }, 404);
  });
});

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
const DEVICE = { name: 'web', containers: ['mp4'], videoCodecs: ['h264'], audioCodecs: ['aac'] };

before(async () => {
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.11', managed: false });
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  token = issueToken(createUser('ola', 'passord', false), 'Chrome', 'web');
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
  const { registerPlayback } = await import('../src/engine/jellyfin/playback.js');
  const { registerBrowse } = await import('../src/engine/jellyfin/browse.js');
  const { registerExtras } = await import('../src/engine/jellyfin/extras.js');
  installInterceptor(app);
  registerBrowse();
  (await import('../src/engine/jellyfin/subtitles.js')).registerSubtitles();
  await app.register((await import('../src/routes/subtitles.js')).default);
  app.get('/api/items',async()=>{throw Error('Forventet Jellyfin')});
  registerExtras();
  registerPlayback(app);
  // The builtin route exists too – the engine must answer first
  await app.register((await import('../src/routes/extras.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
});

test('utgaver: hver MediaSource har name/edition fra filnavnet', async () => {
  const r = await req('GET', `/api/items/${FILM}`);
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(r.body.mediaSources.map((s: any) => [s.id, s.name, s.edition]), [
    [FILM, '4K', null],
    [DC, "Director's Cut", "Director's Cut"],
  ]);
});

test('avspilling: valgt mediaSourceId sendes til PlaybackInfo, ukjent id gir første kilde', async () => {
  const dc = await req('POST', `/api/items/${FILM}/playback`, { device: DEVICE, mediaSourceId: DC });
  assert.equal(dc.status, 200, dc.raw);
  assert.equal(playbackBodies.at(-1)!.body.MediaSourceId, DC);
  assert.equal(dc.body.mediaSourceId, DC);
  // Med bindestreker (Guid-form) går også
  const dashed = `${DC.slice(0, 8)}-${DC.slice(8, 12)}-${DC.slice(12, 16)}-${DC.slice(16, 20)}-${DC.slice(20)}`;
  await req('POST', `/api/items/${FILM}/playback`, { device: DEVICE, mediaSourceId: dashed });
  assert.equal(playbackBodies.at(-1)!.body.MediaSourceId, DC);
  const gone = await req('POST', `/api/items/${FILM}/playback`, { device: DEVICE, mediaSourceId: id(99) });
  assert.equal(gone.status, 200, gone.raw);
  assert.equal(playbackBodies.at(-1)!.body.MediaSourceId, FILM);
});

test('GET /api/items/:id/extras: trailere + ekstramateriale for brukeren, uten temasanger og duplikater', async () => {
  calls.length = 0;
  const r = await req('GET', `/api/items/${FILM}/extras`);
  assert.equal(r.status, 200, r.raw);
  assert.deepEqual(r.body, [
    { id: TRAILER, title: 'Offisiell trailer', kind: 'trailer', runtime: 120, thumbUrl: `/api/images/items/${TRAILER}/poster` },
    { id: BTS, title: 'Slik ble romskipet laget', kind: 'behindTheScenes', runtime: 300, thumbUrl: null },
  ]);
  assert.ok(calls.includes(`GET /Items/${FILM}/LocalTrailers?userId=jfuser1`), calls.join('\n'));
  assert.ok(calls.includes(`GET /Items/${FILM}/SpecialFeatures?userId=jfuser1`));
  assert.equal((await req('GET', `/api/items/${id(7)}/extras`)).status, 404, 'ukjent element');
  assert.equal((await req('GET', `/api/items/${HIDDEN}/extras`)).status, 404, 'elementet er skjult for brukeren');
  assert.equal((await req('GET', '/api/items/ikke-en-id/extras')).status, 404);
});

test('et ekstramateriale spilles av gjennom den vanlige avspillingen (/play/:id)', async () => {
  const d = await req('GET', `/api/items/${TRAILER}`);
  assert.equal(d.status, 200, d.raw);
  assert.equal(d.body.title, 'Offisiell trailer');
  assert.equal(d.body.mediaSources.length, 1);
  const p = await req('POST', `/api/items/${TRAILER}/playback`, { device: DEVICE });
  assert.equal(p.status, 200, p.raw);
  assert.equal(p.body.method, 'direct');
  assert.equal(p.body.url, `/api/stream/${TRAILER}`);
  assert.equal(playbackBodies.at(-1)!.id, TRAILER);
  const bts = await req('POST', `/api/items/${BTS}/playback`, { device: DEVICE });
  assert.equal(bts.status, 200, bts.raw);
});

test('GET /api/people/:id: biblioteker, sett, utvalgte videoer og filmografi (uten TMDB: titlene her)', async () => {
  const r = await req('GET', `/api/people/${PERSON}`);
  assert.equal(r.status, 200, r.raw);
  const b = r.body;
  // De gamle feltene er der fortsatt
  assert.equal(b.name, 'Ola Nordmann');
  assert.equal(b.birthday, '1980-02-03');
  assert.deepEqual(b.items.map((i: any) => [i.id, i.role, i.libraryId]), [[SHOW, 'Seg selv', id(21)], [FILM, 'Ripley', id(20)]]);
  assert.equal(b.serverName, 'Skjold');
  assert.deepEqual(b.libraries, [
    { id: id(21), name: 'Serier', type: 'shows', count: 1 },
    { id: id(20), name: 'Filmer', type: 'movies', count: 1 },
  ]);
  // Sett eller påbegynt, sist sett først
  assert.deepEqual(b.watched.map((i: any) => i.id), [SHOW, FILM]);
  // Filmens trailer og ekstramateriale, med tittelen de hører til og premieredatoen
  assert.deepEqual(b.extras.map((e: any) => [e.id, e.parentId, e.parentTitle, e.premiereDate]), [
    [TRAILER, FILM, 'Alien', '1979-05-25'],
    [BTS, FILM, 'Alien', '1979-05-25'],
  ]);
  // Uten TMDB-nøkkel: filmografien er titlene her (opptreden som seg selv for seg), «Kjent for» er tom
  assert.deepEqual(b.filmography.map((f: any) => [f.kind, f.title, f.year, f.role, f.itemId]), [
    ['self', 'Romstasjonen', 2024, 'Seg selv', SHOW],
    ['acting', 'Alien', 1979, 'Ripley', FILM],
  ]);
  assert.deepEqual(b.knownForTitles, []);
});

test('Jellyfin finner manglende norsk, viser leverandørfeil og beskytter delte tekstspor',async()=>{
  const page=await req('GET','/api/items?type=movie&missingText=nor');
  assert.equal(page.status,200,page.raw);
  assert.deepEqual(page.body.items.map((i:{id:string})=>i.id),[DC]);
  const url='/api/items/'+FILM+'/subtitles';
  const hits=await req('GET',url+'/search?language=nb');
  assert.equal(hits.status,200,hits.raw);
  assert.equal(hits.body[0].language,'nor');
  assert.equal((await req('GET',url+'/search?language=dan')).status,502);
  assert.equal((await req('POST',url,{content:'test'})).status,403);
  assert.equal((await req('POST',url+'/download',{provider:'jellyfin',id:'tekst'})).status,403);
});

test('Biblioteker bak OS-porten bruker samme innlogging, også med Jellyfin', async () => {
  const Fastify = (await import('fastify')).default;
  const { readPreferences } = await import('../src/preferences.js');
  const { createUser } = await import('../src/auth.js');
  const { engineState } = await import('../src/engine/state.js');
  const id = createUser('bibliotekadmin', 'passord', true);
  const port = Fastify();
  port.decorateRequest('user', null as any);
  let calls = 0;
  let admin = true;
  port.addHook('onRequest', async (r) => {
    calls++;
    r.user = { id, username: 'bibliotekadmin', isAdmin: admin, preferences: readPreferences({}), token: '', skjoldSession: true };
  });
  await port.register((await import('../src/routes/adminExtra.js')).default);
  const load = () => port.inject({ method: 'GET', url: '/api/admin/libraries' });
  try {
    const reply = await load();
    assert.equal(reply.statusCode, 200, reply.body);
    assert.equal(calls, 1);
    assert.equal(reply.json().engine, 'jellyfin');
    assert.deepEqual(reply.json().libraries.map((l: { name: string }) => l.name), ['Filmer', 'Serier']);
    engineState.ready = false;
    assert.equal((await load()).statusCode, 503);
    admin = false;
    assert.equal((await load()).statusCode, 403);
  } finally {
    engineState.ready = true;
    await port.close();
  }
});
