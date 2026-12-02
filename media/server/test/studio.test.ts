// «Mer fra <studio>» (docs/API.md «Items»): GET /api/items?studio= filtrerer på studioet, i begge motorene.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-studio-'));

let app: FastifyInstance;
let token = '';

const req = async (url: string) => {
  const res = await app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

before(async () => {
  const db = await import('../src/db.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  token = issueToken(createUser('ola', 'passord', false), 'Telefon', 'ios');

  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', '[]', ?)", t);
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
  const rows: [string, string, string, string, string][] = [
    ['s1', 'ls', 'show', 'Byrået', '["Nordlys Studio"]'],
    ['s2', 'ls', 'show', 'Fjellvakten', '["Nordlys Studio","Fjord Film"]'],
    ['s3', 'ls', 'show', 'Havna', '["Fjord Film"]'],
    ['m1', 'lm', 'movie', 'Polarnatt', '["Nordlys Studio"]'],
    ['m2', 'lm', 'movie', 'Uten studio', '[]'],
  ];
  for (const [id, lib, type, title, studios] of rows) {
    db.run(
      'INSERT INTO items (id, library_id, type, title, sort_title, studios, genres, added_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, \'[]\', ?, ?)',
      id, lib, type, title, title.toLowerCase(), studios, t, t,
    );
  }

  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (!u) throw new HttpError(401, 'Ikke innlogget');
    r.user = u;
  });
  await app.register((await import('../src/routes/library.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
});

test('studio-filteret gir bare titler fra det studioet, sammen med de andre filtrene', async () => {
  const shows = await req('/api/items?type=show&studio=Nordlys%20Studio&sort=title');
  assert.equal(shows.status, 200);
  assert.deepEqual(shows.body.items.map((i: any) => i.id), ['s1', 's2']);
  assert.equal(shows.body.total, 2);

  const both = await req('/api/items?type=movie,show&studio=Nordlys%20Studio&sort=title');
  assert.deepEqual(both.body.items.map((i: any) => i.id), ['s1', 's2', 'm1']);

  const fjord = await req('/api/items?type=show&studio=Fjord%20Film&sort=title');
  assert.deepEqual(fjord.body.items.map((i: any) => i.id), ['s2', 's3']);

  const none = await req('/api/items?type=show&studio=Finnes%20ikke');
  assert.equal(none.body.total, 0);
});

test('uten studio er listen som før', async () => {
  const all = await req('/api/items?type=movie,show');
  assert.equal(all.body.total, 5);
});

test('Jellyfin-motoren sender studioet videre som «studios»', async () => {
  const { itemsFilter } = await import('../src/engine/jellyfin/browse.js');
  assert.equal(itemsFilter({ type: 'show', studio: 'Nordlys Studio' }).studios, 'Nordlys Studio');
  assert.equal(itemsFilter({ type: 'show' }).studios, undefined);
});
