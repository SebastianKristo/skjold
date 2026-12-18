import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Hono } from 'hono';
import { mountHuskeSync } from '../server/kalender/huske-sync.js';
import { randomUUID } from 'node:crypto';

const at = Date.UTC(2026, 11, 24, 16);
function setup() {
  const values = new Map();
  const kv = { get: (u, k, v) => values.get(u + k) ?? v, set: (u, k, v) => values.set(u + k, v) };
  const api = new Hono();
  api.use('*', async (c, next) => {
    c.set('user', c.req.header('test-user'));
    await next();
  });
  const notices = [];
  mountHuskeSync(api, {
    kv,
    db: { transaction: (fn) => fn },
    oslo: (ms) => ({
      date: new Date(ms).toISOString().slice(0, 10),
      hm: new Date(ms).toISOString().slice(11, 16),
    }),
    osloAt: (d, t) => Date.parse(d + 'T' + t + ':00Z'),
    clearCalendarCache: () => {},
    broadcast: (_topic, _data, users) => notices.push(users),
  });
  async function send(changes, account = 'a', user = 'a') {
    const res = await api.request('/huske-sync', {
      method: changes ? 'POST' : 'GET',
      headers: { 'test-user': user, 'content-type': 'application/json' },
      body: changes ? JSON.stringify({ account, changes }) : undefined,
    });
    return { status: res.status, ...(await res.json()) };
  }
  return { kv, send, notices };
}
const newTask = () => ({ key: 'hk-' + randomUUID(), title: 'Middag', at, rev: null, done: false });
test('Ett nettbrudd gir ingen dublett. Nyere endring vinner. Gammelt forsøk gjenoppretter ikke slettet avtale.', async () => {
  const { send, notices } = setup(),
    task = newTask();
  const first = (await send([task])).rows[0];
  assert.equal((await send([task])).rows.length, 1);
  const later = (await send([{ ...first, at: at + 3600000, done: true }])).rows[0];
  assert.equal(later.done, true);
  assert.equal(later.at, at + 3600000);
  assert.deepEqual((await send([{ ...first, remove: true }])).rejected, [task.key]);
  assert.equal((await send([{ ...later, remove: true }])).rows.length, 0);
  assert.equal((await send([task])).rows.length, 0);
  assert.deepEqual(notices, [['a'], ['a'], ['a']]);
});
test('Kontoen fra mellomvaren bestemmer eier. Ugyldig endring lagrer ingen deler av pakken.', async () => {
  const { send } = setup();
  assert.equal((await send([newTask()], 'a', 'b')).status, 400);
  assert.equal((await send([newTask(), { ...newTask(), title: '' }])).status, 400);
  assert.equal((await send()).rows.length, 0);
  await send([newTask()]);
  assert.equal((await send(undefined, 'b', 'b')).rows.length, 0);
});
test('Privat avtale beholder notater og varighet. Invitasjoner, serier, familie og heldag holdes utenfor.', async () => {
  const { send, kv } = setup();
  const base = {
    calendar: 'privat',
    date: '2026-12-24',
    start: '10:00',
    end: '11:15',
    title: 'Tur',
    note: 'Personlig',
  };
  kv.set(
    'a',
    'kal_local_events',
    [{}, { calendar: 'familie' }, { allDay: true }, { repeat: 'daily' }, {}].map((p, i) => ({
      ...base,
      ...p,
      id: 'loc-111111111' + i,
    }))
  );
  kv.set('a', 'kal44_ev', { 'loc-1111111114': { attendees: [{}] } });
  const { rows } = await send();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].note, undefined);
  const edited = await send([{ ...rows[0], at, title: 'Fjelltur' }]);
  const event = kv.get('a', 'kal_local_events')[0];
  assert.equal(event.note, 'Personlig');
  assert.equal(event.end, '17:15');
  assert.equal((await send([{ ...edited.rows[0], remove: true }])).rejected.length, 1);
  assert.equal(kv.get('a', 'kal_local_events').length, 5);
});
