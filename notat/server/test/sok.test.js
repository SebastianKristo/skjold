// Søk fra Skjold OS (SKJOLD-SOK-15): GET /api/skjold/search
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSok, søk, grense, STANDARD, HØYST } from '../sok.js';

const T = Date.UTC(2026, 11, 20, 12);
// To brukere med hvert sitt arbeidsområde. Bruker 2 har en side med samme ord som bruker 1 søker etter.
const områder = {
  1: { pages: {
    pA: { title: 'Handleliste til hytta', blocks: [{ id: 'b1', type: 'p', text: 'Melk, brød og kaffe' }], t: T },
    pB: { title: 'Møtenotater', blocks: [{ type: 'callout', text: 'Transkribert med whisper' }, { type: 'toggle', text: 'Transkripsjon', body: 'Vi snakket om budsjettet og hytta til sommeren' }], t: T + 1000 },
    pC: { title: 'Hytta – vedlikehold', parent: 'pA', blocks: [], t: T - 5000 },
    pD: { title: 'Gammel hytteplan', trashed: true, blocks: [{ text: 'hytta' }], t: T + 9000 },
    db: { title: 'Prosjekter', blocks: [], t: T },
    r1: { title: 'Male hytta', rowOf: 'db', blocks: [], t: T - 9000 },
    pE: { title: 'Lenker', blocks: [{ type: 'ul', items: [{ text: 'Se [[pA|lista]] for hytta' }] }], t: T - 20000 }
  } },
  2: { pages: { pX: { title: 'Hytta i fjellet (privat)', blocks: [{ text: 'Koden til hytta ligger her' }], t: T } } }
};
const workspace = async uid => områder[uid] || { pages: {} };
async function kall(uid, spørring) {
  const svar = {};
  const send = (res, kode, data) => { svar.kode = kode; svar.data = data; };
  await createSok({ send, workspace }).routes['GET /api/skjold/search']({ url: '/api/skjold/search' + spørring }, {}, uid);
  return svar;
}

test('svarformatet: items med title, sub, why og url – og ikke noe annet', async () => {
  const { kode, data } = await kall(1, '?q=hytta');
  assert.equal(kode, 200);
  assert.deepEqual(Object.keys(data), ['items']);
  assert.ok(data.items.length >= 4);
  for (const t of data.items) {
    assert.deepEqual(Object.keys(t).sort(), ['sub', 'title', 'url', 'why']);
    assert.ok(['navn', 'tekst'].includes(t.why));
    assert.match(t.url, /^\/#page=[\w:-]+$/);
    assert.ok(typeof t.title === 'string' && t.title && typeof t.sub === 'string');
    assert.ok(!('at' in t), 'at utelates når det ikke gjelder');
  }
});

test('navn kommer før tekst, sub er mappe eller dato, og papirkurven er ikke med', async () => {
  const { data } = await kall(1, '?q=HYTTA&limit=20');
  const etter = n => data.items.find(t => t.title === n);
  assert.deepEqual(data.items.map(t => t.why), ['navn', 'navn', 'navn', 'tekst', 'tekst']);
  assert.deepEqual(etter('Handleliste til hytta'), { title: 'Handleliste til hytta', sub: '20.12.2026', why: 'navn', url: '/#page=pA' });
  assert.equal(etter('Hytta – vedlikehold').sub, 'Handleliste til hytta');   // siden over
  assert.equal(etter('Male hytta').sub, 'Prosjekter');                        // databasen raden ligger i
  assert.equal(etter('Møtenotater').why, 'tekst');                            // treff i lagret transkripsjon
  assert.equal(etter('Lenker').why, 'tekst');                                 // tekst i blokker inni blokker
  assert.equal(etter('Gammel hytteplan'), undefined);
  // Alle ordene må finnes.
  assert.deepEqual((await kall(1, '?q=budsjettet%20sommeren')).data.items.map(t => t.title), ['Møtenotater']);
  assert.deepEqual((await kall(1, '?q=hytta%20finnesikke')).data.items, []);
});

test('en annen brukers innhold kommer ikke med', async () => {
  const mine = (await kall(1, '?q=hytta&limit=20')).data.items;
  assert.ok(mine.every(t => !t.title.includes('privat') && t.url !== '/#page=pX'));
  assert.deepEqual((await kall(1, '?q=koden')).data.items, []);
  assert.deepEqual((await kall(2, '?q=hytta')).data.items.map(t => t.url), ['/#page=pX']);
  assert.deepEqual((await kall(2, '?q=handleliste')).data.items, []);
  assert.deepEqual((await kall(3, '?q=hytta')).data.items, []);   // bruker uten arbeidsområde
});

test('tom q gir tom liste', async () => {
  for (const s of ['', '?q=', '?q=%20%20', '?limit=5']) assert.deepEqual((await kall(1, s)).data, { items: [] });
});

test('limit: standard 6, høyst 20', async () => {
  assert.equal(STANDARD, 6); assert.equal(HØYST, 20);
  assert.equal(grense(null), 6); assert.equal(grense('3'), 3); assert.equal(grense('20'), 20); assert.equal(grense('500'), 20);
  for (const rar of ['0', '-4', 'abc', '2.5', '']) assert.equal(grense(rar), 6);
  const sider = Object.fromEntries(Array.from({ length: 40 }, (_, i) => ['p' + i, { title: 'Notat ' + i, blocks: [], t: i }]));
  assert.equal(søk(sider, 'notat').length, 6);
  assert.equal(søk(sider, 'notat', '2').length, 2);
  assert.equal(søk(sider, 'notat', '999').length, 20);
  assert.equal(søk(sider, 'notat')[0].title, 'Notat 39');   // nyeste først
  assert.equal((await kall(1, '?q=hytta&limit=2')).data.items.length, 2);
});

test('uten gyldig nøkkel avvises forespørselen, og søket logger ingenting', () => {
  const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
  // Ruten er ikke offentlig: den går gjennom samme auth som /api/workspace, og uten bruker svarer serveren 401.
  assert.match(index, /Object\.assign\(routes, createSok\(\{ send, workspace: uid => features\.workspace\(uid\) \}\)\.routes\);/);
  assert.ok(!/PUBLIC\.add\([^)]*skjold\/search|PUBLIC = new Set\(\[[^\]]*skjold\/search/.test(index));
  assert.match(index, /if \(!isPublic\) \{ uid = await auth\(req\); if \(!uid\) return send\(res, 401, \{ error: 'Ikke innlogget' \}\); \}/);
  // Porten fra Skjold OS kobler seg på akkurat denne linjen. Den må stå én gang.
  assert.equal(index.split('async function auth(req) {').length, 2);
  const kilde = readFileSync(new URL('../sok.js', import.meta.url), 'utf8');
  assert.ok(!/console\.|audit\(/.test(kilde));
});
