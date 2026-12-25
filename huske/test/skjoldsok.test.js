// Søkeadressen til Skjold OS (src/skjoldsok.js, docs/KONTRAKT.md) over HTTP, med økt og med app-token.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';

process.env.HUSKE_DB = ':memory:';
process.env.NODE_ENV = 'test';
delete process.env.MOCK_DATA;
const { lagApp } = await import('../src/app.js');
const { today, addDays } = await import('../src/lab/dates/oslo.js');

const logg = [];
const hApp = lagApp({ log: (m) => logg.push(m) });
const server = hApp.server();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => { server.close(); hApp.stopp(); });
const BASE = `http://127.0.0.1:${server.address().port}`;
const kall = async (hoder, sti, metode = 'GET', kropp) => {
  const r = await fetch(BASE + sti, { method: metode, headers: { ...hoder, ...(kropp ? { 'content-type': 'application/json' } : {}) }, body: kropp ? JSON.stringify(kropp) : undefined });
  return { status: r.status, body: await r.json().catch(() => null), hoder: r.headers };
};
const token = async (username, password) => ({ authorization: 'Bearer ' + (await kall({}, '/finans/api/login', 'POST', { username, password })).body.token });

const oppsett = await kall({}, '/api/oppsett', 'POST', { brukernavn: 'kari', passord: 'testpassord1', navn: 'Kari' });
const okt = { cookie: oppsett.hoder.get('set-cookie').split(';')[0] };
assert.equal((await kall(okt, '/api/admin/brukere', 'POST', { brukernavn: 'ola', passord: 'testpassord2', rolle: 'bruker', navn: 'Ola' })).status, 201);
const kari = await token('kari', 'testpassord1'), ola = await token('ola', 'testpassord2');
const nyListe = async (hvem, name) => (await kall(hvem, '/api/tasks/lists', 'POST', { name })).body.list;
const ny = async (hvem, felt) => { const r = await kall(hvem, '/api/tasks', 'POST', felt); assert.ok(r.status < 300); return r.body.item; };
const sok = async (hvem, q, limit) => (await kall(hvem, `/api/skjold/search?q=${encodeURIComponent(q)}${limit === undefined ? '' : '&limit=' + limit}`)).body.items;

test('Svarformatet: tittel, undertekst, grunn og adresse, uten at', async () => {
  const liste = await nyListe(kari, 'Butikken');
  const t = await ny(kari, { title: 'Kjøp ØKOLOGISK melk', list: liste.id, due: addDays(today(), 1), time: '16:30' });
  const r = await kall(kari, '/api/skjold/search?q=' + encodeURIComponent('økologisk'));
  assert.equal(r.status, 200);
  assert.match(r.hoder.get('content-type'), /application\/json/);
  assert.equal(r.hoder.get('cache-control'), 'no-store');
  assert.deepEqual(r.body, { items: [{ title: 'Kjøp ØKOLOGISK melk', sub: 'i morgen kl. 16:30 · Butikken', why: 'navn', url: `/huske/#/oppgave/${t.id}` }] });
  assert.deepEqual(await sok(okt, 'økologisk'), r.body.items, 'økten i nettleseren gir samme svar');
});

test('Notatet gir «tekst», alle ordene må finnes, og ferdige kommer sist', async () => {
  await ny(kari, { title: 'Ring verkstedet', note: 'Spør om vinterdekk\nog pris' });
  assert.deepEqual((await sok(kari, 'VINTERDEKK')).map((x) => [x.title, x.why]), [['Ring verkstedet', 'tekst']]);
  assert.deepEqual((await sok(kari, 'pris ring')).map((x) => x.why), ['tekst']);
  assert.deepEqual(await sok(kari, 'vinterdekk sommer'), []);
  assert.deepEqual(await sok(kari, '100% _'), [], 'tegn fra SQL har ingen særbetydning');
  const ferdig = await ny(kari, { title: 'Vinterdekk bestilt' });
  await kall(kari, '/api/tasks/' + ferdig.id, 'PATCH', { done: true });
  const r = await sok(kari, 'vinterdekk');
  assert.deepEqual(r.map((x) => x.title), ['Ring verkstedet', 'Vinterdekk bestilt']);
  assert.match(r[1].sub, /^Ferdig/);
});

test('En annen brukers oppgaver kommer ikke med, men delte lister gjør det', async () => {
  const privat = await nyListe(kari, 'Privat');
  await ny(kari, { title: 'Hemmelig gave', note: 'gjemt i boden', list: privat.id });
  await ny(kari, { title: 'Hemmelig uten liste', list: '' });
  assert.equal((await sok(kari, 'hemmelig')).length, 2);
  assert.deepEqual(await sok(ola, 'hemmelig'), []);
  assert.deepEqual(await sok(ola, 'boden'), []);
  const olaId = (await kall(ola, '/api/meg')).body.bruker.id;
  assert.equal((await kall(kari, '/api/tasks/lists/' + privat.id, 'PATCH', { members: [olaId] })).status, 200);
  assert.deepEqual((await sok(ola, 'hemmelig')).map((x) => x.title), ['Hemmelig gave']);
});

test('Tom q gir tom liste', async () => {
  for (const q of ['', '?q=', '?q=%20%20', '?limit=5']) assert.deepEqual((await kall(kari, '/api/skjold/search' + q)).body, { items: [] });
});

test('limit: 6 som standard, høyst 20, og ugyldige verdier gir standarden', async () => {
  for (let i = 1; i <= 25; i++) await ny(kari, { title: 'Serie ' + i });
  assert.equal((await sok(kari, 'serie')).length, 6);
  assert.equal((await sok(kari, 'serie', 3)).length, 3);
  assert.equal((await sok(kari, 'serie', 20)).length, 20);
  assert.equal((await sok(kari, 'serie', 500)).length, 20);
  for (const l of ['0', '-1', 'abc', '2.5', '']) assert.equal((await sok(kari, 'serie', l)).length, 6, 'limit=' + l);
});

test('Uten gyldig nøkkel avvises søket, også med tom q, som GET /api/tasks', async () => {
  for (const h of [{}, { authorization: 'Bearer feil' }, { authorization: 'Bearer skm_' + 'a'.repeat(64) }, { cookie: 'huske_okt=feil' }]) {
    for (const sti of ['/api/tasks', '/api/skjold/search?q=melk', '/api/skjold/search?q=']) {
      const r = await kall(h, sti);
      assert.equal(r.status, 401, sti);
      assert.ok(!r.body.items);
    }
  }
});

test('Søkeord og innhold logges ikke', () => {
  assert.doesNotMatch(logg.join('\n'), /økologisk|vinterdekk|hemmelig|serie|melk/i);
});
