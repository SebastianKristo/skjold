import { test } from 'node:test';
import assert from 'node:assert/strict';
import { favorittKo } from '../src/favoritt.ts';

test('hjertet reagerer før nettverket og raske trykk lagres i rekkefølge', async () => {
  const sendt: boolean[] = [], vist: boolean[] = [];
  const trykk = favorittKo(async (_, v) => { sendt.push(v); }, (_, v) => vist.push(v), assert.fail);
  const jobb = trykk('a', false);
  assert.deepEqual(vist, [true]);
  void trykk('a', false);
  assert.deepEqual(vist, [true, false]);
  assert.deepEqual(sendt, [true]);
  await jobb;
  assert.deepEqual(sendt, [true, false]);
});

test('feil på andre trykk gjenoppretter siste lagrede verdi på riktig bilde', async () => {
  const vist = new Map<string, boolean>();
  let feil = 0;
  const trykk = favorittKo(async (_, v) => { if (!v) throw Error(); }, (id, v) => vist.set(id, v), () => feil++);
  await Promise.all([trykk('a', false), trykk('a', true), trykk('b', false)]);
  assert.equal(feil, 1);
  assert.equal(vist.get('a'), true);
  assert.equal(vist.get('b'), true);
});
