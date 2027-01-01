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

test('forrige innhold fra disken vises til det nye er hentet, også når serveren ikke svarer', async () => {
  const skrevet: [string, unknown][] = [];
  let lest = 0;
  const disk = { har: (k: string) => k === 'home', les: () => { lest++; return 'gammelt'; }, skriv: (k: string, d: unknown) => { skrevet.push([k, d]); } };
  const lager = new SideLager(disk);
  assert.equal(lager.les('home'), 'gammelt');
  assert.equal(lager.les('home'), 'gammelt');
  assert.equal(lest, 1);
  await assert.rejects(lager.hent('home', async () => { throw Error('nett'); }));
  assert.equal(lager.les('home'), 'gammelt');
  await lager.hent('home', async () => 'nytt');
  await lager.hent('album', async () => 'x');
  assert.equal(lager.les('home'), 'nytt');
  assert.deepEqual(skrevet, [['home', 'nytt']]);
  assert.equal(lager.les('annet'), undefined);
});

test('et kall som henger på gammel adresse, stopper ikke det nye og overskriver det ikke', async () => {
  const lager = new SideLager();
  let slipp!: (v: string) => void, feil!: (e: Error) => void;
  const treg = lager.hent('home', () => new Promise<string>((ja) => { slipp = ja; }), 'lokal');
  assert.equal(await lager.hent('home', async () => 'ny', 'ekstern'), 'ny');
  slipp('gammel');
  await treg;
  assert.equal(lager.les('home'), 'ny');
  const feiler = lager.hent('home', () => new Promise<string>((_, nei) => { feil = nei; }), 'lokal');
  await lager.hent('home', async () => 'nyere', 'ekstern');
  feil(new Error('frist'));
  await assert.rejects(feiler);
  assert.equal(lager.les('home'), 'nyere');
});

test('Siste sanger og albumsiden deler spor uten en ekstra tur til serveren', async () => {
  const lager = new SideLager();
  const key = JSON.stringify(['album', undefined, 's:1']);
  const data = { tracks: [{ id: 't' }], fromPhone: false };
  let antall = 0;
  const hent = () => lager.hent(key, async () => { antall++; return data; }, 'server');
  const [a, b] = await Promise.all([hent(), hent()]);
  assert.equal(a, b);
  assert.equal(lager.les(key), data);
  assert.equal(antall, 1);
});

test('forhenting av Hjem deles én gang, også ved svar før montering', async () => {
  const lager = new SideLager();
  let n = 0;
  const les = async () => ++n;
  await lager.hent('home', les, 'lokal', true);
  assert.equal(await lager.hent('home', les, 'lokal'), 1);
  assert.equal(await lager.hent('home', les, 'lokal'), 2);
  const jobb = lager.hent('home', les, 'lokal', true);
  assert.equal(await lager.hent('home', les, 'lokal'), await jobb);
  assert.equal(await lager.hent('home', les, 'lokal'), 4);
  await lager.hent('home', les, 'lokal', true);
  assert.equal(await lager.hent('home', les, 'ute'), 6);
});
