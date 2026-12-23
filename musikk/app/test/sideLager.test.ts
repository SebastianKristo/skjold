import test from 'node:test';
import assert from 'node:assert/strict';
import { SideLager, sideLager } from '../src/sideLager.ts';

test('samtidige oppslag deles, senere oppslag viser forrige svar mens de oppdateres', async () => {
  const lager = new SideLager();
  let antall = 0;
  const hent = () => lager.hent('home', async () => ++antall);
  assert.deepEqual(await Promise.all([hent(), hent()]), [1, 1]);
  const nytt = hent();
  assert.equal(lager.les('home'), 1);
  assert.equal(await nytt, 2);
  await assert.rejects(lager.hent('home', async () => { throw Error('Ingen tilgang'); }));
  assert.equal(lager.les('home'), undefined);
  assert.equal(await hent(), 3);
});

test('sene svar følger ikke med til en annen konto, server eller bibliotekversjon', async () => {
  const a = sideLager('a', 'en', 0);
  const jobb = a.hent('x', async () => 1);
  const b = sideLager('a', 'to', 0);
  await jobb;
  assert.equal(b.les('x'), undefined);
  assert.notEqual(b, sideLager('b', 'to', 0));
  assert.notEqual(sideLager('b', 'to', 0), sideLager('b', 'to', 1));
});

test('gamle sider utløper, og det beholdes høyst tolv svar', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 100 });
  const lager = new SideLager();
  for (let i = 0; i < 13; i++) await lager.hent(String(i), async () => i);
  assert.equal(lager.les('0'), undefined);
  assert.equal(lager.les('1'), 1);
  t.mock.timers.tick(45_001);
  assert.equal(lager.les('1'), undefined);
});
