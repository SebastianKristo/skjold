import { test } from 'node:test';
import assert from 'node:assert/strict';
import { albumNytt } from '../src/oppdateringer.ts';

test('oppdateringer sorterer delte album over nyttår uten å vise private album', () => {
  const a = { id: '1', count: 3, name: 'Jul', shared: true };
  const grupper = albumNytt([a, { ...a, id: '2', createdAt: '2026-12-24T11:00' },
    { ...a, id: '3', updatedAt: '2027-01-03T10:00' }, { ...a, id: '4', isPrivate: true },
    { ...a, id: '5', shared: false }, { ...a, id: '6', updatedAt: '2027-01-03T12:00' }],
    new Date(2027, 0, 3, 15));
  assert.deepEqual([...grupper.keys()], ['I dag', 'Forrige måned', 'Delte album']);
  assert.deepEqual([...grupper.values()].flat().map(a => a.id), ['6', '3', '2', '1']);
});
