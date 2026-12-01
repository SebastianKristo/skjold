// Samlinger (docs/API.md «Samlinger»): personlige samlinger i builtin-motoren (uten Jellyfin), pluss det nye i
// biblioteket: A–Å-skinnen (/api/items/letters), «UTEN TREFF» (unmatched), sortering på spilletid og /api/recommended.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-collections-'));

let app: FastifyInstance;
let adminToken = '';
let olaToken = '';
let kariToken = '';

const req = async (method: string, url: string, body?: unknown, token: string | null = olaToken) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: token ? { authorization: `Bearer ${token}` } : {} });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    parsed = null;
  }
  return { status: res.statusCode, body: parsed };
};

before(async () => {
  const db = await import('../src/db.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  adminToken = issueToken(createUser('admin', 'passord', true), 'Mac', 'web');
  olaToken = issueToken(createUser('ola', 'passord', false), 'Telefon', 'ios');
  kariToken = issueToken(createUser('kari', 'passord', false), 'Telefon', 'ios');

  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
  const movies: [string, string, number | null, number][] = [
    ['m1', 'Alien', 1, 7020],
    ['m2', 'Avatar', 2, 9720],
    ['m3', 'Heat', 3, 10200],
    ['m4', 'Ørnen', null, 5400],
    ['m5', '1917', 5, 7140],
  ];
  for (const [id, title, tmdb, runtime] of movies) {
    db.run(
      "INSERT INTO items (id, library_id, type, title, sort_title, tmdb_id, runtime, rating, genres, added_at, updated_at) VALUES (?, 'lm', 'movie', ?, ?, ?, ?, 7, '[\"Drama\"]', ?, ?)",
      id, title, title.toLowerCase(), tmdb, runtime, t, t,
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
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register((await import('../src/profiles/hooks.js')).default);
  await app.register((await import('../src/routes/library.js')).default);
  await app.register((await import('../src/routes/collections.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
});

test('personal collection: create with items, list with mosaic and count', async () => {
  const c = await req('POST', '/api/collections', { name: '  Søndagsfilmer ', description: 'Til regnværsdager', itemIds: ['m3', 'm1', 'm1', 'finnes-ikke'] });
  assert.equal(c.status, 201);
  assert.equal(c.body.kind, 'personal');
  assert.equal(c.body.name, 'Søndagsfilmer');
  assert.equal(c.body.description, 'Til regnværsdager');
  assert.equal(c.body.canEdit, true);
  assert.deepEqual(c.body.items.map((i: any) => i.id), ['m3', 'm1'], 'order kept, duplicates and unknown ids dropped');
  assert.equal(c.body.count, 2);

  const list = await req('GET', '/api/collections');
  assert.equal(list.status, 200);
  assert.equal(list.body.server.supported, false, 'server collections need Jellyfin');
  const mine = list.body.collections.find((x: any) => x.id === c.body.id);
  assert.equal(mine.count, 2);
  assert.deepEqual(mine.posters, []); // no poster files in the test data
  const withItem = await req('GET', `/api/collections?itemId=m3`);
  assert.equal(withItem.body.collections[0].contains, true);
  const without = await req('GET', `/api/collections?itemId=m2`);
  assert.equal(without.body.collections[0].contains, false);
});

test('add, remove and reorder items; rename; delete', async () => {
  const c = (await req('POST', '/api/collections', { name: 'Klassikere' })).body;
  assert.equal(c.count, 0);
  let r = await req('POST', `/api/collections/${c.id}/items`, { itemIds: ['m1', 'm2', 'm3'] });
  assert.deepEqual(r.body.items.map((i: any) => i.id), ['m1', 'm2', 'm3']);
  r = await req('POST', `/api/collections/${c.id}/items`, { itemIds: ['m2', 'm5'] });
  assert.deepEqual(r.body.items.map((i: any) => i.id), ['m1', 'm2', 'm3', 'm5'], 'already present ids are not duplicated');
  r = await req('PUT', `/api/collections/${c.id}/items`, { itemIds: ['m5', 'm3'] });
  assert.deepEqual(r.body.items.map((i: any) => i.id), ['m5', 'm3', 'm1', 'm2']);
  r = await req('DELETE', `/api/collections/${c.id}/items`, { itemIds: ['m3'] });
  assert.deepEqual(r.body.items.map((i: any) => i.id), ['m5', 'm1', 'm2']);
  r = await req('DELETE', `/api/collections/${c.id}/items?ids=m1,m2`);
  assert.deepEqual(r.body.items.map((i: any) => i.id), ['m5']);
  r = await req('PATCH', `/api/collections/${c.id}`, { name: 'Gamle klassikere', description: '' });
  assert.equal(r.body.name, 'Gamle klassikere');
  assert.equal(r.body.description, null);
  assert.equal((await req('POST', `/api/collections/${c.id}/items`, { itemIds: ['nope'] })).status, 404);
  assert.equal((await req('DELETE', `/api/collections/${c.id}`)).status, 200);
  assert.equal((await req('GET', `/api/collections/${c.id}`)).status, 404);
});

test('only the owner sees and edits a personal collection', async () => {
  const c = (await req('POST', '/api/collections', { name: 'Ola sin', itemIds: ['m1'] })).body;
  for (const token of [kariToken, adminToken]) {
    assert.equal((await req('GET', `/api/collections/${c.id}`, undefined, token)).status, 404);
    assert.equal((await req('PATCH', `/api/collections/${c.id}`, { name: 'Min nå' }, token)).status, 404);
    assert.equal((await req('POST', `/api/collections/${c.id}/items`, { itemIds: ['m2'] }, token)).status, 404);
    assert.equal((await req('DELETE', `/api/collections/${c.id}`, undefined, token)).status, 404);
    const list = await req('GET', '/api/collections', undefined, token);
    assert.ok(!list.body.collections.some((x: any) => x.id === c.id));
  }
  assert.equal((await req('GET', `/api/collections/${c.id}`)).body.name, 'Ola sin');
});

test('validation and server collections without Jellyfin', async () => {
  assert.equal((await req('POST', '/api/collections', { name: '   ' })).status, 400);
  assert.equal((await req('POST', '/api/collections', { name: 'x'.repeat(200) })).status, 400);
  assert.equal((await req('POST', '/api/collections', { name: 'Feil', kind: 'annet' })).status, 400);
  assert.equal((await req('POST', '/api/collections', { name: 'Server', kind: 'server' })).status, 403, 'not admin');
  assert.equal((await req('POST', '/api/collections', { name: 'Server', kind: 'server' }, adminToken)).status, 409, 'builtin engine');
});

test('deleting the user deletes their collections', async () => {
  const db = await import('../src/db.js');
  const { createUser, issueToken } = await import('../src/auth.js');
  const id = createUser('borte', 'passord', false);
  const tok = issueToken(id, 'x', 'web');
  await req('POST', '/api/collections', { name: 'Forsvinner', itemIds: ['m1'] }, tok);
  assert.equal(db.get<{ c: number }>('SELECT COUNT(*) AS c FROM user_collections WHERE user_id = ?', id)!.c, 1);
  db.run('DELETE FROM users WHERE id = ?', id);
  assert.equal(db.get<{ c: number }>('SELECT COUNT(*) AS c FROM user_collections WHERE user_id = ?', id)!.c, 0);
  assert.equal(db.get<{ c: number }>("SELECT COUNT(*) AS c FROM user_collection_items WHERE collection_id NOT IN (SELECT id FROM user_collections)")!.c, 0);
});

test('library: letters, unmatched and runtime sort', async () => {
  const l = await req('GET', '/api/items/letters?type=movie&libraryId=lm');
  assert.equal(l.status, 200);
  assert.equal(l.body.total, 5);
  const by = Object.fromEntries(l.body.letters.map((x: any) => [x.letter, x]));
  assert.deepEqual(by['#'], { letter: '#', offset: 0, count: 1 });
  assert.deepEqual(by.A, { letter: 'A', offset: 1, count: 2 });
  assert.equal(by.H.offset, 3);
  assert.ok(by['Ø']);

  const items = await req('GET', '/api/items?type=movie&sort=runtime&order=asc');
  assert.deepEqual(items.body.items.map((i: any) => i.id), ['m4', 'm1', 'm5', 'm2', 'm3']);
  const ornen = items.body.items.find((i: any) => i.id === 'm4');
  assert.equal(ornen.unmatched, true);
  assert.equal(items.body.items.find((i: any) => i.id === 'm1').unmatched, undefined);
});

test('recommended rows (builtin): rows with titles, empty rows dropped', async () => {
  const r = await req('GET', '/api/recommended?type=movie&libraryId=lm', undefined, kariToken);
  assert.equal(r.status, 200);
  const keys = r.body.rows.map((x: any) => x.key);
  assert.ok(keys.includes('added'));
  assert.ok(!keys.includes('continue'), 'nothing started yet');
  assert.ok(!keys.includes('watched'));
  const added = r.body.rows.find((x: any) => x.key === 'added');
  assert.equal(added.title, 'Nylig lagt til i Filmer');
  assert.equal(added.seeAll, '?tab=library&sort=added&order=desc');
  assert.ok(r.body.rows.find((x: any) => x.key === 'genre-Drama')?.title.startsWith('Topp filmer i drama'));
});

test('recommended rows (builtin), layout=extended: Topprangerte and Mer i <sjanger>; standard rows unchanged', async () => {
  const r = await req('GET', '/api/recommended?type=movie&libraryId=lm&layout=extended', undefined, kariToken);
  assert.equal(r.status, 200);
  const keys = r.body.rows.map((x: any) => x.key);
  assert.ok(keys.includes('top-rated'));
  assert.ok(!keys.includes('unwatched'), 'Topp usette is a standard row');
  assert.equal(r.body.rows.find((x: any) => x.key === 'genre-Drama')?.title, 'Mer i Drama');
  assert.equal(r.body.rows.find((x: any) => x.key === 'top-rated')?.title, 'Topprangerte filmer');
  const std = await req('GET', '/api/recommended?type=movie&libraryId=lm', undefined, kariToken);
  assert.ok(std.body.rows.some((x: any) => x.key === 'unwatched'));
  assert.ok(!std.body.rows.some((x: any) => x.key === 'top-rated'));
});

test('genres: count, backdrop and a muted colour per genre', async () => {
  const r = await req('GET', '/api/genres?type=movie');
  assert.equal(r.status, 200);
  const drama = r.body.find((g: any) => g.name === 'Drama');
  assert.equal(drama.count, 5);
  assert.match(drama.color, /^#[0-9A-F]{6}$/);
});
