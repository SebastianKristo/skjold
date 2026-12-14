// Flytting: «Hent fra Skjoldlab» (mot en liten falsk Skjoldlab), eksport til fil og import fra fil.
// Lister med samme navn slås sammen, en ny import lager ikke dubletter, og Skjoldlab får tokenet sitt trukket tilbake.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

process.env.HUSKE_DB = ':memory:';
process.env.NODE_ENV = 'test';
delete process.env.MOCK_DATA;
const { lagApp } = await import('../src/app.js');

// Den falske Skjoldlab: samme svar som /api/huske, /api/tasks, … gir der (lab/docs/huske-kontrakt.md).
const LAB = {
  me: { id: 'lab-seb', name: 'Sebastian' },
  lists: [{ id: 'hjem', name: 'Hjem', color: '#2f7a4f' }, { id: 'middag', name: 'Middag', color: '#b23a2a' }],
  items: [
    { id: 11, title: 'Kjøp taco', list: 'middag', due: '2026-12-18', time: '17:00', early: '1h', rep: 'none', flag: true, pos: 2, assignee: 'lab-seb', subs: [{ id: 's1', n: 'Lefser', done: false }], note: 'Mild salsa', done: false },
    { id: 12, title: 'Kjøp rømme', list: 'middag', pos: 1, done: false },
    { id: 13, title: 'Bytt lyspære', list: 'hjem', done: true },
    { id: 14, title: 'Gammel', list: 'hjem', archived: true, done: true },
    { id: 15, title: 'Når jeg kommer hjem: vann blomstene', list: 'hjem', place: 'home', geo: { lat: 59.91, lon: 10.75, radius: 200, on: 'arrive' }, done: false },
  ],
  layout: { groups: [{ id: 'g1', name: 'Familien', lists: ['middag'] }], ungrouped: ['hjem'] },
  places: [{ id: 'p1', name: 'Hjemme', lat: 59.91, lon: 10.75, radius: 150, place: 'home' }],
  settings: { channels: { web: false, app: true, ha: true }, allDayTime: '07:30', eveningTime: '19:00', morningTime: '07:00', defaultEarly: '15m', snoozeDefault: '30m', defaultList: 'middag' },
};
const labKall = [];
const lab = createServer(async (req, res) => {
  let raw = ''; for await (const ch of req) raw += ch;
  labKall.push({ metode: req.method, sti: req.url, auth: req.headers.authorization ?? null });
  const svar = (status, data) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(data)); };
  if (req.url === '/finans/api/login') { const b = JSON.parse(raw); return b.password === 'labpassord1' ? svar(200, { token: 'fh_midlertidig', user: { id: 'lab-seb', username: 'sebastian' } }) : svar(401, { error: 'Feil' }); }
  if (req.url === '/finans/api/auth/logout') return svar(200, { ok: true });
  if (!['Bearer fh_midlertidig', 'Bearer fh_apptoken'].includes(req.headers.authorization)) return svar(401, { error: 'Ikke innlogget' });
  if (req.url === '/api/huske') return svar(200, { me: LAB.me, lists: LAB.lists, items: LAB.items });
  if (req.url === '/api/tasks/lists') return svar(200, { lists: LAB.lists });
  if (req.url === '/api/tasks') return svar(200, { items: LAB.items.filter((x) => !x.archived) });
  if (req.url === '/api/huske/layout') return svar(200, LAB.layout);
  if (req.url === '/api/huske/places') return svar(200, { places: LAB.places });
  if (req.url === '/api/huske/settings') return svar(200, LAB.settings);
  return svar(404, { error: 'Fant ikke' });
});
await new Promise((r) => lab.listen(0, '127.0.0.1', r));
const LAB_URL = `http://127.0.0.1:${lab.address().port}`;

const app = lagApp({ log: () => {} });
const server = app.server();
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => { lab.close(); server.close(); app.stopp(); });
const base = `http://127.0.0.1:${server.address().port}`;
const k = async (metode, sti, kropp, hoder = {}) => {
  const r = await fetch(base + sti, { method: metode, redirect: 'manual', headers: { 'content-type': 'application/json', ...hoder }, body: kropp === undefined ? undefined : JSON.stringify(kropp) });
  const tekst = await r.text();
  let data; try { data = JSON.parse(tekst); } catch { data = tekst; }
  return { status: r.status, data, tekst, hoder: r.headers };
};
const oppsett = await k('POST', '/api/oppsett', { brukernavn: 'sebastian', passord: 'huskepassord1', navn: 'Sebastian' });
const S = { cookie: oppsett.hoder.get('set-cookie').split(';')[0] };

test('«Hent fra Skjoldlab» med brukernavn og passord: lister, oppgaver, rekkefølge, grupper, steder og valg', async () => {
  assert.equal((await k('POST', '/api/huske/hent-fra-lab', { adresse: LAB_URL, brukernavn: 'sebastian', passord: 'feil' }, S)).status, 401);
  assert.equal((await k('POST', '/api/huske/hent-fra-lab', { adresse: 'ftp://x' }, S)).status, 400);
  const r = await k('POST', '/api/huske/hent-fra-lab', { adresse: LAB_URL, brukernavn: 'sebastian', passord: 'labpassord1' }, S);
  assert.equal(r.status, 200, r.tekst);
  assert.deepEqual(r.data.lister, { nye: 1, slattSammen: 1 });
  assert.equal(r.data.oppgaver.nye, 4, JSON.stringify(r.data));
  assert.equal(r.data.steder, 1);
  assert.equal(r.data.innstillinger, true);
  // Det midlertidige tokenet er trukket tilbake i Skjoldlab.
  assert.ok(labKall.some((x) => x.sti === '/finans/api/auth/logout' && x.auth === 'Bearer fh_midlertidig'));

  const h = (await k('GET', '/api/huske', undefined, S)).data;
  const middag = h.lists.find((l) => l.name === 'Middag');
  assert.ok(middag);
  const taco = h.items.find((x) => x.title === 'Kjøp taco');
  assert.equal(taco.list, middag.id);
  assert.equal(taco.due, '2026-12-18');
  assert.equal(taco.time, '17:00');
  assert.equal(taco.flag, true);
  assert.equal(taco.assignee, 'owner', 'tildelt meg i Skjoldlab blir tildelt meg her');
  assert.deepEqual(taco.subs.map((s) => s.n), ['Lefser']);
  assert.equal(taco.note, 'Mild salsa');
  const romme = h.items.find((x) => x.title === 'Kjøp rømme');
  assert.deepEqual(middag.order, [romme.id, taco.id], 'egen rekkefølge fra Skjoldlab');
  assert.equal(h.items.find((x) => x.title === 'Bytt lyspære').done, true);
  assert.ok(!h.items.some((x) => x.title === 'Gammel'), 'arkiverte tas ikke med');
  assert.equal(h.items.find((x) => /blomstene/.test(x.title)).geoRadius, 200);
  assert.ok(h.groups.find((g) => g.name === 'Familien').lists.includes(middag.id));
  const s = (await k('GET', '/api/huske/settings', undefined, S)).data;
  assert.equal(s.defaultEarly, '15m');
  assert.equal(s.snoozeDefault, '30m');
  assert.equal(s.allDayTime, '07:30');
  assert.equal(s.defaultList, middag.id);
  assert.equal(s.channels.app, true);
  assert.equal(s.channels.web, false);
});

test('En ny henting (med app-token) lager ikke dubletter', async () => {
  const før = (await k('GET', '/api/tasks', undefined, S)).data.items.length;
  const r = await k('POST', '/api/huske/hent-fra-lab', { adresse: LAB_URL, token: 'fh_apptoken' }, S);
  assert.equal(r.status, 200, r.tekst);
  assert.equal(r.data.oppgaver.nye, 0);
  assert.equal(r.data.oppgaver.hoppetOver, 4);
  assert.equal(r.data.lister.nye, 0);
  assert.equal((await k('GET', '/api/tasks', undefined, S)).data.items.length, før);
});

test('Eksport og import av fil: en annen bruker får alt, og egen eksport tilbake gir ingen dubletter', async () => {
  const eks = await k('GET', '/api/huske/eksport', undefined, S);
  assert.equal(eks.status, 200);
  assert.match(eks.hoder.get('content-disposition'), /attachment; filename="skjold-huske-/);
  assert.equal(eks.data.format, 'skjold-huske');
  const selv = await k('POST', '/api/huske/import', eks.data, S);
  assert.equal(selv.data.oppgaver.nye, 0, JSON.stringify(selv.data));
  assert.equal((await k('POST', '/api/huske/import', { format: 'noe-annet' }, S)).status, 400);

  assert.equal((await k('POST', '/api/admin/brukere', { brukernavn: 'ingrid', passord: 'ingridpassord' }, S)).status, 201);
  const inn = await k('POST', '/api/logg-inn', { brukernavn: 'ingrid', passord: 'ingridpassord' });
  const I = { cookie: inn.hoder.get('set-cookie').split(';')[0] };
  const r = await k('POST', '/api/huske/import', eks.data, I);
  assert.equal(r.status, 200, r.tekst);
  assert.ok(r.data.oppgaver.nye >= 4);
  const h = (await k('GET', '/api/huske', undefined, I)).data;
  assert.ok(h.items.some((x) => x.title === 'Kjøp taco' && h.lists.find((l) => l.id === x.list)?.name === 'Middag'));
  assert.ok(!h.items.some((x) => x.assignee === 'owner'), 'tildelinger til andre følger ikke med');
});
