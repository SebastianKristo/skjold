// Plex-synk (src/plex/, docs/PLEX-SYNK.md) mot en falsk Plex (plex.tv + Plex-serveren i samme http-server) og en falsk
// Jellyfin: «Logg inn med Plex» (PIN), matching på ID-er / serie + SxE / fil-sti, nyeste vinner, ingen ping-pong,
// retning, inkrementell synk, synk når noe endres i Skjold, webhook fra Plex og Plex Home-brukere.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-plex-'));

// Falske verdier – ingen ekte tokens eller adresser
const MAIN_TOKEN = 'falskt-hovedtoken';
const KID_TV_TOKEN = 'falskt-barnetoken';
const KID_SERVER_TOKEN = 'falskt-barn-servertoken';
const KID_SERVER_TOKEN_2 = 'falskt-barn-servertoken-nytt';
/** Server-tokenet ressurslisten gir barnet nå (Plex kan bytte det) */
let kidServerToken = KID_SERVER_TOKEN;
const MACHINE = 'falsk-maskin-1';
const sec = (ms: number) => Math.floor(ms / 1000);

// ---------- falsk Plex ----------
interface PState { viewCount: number; viewOffset: number; lastViewedAt: number }
const movies = [
  { ratingKey: '101', type: 'movie', title: 'Alien', year: 1979, Guid: [{ id: 'imdb://tt0078748' }, { id: 'tmdb://348' }], Media: [{ Part: [{ file: '/media/filmer/Alien (1979)/Alien.mkv' }] }] },
  { ratingKey: '102', type: 'movie', title: 'Heat', year: 1995, Guid: [{ id: 'tmdb://949' }], Media: [{ Part: [{ file: '/media/filmer/Heat (1995)/Heat.mkv' }] }] },
  // Bare fil-stien matcher (Plex ser /media, Jellyfin ser /data)
  { ratingKey: '103', type: 'movie', title: 'Ukjent', year: 2001, Guid: [], Media: [{ Part: [{ file: '/media/filmer/Ukjent (2001)/Ukjent.mkv' }] }] },
  // Finnes ikke i Jellyfin
  { ratingKey: '104', type: 'movie', title: 'Mystisk', year: 2010, guid: 'plex://movie/5d77', Guid: [], Media: [{ Part: [{ file: '/media/filmer/Mystisk/Mystisk.mkv' }] }] },
];
const shows = [{ ratingKey: '201', type: 'show', title: 'Breaking Bad', Guid: [{ id: 'tvdb://81189' }, { id: 'imdb://tt0903747' }] }];
const ep = (rk: string, e: number, guids: { id: string }[]) => ({
  ratingKey: rk, type: 'episode', title: `Episode ${e}`, grandparentTitle: 'Breaking Bad', grandparentRatingKey: '201', parentIndex: 1, index: e, Guid: guids,
  Media: [{ Part: [{ file: `/media/serier/Breaking Bad/S01E0${e}.mkv` }] }],
});
const episodes = [ep('301', 1, [{ id: 'tvdb://349232' }]), ep('302', 2, []), ep('303', 3, [])];
const allPlex = [...movies, ...episodes];

/** Visningsstatus per server-token (hver Plex-bruker har sin egen) */
const plexState = new Map<string, Map<string, PState>>([[MAIN_TOKEN, new Map()], [KID_SERVER_TOKEN, new Map()]]);
const ps = (token: string, rk: string): PState => {
  const m = plexState.get(token)!;
  if (!m.has(rk)) m.set(rk, { viewCount: 0, viewOffset: 0, lastViewedAt: 0 });
  return m.get(rk)!;
};
const plexCalls: { path: string; token: string; query: Record<string, string> }[] = [];
let pinApproved = false;
/** Eldre Plex uten /hubs/continueWatching/items (bare /library/onDeck) */
let noContinueHub = false;

/** Plex' «Fortsett å se»: påbegynte (nyeste først) og neste episode i serier med sette episoder */
const continueWatching = (token: string) => {
  const inProgress = allPlex.filter((m) => ps(token, m.ratingKey).viewOffset > 0).sort((a, b) => ps(token, b.ratingKey).lastViewedAt - ps(token, a.ratingKey).lastViewedAt);
  const watchedEps = episodes.filter((e) => ps(token, e.ratingKey).viewCount > 0);
  const last = watchedEps.sort((a, b) => b.index - a.index)[0];
  const next = last && episodes.find((e) => e.index === last.index + 1 && !ps(token, e.ratingKey).viewCount && !ps(token, e.ratingKey).viewOffset);
  // Hubben har ikke Guid-er og filer (Skjold henter dem fra /library/metadata)
  return [...inProgress, ...(next ? [next] : [])].map((m) => {
    const { Guid: _g, Media: _m, ...rest } = withState(token, m);
    return { ...rest, duration: 2_700_000 };
  });
};

const withState = (token: string, m: any) => {
  const s = ps(token, m.ratingKey);
  return { ...m, viewCount: s.viewCount || undefined, viewOffset: s.viewOffset || undefined, lastViewedAt: s.lastViewedAt || undefined };
};

const plex = http.createServer((rq, rs) => {
  // Plex tolker spørrestrengen dekodet (lastViewedAt%3E%3E= → lastViewedAt>>=)
  const rawUrl = decodeURIComponent(rq.url ?? '/');
  const [p, qsRaw = ''] = rawUrl.split('?');
  const query: Record<string, string> = {};
  for (const part of qsRaw.split('&').filter(Boolean)) {
    const i = part.indexOf('=');
    query[i < 0 ? part : part.slice(0, i)] = i < 0 ? '' : part.slice(i + 1);
  }
  const token = String(rq.headers['x-plex-token'] ?? '');
  const send = (d: unknown, s = 200) => {
    rs.writeHead(s, { 'content-type': 'application/json' });
    rs.end(d === undefined ? '' : JSON.stringify(d));
  };
  rq.resume();
  rq.on('end', () => {
    plexCalls.push({ path: p!, token, query });
    // plex.tv
    if (p === '/api/v2/pins' && rq.method === 'POST') return send({ id: 77, code: 'kode77', expiresAt: new Date(Date.now() + 900_000).toISOString() });
    if (p === '/api/v2/pins/77') return send({ id: 77, code: 'kode77', authToken: pinApproved ? MAIN_TOKEN : null });
    if (p === '/api/v2/user') return token === MAIN_TOKEN ? send({ id: 1111, uuid: 'uuid-hoved', username: 'filmfan', title: 'Filmfan' }) : send({}, 401);
    if (p === '/api/v2/home/users') return send({ users: [{ id: 1111, uuid: 'uuid-hoved', title: 'Filmfan', admin: true }, { id: 2222, uuid: 'uuid-barn', title: 'Barn', protected: true }] });
    if (p === '/api/v2/home/users/uuid-barn/switch' && rq.method === 'POST') return query.pin === '1234' ? send({ authToken: KID_TV_TOKEN }) : send({}, 403);
    if (p === '/api/v2/resources') {
      if (token !== KID_TV_TOKEN && token !== MAIN_TOKEN) return send({}, 401);
      const access = token === KID_TV_TOKEN ? kidServerToken : MAIN_TOKEN;
      return send([{ name: 'Falsk Plex', provides: 'server', clientIdentifier: MACHINE, owned: token === MAIN_TOKEN, accessToken: access, connections: [{ uri: 'https://192-168-1-20.falsk.plex.direct:32400', local: true }] }]);
    }
    // Plex-serveren
    if (!plexState.has(token)) return send({ errors: [{ message: 'Unauthorized' }] }, 401);
    if (p === '/') return send({ MediaContainer: { friendlyName: 'Falsk Plex', version: '1.41.0', machineIdentifier: MACHINE } });
    if (p === '/library/sections') return send({ MediaContainer: { Directory: [{ key: '1', type: 'movie', title: 'Filmer' }, { key: '2', type: 'show', title: 'Serier' }, { key: '3', type: 'artist', title: 'Musikk' }] } });
    const sect = /^\/library\/sections\/(\d)\/all$/.exec(p!);
    if (sect) {
      const type = query.type;
      let list: any[] = sect[1] === '1' && type === '1' ? movies : sect[1] === '2' && type === '4' ? episodes : sect[1] === '2' && type === '2' ? shows : [];
      list = list.map((m) => withState(token, m));
      // Som ekte Plex: i et seriebibliotek gjelder et filter uten prefiks serien (hovedtypen), ikke episoden. Seriene
      // her har ingen lastViewedAt, så `lastViewedAt>>=` med type=4 gir ingen episoder. `episode.lastViewedAt` gjelder
      // episoden (Plex-filteret er «etter», dvs. strengt større).
      if (query['lastViewedAt>>'] !== undefined) list = type === '4' ? [] : list.filter((m) => (m.lastViewedAt ?? 0) > Number(query['lastViewedAt>>']));
      if (query['episode.lastViewedAt>>'] !== undefined) {
        if (type !== '4') return send({}, 400);
        list = list.filter((m) => (m.lastViewedAt ?? 0) > Number(query['episode.lastViewedAt>>']));
      }
      return send({ MediaContainer: { size: list.length, totalSize: list.length, Metadata: list } });
    }
    if (p === '/hubs/continueWatching/items') {
      if (noContinueHub) return send({}, 404);
      const list = continueWatching(token);
      return send({ MediaContainer: { size: list.length, Metadata: list } });
    }
    if (p === '/library/onDeck') {
      const list = continueWatching(token);
      return send({ MediaContainer: { size: list.length, Metadata: list } });
    }
    const meta = /^\/library\/metadata\/([\d,]+)$/.exec(p!);
    if (meta) {
      const keys = meta[1]!.split(',');
      const list = [...allPlex, ...shows].filter((m) => keys.includes(m.ratingKey)).map((m) => withState(token, m));
      return send({ MediaContainer: { size: list.length, Metadata: list } });
    }
    if (p === '/:/scrobble' || p === '/:/unscrobble' || p === '/:/progress') {
      assert.equal(query.identifier, 'com.plexapp.plugins.library');
      const s = ps(token, query.key!);
      if (p === '/:/scrobble') Object.assign(s, { viewCount: s.viewCount + 1, viewOffset: 0, lastViewedAt: sec(Date.now()) });
      if (p === '/:/unscrobble') Object.assign(s, { viewCount: 0, viewOffset: 0 });
      if (p === '/:/progress') {
        assert.equal(query.state, 'stopped');
        Object.assign(s, { viewOffset: Number(query.time), lastViewedAt: sec(Date.now()) });
      }
      return send(undefined, 200);
    }
    send({}, 404);
  });
});

// ---------- falsk Jellyfin ----------
const jfItems = [
  { Id: 'jalien', Type: 'Movie', Name: 'Alien', ProviderIds: { Imdb: 'tt0078748', Tmdb: '348' }, Path: '/data/filmer/Alien (1979)/Alien.mkv' },
  { Id: 'jheat', Type: 'Movie', Name: 'Heat', ProviderIds: { Tmdb: '949' }, Path: '/data/filmer/Heat (1995)/Heat.mkv' },
  { Id: 'jukjent', Type: 'Movie', Name: 'Ukjent', ProviderIds: {}, Path: '/data/filmer/Ukjent (2001)/Ukjent.mkv' },
  { Id: 'jbb', Type: 'Series', Name: 'Breaking Bad', ProviderIds: { Tvdb: '81189' } },
  { Id: 'je1', Type: 'Episode', Name: 'Pilot', SeriesId: 'jbb', SeriesName: 'Breaking Bad', ParentIndexNumber: 1, IndexNumber: 1, ProviderIds: { Tvdb: '349232' }, Path: '/data/serier/Breaking Bad/S01E01.mkv' },
  { Id: 'je2', Type: 'Episode', Name: 'Cat in the Bag', SeriesId: 'jbb', SeriesName: 'Breaking Bad', ParentIndexNumber: 1, IndexNumber: 2, ProviderIds: {}, Path: '/data/serier/Breaking Bad/S01E02.mkv' },
  { Id: 'je3', Type: 'Episode', Name: 'And the Bag', SeriesId: 'jbb', SeriesName: 'Breaking Bad', ParentIndexNumber: 1, IndexNumber: 3, ProviderIds: {}, Path: '/data/serier/Breaking Bad/S01E03.mkv' },
];
interface UD { Played: boolean; PlaybackPositionTicks: number; PlayCount: number; LastPlayedDate?: string; savedAt: number }
const jfData = new Map<string, Map<string, UD>>();
const ud = (uid: string, id: string): UD => {
  if (!jfData.has(uid)) jfData.set(uid, new Map());
  const m = jfData.get(uid)!;
  if (!m.has(id)) m.set(id, { Played: false, PlaybackPositionTicks: 0, PlayCount: 0, savedAt: 0 });
  return m.get(id)!;
};
const jfCalls: { path: string; query: URLSearchParams; body: any }[] = [];
let jfUserN = 0;
/** Jellyfin svarer 200 på skrivingen, men lagrer ingenting (som om en annen bruker eller et annet element ble truffet) */
let jfIgnoreWrites = false;
const jfDate = (d?: string) => (d ? Date.parse(d) : 0);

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
    jfCalls.push({ path: p, query: url.searchParams, body: body ? JSON.parse(body) : null });
    if (p === '/Users' && rq.method === 'GET') return send(rq.headers.authorization?.includes('Token="external-key"') ? [{ Id:'external', Name:'Ekstern' }] : []);
    if (p === '/Users/New') return send({ Id: `jfu${++jfUserN}` });
    if (/^\/Users\/[^/]+\/Policy$/.test(p)) return send(undefined, 204);
    if (/^\/Users\/[^/]+$/.test(p)) return send({ Id: 'x', Policy: {} });
    if (p === '/Items') {
      const types = (url.searchParams.get('includeItemTypes') ?? '').split(',');
      const ids = url.searchParams.get('ids')?.split(',');
      const uid = url.searchParams.get('userId');
      const since = url.searchParams.get('minDateLastSavedForUser');
      let list = jfItems.filter((d) => (!url.searchParams.get('includeItemTypes') || types.includes(d.Type)) && (!ids || ids.includes(d.Id)));
      // Som ekte Jellyfin (10.10 og 10.11): filteret gjelder elementets DateLastSaved (metadata), ikke brukerdataene.
      // Metadataene her ble lagret for lenge siden, så ingenting kommer med.
      if (since) list = list.filter(() => false);
      if (uid && url.searchParams.get('sortBy') === 'DatePlayed') {
        list = [...list].sort((a, b) => jfDate(ud(uid, b.Id).LastPlayedDate) - jfDate(ud(uid, a.Id).LastPlayedDate));
      }
      const start = Number(url.searchParams.get('startIndex') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 1e9);
      const out = list.slice(start, start + limit).map((d) => {
        if (!uid) return d;
        const { savedAt: _s, ...u } = ud(uid, d.Id);
        return { ...d, UserData: u };
      });
      return send({ Items: out, TotalRecordCount: list.length });
    }
    if (p === '/UserItems/Resume') {
      const uid = url.searchParams.get('userId')!;
      const list = jfItems.filter((d) => d.Type !== 'Series' && ud(uid, d.Id).PlaybackPositionTicks > 0).sort((a, b) => jfDate(ud(uid, b.Id).LastPlayedDate) - jfDate(ud(uid, a.Id).LastPlayedDate));
      return send({ Items: list.map((d) => ({ ...d, UserData: ud(uid, d.Id) })) });
    }
    if (p === '/Shows/NextUp') {
      // Som Jellyfin: bare serier der en episode har LastPlayedDate; neste episode etter den siste sette
      const uid = url.searchParams.get('userId')!;
      const eps = jfItems.filter((d) => d.Type === 'Episode');
      const dated = eps.some((d) => ud(uid, d.Id).LastPlayedDate);
      const lastPlayed = eps.filter((d) => ud(uid, d.Id).Played).sort((a, b) => (b.IndexNumber ?? 0) - (a.IndexNumber ?? 0))[0];
      const next = dated && lastPlayed ? eps.find((d) => d.IndexNumber === (lastPlayed.IndexNumber ?? 0) + 1 && !ud(uid, d.Id).PlaybackPositionTicks) : undefined;
      return send({ Items: next ? [{ ...next, UserData: ud(uid, next.Id) }] : [] });
    }
    const w = /^\/UserItems\/([^/]+)\/UserData$/.exec(p);
    if (w && rq.method === 'POST') {
      const u = ud(url.searchParams.get('userId')!, w[1]!);
      if (!jfIgnoreWrites) Object.assign(u, JSON.parse(body), { savedAt: Date.now() });
      return send({});
    }
    send({ message: 'nope' }, 404);
  });
});

/** Endring i Skjold (som om brukeren spilte av / markerte i Skjold) */
const setJf = (uid: string, id: string, v: Partial<UD>) => Object.assign(ud(uid, id), v, { savedAt: Date.now() });
const setPlex = (token: string, rk: string, v: Partial<PState>) => Object.assign(ps(token, rk), v);
const plexWrites = () => plexCalls.filter((c) => c.path.startsWith('/:/'));

let app: FastifyInstance;
let token = '';
let adminId = '';
let kidId = '';
let plexBase = '';
let sync: typeof import('../src/plex/sync.js');
let mainJf = '';
let kidJf = '';

const req = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: { authorization: `Bearer ${token}`, ...headers } });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null, raw: res.body };
};

before(async () => {
  await new Promise<void>((r) => plex.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  plexBase = `http://127.0.0.1:${(plex.address() as AddressInfo).port}`;
  process.env.SKJOLD_PLEX_TV_URL = plexBase;
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.11', managed: false });
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  adminId = createUser('admin', 'passord', true);
  kidId = createUser('barn', 'passord', false);
  token = issueToken(adminId, 'Chrome', 'web');
  const { jfUser } = await import('../src/engine/jellyfin/users.js');
  mainJf = await jfUser(adminId);
  kidJf = await jfUser(kidId);
  sync = await import('../src/plex/sync.js');
  sync.setItemDebounce(0);
  const Fastify = (await import('fastify')).default;
  const { PLEX_PUBLIC } = await import('../src/routes/plex.js');
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (u) r.user = u;
    else if (!PLEX_PUBLIC.test(r.url.split('?')[0]!)) throw new HttpError(401, 'Ikke innlogget');
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register((await import('../src/routes/plex.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  plex.close();
  jellyfin.close();
});

// ---------- rene funksjoner ----------

test('decide: nyeste vinner, én side endret vinner, ingen ping-pong og retning', async () => {
  const { decide } = await import('../src/plex/decide.js');
  const S = (played: boolean, posMs: number, count: number, at: number) => ({ played, posMs, count, at });
  // Første gang: den tomme siden har ingenting å si
  assert.deepEqual(decide({ plex: S(true, 0, 1, 100), skjold: S(false, 0, 0, 0), plexSnap: null, skjoldSnap: null, direction: 'both' }), { action: 'to-skjold', target: S(true, 0, 1, 100), rewatch: false });
  // Begge endret: nyeste tidsstempel vinner
  const both = decide({ plex: S(false, 300_000, 0, 1000), skjold: S(false, 900_000, 0, 2000), plexSnap: S(false, 0, 0, 0), skjoldSnap: S(false, 0, 0, 0), direction: 'both' });
  assert.equal(both.action, 'to-plex');
  // Bare den ene endret seg (selv om den andre har et nyere tidsstempel)
  assert.equal(decide({ plex: S(true, 0, 1, 10), skjold: S(false, 0, 0, 5000), plexSnap: S(false, 0, 0, 1), skjoldSnap: S(false, 0, 0, 5000), direction: 'both' }).action, 'to-skjold');
  // Det Skjold selv skrev, er det som står i snapshotet → ingenting å gjøre
  assert.deepEqual(decide({ plex: S(true, 0, 1, 10), skjold: S(true, 0, 1, 10), plexSnap: S(true, 0, 1, 10), skjoldSnap: S(true, 0, 1, 10), direction: 'both' }), { action: 'none' });
  // Retningen stopper skrivingen
  assert.deepEqual(decide({ plex: S(true, 0, 1, 10), skjold: S(false, 0, 0, 0), plexSnap: S(false, 0, 0, 0), skjoldSnap: S(false, 0, 0, 0), direction: 'to-plex' }), { action: 'skip', winner: 'plex' });
  assert.deepEqual(decide({ plex: S(false, 0, 0, 0), skjold: S(true, 0, 1, 10), plexSnap: S(false, 0, 0, 0), skjoldSnap: S(false, 0, 0, 0), direction: 'from-plex' }), { action: 'skip', winner: 'skjold' });
  // Fremdrift innenfor 10 s er lik
  assert.equal(decide({ plex: S(false, 60_000, 0, 1), skjold: S(false, 65_000, 0, 2), plexSnap: null, skjoldSnap: null, direction: 'both' }).action, 'record');
});

test('matching: Guid-er, gamle agenter, serie + SxE og fil-sti', async () => {
  const { parseGuids, plexItem, jfItem, buildJfIndex, matchItem } = await import('../src/plex/match.js');
  assert.deepEqual(parseGuids({ guid: 'com.plexapp.agents.imdb://tt0111161?lang=en' }).ids, { imdb: 'tt0111161' });
  const legacyEp = parseGuids({ guid: 'com.plexapp.agents.thetvdb://81189/1/3?lang=en' });
  assert.deepEqual(legacyEp, { ids: {}, legacyShow: { tvdb: '81189' }, season: 1, episode: 3 });
  const ix = buildJfIndex(jfItems.map(jfItem).filter((x) => !!x) as any);
  const showIds = new Map([['201', { tvdb: '81189' }]]);
  const m = (meta: any) => matchItem(plexItem(meta)!, ix, showIds);
  assert.deepEqual(m(movies[0]), { id: 'jalien', by: 'imdb' });
  assert.deepEqual(m(movies[1]), { id: 'jheat', by: 'tmdb' });
  assert.deepEqual(m(movies[2]), { id: 'jukjent', by: 'path' });
  assert.equal(m(movies[3]), null);
  assert.deepEqual(m(episodes[0]), { id: 'je1', by: 'tvdb' });
  assert.deepEqual(m(episodes[1]), { id: 'je2', by: 'episode' });
  // Gammel agent uten serieliste: serie-ID-en står i guid-en
  assert.deepEqual(matchItem(plexItem({ ratingKey: '9', type: 'episode', guid: 'com.plexapp.agents.thetvdb://81189/1/3?lang=en', grandparentTitle: 'Breaking Bad' })!, ix, new Map()), { id: 'je3', by: 'episode' });
});

test('webhook-multipart: payload-feltet leses ut', async () => {
  const { multipartPayload } = await import('../src/routes/plex.js');
  const body = Buffer.from('--grense\r\nContent-Disposition: form-data; name="payload"\r\nContent-Type: application/json\r\n\r\n{"event":"media.stop","tittel":"Æ"}\r\n--grense\r\nContent-Disposition: form-data; name="thumb"; filename="t.jpg"\r\n\r\n\xff\xd8\r\n--grense--\r\n', 'utf8');
  assert.deepEqual(JSON.parse(multipartPayload(body, 'multipart/form-data; boundary=grense')!), { event: 'media.stop', tittel: 'Æ' });
});

// ---------- tilkobling ----------

test('Logg inn med Plex (PIN), adresse og test – tokenet sendes aldri ut', async () => {
  const put = await req('PUT', '/api/admin/plex', { url: plexBase.replace('http://', '') });
  assert.equal(put.status, 200, put.raw);
  assert.equal(put.body.url, plexBase); // http:// lagt til (porten er gitt)
  assert.equal(put.body.hasToken, false);

  const pin = await req('POST', '/api/admin/plex/pin');
  assert.equal(pin.status, 200, pin.raw);
  assert.equal(pin.body.id, 77);
  const auth = new URL(pin.body.authUrl.replace('#?', '?'));
  assert.equal(auth.origin + auth.pathname, 'https://app.plex.tv/auth');
  assert.equal(auth.searchParams.get('code'), 'kode77');
  assert.match(auth.searchParams.get('clientID')!, /^skjold-media-/);
  assert.equal(auth.searchParams.get('context[device][product]'), 'Skjold Media');
  // Riktige X-Plex-overskrifter (stabil klient-ID)
  const sent = await new Promise<http.IncomingHttpHeaders>((resolve) => {
    const s = http.createServer((rq, rs) => {
      resolve(rq.headers);
      rs.end('{}');
    }).listen(0, '127.0.0.1', async () => {
      const { plexJson } = await import('../src/plex/client.js');
      await plexJson(`http://127.0.0.1:${(s.address() as AddressInfo).port}`, 'GET', '/', { token: 'x' }).catch(() => undefined);
      s.close();
    });
  });
  assert.equal(sent['x-plex-product'], 'Skjold Media');
  assert.equal(sent['x-plex-client-identifier'], auth.searchParams.get('clientID'));

  assert.deepEqual((await req('GET', '/api/admin/plex/pin/77')).body, { done: false });
  pinApproved = true;
  const done = await req('GET', '/api/admin/plex/pin/77');
  assert.equal(done.body.done, true, done.raw);
  assert.equal(done.body.account.username, 'filmfan');
  assert.equal(done.body.overview.server.machineId, MACHINE);
  // Standard: administratoren ↔ hovedkontoen
  const admin = done.body.overview.users.find((u: any) => u.id === adminId);
  assert.deepEqual({ id: admin.plex.id, isMain: admin.plex.isMain }, { id: 1111, isMain: true });
  assert.ok(!JSON.stringify(done.body).includes(MAIN_TOKEN), 'tokenet skal aldri sendes til klienten');
  const { maskedSettings } = await import('../src/settings.js');
  const masked = maskedSettings();
  assert.equal(masked.plexHasToken, true);
  assert.ok(!JSON.stringify(masked).includes(MAIN_TOKEN));
  // Innloggingen startet en full synk i bakgrunnen – vent på den før neste test
  await sync.syncNow();

  const ok = await req('POST', '/api/admin/plex/test', {});
  assert.deepEqual({ ok: ok.body.ok, name: ok.body.name }, { ok: true, name: 'Falsk Plex' });
  const bad = await req('POST', '/api/admin/plex/test', { token: 'feil-token' });
  assert.equal(bad.body.ok, false);
  assert.match(bad.body.error, /avviste tokenet/);
  const down = await req('POST', '/api/admin/plex/test', { url: 'http://127.0.0.1:9' });
  assert.match(down.body.error, /Fikk ikke kontakt med Plex-serveren på http:\/\/127\.0\.0\.1:9/);

  const servers = await req('GET', '/api/admin/plex/servers');
  assert.equal(servers.body[0].connections[0].uri, 'https://192-168-1-20.falsk.plex.direct:32400');
});

test('full synk: matching og begge veier første gang', async () => {
  // Nullstill det innloggingen synket (ingenting var sett) og legg inn en tilstand på hver side
  const { db } = await import('../src/db.js');
  db.exec('DELETE FROM plex_state; DELETE FROM plex_log');
  const t = Date.now();
  setPlex(MAIN_TOKEN, '101', { viewCount: 1, lastViewedAt: sec(t - 3600_000) }); // Alien sett i Plex
  setPlex(MAIN_TOKEN, '302', { viewOffset: 600_000, lastViewedAt: sec(t - 1800_000) }); // S01E02 halvveis i Plex
  setJf(mainJf, 'jheat', { Played: true, PlayCount: 1, LastPlayedDate: new Date(t - 7200_000).toISOString() }); // Heat sett i Skjold
  setJf(mainJf, 'je3', { Played: true, PlayCount: 2, LastPlayedDate: new Date(t - 600_000).toISOString() });
  plexCalls.length = 0;

  const r = await sync.syncNow({ full: true });
  assert.equal(r.kind, 'full');
  assert.equal(r.total, 7);
  assert.equal(r.matched, 6); // alt unntatt «Mystisk»
  assert.deepEqual({ toPlex: r.toPlex, toSkjold: r.toSkjold, errors: r.errors }, { toPlex: 2, toSkjold: 2, errors: 0 });
  assert.equal(ud(mainJf, 'jalien').Played, true);
  assert.equal(ud(mainJf, 'jalien').LastPlayedDate, new Date(sec(t - 3600_000) * 1000).toISOString());
  assert.equal(ud(mainJf, 'je2').PlaybackPositionTicks, 600_000 * 10_000);
  assert.equal(ps(MAIN_TOKEN, '102').viewCount, 1);
  assert.equal(ps(MAIN_TOKEN, '303').viewCount, 1);
  // Ingen ekte stier i Plex-kallene; musikk-biblioteket ble ikke lest
  assert.ok(!plexCalls.some((c) => c.path === '/library/sections/3/all'));

  const ov = await req('GET', '/api/admin/plex');
  assert.equal(ov.body.linkedItems, 6);
  assert.equal(ov.body.status.lastRun.toPlex, 2);
  const titles = ov.body.log.map((l: any) => `${l.title} – ${l.change} (${l.direction})`);
  assert.ok(titles.includes('Breaking Bad S01E03 – sett (to-plex)'), titles.join('\n'));
  assert.ok(titles.includes('Breaking Bad S01E02 – fremdrift 10:00 (from-plex)'), titles.join('\n'));
});

test('ingen ping-pong: neste kjøring sender ingenting', async () => {
  plexCalls.length = 0;
  const jfWrites = jfCalls.length;
  const r = await sync.syncNow({ full: true });
  assert.deepEqual({ toPlex: r.toPlex, toSkjold: r.toSkjold }, { toPlex: 0, toSkjold: 0 });
  assert.equal(plexWrites().length, 0);
  assert.equal(jfCalls.slice(jfWrites).filter((c) => c.path.startsWith('/UserItems/')).length, 0);
  // Og inkrementelt
  const inc = await sync.syncNow();
  assert.equal(inc.kind, 'incremental');
  assert.deepEqual({ toPlex: inc.toPlex, toSkjold: inc.toSkjold }, { toPlex: 0, toSkjold: 0 });
});

test('konflikt: nyeste tidsstempel vinner på begge sider', async () => {
  const t = Date.now();
  // S01E01: Plex 5 min (for en time siden), Skjold 15 min (nå) → Skjold vinner
  setPlex(MAIN_TOKEN, '301', { viewOffset: 300_000, lastViewedAt: sec(t - 3600_000) });
  setJf(mainJf, 'je1', { PlaybackPositionTicks: 900_000 * 10_000, LastPlayedDate: new Date(t).toISOString() });
  // Ukjent: Plex 2 min (nå), Skjold 1 min (for to timer siden) → Plex vinner
  setPlex(MAIN_TOKEN, '103', { viewOffset: 120_000, lastViewedAt: sec(t) });
  setJf(mainJf, 'jukjent', { PlaybackPositionTicks: 60_000 * 10_000, LastPlayedDate: new Date(t - 7200_000).toISOString() });
  plexCalls.length = 0;
  const r = await sync.syncNow();
  assert.equal(r.kind, 'incremental');
  assert.deepEqual({ toPlex: r.toPlex, toSkjold: r.toSkjold }, { toPlex: 1, toSkjold: 1 });
  assert.equal(ps(MAIN_TOKEN, '301').viewOffset, 900_000);
  assert.equal(ud(mainJf, 'jukjent').PlaybackPositionTicks, 120_000 * 10_000);
  // Inkrementell: Plex ble spurt med lastViewedAt-filter (episode.-prefiks for episoder) og Jellyfin sortert på sist sett
  assert.ok(plexCalls.some((c) => c.path === '/library/sections/1/all' && c.query['lastViewedAt>>'] !== undefined));
  assert.ok(plexCalls.some((c) => c.path === '/library/sections/2/all' && c.query['episode.lastViewedAt>>'] !== undefined));
  assert.ok(jfCalls.some((c) => c.path === '/Items' && c.query.get('sortBy') === 'DatePlayed'));
  assert.ok(!jfCalls.some((c) => c.query.get('minDateLastSavedForUser')), 'minDateLastSavedForUser gjelder metadata, ikke brukerdata');
  const progress = plexWrites().find((c) => c.path === '/:/progress')!;
  assert.deepEqual({ key: progress.query.key, time: progress.query.time }, { key: '301', time: '900000' });
});

test('retning: «Bare fra Plex» sender ingenting til Plex, men tar det som venter når retningen er «Begge veier»', async () => {
  let r = await req('PUT', '/api/admin/plex', { direction: 'from-plex' });
  assert.equal(r.body.direction, 'from-plex');
  setJf(mainJf, 'jheat', { Played: false, PlayCount: 0, PlaybackPositionTicks: 0 }); // Heat «ikke sett» i Skjold
  setPlex(MAIN_TOKEN, '303', { viewCount: 3, lastViewedAt: sec(Date.now()) }); // S01E03 sett to ganger til i Plex
  plexCalls.length = 0;
  let s = await sync.syncNow();
  assert.deepEqual({ toPlex: s.toPlex, toSkjold: s.toSkjold }, { toPlex: 0, toSkjold: 1 });
  assert.equal(plexWrites().length, 0);
  assert.equal(ps(MAIN_TOKEN, '102').viewCount, 1);
  assert.equal(ud(mainJf, 'je3').PlayCount, 3); // antallet fra Plex

  r = await req('PUT', '/api/admin/plex', { direction: 'to-plex' });
  setPlex(MAIN_TOKEN, '101', { viewCount: 0, viewOffset: 0 }); // Alien «ikke sett» i Plex – skal ikke til Skjold nå
  s = await sync.syncNow({ full: true });
  assert.equal(ud(mainJf, 'jalien').Played, true);
  assert.equal(ps(MAIN_TOKEN, '102').viewCount, 0); // Heat-endringen som ventet, gikk til Plex
  assert.ok(plexWrites().some((c) => c.path === '/:/unscrobble' && c.query.key === '102'));

  await req('PUT', '/api/admin/plex', { direction: 'both' });
  s = await sync.syncNow({ full: true });
  assert.equal(ud(mainJf, 'jalien').Played, false); // og nå kom Alien-endringen
  assert.equal(s.toSkjold, 1);
});

test('endring i Skjold sendes med en gang (avspilling stoppet / markert som sett)', async () => {
  const { emitWatchChange } = await import('../src/watchEvents.js');
  plexCalls.length = 0;
  setJf(mainJf, 'je2', { Played: true, PlayCount: 1, PlaybackPositionTicks: 0, LastPlayedDate: new Date().toISOString() });
  emitWatchChange(adminId, 'je2', 'played');
  await new Promise((r) => setTimeout(r, 20));
  await sync.lastItemSync;
  assert.equal(ps(MAIN_TOKEN, '302').viewCount, 1);
  assert.deepEqual(plexWrites().map((c) => `${c.path} ${c.query.key}`), ['/:/scrobble 302']);
  // En bruker uten Plex-kobling gir ingen kall
  plexCalls.length = 0;
  emitWatchChange(kidId, 'je2', 'played');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(plexCalls.length, 0);
});

test('webhook fra Plex: feil nøkkel avvises, media.scrobble synkes til Skjold', async () => {
  const ov = await req('GET', '/api/admin/plex');
  const hook = new URL(ov.body.webhookUrl);
  assert.equal(hook.pathname, '/api/plex/webhook');
  const key = hook.searchParams.get('key')!;
  const multipart = (payload: unknown) => {
    const b = 'plexgrense';
    return {
      body: Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="payload"\r\n\r\n${JSON.stringify(payload)}\r\n--${b}\r\nContent-Disposition: form-data; name="thumb"; filename="x.jpg"\r\nContent-Type: image/jpeg\r\n\r\nJPEG\r\n--${b}--\r\n`),
      headers: { 'content-type': `multipart/form-data; boundary=${b}` },
    };
  };
  const send = (k: string, payload: unknown) => {
    const m = multipart(payload);
    return app.inject({ method: 'POST', url: `/api/plex/webhook?key=${encodeURIComponent(k)}`, payload: m.body, headers: m.headers });
  };
  setPlex(MAIN_TOKEN, '301', { viewCount: 1, viewOffset: 0, lastViewedAt: sec(Date.now()) });
  const payload = { event: 'media.scrobble', Account: { id: 1, title: 'Filmfan' }, Server: { uuid: MACHINE }, Metadata: { ratingKey: '301', type: 'episode' } };
  assert.equal((await send('feil', payload)).statusCode, 404);
  const ok = await send(key, payload);
  assert.equal(ok.statusCode, 200, ok.body);
  assert.equal(JSON.parse(ok.body).toSkjold, 1);
  assert.equal(ud(mainJf, 'je1').Played, true);
  // Andre hendelser og andre servere ignoreres
  assert.equal(JSON.parse((await send(key, { ...payload, event: 'media.play' })).body).ignored, true);
  assert.equal(JSON.parse((await send(key, { ...payload, Server: { uuid: 'en-annen' } })).body).ignored, true);
});

test('decide: like, men Jellyfin mangler «sist sett» → datoen sendes (ellers ingen «Neste episode»)', async () => {
  const { decide } = await import('../src/plex/decide.js');
  const S = (played: boolean, posMs: number, count: number, at: number) => ({ played, posMs, count, at });
  // Første gang: sett begge steder, men Jellyfin har ingen dato
  assert.deepEqual(decide({ plex: S(true, 0, 1, 1_000_000), skjold: S(true, 0, 1, 0), plexSnap: null, skjoldSnap: null, direction: 'both' }), {
    action: 'to-skjold', target: S(true, 0, 1, 1_000_000), rewatch: false,
  });
  // Samme dato (innenfor ett minutt): bare lagre
  assert.equal(decide({ plex: S(true, 0, 1, 1_000_000), skjold: S(true, 0, 1, 1_030_000), plexSnap: null, skjoldSnap: null, direction: 'both' }).action, 'record');
  // Skjold nyere: Plex kan ikke få datoen uten en ny avspilling – lagre
  assert.equal(decide({ plex: S(true, 0, 1, 1_000_000), skjold: S(true, 0, 1, 9_000_000), plexSnap: null, skjoldSnap: null, direction: 'both' }).action, 'record');
  // Begge tomme: ingenting å sende
  assert.equal(decide({ plex: S(false, 0, 0, 5_000_000), skjold: S(false, 0, 0, 0), plexSnap: null, skjoldSnap: null, direction: 'both' }).action, 'record');
});

test('matching: episoder uten fil (manglende i Jellyfin) får ikke visningsstatusen', async () => {
  const { buildJfIndex, jfItem, matchItem, plexItem } = await import('../src/plex/match.js');
  const virtual = { Id: 'jvirt', Type: 'Episode', SeriesId: 'jbb', SeriesName: 'Breaking Bad', ParentIndexNumber: 1, IndexNumber: 1, ProviderIds: { Tvdb: '349232' } };
  for (const order of [[virtual, ...jfItems], [...jfItems, virtual]]) {
    const ix = buildJfIndex(order.map(jfItem).filter((x) => !!x) as any);
    assert.deepEqual(matchItem(plexItem(episodes[0])!, ix, new Map([['201', { tvdb: '81189' }]])), { id: 'je1', by: 'tvdb' });
  }
  // Jellyfin-dato uten sone tolkes som UTC
  const { jfDate } = await import('../src/plex/match.js');
  assert.equal(jfDate('2026-11-30T12:00:00.0000000'), Date.UTC(2026, 10, 30, 12));
  assert.equal(jfDate('2026-11-30T12:00:00.0000000Z'), Date.UTC(2026, 10, 30, 12));
});

test('inkrementell: episoder sett i Plex og påbegynte fra Plex\' «Fortsett å se» kommer med', async () => {
  const t = Date.now();
  // S01E03 sett én gang til i Plex nå: bare episode.lastViewedAt-filteret finner den (uten prefiks gjelder filteret serien)
  setPlex(MAIN_TOKEN, '303', { viewCount: 4, lastViewedAt: sec(t) });
  // Ukjent påbegynt i Plex, men uten ny lastViewedAt: kommer bare med via Plex' «Fortsett å se»
  setPlex(MAIN_TOKEN, '103', { viewOffset: 1_500_000, lastViewedAt: sec(t - 2 * 86_400_000) });
  plexCalls.length = 0;
  let r = await sync.syncNow();
  assert.equal(r.kind, 'incremental');
  assert.equal(ud(mainJf, 'je3').PlayCount, 4);
  assert.equal(ud(mainJf, 'jukjent').PlaybackPositionTicks, 1_500_000 * 10_000);
  assert.ok(plexCalls.some((c) => c.path === '/hubs/continueWatching/items'));
  // Eldre Plex uten hubben: /library/onDeck brukes
  noContinueHub = true;
  setPlex(MAIN_TOKEN, '103', { viewOffset: 1_800_000 });
  plexCalls.length = 0;
  r = await sync.syncNow();
  assert.equal(ud(mainJf, 'jukjent').PlaybackPositionTicks, 1_800_000 * 10_000);
  assert.ok(plexCalls.some((c) => c.path === '/library/onDeck'));
  noContinueHub = false;
});

test('inkrementell: det som er sett i Skjold sendes selv om Jellyfin-metadataene ikke er endret', async () => {
  // Jellyfins minDateLastSavedForUser gjelder metadata – den falske Jellyfin gir ingenting med det filteret, som den ekte
  setJf(mainJf, 'jalien', { PlaybackPositionTicks: 1_800_000 * 10_000, LastPlayedDate: new Date().toISOString() });
  const r = await sync.syncNow();
  assert.equal(r.kind, 'incremental');
  assert.equal(r.toPlex, 1);
  assert.equal(ps(MAIN_TOKEN, '101').viewOffset, 1_800_000);
});

test('skriving Jellyfin ikke tar imot, huskes ikke og prøves igjen ved neste synk', async () => {
  const { snapshot } = await import('../src/plex/store.js');
  const before = snapshot(adminId, '102', 'skjold');
  jfIgnoreWrites = true;
  setPlex(MAIN_TOKEN, '102', { viewCount: 1, lastViewedAt: sec(Date.now()) }); // Heat sett i Plex
  let r = await sync.syncNow();
  assert.deepEqual({ toSkjold: r.toSkjold, errors: r.errors }, { toSkjold: 0, errors: 1 });
  assert.deepEqual(snapshot(adminId, '102', 'skjold'), before, 'tilstanden skal ikke lagres før Jellyfin har tatt imot den');
  const ov = await req('GET', '/api/admin/plex');
  assert.match(ov.body.errors[0].change, /Jellyfin tok ikke imot endringen/);
  jfIgnoreWrites = false;
  r = await sync.syncNow();
  assert.equal(r.toSkjold, 1);
  assert.equal(ud(mainJf, 'jheat').Played, true);
});

test('sett begge steder, men Jellyfin uten «sist sett»: datoen kommer fra Plex («Synk alt på nytt»)', async () => {
  const t = Date.now() - 3600_000;
  setPlex(MAIN_TOKEN, '302', { viewCount: 1, viewOffset: 0, lastViewedAt: sec(t) });
  Object.assign(ud(mainJf, 'je2'), { Played: true, PlayCount: 1, PlaybackPositionTicks: 0, LastPlayedDate: undefined });
  const res = await req('POST', '/api/admin/plex/sync', { userId: adminId, reset: true });
  assert.equal(res.status, 200, res.raw);
  await sync.syncNow();
  assert.equal(ud(mainJf, 'je2').LastPlayedDate, new Date(sec(t) * 1000).toISOString());
  const ov = await req('GET', '/api/admin/plex');
  assert.equal(ov.body.status.lastRun.kind, 'full');
  assert.ok(ov.body.log.some((l: any) => l.title === 'Breaking Bad S01E02' && l.change === 'sist sett'), JSON.stringify(ov.body.log));
  // Uten profil kan ikke alt nullstilles
  assert.equal((await req('POST', '/api/admin/plex/sync', { reset: true })).status, 400);
});

test('Sammenlign med Plex: Plex\' «Fortsett å se» element for element, «Synk dette»', async () => {
  const t = Date.now();
  setPlex(MAIN_TOKEN, '104', { viewOffset: 600_000, lastViewedAt: sec(t) }); // Mystisk: finnes ikke i Skjold
  setPlex(MAIN_TOKEN, '301', { viewCount: 1, viewOffset: 1_200_000, lastViewedAt: sec(t - 60_000) }); // S01E01 sett igjen, halvveis
  const bad = await req('GET', '/api/admin/plex/compare?userId=finnes-ikke');
  assert.equal(bad.status, 404);
  const cmp = async () => {
    const r = await req('GET', `/api/admin/plex/compare?userId=${adminId}`);
    assert.equal(r.status, 200, r.raw);
    assert.ok(!r.raw.includes(MAIN_TOKEN));
    return r.body as { source: string; plexUser: string; items: any[] };
  };
  let c = await cmp();
  assert.equal(c.source, 'continueWatching');
  assert.equal(c.plexUser, 'Filmfan');
  const by = (items: any[], rk: string) => items.find((i) => i.ratingKey === rk);
  const mystisk = by(c.items, '104');
  assert.equal(mystisk.status, 'unmatched');
  assert.equal(mystisk.match, null);
  assert.match(mystisk.reason, /Finnes ikke i Skjold-biblioteket/);
  assert.match(mystisk.reason, /Mystisk\/Mystisk\.mkv/);
  const ukjent = by(c.items, '103');
  assert.deepEqual({ status: ukjent.status, by: ukjent.match.byLabel, inHome: ukjent.skjold.inHome }, { status: 'same', by: 'fil-sti', inHome: true });
  let e1 = by(c.items, '301');
  assert.deepEqual({ status: e1.status, text: e1.statusText, season: e1.season, episode: e1.episode, show: e1.showTitle }, {
    status: 'pending', text: 'Venter på synk', season: 1, episode: 1, show: 'Breaking Bad',
  });
  assert.equal(e1.plex.posMs, 1_200_000);
  assert.equal(e1.plex.durationMs, 2_700_000);
  // Retningen stopper Plex
  await req('PUT', '/api/admin/plex', { direction: 'to-plex' });
  c = await cmp();
  assert.match(by(c.items, '301').statusText, /Plex vinner ikke fordi retningen er «Bare til Plex»/);
  await req('PUT', '/api/admin/plex', { direction: 'both' });

  // «Synk dette»
  const one = await req('POST', '/api/admin/plex/compare/sync', { userId: adminId, ratingKey: '301' });
  assert.deepEqual({ ok: one.body.ok, toSkjold: one.body.toSkjold }, { ok: true, toSkjold: 1 }, one.raw);
  c = await cmp();
  e1 = by(c.items, '301');
  assert.deepEqual({ status: e1.status, pos: e1.skjold.posMs, inHome: e1.skjold.inHome }, { status: 'same', pos: 1_200_000, inHome: true });

  // Bare Skjold endret (posisjonen nullstilt i Skjold i går): Plex vinner ikke
  Object.assign(ud(mainJf, 'je1'), { PlaybackPositionTicks: 0, LastPlayedDate: new Date(t - 86_400_000).toISOString() });
  c = await cmp();
  assert.equal(by(c.items, '301').status, 'blocked');
  assert.match(by(c.items, '301').statusText, /bare Skjold er endret siden forrige synk/);
  // Husket tilstand stemmer med Skjold, men sidene er ulike (f.eks. en gammel feil): fast til noen synker på nytt
  const { saveSnapshot, snapshot } = await import('../src/plex/store.js');
  saveSnapshot(adminId, '301', 'skjold', { ...snapshot(adminId, '301', 'skjold')!, posMs: 0 });
  c = await cmp();
  assert.match(by(c.items, '301').statusText, /ingen av sidene er endret siden forrige synk/);
  assert.match(by(c.items, '301').note, /«Synk dette»/);
  const again = await req('POST', '/api/admin/plex/compare/sync', { userId: adminId, ratingKey: '301' });
  assert.equal(again.body.toSkjold, 1, again.raw);
  assert.equal(ud(mainJf, 'je1').PlaybackPositionTicks, 1_200_000 * 10_000);
  // Elementet som ikke finnes i Skjold: «Synk dette» sier fra
  const none = await req('POST', '/api/admin/plex/compare/sync', { userId: adminId, ratingKey: '104' });
  assert.deepEqual({ ok: none.body.ok, matched: none.body.matched }, { ok: true, matched: false });
  setPlex(MAIN_TOKEN, '104', { viewOffset: 0 });
});

test('Plex Home: profilen «barn» kobles til en Plex Home-bruker med PIN og synkes med sitt eget token', async () => {
  const acc = await req('GET', '/api/admin/plex/accounts');
  assert.deepEqual(acc.body.map((a: any) => `${a.title}:${a.isMain}:${a.protected}`), ['Filmfan:true:false', 'Barn:false:true']);
  const wrong = await req('PUT', `/api/admin/plex/users/${kidId}`, { plexUserId: 2222, pin: '0000' });
  assert.equal(wrong.status, 400);
  assert.match(wrong.body.error, /PIN/);
  const ok = await req('PUT', `/api/admin/plex/users/${kidId}`, { plexUserId: 2222, pin: '1234' });
  assert.equal(ok.status, 200, ok.raw);
  assert.equal(ok.body.users.find((u: any) => u.id === kidId).plex.title, 'Barn');
  await sync.syncNow(); // kick() startet en synk; denne venter på den
  const mainHeat = { ...ud(mainJf, 'jheat') };
  setPlex(KID_SERVER_TOKEN, '102', { viewCount: 1, lastViewedAt: sec(Date.now()) });
  const r = await sync.syncNow();
  assert.ok(r.toSkjold >= 1);
  assert.equal(ud(kidJf, 'jheat').Played, true);
  assert.deepEqual(ud(mainJf, 'jheat'), mainHeat); // administratorens Heat er urørt
  assert.ok(plexCalls.some((c) => c.token === KID_SERVER_TOKEN));
});

test('Plex Home: en profil uten eget token bruker aldri hovedkontoens token', async () => {
  // Som etter at Plex-serveren fikk ny maskin-ID: server-tokenet er borte, plex.tv-tokenet til brukeren finnes
  const { run } = await import('../src/db.js');
  run("UPDATE plex_users SET server_token = NULL WHERE plex_title = 'Barn'");
  // Hovedkontoen har Ukjent påbegynt – det skal ikke havne hos barnet
  setPlex(MAIN_TOKEN, '103', { viewOffset: 2_000_000, lastViewedAt: sec(Date.now()) });
  plexCalls.length = 0;
  await sync.syncNow({ full: true });
  assert.equal(ud(kidJf, 'jukjent').PlaybackPositionTicks, 0);
  assert.ok(plexCalls.some((c) => c.path === '/api/v2/resources' && c.token === KID_TV_TOKEN), 'tokenet hentes på nytt fra ressurslisten');
  const { linkedUser } = await import('../src/plex/store.js');
  assert.equal(linkedUser(kidId)!.server_token, KID_SERVER_TOKEN);
});

test('en profil som kobles mens en synk pågår, synkes rett etter (ikke først ved neste faste kjøring)', async () => {
  const running = sync.syncNow({ full: true });
  const { linkUser, linkedUser } = await import('../src/plex/store.js');
  const kid = linkedUser(kidId)!;
  // Koblingen endres mens kjøringen går (som PUT /api/admin/plex/users/:id gjør), og kick() ber om en ny kjøring
  linkUser(kidId, { plexId: kid.plex_id, uuid: kid.plex_uuid, title: kid.plex_title, isMain: false, serverToken: kid.server_token, userToken: kid.user_token });
  const queued = sync.syncNow({ again: true });
  assert.notEqual(queued, running, 'en ny kjøring settes i kø i stedet for å slås sammen med den som går');
  assert.equal(sync.syncNow(), queued, 'en vanlig forespørsel venter på kjøringen i kø');
  await running;
  await queued;
  assert.ok(linkedUser(kidId)!.last_full_at, 'den nye koblingen skal ha fått full synk');
});

test('Plex Home: avvist token fornyes, og hovedkontoen synkes uansett', async () => {
  // Plex bytter server-tokenet til barnet: det gamle avvises
  plexState.set(KID_SERVER_TOKEN_2, plexState.get(KID_SERVER_TOKEN)!);
  plexState.delete(KID_SERVER_TOKEN);
  kidServerToken = KID_SERVER_TOKEN_2;
  setPlex(KID_SERVER_TOKEN_2, '101', { viewCount: 1, lastViewedAt: sec(Date.now()) });
  const r = await sync.syncNow();
  assert.equal(r.errors, 0);
  assert.ok(plexCalls.some((c) => c.token === KID_SERVER_TOKEN_2));
  const ov = await req('GET', '/api/admin/plex');
  assert.equal(ov.body.status.lastRun.error, null);
  // Fornyes det ikke (barnet er beskyttet med PIN og plex.tv-tokenet er ugyldig): tydelig feil med navnet
  plexState.delete(KID_SERVER_TOKEN_2);
  kidServerToken = 'ukjent';
  const { run } = await import('../src/db.js');
  run("UPDATE plex_users SET user_token = 'ugyldig' WHERE plex_title = 'Barn'");
  await sync.syncNow({ full: true });
  const ov2 = await req('GET', '/api/admin/plex');
  assert.match(ov2.body.status.lastRun.error, /avviste tokenet til «Barn»/);
  // Hovedkontoen ble synket før barnet og stoppes ikke av det
  assert.ok(ov2.body.users.some((u: any) => u.plex?.title === 'Filmfan' && u.plex.lastSyncAt));
  plexState.set(KID_SERVER_TOKEN, new Map());
});

test('Fra Plex til Hjem uten webhook: gjensyn, fersk posisjon, profiler og delte kall', async () => {
  const { cachedHome, clearHomeCache } = await import('../src/homeCache.js');
  const { updateSettings } = await import('../src/settings.js');
  const { resumeStart } = await import('../src/playback/resume.js');
  clearHomeCache();
  const read = () => cachedHome(adminId, async () => ud(mainJf, 'je1').PlaybackPositionTicks);
  const old = await read();
  const other = ud(kidJf, 'je1').PlaybackPositionTicks;
  const halfway = 1_350_000;
  assert.notEqual(old, halfway * 10_000);
  setPlex(MAIN_TOKEN, '301', { viewCount: 2, viewOffset: halfway, lastViewedAt: sec(Date.now()) });
  plexCalls.length = 0;
  updateSettings({ plexDirection: 'to-plex' }, { internal: true });
  await sync.syncResumeOnHome(adminId);
  updateSettings({ plexDirection: 'both', plexSyncEnabled: false }, { internal: true });
  await sync.syncResumeOnHome(adminId);
  assert.equal(plexCalls.length, 0);
  updateSettings({ plexSyncEnabled: true }, { internal: true });
  await Promise.all([sync.syncResumeOnHome(adminId), sync.syncResumeOnHome(adminId)]);
  await sync.syncResumeOnHome(adminId);
  assert.equal(plexCalls.filter(c => c.path === '/hubs/continueWatching/items').length, 1);
  assert.equal(plexWrites().length, 0);
  assert.equal(await read(), halfway * 10_000);
  assert.equal(ud(kidJf, 'je1').PlaybackPositionTicks, other);
  const state = ud(mainJf, 'je1');
  assert.equal(state.PlayCount, 2);
  assert.equal(resumeStart({ t: null, saved: state.PlaybackPositionTicks / 1e7, played: state.Played, rewind: 0, party: false }), 1350);
  // Se videre i Skjold og gå tilbake til Plex uten å miste tidligere visninger.
  setJf(mainJf, 'je1', { PlaybackPositionTicks: 1600 * 1e7, LastPlayedDate: new Date().toISOString() });
  const result = await sync.syncSkjoldItem(adminId, 'je1');
  assert.equal(result?.toPlex, 1);
  assert.equal(ps(MAIN_TOKEN, '301').viewOffset, 1_600_000);
  assert.equal(ps(MAIN_TOKEN, '301').viewCount, 2);
});

test('Egen motor: Plex → Skjold → ekstern Jellyfin og tilbake per profil', async () => {
  const { updateSettings } = await import('../src/settings.js');
  const { run } = await import('../src/db.js');
  const { issueToken } = await import('../src/auth.js');
  const { syncExternal } = await import('../src/plex/externalJellyfin.js');
  const { localState } = await import('../src/plex/builtin.js');
  const { getItem, savePosition, setPlayed } = await import('../src/items.js');
  const { home } = await import('../src/recommend.js');
  const endpoint = '/api/admin/jellyfin-sync';
  const server = { url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, key: 'external-key' };
  assert.equal((await req('POST', endpoint + '/users', server)).status, 409);
  updateSettings({ engineMode: 'builtin' });
  run("INSERT INTO libraries(id,name,type,paths,created_at) VALUES ('l','TV','shows','[]','2026-01-01')");
  run(
    "INSERT INTO items(id,library_id,type,title,runtime,tvdb_id,added_at,updated_at) VALUES ('local','l','episode','Pilot',2700,349232,'2026-01-01','2026-01-01')",
  );
  const child = issueToken(kidId, 'test', 'web');
  assert.equal((await req('POST', endpoint + '/users', server, { authorization: 'Bearer ' + child })).status, 403);
  assert.deepEqual((await req('POST', endpoint + '/users', server)).body, [{ id: 'external', name: 'Ekstern' }]);
  const res = await req('PUT', endpoint, { ...server, userId: adminId, remoteId: 'external' });
  assert.equal(res.status, 200, res.raw);
  assert.ok(!res.raw.includes(server.key));
  assert.equal((await req('PUT', endpoint, { ...server, userId: kidId, remoteId: 'external' })).status, 400);
  await syncExternal(adminId);
  assert.equal((await req('GET', '/api/admin/plex')).body.externalJellyfin[0].matched, 1);
  run('DELETE FROM plex_links');
  run('DELETE FROM plex_state');
  setPlex(MAIN_TOKEN, '301', { viewOffset: 1350000, viewCount: 0, lastViewedAt: sec(Date.now()) });
  await sync.syncNow({ full: true, onlyUser: adminId });
  assert.equal(localState(adminId, 'local').posMs, 1350000);
  assert.equal(home(adminId).continueWatching[0]?.id, 'local');
  assert.equal(localState(kidId, 'local').posMs, 0);
  const comparison = await req('GET', '/api/admin/plex/compare?userId=' + adminId);
  assert.equal(comparison.status, 200);
  assert.equal(comparison.body.items.find((i: any) => i.ratingKey === '301')?.skjold.inHome, true);
  const until = async (done: () => boolean) => {
    const end = Date.now() + 5000;
    while (!done() && Date.now() < end) await new Promise((r) => setTimeout(r, 30));
  };
  await until(() => ud('external', 'je1').PlaybackPositionTicks === 1350 * 1e7);
  assert.equal(ud('external', 'je1').PlaybackPositionTicks, 1350 * 1e7);
  setJf('external', 'je1', { PlaybackPositionTicks: 1600 * 1e7, LastPlayedDate: new Date().toISOString() });
  await syncExternal(adminId, 'home');
  assert.equal(localState(adminId, 'local').posMs, 1600000);
  await until(() => ps(MAIN_TOKEN, '301').viewOffset === 1600000);
  assert.equal(ps(MAIN_TOKEN, '301').viewOffset, 1600000);
  savePosition(adminId, getItem('local')!, 1800);
  await syncExternal(adminId);
  assert.equal(ud('external', 'je1').PlaybackPositionTicks, 1800 * 1e7);
  jfIgnoreWrites = true;
  savePosition(adminId, getItem('local')!, 1900);
  await syncExternal(adminId);
  assert.ok((await req('GET', '/api/admin/plex')).body.externalJellyfin[0].error);
  jfIgnoreWrites = false;
  await syncExternal(adminId);
  assert.equal(ud('external', 'je1').PlaybackPositionTicks, 1900 * 1e7);
  setPlayed(adminId, getItem('local')!, true);
  await syncExternal(adminId);
  assert.equal(ud('external', 'je1').Played, true);
  setPlayed(adminId, getItem('local')!, false);
  await syncExternal(adminId);
  assert.equal(ud('external', 'je1').Played, false);
  assert.equal((await req('DELETE', endpoint + '/' + adminId)).body.externalJellyfin.length, 0);
  setJf('external', 'je1', { PlaybackPositionTicks: 900 * 1e7 });
  await syncExternal(adminId);
  assert.equal(localState(adminId, 'local').posMs, 0);
  updateSettings({ engineMode: 'jellyfin' });
});

test('feil token gir norsk feil i loggen', async () => {
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ plexToken: 'utløpt-token' }, { internal: true });
  await sync.syncNow({ full: true });
  const ov = await req('GET', '/api/admin/plex');
  assert.match(ov.body.status.lastRun.error, /avviste tokenet – logg inn med Plex på nytt/);
  assert.match(ov.body.errors[0].change, /avviste tokenet/);
  updateSettings({ plexToken: MAIN_TOKEN }, { internal: true });
  const off = await req('DELETE', '/api/admin/plex');
  assert.equal(off.body.hasToken, false);
  assert.equal(off.body.users.every((u: any) => !u.plex), true);
});
