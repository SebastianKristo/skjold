// Plugin-innstillingene med Jellyfin som motor, mot en falsk Jellyfin: Skjold-arkene henter og lagrer
// GET/POST /Plugins/{id}/Configuration gjennom Skjold. Bare administratorer, bare gyldige plugin-ID-er,
// hemmelige felt maskeres og endringer legges oppå det som er lagret.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-engine-plugins-'));

const TMDB = 'b8715ed16c4745289ad3f72deb539cd4';
const OPENSUBS = '4b9ed42f-5185-48b5-9803-6ff2989014c4';
const configs: Record<string, Record<string, unknown>> = {
  [TMDB]: { TmdbApiKey: 'jf-tmdb-hemmelig', IncludeAdult: false, ImportSeasonName: false, MaxCastMembers: 15, PosterSize: null, NyttFelt: 'beholdes' },
  [OPENSUBS.replace(/-/g, '')]: { Username: 'ola', Password: 'hemmelig-passord', CredentialsInvalid: false },
};
const posted: { id: string; body: any }[] = [];
const seen: string[] = [];

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const p = url.pathname;
  seen.push(`${rq.method} ${p}`);
  const send = (d: unknown, s = 200) => {
    rs.writeHead(s, { 'content-type': 'application/json' });
    rs.end(d === undefined ? '' : JSON.stringify(d));
  };
  let body = '';
  rq.on('data', (c) => (body += c));
  rq.on('end', () => {
    if (p === '/Plugins') return send([{ Id: TMDB, Name: 'TMDb', Version: '10.11.3.0', Description: 'Get metadata for movies and other video content from TheMovieDb.', Status: 'Active', CanUninstall: false, ConfigurationFileName: 'Jellyfin.Plugin.Tmdb.xml', HasImage: false }]);
    const m = p.match(/^\/Plugins\/([^/]+)\/Configuration$/);
    if (m) {
      const key = m[1]!.replace(/-/g, '').toLowerCase();
      if (!configs[key]) return send({ message: 'nope' }, 404);
      if (rq.method === 'POST') {
        const b = JSON.parse(body);
        posted.push({ id: m[1]!, body: b });
        configs[key] = b;
        return send(undefined, 204);
      }
      return send(configs[key]);
    }
    send({ message: 'nope' }, 404);
  });
});

let app: FastifyInstance;
let admin = '';
let ola = '';
const req = async (method: string, url: string, token: string | null = admin, payload?: unknown) => {
  const res = await app.inject({ method: method as any, url, headers: token ? { authorization: `Bearer ${token}` } : {}, ...(payload !== undefined ? { payload: payload as any } : {}) });
  let body: any = null;
  try {
    body = JSON.parse(res.body);
  } catch {
    /* tom */
  }
  return { status: res.statusCode, body };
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
  const { registerPluginRoutes } = await import('../src/engine/jellyfin/plugins.js');
  await app.register(async (r) => registerPluginRoutes(r, (q: any) => requireAdmin(q)));
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
});

test('installed plugins are listed with id, status and whether they can be configured', async () => {
  const r = await req('GET', '/api/plugins');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(r.body[0], {
    id: TMDB, name: 'TMDb', version: '10.11.3.0', description: 'Get metadata for movies and other video content from TheMovieDb.',
    status: 'active', canUninstall: false, hasConfiguration: true, imageUrl: null,
  });
});

test('configuration is read from Jellyfin with secret fields masked', async () => {
  const r = await req('GET', `/api/plugins/${TMDB}/configuration`);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.TmdbApiKey, '••••••••');
  assert.equal(r.body.MaxCastMembers, 15);
  assert.equal(r.body.PosterSize, null);
  assert.ok(!JSON.stringify(r.body).includes('jf-tmdb-hemmelig'));
  // GUID med bindestreker virker også
  const o = await req('GET', `/api/plugins/${OPENSUBS}/configuration`);
  assert.equal(o.status, 200);
  assert.deepEqual(o.body, { Username: 'ola', Password: '••••••••', CredentialsInvalid: false });
});

test('saving merges onto the stored configuration and keeps masked secrets unchanged', async () => {
  const r = await req('PUT', `/api/plugins/${TMDB}/configuration`, admin, { TmdbApiKey: '••••••••', IncludeAdult: true, MaxCastMembers: 30, PosterSize: 'w500' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const last = posted.at(-1)!;
  assert.equal(last.id, TMDB);
  assert.deepEqual(last.body, { TmdbApiKey: 'jf-tmdb-hemmelig', IncludeAdult: true, ImportSeasonName: false, MaxCastMembers: 30, PosterSize: 'w500', NyttFelt: 'beholdes' });
  assert.equal(r.body.TmdbApiKey, '••••••••');
  assert.equal(r.body.IncludeAdult, true);
  assert.equal(r.body.NyttFelt, 'beholdes');
});

test('a new secret is stored, an empty one clears it', async () => {
  await req('PUT', `/api/plugins/${OPENSUBS}/configuration`, admin, { Password: 'nytt-passord' });
  assert.equal(posted.at(-1)!.body.Password, 'nytt-passord');
  assert.equal(posted.at(-1)!.body.Username, 'ola');
  await req('PUT', `/api/plugins/${OPENSUBS}/configuration`, admin, { Password: '' });
  assert.equal(posted.at(-1)!.body.Password, '');
  assert.equal((await req('GET', `/api/plugins/${OPENSUBS}/configuration`)).body.Password, '');
});

test('only objects are accepted, and only GUIDs reach Jellyfin', async () => {
  const n = posted.length;
  assert.equal((await req('PUT', `/api/plugins/${TMDB}/configuration`, admin, [1, 2])).status, 400);
  assert.equal((await req('PUT', `/api/plugins/${TMDB}/configuration`, admin, null)).status, 400);
  assert.equal(posted.length, n);
  const before = seen.length;
  for (const bad of ['..%2F..%2FSystem', 'ikke-en-guid', `${TMDB}0`]) {
    assert.equal((await req('GET', `/api/plugins/${bad}/configuration`)).status, 400, bad);
    assert.equal((await req('PUT', `/api/plugins/${bad}/configuration`, admin, { A: 1 })).status, 400, bad);
    assert.equal((await req('POST', `/api/plugins/${bad}/1.0/disable`)).status, 400, bad);
    assert.equal((await req('DELETE', `/api/plugins/${bad}/1.0`)).status, 400, bad);
  }
  assert.equal(seen.length, before);
});

test('unknown plugin → Jellyfin\'s 404 is passed on', async () => {
  assert.equal((await req('GET', `/api/plugins/${'0'.repeat(32)}/configuration`)).status, 404);
});

test('only administrators', async () => {
  assert.equal((await req('GET', `/api/plugins/${TMDB}/configuration`, ola)).status, 403);
  const n = posted.length;
  assert.equal((await req('PUT', `/api/plugins/${TMDB}/configuration`, ola, { IncludeAdult: false })).status, 403);
  assert.equal((await req('GET', `/api/plugins/${TMDB}/configuration`, null)).status, 401);
  assert.equal(posted.length, n);
});
