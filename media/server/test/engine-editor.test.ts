// Metadata-redigering: PATCH med låser, «lås alle», felt per type, bildekandidater, valg, opplasting og adresse –
// både med Jellyfin som motor (falsk Jellyfin) og med den innebygde motoren.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-editor-'));

const id = (n: number) => String(n).padStart(32, '0');
const MOVIE = id(1);
const EPISODE = id(2);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

const movie: Record<string, any> = {
  Id: MOVIE, Type: 'Movie', Name: 'Vinterlys', OriginalTitle: 'Winter Light', ProductionYear: 2024, PremiereDate: '2024-03-01T00:00:00.0000000Z',
  Overview: 'Gammel handling', Taglines: ['Lys i mørket'], Genres: ['Drama'], Tags: ['nordisk'], Studios: [{ Name: 'Fjord Film' }],
  OfficialRating: '12', CommunityRating: 7.44, LockedFields: [], LockData: false, ImageTags: { Primary: 'p1' }, BackdropImageTags: ['b1'],
  Path: '/media/filmer/Vinterlys (2024)/Vinterlys.mkv',
};
const episode: Record<string, any> = { Id: EPISODE, Type: 'Episode', Name: 'Pilot', SeriesId: id(3), ParentIndexNumber: 1, IndexNumber: 1, ImageTags: { Primary: 'e1' } };
const byId = new Map<string, any>([[MOVIE, movie], [EPISODE, episode]]);
const calls: { method: string; path: string; query: Record<string, string>; body: string; type: string }[] = [];
let tagN = 1;

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const q = Object.fromEntries(url.searchParams);
  const send = (d: unknown, s = 200, type = 'application/json') => {
    rs.writeHead(s, { 'content-type': type });
    rs.end(d === undefined ? '' : type === 'application/json' ? JSON.stringify(d) : (d as Buffer));
  };
  const chunks: Buffer[] = [];
  rq.on('data', (c) => chunks.push(c));
  rq.on('end', () => {
    const body = Buffer.concat(chunks).toString();
    const p = url.pathname;
    calls.push({ method: rq.method!, path: p, query: q, body, type: String(rq.headers['content-type'] ?? '') });
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: 'jfuser' });
    if (/^\/Users\/[^/]+(\/Policy)?$/.test(p)) return rq.method === 'GET' ? send({ Id: 'jfuser', Policy: {} }) : send(undefined, 204);
    if (p === '/Localization/ParentalRatings') return send([{ Name: 'A', Value: 0 }, { Name: '12', Value: 12 }, { Name: '15', Value: 15 }]);
    if (p === '/Items' && q.ids) return send({ Items: q.ids.split(',').map((i) => byId.get(i)).filter(Boolean), TotalRecordCount: 1 });
    if (p === '/Thumb.jpg') return send(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]), 200, 'image/jpeg');
    let m = p.match(/^\/Items\/([0-9a-f]{32})$/);
    if (m && rq.method === 'GET') return byId.has(m[1]!) ? send(byId.get(m[1]!)) : send({}, 404);
    if (m && rq.method === 'POST') {
      Object.assign(byId.get(m[1]!), JSON.parse(body));
      return send(undefined, 204);
    }
    m = p.match(/^\/Items\/([0-9a-f]{32})\/RemoteImages$/);
    if (m) {
      return send({
        Providers: ['TheMovieDb', 'Fanart'],
        Images: [
          { ProviderName: 'TheMovieDb', Url: 'https://image.tmdb.org/t/p/original/a.jpg', Width: 2000, Height: 3000, Language: 'en', CommunityRating: 5.6, VoteCount: 12 },
          { ProviderName: 'Fanart', Url: 'https://assets.fanart.tv/fanart/movies/1/b.jpg', ThumbnailUrl: null, Language: null },
          { ProviderName: 'Ødelagt', Url: 'file:///etc/passwd' },
        ],
      });
    }
    m = p.match(/^\/Items\/([0-9a-f]{32})\/RemoteImages\/Download$/);
    if (m) {
      const d = byId.get(m[1]!);
      if (q.type === 'Backdrop') d.BackdropImageTags = [...d.BackdropImageTags, `b${++tagN}`];
      else d.ImageTags = { ...d.ImageTags, [q.type!]: `${q.type}${++tagN}` };
      return send(undefined, 204);
    }
    m = p.match(/^\/Items\/([0-9a-f]{32})\/Images\/(\w+)$/);
    if (m && rq.method === 'POST') {
      const d = byId.get(m[1]!);
      if (m[2] === 'Backdrop') d.BackdropImageTags = [...d.BackdropImageTags, `b${++tagN}`];
      else d.ImageTags = { ...d.ImageTags, [m[2]!]: `${m[2]}${++tagN}` };
      return send(undefined, 204);
    }
    m = p.match(/^\/Items\/([0-9a-f]{32})\/Images\/Backdrop\/(\d+)\/Index$/);
    if (m) {
      const d = byId.get(m[1]!);
      const tags = [...d.BackdropImageTags];
      const [t] = tags.splice(Number(m[2]), 1);
      tags.splice(Number(q.newIndex), 0, t);
      d.BackdropImageTags = tags;
      return send(undefined, 204);
    }
    send({ message: 'nope' }, 404);
  });
});

let app: FastifyInstance;
let adminToken = '';
let userToken = '';
let jfUrl = '';

const req = async (method: string, url: string, body?: unknown, opts: { token?: string; type?: string } = {}) => {
  const headers: Record<string, string> = { authorization: `Bearer ${opts.token ?? adminToken}` };
  if (opts.type) headers['content-type'] = opts.type;
  const res = await app.inject({ method: method as any, url, payload: body as any, headers });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    parsed = null;
  }
  return { status: res.statusCode, body: parsed, raw: res.body, headers: res.headers, rawPayload: res.rawPayload };
};

before(async () => {
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  jfUrl = `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`;
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.0' });
  setTarget({ url: jfUrl, apiKey: 'jf-key' });

  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  adminToken = issueToken(createUser('admin', 'passord', true), 'Nettleser', 'web');
  userToken = issueToken(createUser('ola', 'passord', false), 'Nettleser', 'web');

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
  const { registerBrowse } = await import('../src/engine/jellyfin/browse.js');
  const { registerEditor } = await import('../src/engine/jellyfin/editor.js');
  installInterceptor(app);
  registerBrowse();
  registerEditor();
  await app.register((await import('../src/routes/library.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
});

test('remote images: only public http(s) addresses, signed previews', async () => {
  const { isPrivateAddress, parseImageUrl, remoteThumbUrl, verifyRemoteThumb, smallerVariant } = await import('../src/util/remoteImage.js');
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.20', '172.20.0.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '0.0.0.0']) {
    assert.equal(isPrivateAddress(ip), true, ip);
  }
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700::1111']) assert.equal(isPrivateAddress(ip), false, ip);
  for (const u of ['ftp://eksempel.no/a.jpg', 'file:///etc/passwd', 'http://localhost/a.jpg', 'http://nas.local/a.jpg', 'http://192.168.1.20/a.jpg', 'http://[::1]/a.jpg', 'http://intranett/a.jpg', 'https://bruker:pass@eksempel.no/a.jpg', 'ikke en adresse']) {
    assert.throws(() => parseImageUrl(u), u);
  }
  assert.equal(parseImageUrl('https://bilder.eksempel.no/plakat.jpg').hostname, 'bilder.eksempel.no');
  const t = remoteThumbUrl('https://image.tmdb.org/t/p/w342/a.jpg');
  const sig = t.split('/')[4]!.split('?')[0]!;
  assert.equal(verifyRemoteThumb(sig, 'https://image.tmdb.org/t/p/w342/a.jpg'), true);
  assert.equal(verifyRemoteThumb(sig, 'http://169.254.169.254/latest/meta-data'), false);
  assert.equal(smallerVariant('https://image.tmdb.org/t/p/original/a.jpg', 'poster'), 'https://image.tmdb.org/t/p/w342/a.jpg');
  assert.equal(smallerVariant('https://image.tmdb.org/t/p/original/a.jpg', 'backdrop'), 'https://image.tmdb.org/t/p/w780/a.jpg');
});

test('GET /api/items/:id/metadata: fields per type, current values, locks, image kinds (admin only)', async () => {
  assert.equal((await req('GET', `/api/items/${MOVIE}/metadata`, undefined, { token: userToken })).status, 403);
  const r = await req('GET', `/api/items/${MOVIE}/metadata`);
  assert.equal(r.status, 200, r.raw);
  assert.ok(r.body.fields.includes('tags'));
  assert.ok(r.body.fields.includes('originalTitle'));
  assert.deepEqual(r.body.imageKinds, ['poster', 'backdrop', 'logo']);
  assert.equal(r.body.values.title, 'Vinterlys');
  assert.equal(r.body.values.premiereDate, '2024-03-01');
  assert.deepEqual(r.body.values.studios, ['Fjord Film']);
  assert.deepEqual(r.body.values.tags, ['nordisk']);
  assert.equal(r.body.values.rating, 7.4);
  assert.equal(r.body.lockAll, false);
  assert.deepEqual(r.body.ratingOptions, ['A', '12', '15']);
  const e = await req('GET', `/api/items/${EPISODE}/metadata`);
  assert.deepEqual(e.body.fields, ['title', 'premiereDate', 'year', 'overview']);
  assert.deepEqual(e.body.imageKinds, ['thumb']);
});

test('PATCH: new fields, edited fields lock, explicit lock/unlock and lock all', async () => {
  const r = await req('PATCH', `/api/items/${MOVIE}`, {
    title: 'Vinterlys (utvidet)', originalTitle: 'Winter Light', premiereDate: '2024-04-02', year: 2024, studios: ['Fjord Film', 'Nord'],
    tags: ['nordisk', ' vinter ', 'nordisk'], rating: 8.25, officialRating: '15', lock: ['tagline'], lockAll: true,
  });
  assert.equal(r.status, 200, r.raw);
  assert.equal(movie.Name, 'Vinterlys (utvidet)');
  assert.equal(movie.PremiereDate, '2024-04-02T00:00:00.0000000Z');
  assert.deepEqual(movie.Studios, [{ Name: 'Fjord Film' }, { Name: 'Nord' }]);
  assert.deepEqual(movie.Tags, ['nordisk', 'vinter']);
  assert.equal(movie.CommunityRating, 8.3);
  assert.equal(movie.LockData, true);
  assert.ok(movie.LockedFields.includes('Name'));
  assert.ok(movie.LockedFields.includes('Tags'));
  assert.ok(movie.LockedFields.includes('OfficialRating'));
  const locked = r.body.lockedFields as string[];
  for (const f of ['title', 'premiereDate', 'studios', 'tags', 'rating', 'tagline']) assert.ok(locked.includes(f), f);
  assert.ok(!locked.includes('overview'));

  // Editing a field but unlocking it in the same request: the value is written, the lock removed
  const u = await req('PATCH', `/api/items/${MOVIE}`, { overview: 'Ny handling', unlock: ['overview', 'tags'], lockAll: false });
  assert.equal(u.status, 200, u.raw);
  assert.equal(movie.Overview, 'Ny handling');
  assert.equal(movie.LockData, false);
  assert.ok(!movie.LockedFields.includes('Tags'));
  assert.ok(!u.body.lockedFields.includes('overview'));
  assert.ok(!u.body.lockedFields.includes('tags'));
  assert.ok(u.body.lockedFields.includes('title'));

  // Invalid values are refused with Norwegian messages
  assert.equal((await req('PATCH', `/api/items/${MOVIE}`, { rating: 11 })).status, 400);
  assert.equal((await req('PATCH', `/api/items/${MOVIE}`, { premiereDate: '2024-02-31' })).status, 400);
  assert.equal((await req('PATCH', `/api/items/${MOVIE}`, { title: '  ' })).status, 400);
});

test('image candidates: proxied thumbnails, only http(s), Jellyfin key never exposed', async () => {
  const r = await req('GET', `/api/items/${MOVIE}/images/poster/candidates`);
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.candidates.length, 2);
  const c = r.body.candidates[0];
  assert.equal(c.url, 'https://image.tmdb.org/t/p/original/a.jpg');
  assert.match(c.thumbUrl, /^\/api\/images\/remote\/[\w-]+\?u=https%3A%2F%2Fimage\.tmdb\.org%2Ft%2Fp%2Fw342%2Fa\.jpg$/);
  assert.equal(c.provider, 'TheMovieDb');
  assert.ok(!r.raw.includes('jf-key'));
  assert.equal(calls.at(-1)!.query.type, 'Primary');
  assert.equal((await req('GET', `/api/items/${MOVIE}/images/square/candidates`)).status, 404);
  assert.equal((await req('GET', `/api/items/${EPISODE}/images/poster/candidates`)).status, 404);
  assert.equal((await req('GET', `/api/items/${MOVIE}/images/poster/candidates`, undefined, { token: userToken })).status, 403);
});

test('choosing a candidate downloads it in Jellyfin; a new backdrop becomes the first one', async () => {
  await req('GET', `/api/items/${MOVIE}/images/backdrop/candidates`);
  const r = await req('POST', `/api/items/${MOVIE}/images/backdrop`, { url: 'https://image.tmdb.org/t/p/original/a.jpg' });
  assert.equal(r.status, 200, r.raw);
  const dl = calls.find((c) => c.path.endsWith('/RemoteImages/Download'))!;
  assert.equal(dl.query.type, 'Backdrop');
  assert.equal(dl.query.imageUrl, 'https://image.tmdb.org/t/p/original/a.jpg');
  assert.ok(calls.some((c) => c.path === `/Items/${MOVIE}/Images/Backdrop/1/Index` && c.query.newIndex === '0'));
  assert.equal(movie.BackdropImageTags[0], `b${tagN}`);
  assert.equal(r.body.url, `/api/images/items/${MOVIE}/backdrop?v=b${tagN}`);
});

test('a typed URL is fetched by Skjold (not Jellyfin) and refused for private addresses', async () => {
  const before = calls.length;
  const r = await req('POST', `/api/items/${MOVIE}/images/poster`, { url: 'http://192.168.1.20/plakat.jpg' });
  assert.equal(r.status, 400, r.raw);
  assert.equal((await req('POST', `/api/items/${MOVIE}/images/poster`, { url: 'file:///etc/passwd' })).status, 400);
  assert.equal((await req('POST', `/api/items/${MOVIE}/images/poster`, { url: `${jfUrl}/Thumb.jpg` })).status, 400);
  assert.equal(calls.slice(before).filter((c) => c.path.includes('RemoteImages/Download')).length, 0);

  const { allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  allowPrivateHostsForTests(true);
  try {
    const ok = await req('POST', `/api/items/${MOVIE}/images/logo`, { url: `${jfUrl}/Thumb.jpg` });
    assert.equal(ok.status, 200, ok.raw);
    const up = calls.findLast((c) => c.path === `/Items/${MOVIE}/Images/Logo`)!;
    assert.ok(up);
    assert.equal(up.type, 'image/jpeg');
    assert.equal(Buffer.from(up.body, 'base64')[0], 0xff);
    assert.match(ok.body.url, /\/logo\?v=Logo\d+$/);
  } finally {
    allowPrivateHostsForTests(false);
  }
});

test('upload from disk: raw image body → base64 to Jellyfin; non-images refused', async () => {
  const r = await req('PUT', `/api/items/${EPISODE}/images/thumb`, PNG, { type: 'image/png' });
  assert.equal(r.status, 200, r.raw);
  const up = calls.findLast((c) => c.path === `/Items/${EPISODE}/Images/Primary`)!;
  assert.ok(up);
  assert.equal(r.body.url, `/api/images/items/${EPISODE}/thumb?v=Primary${tagN}`);
  assert.equal(up.type, 'image/png');
  assert.deepEqual(Buffer.from(up.body, 'base64'), PNG);
  const bad = await req('PUT', `/api/items/${EPISODE}/images/thumb`, Buffer.from('<svg></svg>'), { type: 'image/svg+xml' });
  assert.equal(bad.status, 400);
  assert.equal((await req('PUT', `/api/items/${EPISODE}/images/thumb`, PNG, { type: 'image/png', token: userToken })).status, 403);
});

test('preview proxy: only signed addresses', async () => {
  const { remoteThumbUrl, allowPrivateHostsForTests } = await import('../src/util/remoteImage.js');
  assert.equal((await req('GET', `/api/images/remote/abc?u=${encodeURIComponent(`${jfUrl}/Thumb.jpg`)}`)).status, 404);
  allowPrivateHostsForTests(true);
  try {
    const r = await req('GET', remoteThumbUrl(`${jfUrl}/Thumb.jpg`));
    assert.equal(r.status, 200);
    assert.equal(r.headers['content-type'], 'image/jpeg');
  } finally {
    allowPrivateHostsForTests(false);
  }
});

test('builtin engine: metadata fields without images or tags, lock/unlock in PATCH, image routes say they need Jellyfin', async () => {
  const { updateSettings } = await import('../src/settings.js');
  const { run } = await import('../src/db.js');
  updateSettings({ engineMode: 'builtin' });
  try {
    run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('l1', 'Filmer', 'movies', '[]', '2026-01-01')");
    run("INSERT INTO items (id, library_id, type, title, sort_title, year, premiere_date, genres, studios, added_at, updated_at) VALUES ('m1', 'l1', 'movie', 'Fjellet', 'fjellet', 2020, '2020-05-01', '[\"Drama\"]', '[]', '2026-01-01', '2026-01-01')");
    const m = await req('GET', '/api/items/m1/metadata');
    assert.equal(m.status, 200, m.raw);
    assert.deepEqual(m.body.imageKinds, []);
    assert.equal(m.body.lockAll, null);
    assert.ok(!m.body.fields.includes('tags'));
    assert.equal(m.body.values.sortTitle, null);
    assert.deepEqual(m.body.values.genres, ['Drama']);
    const p = await req('PATCH', '/api/items/m1', { title: 'Fjellet', premiereDate: '2021-01-02', lock: ['overview'], unlock: ['title'] });
    assert.equal(p.status, 200, p.raw);
    assert.equal(p.body.premiereDate, '2021-01-02');
    assert.deepEqual([...p.body.lockedFields].sort(), ['overview', 'premiereDate']);
    assert.equal((await req('GET', '/api/items/m1/images/poster/candidates')).status, 501);
    assert.equal((await req('PUT', '/api/items/m1/images/poster', PNG, { type: 'image/png' })).status, 501);
  } finally {
    updateSettings({ engineMode: 'jellyfin' });
  }
});
