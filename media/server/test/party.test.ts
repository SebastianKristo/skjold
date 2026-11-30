// «Se sammen» (docs/API.md › Se sammen): rooms, codes, join/leave, host actions, votes, cleanup and the event stream.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-party-'));

let app: FastifyInstance;
let rooms: typeof import('../src/party/rooms.js');
const tok: Record<string, string> = {};
const ids: Record<string, string> = {};

const req = async (method: string, url: string, body?: unknown, who: string | null = 'ada') => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: who ? { authorization: `Bearer ${tok[who]}` } : {} });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    parsed = null;
  }
  return { status: res.statusCode, body: parsed, raw: res.body };
};

before(async () => {
  const db = await import('../src/db.js');
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  rooms = await import('../src/party/rooms.js');
  for (const name of ['ada', 'bo', 'cy', 'kid']) {
    ids[name] = createUser(name, 'passord', name === 'ada');
    tok[name] = issueToken(ids[name]!, 'Nettleser', 'web');
  }
  db.run('UPDATE users SET is_kid = 1, max_rating = ? WHERE id = ?', '7', ids.kid);
  const t = '2026-01-01T00:00:00Z';
  db.run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, official_rating, runtime, added_at, updated_at) VALUES ('m-kids', 'lm', 'movie', 'Bamse på tur', 'bamse', 'A', 5400, ?, ?)", t, t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, official_rating, runtime, added_at, updated_at) VALUES ('m-adult', 'lm', 'movie', 'Skrekkhuset', 'skrekkhuset', 'R', 6000, ?, ?)", t, t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, official_rating, runtime, added_at, updated_at) VALUES ('m-third', 'lm', 'movie', 'Fjellet', 'fjellet', 'A', 7000, ?, ?)", t, t);
  db.run("INSERT INTO items (id, library_id, type, title, sort_title, official_rating, added_at, updated_at) VALUES ('sh', 'lm', 'show', 'En serie', 'en serie', 'A', ?, ?)", t, t);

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
  await app.register((await import('../src/routes/party.js')).default);
  await app.ready();
});

after(async () => {
  for (const r of [...rooms.allRooms().values()]) rooms.closeRoom(r, 'test');
  await app.close();
});

test('codes are 8 characters without ambiguous letters', () => {
  for (let i = 0; i < 300; i++) {
    const c = rooms.newCode();
    assert.match(c, /^[A-Z2-9]{8}$/);
    assert.doesNotMatch(c, /[01ILO]/);
  }
  assert.equal(rooms.normalizeCode(' abcd-efgh '), 'ABCDEFGH');
});

test('only signed-in users; create, join, leave and host hand-over', async () => {
  assert.equal((await req('POST', '/api/party', { mode: 'host' }, null)).status, 401);
  const c = await req('POST', '/api/party', { mode: 'host' });
  assert.equal(c.status, 200, c.raw);
  assert.match(c.body.code, rooms.CODE_RE);
  assert.equal(c.body.isHost, true);
  assert.equal(c.body.item, null);
  const code = c.body.code as string;

  // not a member yet
  assert.equal((await req('GET', `/api/party/${code}`, undefined, 'bo')).status, 403);
  assert.equal((await req('POST', '/api/party/ZZZZZZZZ/join', {}, 'bo')).status, 404);
  const j = await req('POST', `/api/party/${code.toLowerCase().slice(0, 4)}-${code.slice(4).toLowerCase()}/join`, {}, 'bo');
  assert.equal(j.status, 200, j.raw);
  assert.equal(j.body.members.length, 2);
  assert.equal(j.body.isHost, false);
  assert.equal(j.body.canControl, false);

  // members can't do host things in host mode
  assert.equal((await req('POST', `/api/party/${code}/item`, { itemId: 'm-kids' }, 'bo')).status, 403);
  // host picks; show isn't playable
  assert.equal((await req('POST', `/api/party/${code}/item`, { itemId: 'sh' })).status, 404);
  const pick = await req('POST', `/api/party/${code}/item`, { itemId: 'm-third' });
  assert.equal(pick.status, 200, pick.raw);
  assert.equal(pick.body.item.title, 'Fjellet');
  assert.equal(pick.body.started, false);

  assert.equal((await req('POST', `/api/party/${code}/playback`, { action: 'pause', position: 3 }, 'bo')).status, 403);

  // hand over host, then the old host leaves
  assert.equal((await req('POST', `/api/party/${code}/host`, { userId: ids.bo })).status, 200);
  const asBo = await req('GET', `/api/party/${code}`, undefined, 'bo');
  assert.equal(asBo.body.isHost, true);
  assert.equal((await req('POST', `/api/party/${code}/leave`)).status, 200);
  const after = await req('GET', `/api/party/${code}`, undefined, 'bo');
  assert.equal(after.body.members.length, 1);
  assert.equal(after.body.hostId, ids.bo);

  // last one leaves → host goes to nobody, room is removed by the sweeper later
  assert.equal((await req('POST', `/api/party/${code}/leave`, {}, 'bo')).status, 200);
  rooms.sweep(Date.now() + rooms.EMPTY_ROOM_MS + 1000);
  assert.equal((await req('POST', `/api/party/${code}/join`, {}, 'bo')).status, 404);
});

test('the host leaving hands the room to the member who joined first', async () => {
  const code = (await req('POST', '/api/party', {})).body.code;
  await req('POST', `/api/party/${code}/join`, {}, 'bo');
  await req('POST', `/api/party/${code}/join`, {}, 'cy');
  await req('POST', `/api/party/${code}/leave`);
  assert.equal((await req('GET', `/api/party/${code}`, undefined, 'cy')).body.hostId, ids.bo);
  await req('POST', `/api/party/${code}/end`, {}, 'bo');
});

test('host timeline: start, pause, seek, sync; positions follow server time', async () => {
  const c = await req('POST', '/api/party', { mode: 'host', itemId: 'm-third' });
  const code = c.body.code;
  assert.equal(c.body.item.id, 'm-third');
  await req('POST', `/api/party/${code}/join`, {}, 'bo');
  const s = await req('POST', `/api/party/${code}/start`, { position: 12 });
  assert.equal(s.body.started, true);
  assert.equal(s.body.playback.playing, true);
  assert.equal(s.body.playback.position, 12);
  const seq0 = s.body.playback.seq;

  const p = await req('POST', `/api/party/${code}/playback`, { action: 'pause', position: 40.5 });
  assert.equal(p.body.playback.playing, false);
  assert.equal(p.body.playback.position, 40.5);
  assert.equal(p.body.playback.by, ids.ada);
  assert.ok(p.body.playback.seq > seq0);

  const k = await req('POST', `/api/party/${code}/playback`, { action: 'seek', position: 99999 });
  assert.equal(k.body.playback.position, 7000, 'clamped to the runtime');
  assert.equal((await req('POST', `/api/party/${code}/playback`, { action: 'seek' })).status, 400);
  assert.equal((await req('POST', `/api/party/${code}/playback`, { action: 'rewind' })).status, 400);
  assert.equal((await req('POST', `/api/party/${code}/playback`, { action: 'sync', position: 5 }, 'bo')).status, 403);

  await req('POST', `/api/party/${code}/playback`, { action: 'play', position: 100 });
  const room = rooms.findRoom(code);
  assert.ok(Math.abs(rooms.positionNow(room.playback, room.playback.at + 10_000) - 110) < 0.001);
  await req('POST', `/api/party/${code}/end`);
  assert.equal((await req('GET', `/api/party/${code}`)).status, 404);
});

test('vote mode: suggest, one vote each, majority starts the winner; anyone may pause', async () => {
  const code = (await req('POST', '/api/party', { mode: 'vote' })).body.code;
  await req('POST', `/api/party/${code}/join`, {}, 'bo');
  await req('POST', `/api/party/${code}/join`, {}, 'cy');

  const s1 = await req('POST', `/api/party/${code}/suggest`, { itemId: 'm-third' }, 'bo');
  assert.equal(s1.status, 200, s1.raw);
  assert.equal(s1.body.suggestions.length, 1);
  assert.deepEqual(s1.body.suggestions[0].votes, [ids.bo]);
  assert.equal(s1.body.suggestions[0].mine, true);
  assert.equal(s1.body.majority, 2);

  const s2 = await req('POST', `/api/party/${code}/suggest`, { itemId: 'm-kids' }, 'cy');
  assert.equal(s2.body.suggestions.length, 2);
  // cy changes the vote → 2 of 3 for «Fjellet» → started
  const v = await req('POST', `/api/party/${code}/vote`, { itemId: 'm-third' }, 'cy');
  assert.equal(v.status, 200, v.raw);
  assert.equal(v.body.item?.id, 'm-third');
  assert.equal(v.body.started, true);
  assert.equal(v.body.playback.playing, true);
  assert.equal(v.body.suggestions.length, 1, 'the winner leaves the list');

  // anyone may pause in a vote room
  const p = await req('POST', `/api/party/${code}/playback`, { action: 'pause', position: 30 }, 'cy');
  assert.equal(p.status, 200, p.raw);
  assert.equal(p.body.canControl, true);

  // the host starts the leader without a majority
  await req('POST', `/api/party/${code}/vote`, { itemId: 'm-kids' }, 'cy');
  const w = await req('POST', `/api/party/${code}/winner`);
  assert.equal(w.body.item.id, 'm-kids');
  assert.equal((await req('POST', `/api/party/${code}/winner`, {}, 'bo')).status, 403);

  // suggestions only in vote rooms
  const hostRoom = (await req('POST', '/api/party', { mode: 'host' }, 'cy')).body.code;
  assert.equal((await req('POST', `/api/party/${hostRoom}/suggest`, { itemId: 'm-kids' }, 'cy')).status, 409);
  await req('POST', `/api/party/${hostRoom}/end`, {}, 'cy');
  await req('POST', `/api/party/${code}/end`);
});

test('items must be visible to everybody in the room (kids profile)', async () => {
  const code = (await req('POST', '/api/party', { itemId: 'm-adult' })).body.code;
  const j = await req('POST', `/api/party/${code}/join`, {}, 'kid');
  assert.equal(j.status, 403);
  assert.match(j.body.error, /ikke tilgang/);
  await req('POST', `/api/party/${code}/item`, { itemId: 'm-kids' });
  assert.equal((await req('POST', `/api/party/${code}/join`, {}, 'kid')).status, 200);
  const pick = await req('POST', `/api/party/${code}/item`, { itemId: 'm-adult' });
  assert.equal(pick.status, 409);
  assert.match(pick.body.error, /kid har ikke tilgang/);
  assert.equal((await req('POST', '/api/party', { itemId: 'm-adult' }, 'kid')).status, 404);
  await req('POST', `/api/party/${code}/end`);
});

test('cleanup: members without stream or requests time out; idle rooms close', async () => {
  const code = (await req('POST', '/api/party', {})).body.code;
  await req('POST', `/api/party/${code}/join`, {}, 'bo');
  const room = rooms.findRoom(code);
  const t0 = Date.now();
  room.members.get(ids.bo!)!.lastSeen = t0 - rooms.MEMBER_TIMEOUT_MS - 1000;
  rooms.sweep(t0);
  assert.equal(room.members.size, 1);
  assert.equal(room.members.has(ids.ada!), true);
  // heartbeat keeps a member
  assert.equal((await req('POST', `/api/party/${code}/heartbeat`)).status, 200);
  rooms.sweep(t0 + 1000);
  assert.equal(room.members.size, 1);
  // idle for 12 h → closed
  rooms.sweep(room.activeAt + rooms.IDLE_ROOM_MS + 1);
  assert.equal(rooms.allRooms().has(code), false);
});

test('a user can have at most 3 rooms', async () => {
  const codes: string[] = [];
  for (let i = 0; i < rooms.MAX_ROOMS_PER_USER; i++) codes.push((await req('POST', '/api/party', {}, 'cy')).body.code);
  assert.equal((await req('POST', '/api/party', {}, 'cy')).status, 429);
  const mine = await req('GET', '/api/party', undefined, 'cy');
  assert.equal(mine.body.length, 3);
  for (const c of codes) await req('POST', `/api/party/${c}/end`, {}, 'cy');
});

test('event stream: state right away, on changes, and «closed» at the end', async () => {
  const code = (await req('POST', '/api/party', {})).body.code;
  await req('POST', `/api/party/${code}/join`, {}, 'bo');
  await app.listen({ port: 0, host: '127.0.0.1' });
  const port = (app.server.address() as AddressInfo).port;
  const res = await fetch(`http://127.0.0.1:${port}/api/party/${code}/events?token=${tok.bo}`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /text\/event-stream/);
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = '';
  const nextEvent = async () => {
    for (;;) {
      const i = buf.indexOf('\n\n');
      if (i >= 0) {
        const chunk = buf.slice(0, i);
        buf = buf.slice(i + 2);
        const ev = /^event: (.+)$/m.exec(chunk)?.[1];
        const data = /^data: (.+)$/m.exec(chunk)?.[1];
        if (ev) return { ev, data: data ? JSON.parse(data) : null };
        continue;
      }
      const { value, done } = await reader.read();
      if (done) return null;
      buf += dec.decode(value, { stream: true });
    }
  };
  const first = await nextEvent();
  assert.equal(first?.ev, 'state');
  assert.equal(first?.data.you, ids.bo);
  assert.equal(first?.data.members.find((m: any) => m.id === ids.bo).online, true);
  assert.equal(rooms.findRoom(code).members.get(ids.bo!)!.streams, 1);

  await req('POST', `/api/party/${code}/item`, { itemId: 'm-kids' });
  const second = await nextEvent();
  assert.equal(second?.ev, 'state');
  assert.equal(second?.data.item.id, 'm-kids');
  assert.equal(typeof second?.data.serverTime, 'number');

  await req('POST', `/api/party/${code}/end`);
  const last = await nextEvent();
  assert.equal(last?.ev, 'closed');
  assert.match(last?.data.reason, /Verten avsluttet/);
  assert.equal(await nextEvent(), null);
});
