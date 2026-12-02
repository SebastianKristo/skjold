// Jellyfin-motoren mot en falsk Jellyfin: «Nylig utgitte episoder» og «Nylig utgitte filmer» i GET /api/home.
// Spørringene skal ha tidsvinduet (minPremiereDate/maxPremiereDate), sortering på PremiereDate og ingen telling.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-home-'));

const id = (n: number) => String(n).padStart(32, '0');
const SHOW = id(9);
const day = (offset: number) => `${new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)}T00:00:00.0000000Z`;
const ep = (n: number, premiere: string, played = false) => ({
  Id: id(100 + n), Type: 'Episode', Name: `Episode ${n}`, SeriesId: SHOW, SeriesName: 'Romstasjonen', SeasonId: id(50), ParentIndexNumber: 1, IndexNumber: n,
  PremiereDate: premiere, SeriesPrimaryImageTag: 'sp', ImageTags: { Primary: 'still' }, UserData: { Played: played },
});
const movie = (n: number, premiere: string) => ({ Id: id(200 + n), Type: 'Movie', Name: `Film ${n}`, PremiereDate: premiere, ImageTags: { Primary: 'p' }, UserData: { Played: false } });

const releasedQueries: URLSearchParams[] = [];

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const send = (d: unknown, s = 200) => {
    rs.writeHead(s, { 'content-type': 'application/json' });
    rs.end(d === undefined ? '' : JSON.stringify(d));
  };
  rq.on('data', () => undefined);
  rq.on('end', () => {
    const p = url.pathname;
    const q = url.searchParams;
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: 'jfuser1' });
    if (p === '/Users/AuthenticateByName') return send({ AccessToken: 'user-token' });
    if (/^\/Users\/[^/]+\/Policy$/.test(p)) return send(undefined, 204);
    if (/^\/Users\/[^/]+$/.test(p)) return send({ Id: 'jfuser1', Policy: {} });
    if (p === '/Library/VirtualFolders') return send([]);
    if (p === '/Items' && q.get('minPremiereDate')) {
      releasedQueries.push(q);
      // Jellyfin sorterer selv; den falske svarer bevisst i feil rekkefølge og med én kommende, så serverens utvalg prøves
      if (q.get('includeItemTypes') === 'Episode') {
        return send({ Items: [ep(1, day(-5), true), ep(3, day(0)), ep(4, day(2)), ep(2, day(0))], TotalRecordCount: 0 });
      }
      if (q.get('includeItemTypes') === 'Movie') return send({ Items: [movie(1, day(-20)), movie(2, day(-1))], TotalRecordCount: 0 });
    }
    send({ Items: [], TotalRecordCount: 0 });
  });
});

let app: FastifyInstance;
let token = '';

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
  const { registerBrowse } = await import('../src/engine/jellyfin/browse.js');
  installInterceptor(app);
  registerBrowse();
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
});

test('/api/home: nylig utgitte episoder og filmer, nyeste først, uten kommende', async () => {
  const res = await app.inject({ method: 'GET', url: '/api/home', headers: { authorization: `Bearer ${token}` } });
  assert.equal(res.statusCode, 200, res.body);
  const h = res.json();
  // to episoder fra samme serie samme dag vises hver for seg; den kommende (E4) er borte; den sette er med
  assert.deepEqual(h.recentlyReleasedEpisodes.map((e: any) => e.episodeNumber), [3, 2, 1]);
  assert.equal(h.recentlyReleasedEpisodes[2].userData.played, true);
  assert.equal(h.recentlyReleasedEpisodes[0].showTitle, 'Romstasjonen');
  assert.equal(h.recentlyReleasedEpisodes[0].seasonNumber, 1);
  assert.deepEqual(h.recentlyReleasedMovies.map((m: any) => m.title), ['Film 2', 'Film 1']);
  for (const k of ['continueWatching', 'nextUp', 'recentMovies', 'recentShows', 'featured', 'rows']) assert.ok(Array.isArray(h[k]), k);

  assert.equal(releasedQueries.length, 2);
  for (const q of releasedQueries) {
    assert.equal(q.get('enableTotalRecordCount'), 'false');
    assert.match(q.get('sortBy') ?? '', /^PremiereDate/);
    assert.equal(q.get('sortOrder'), 'Descending');
    assert.ok(Number(q.get('limit')) <= 40);
    const min = Date.parse(q.get('minPremiereDate')!);
    const max = Date.parse(q.get('maxPremiereDate')!);
    assert.ok(max >= Date.now() && max - Date.now() < 86_400_000, 'maks er slutten av i dag');
    assert.ok(Math.round((Date.now() - min) / 86_400_000) >= 60 && Math.round((Date.now() - min) / 86_400_000) <= 61, 'ca. 60 dager tilbake');
  }
  assert.equal(releasedQueries.find((q) => q.get('includeItemTypes') === 'Episode')!.get('isMissing'), 'false');
});
