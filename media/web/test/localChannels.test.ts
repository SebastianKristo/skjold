import test from 'node:test';
import assert from 'node:assert/strict';
import { localChannels, schedule } from '../src/api/localChannels.ts';

const items = [{ id: 'a', title: 'A', runtime: 10 }, { id: 'b', title: 'B', runtime: 20 }];
test('lokale kanaler følger klokken gjennom programbytter og omstart', () => {
  const row = { id: 'test', name: 'Test', created: 1000, items };
  assert.equal(schedule(row, 11000).programs[0].id, 'b');
  const { programs } = schedule(row, 41500);
  assert.deepEqual(programs[0], { id: 'b', title: 'B', start: 41000, end: 61000 });
  assert.equal(programs[1].id, 'a');
});
test('lokale kanaler er profilavgrenset og kan slettes', () => {
  const db = new Map();
  Object.defineProperty(globalThis, 'localStorage', { configurable: true,
    value: { getItem: db.get.bind(db), setItem: db.set.bind(db) } });
  const a = localChannels('a');
  assert.throws(() => a.add('', items));
  assert.throws(() => a.add('Ingen', []));
  a.add('Test', items);
  assert.equal(localChannels('b').list().length, 0);
  const saved = localChannels('a').list()[0];
  assert.deepEqual(saved.order, ['a', 'b']);
  a.remove(saved.id);
  assert.equal(a.list().length, 0);
});
