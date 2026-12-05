// Lokal forbindelse i appene: fast serverId (src/serverId.ts) og GET /api/system/endpoints (krever innlogging).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-serverid-'));
process.env.SKJOLD_DATA_DIR = tmp;
process.env.SKJOLD_LOCAL_URLS = 'http://192.168.1.20:7979, http://media.local:7979';
process.env.SKJOLD_REMOTE_URL = 'https://media.eksempel.no/';

const here = path.dirname(fileURLToPath(import.meta.url));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let app: FastifyInstance;
let token = '';

const req = async (url: string, auth: string | null = token) => {
  const res = await app.inject({ method: 'GET', url, headers: auth ? { authorization: `Bearer ${auth}` } : {} });
  return { status: res.statusCode, body: res.body ? JSON.parse(res.body) : null };
};

before(async () => {
  const Fastify = (await import('fastify')).default;
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  const { default: authRoutes } = await import('../src/routes/auth.js');
  // Samme regel som i index.ts: bare /api/system/info er åpen av system-rutene
  const PUBLIC = [/^\/api\/system\/info$/, /^\/api\/setup$/, /^\/api\/auth\/login$/];
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const url = r.url.split('?')[0]!;
    const u = userFromToken(tokenFromRequest(r));
    if (u) r.user = u;
    else if (!PUBLIC.some((re) => re.test(url))) throw new HttpError(401, 'Ikke innlogget');
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register(authRoutes);
  await app.ready();
  const id = createUser('eier', 'hemmelig', true);
  token = issueToken(id, 'Test', 'web');
});

after(async () => {
  await app.close();
});

test('serverId: lages én gang, står i /api/system/info og endrer seg ikke', async () => {
  const a = await req('/api/system/info', null);
  assert.equal(a.status, 200);
  assert.match(a.body.serverId, UUID);
  const b = await req('/api/system/info', null);
  assert.equal(b.body.serverId, a.body.serverId);
  const { getSettings } = await import('../src/settings.js');
  assert.equal(getSettings().serverId, a.body.serverId, 'lagret i innstillingene');
  // LAN-adressene skal ikke ut uten innlogging
  assert.equal(JSON.stringify(a.body).includes('192.168.1.20'), false);
});

test('serverId: den samme etter en omstart (ny prosess med samme datamappe)', async () => {
  const { serverId } = await import('../src/serverId.js');
  const first = serverId();
  const script = `const m = await import(${JSON.stringify(path.join(here, '../src/serverId.ts'))}); process.stdout.write(m.serverId());`;
  const out = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', 'tsx', '--input-type=module', '-e', script], {
    env: { ...process.env, SKJOLD_DATA_DIR: tmp },
    cwd: path.join(here, '..'),
  }).toString().trim();
  assert.equal(out, first);
});

test('serverId: kan ikke settes gjennom PATCH-innstillingene (intern nøkkel)', async () => {
  const { getSettings, updateSettings } = await import('../src/settings.js');
  const before = getSettings().serverId;
  updateSettings({ serverId: '00000000-0000-4000-8000-000000000000' } as any);
  assert.equal(getSettings().serverId, before);
});

test('GET /api/system/endpoints krever innlogging', async () => {
  const r = await req('/api/system/endpoints', null);
  assert.equal(r.status, 401);
  const bad = await req('/api/system/endpoints', 'feil-token');
  assert.equal(bad.status, 401);
});

test('GET /api/system/endpoints gir serverId, de lokale adressene og den eksterne', async () => {
  const info = await req('/api/system/info', null);
  const r = await req('/api/system/endpoints');
  assert.equal(r.status, 200);
  assert.deepEqual(r.body, {
    serverId: info.body.serverId,
    localUrls: ['http://192.168.1.20:7979', 'http://media.local:7979'],
    remoteUrl: 'https://media.eksempel.no',
  });
});

test('index.ts: /api/system/endpoints er ikke blant de åpne rutene', () => {
  const src = fs.readFileSync(path.join(here, '../src/index.ts'), 'utf8');
  const line = src.split('\n').find((l) => l.startsWith('const PUBLIC = ['))!;
  assert.ok(line, 'fant PUBLIC i index.ts');
  const literals = [...line.matchAll(/\/\^((?:\\\/|[^/])+)\//g)].map((m) => new RegExp('^' + m[1]));
  assert.ok(literals.length > 3);
  assert.ok(literals.some((re) => re.test('/api/system/info')));
  assert.equal(literals.some((re) => re.test('/api/system/endpoints')), false);
});
