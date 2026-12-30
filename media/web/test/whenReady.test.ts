import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whenReady } from '../src/utils/whenReady.ts';

const fail = (status: number) => Object.assign(new Error('feil'), { status });

test('venter til motoren er klar', async () => {
  let n = 0, waits = 0;
  assert.equal(await whenReady(async () => { if (++n < 4) throw fail(503); return 'klar'; }, () => true, () => waits++, 1), 'klar');
  assert.equal(waits, 3);
});
test('andre feil går rett videre', async () => {
  let n = 0;
  await assert.rejects(whenReady(async () => { n++; throw fail(403); }, () => true, undefined, 1), { status: 403 });
  assert.equal(n, 1);
});
test('gir opp etter grensen, og når siden er forlatt', async () => {
  let n = 0;
  await assert.rejects(whenReady(async () => { n++; throw fail(503); }, () => true, undefined, 1, 2), { status: 503 });
  assert.equal(n, 3);
  await assert.rejects(whenReady(async () => { n++; throw fail(503); }, () => false, undefined, 1), { status: 503 });
  assert.equal(n, 4);
});
