// Familieplanen: uka satt sammen (middager, aktiviteter, henting og bringing, gjøremål, farge per person, «Hvem tar det?»),
// varslene kvelden før og morgenen samme dag, gjentakende maler som blir hendelser i familiekalenderen, og API-et.
import './lib/day-clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-familieplan-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-famplan';
process.env.USER_NAME = 'Kari';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.OLLAMA_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const U = await import('../server/familie/familieplan-uke.js');
const FP = await import('../server/familie/familieplan.js');
const { osloAt } = await import('../server/media/helpers.js');
const { osloDate } = await import('../server/dates/oslo.js');
const { q, kv } = await import('../server/db.js');

const login = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'kari', password: 'testpassord1' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
async function call(method, path, body) {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* tekst */ }
  return { status: r.status, body: json, text };
}

/* ---------------- Uka (ren logikk) ---------------- */

const KARI = { userId: 'u1', name: 'Kari Nordmann', color: '#2f5d8a', initials: 'KN', self: true };
const OLA = { userId: 'u2', name: 'Ola', color: '#b23a2a', initials: 'O', self: false };
const NINA = { userId: 'u3', name: 'Nina', color: '#2f7a4f', initials: 'N', self: false };
const iso = (d, hm) => new Date(osloAt(d, hm)).toISOString();
const UKE = {
  start: '2027-01-04', idag: '2027-01-05', personer: [KARI, OLA, NINA],
  middager: [{ date: '2027-01-04', name: 'Taco', cook: 'Kari' }, { date: '2027-01-05', name: 'Fiskesuppe', cook: 'Per' }, { date: '2027-01-06', name: null, cook: null }],
  hendelser: [
    { id: 10, title: 'Fotball (Ola)', date: '2027-01-05', allDay: false, time: '17:00–18:00', place: { name: 'Banen' }, color: '#7a3b6b', tasks: [
      { id: 100, kind: 'bringing', kindLabel: 'Bringing', at: iso('2027-01-05', '17:00'), time: '17:00', for: OLA, assignee: null, status: 'open' },
      { id: 101, kind: 'henting', kindLabel: 'Henting', at: iso('2027-01-05', '18:00'), time: '18:00', for: OLA, assignee: KARI, status: 'assigned' },
    ] },
    { id: 11, title: 'Skitur', date: '2027-01-04', end: '2027-01-06', allDay: true, time: null, place: null, color: '#7a3b6b', tasks: [
      { id: 102, kind: 'bringing', kindLabel: 'Bringing', at: iso('2027-01-04', '08:00'), time: '08:00', for: NINA, assignee: null, status: 'open' },
    ] },
  ],
  malPerson: { 10: 'u2' }, malId: { 10: 7 },
  gjoremal: [
    { id: 200, title: 'Kjøp melk', due: '2027-01-05', time: null, assignee: null, done: false, listName: 'Handel', shared: true },
    { id: 201, title: 'Ring tannlegen', due: '2027-01-05', time: '09:00', assignee: null, done: false, listName: 'Mine', shared: false },
    { id: 202, title: 'Tøm oppvaskmaskinen', due: '2027-01-07', time: null, assignee: 'u3', done: false, listName: 'Hjem', shared: true },
    { id: 203, title: 'Utenfor uka', due: '2027-01-12', time: null, assignee: null, done: false, listName: 'Hjem', shared: true },
  ],
};

test('uka: sju dager med middag, aktiviteter, kjøring og gjøremål, med farge og person', () => {
  const w = U.byggUke(UKE);
  assert.equal(w.dager.length, 7);
  assert.deepEqual([w.start, w.slutt, w.uke], ['2027-01-04', '2027-01-10', 1]);
  assert.deepEqual(w.dager.map((d) => d.ukedag), ['Mandag', 'Tirsdag', 'Onsdag', 'Torsdag', 'Fredag', 'Lørdag', 'Søndag']);
  assert.equal(w.dager[1].idag, true);
  const man = w.dager[0], tir = w.dager[1];
  assert.deepEqual(man.middag, { navn: 'Taco', kokk: 'Kari', person: { userId: 'u1', name: 'Kari Nordmann', color: '#2f5d8a', initials: 'KN', self: true }, fast: false }, 'kokken kobles på fornavn');
  assert.equal(tir.middag.person, null, 'Per er ikke i familien');
  assert.equal(w.dager[2].middag, null);
  // Aktiviteten fra malen har personen og fargen hans
  const fotball = tir.aktiviteter.find((a) => a.id === 10);
  assert.deepEqual([fotball.tittel, fotball.person.name, fotball.farge, fotball.malId, fotball.trengerSjafor], ['Fotball (Ola)', 'Ola', '#b23a2a', 7, 1]);
  // Skituren varer mandag og tirsdag (sluttdatoen er eksklusiv)
  assert.ok(man.aktiviteter.some((a) => a.tittel === 'Skitur'));
  assert.ok(tir.aktiviteter.some((a) => a.tittel === 'Skitur'));
  assert.ok(!w.dager[2].aktiviteter.some((a) => a.tittel === 'Skitur'));
  assert.equal(tir.aktiviteter[0].tittel, 'Skitur', 'heldag først');
  // Kjøring: hvem henter/bringer hvem, og hvem som har tatt den
  assert.deepEqual(tir.kjoring.map((k) => [k.tittel, k.tid, k.hvem?.name ?? null, k.ledig, k.farge]), [
    ['Bringing av Ola', '17:00', null, true, '#b23a2a'], ['Henting av Ola', '18:00', 'Kari Nordmann', false, '#b23a2a'],
  ]);
  // Gjøremål: bare delte lister uten ansvarlig er ledige; utenfor uka er ikke med
  assert.deepEqual(tir.gjoremal.map((g) => [g.tittel, g.ledig]), [['Ring tannlegen', false], ['Kjøp melk', true]]);
  assert.equal(w.dager[3].gjoremal[0].hvem.name, 'Nina');
  assert.ok(!w.dager.some((d) => d.gjoremal.some((g) => g.id === 203)));
  assert.equal(w.dager[6].tomt, true);
});

test('uka: «Hvem tar det?» samler det ingen har tatt fra i dag, og teller per person', () => {
  const w = U.byggUke(UKE);
  assert.deepEqual(w.ledige.map((x) => [x.type, x.id, x.dato]), [['kjoring', 100, '2027-01-05'], ['gjoremal', 200, '2027-01-05']], 'mandagens bringing har vært');
  assert.equal(w.ledigeTekst, '2 ting mangler noen som tar det');
  const per = Object.fromEntries(w.personer.map((p) => [p.name, p.antall]));
  assert.deepEqual(per, { 'Kari Nordmann': 2, Ola: 1, Nina: 1 }, 'Kari: henting + middag · Ola: fotball · Nina: oppvask');
  assert.equal(U.byggUke({ ...UKE, hendelser: [], gjoremal: [] }).ledigeTekst, 'Alt har noen som tar det');
});

test('hjelpere: mandag, ukenummer og datoer over månedsskifte', () => {
  assert.equal(U.mandag('2027-01-10'), '2027-01-04');
  assert.equal(U.mandag('2027-01-04'), '2027-01-04');
  assert.equal(U.mandag('2026-12-31'), '2026-12-28');
  assert.equal(U.ukenummer('2026-12-28'), 53);
  assert.equal(U.ukenummer('2027-01-04'), 1);
  assert.equal(U.leggTil('2027-01-30', 3), '2027-02-02');
});

/* ---------------- Varsler (ren logikk) ---------------- */

test('varsler: innstillinger kontrolleres, standard er av', () => {
  assert.deepEqual(U.VARSEL_STANDARD, { kveld: null, morgen: null, push: true, epost: false });
  assert.deepEqual(U.normaliserVarsel({ kveld: '20:00', epost: true }).varsel, { kveld: '20:00', morgen: null, push: true, epost: true });
  assert.match(U.normaliserVarsel({ kveld: '8' }).error, /klokkeslett/);
  assert.match(U.normaliserVarsel({ kveld: '10:00' }).error, /15\.00/);
  assert.match(U.normaliserVarsel({ morgen: '13:00' }).error, /12\.00/);
  assert.equal(U.normaliserVarsel({ morgen: null }, { kveld: '21:00', morgen: '07:00', push: true, epost: false }).varsel.kveld, '21:00');
});

test('varsler: kvelden før gjelder i morgen, morgenen gjelder i dag, én gang, innen 90 minutter', () => {
  const innst = { kveld: '20:00', morgen: '07:00', push: true, epost: false };
  assert.deepEqual(U.forfalteVarsler(innst, osloAt('2027-01-04', '20:10')), [{ slot: 'kveld', dato: '2027-01-05', nokkel: 'kveld:2027-01-05' }]);
  assert.deepEqual(U.forfalteVarsler(innst, osloAt('2027-01-04', '19:59')), []);
  assert.deepEqual(U.forfalteVarsler(innst, osloAt('2027-01-04', '21:30')), [], 'for sent');
  assert.deepEqual(U.forfalteVarsler(innst, osloAt('2027-01-04', '20:10'), { 'kveld:2027-01-05': 1 }), [], 'sendt fra før');
  assert.deepEqual(U.forfalteVarsler(innst, osloAt('2027-01-05', '07:05')), [{ slot: 'morgen', dato: '2027-01-05', nokkel: 'morgen:2027-01-05' }]);
  assert.deepEqual(U.forfalteVarsler({ ...innst, push: false }, osloAt('2027-01-05', '07:05')), [], 'ingen kanal');
  // Sommertid: 20.00 i Oslo er 18.00 UTC
  assert.equal(U.forfalteVarsler(innst, Date.parse('2027-07-01T18:05:00Z'))[0]?.dato, '2027-07-02');
});

test('varsler: teksten har det som gjelder personen, middagen og det ingen har tatt', () => {
  const tir = U.byggUke(UKE).dager[1];
  const kari = U.varselFor(tir, 'u1', 'kveld');
  assert.equal(kari.tittel, 'I morgen: 1 ting på deg');
  assert.deepEqual(kari.linjer, ['kl. 18.00 Henting av Ola (Fotball (Ola))', 'Middag: Fiskesuppe (Per)', 'kl. 17.00 Bringing av Ola (Fotball (Ola)): ingen har tatt den', 'Kjøp melk: ingen har tatt den']);
  const ola = U.varselFor(tir, 'u2', 'morgen');
  assert.equal(ola.tittel, 'I dag: 1 ting på deg');
  assert.equal(ola.linjer[0], 'kl. 17.00–18.00 Fotball (Ola)');
  const tom = { ...tir, kjoring: [], gjoremal: [], aktiviteter: [] };
  assert.equal(U.varselFor(tom, 'u3'), null, 'bare middag som noen andre lager: ikke noe varsel');
  assert.equal(U.varselFor(null, 'u3'), null);
});

/* ---------------- Maler og API ---------------- */

const idag = osloDate();
const iMorgen = U.leggTil(idag, 1);
const ukedagIMorgen = ((new Date(`${iMorgen}T12:00:00Z`).getUTCDay() + 6) % 7) + 1;

test('mal: «Ola har fotball 17–18, noen må kjøre» blir hendelse med bringing og henting i familiekalenderen', async () => {
  const me = (await call('GET', '/api/familieplan/maler')).body.personer.find((p) => p.self);
  assert.ok(me);
  assert.match((await call('POST', '/api/familieplan/maler', { tittel: 'Fotball', ukedag: 8, start: '17:00', slutt: '18:00' })).body.error, /ukedag/);
  assert.match((await call('POST', '/api/familieplan/maler', { tittel: 'Fotball', ukedag: 2, start: '18:00', slutt: '17:00' })).body.error, /etter start/);
  assert.match((await call('POST', '/api/familieplan/maler', { tittel: 'Fotball', ukedag: 2, start: '17:00', slutt: '18:00', person: 'ukjent' })).body.error, /Ukjent/);
  const r = await call('POST', '/api/familieplan/maler', { tittel: 'Fotball', ukedag: ukedagIMorgen, start: '17:00', slutt: '18:00', person: me.userId, kjoring: 'begge', sted: 'Banen' });
  assert.equal(r.status, 201);
  assert.match(r.body.mal.tekst, /har Fotball 17\.00–18\.00, noen må kjøre$/);
  const w = await call('GET', `/api/familieplan/uke?start=${iMorgen}`);
  assert.equal(w.status, 200);
  const dag = w.body.dager.find((d) => d.dato === iMorgen);
  const akt = dag.aktiviteter.find((a) => a.malId === r.body.mal.id);
  assert.ok(akt, 'aktiviteten er i uka');
  assert.equal(akt.person.userId, me.userId);
  assert.deepEqual(dag.kjoring.map((k) => [k.type, k.tid, k.ledig]), [['bringing', '17:00', true], ['henting', '18:00', true]]);
  assert.ok(w.body.ledige.filter((x) => x.type === 'kjoring').length >= 2);
  assert.ok(Array.isArray(w.body.maler) && w.body.varsler);
  // Samme uke på nytt lager ikke dobbelt
  await call('GET', `/api/familieplan/uke?start=${iMorgen}`);
  assert.equal(q('SELECT count(*) FROM familieplan_forekomst WHERE mal_id=?').pluck().get(r.body.mal.id), q('SELECT count(DISTINCT dato) FROM familieplan_forekomst WHERE mal_id=?').pluck().get(r.body.mal.id));

  // «Hvem tar det?»: jeg tar bringingen
  const bring = dag.kjoring.find((k) => k.type === 'bringing');
  assert.deepEqual((await call('POST', '/api/familieplan/ta', { type: 'kjoring', id: bring.id })).body, { ok: true });
  const w2 = (await call('GET', `/api/familieplan/uke?start=${iMorgen}`)).body.dager.find((d) => d.dato === iMorgen);
  assert.equal(w2.kjoring.find((k) => k.id === bring.id).hvem.userId, me.userId);
  assert.equal((await call('POST', '/api/familieplan/gi-fra', { type: 'kjoring', id: bring.id })).status, 200);
  assert.equal((await call('POST', '/api/familieplan/ta', { type: 'noe', id: 1 })).status, 400);

  // Endre malen: tiden flyttes også i kommende forekomster
  const e = await call('PATCH', `/api/familieplan/maler/${r.body.mal.id}`, { start: '16:30', kjoring: 'henting' });
  assert.equal(e.status, 200);
  const w3 = (await call('GET', `/api/familieplan/uke?start=${iMorgen}`)).body.dager.find((d) => d.dato === iMorgen);
  assert.deepEqual(w3.kjoring.filter((k) => k.hendelseId === akt.id).map((k) => [k.type, k.tid]), [['henting', '18:00']], 'bringing uten sjåfør er borte');
  assert.match(w3.aktiviteter.find((a) => a.id === akt.id).tid, /^16:30/);

  // Slette malen: kommende hendelser forsvinner
  assert.equal((await call('DELETE', `/api/familieplan/maler/${r.body.mal.id}`)).status, 200);
  const w4 = (await call('GET', `/api/familieplan/uke?start=${iMorgen}`)).body.dager.find((d) => d.dato === iMorgen);
  assert.ok(!w4.aktiviteter.some((a) => a.id === akt.id));
});

test('gjøremål: oppgave i en delt liste uten ansvarlig kan tas fra Familieplanen', async () => {
  const l = await call('POST', '/api/tasks/lists', { name: 'Familieplan-test', color: '#2b5d8a' });
  assert.equal(l.status, 201, l.text);
  const listId = l.body.list?.id ?? l.body.id;
  q('UPDATE hl_task_lists SET household=1 WHERE id=?').run(listId);
  const t = await call('POST', '/api/tasks', { title: 'Støvsuge stua', list: listId, due: iMorgen });
  const id = t.body.item?.id ?? t.body.id;
  const dag = (await call('GET', `/api/familieplan/uke?start=${iMorgen}`)).body.dager.find((d) => d.dato === iMorgen);
  const g = dag.gjoremal.find((x) => x.id === id);
  assert.deepEqual([g.tittel, g.ledig, g.liste], ['Støvsuge stua', true, 'Familieplan-test']);
  assert.deepEqual((await call('POST', '/api/familieplan/ta', { type: 'gjoremal', id })).body, { ok: true });
  assert.equal(q('SELECT assignee FROM hl_tasks WHERE id=?').pluck().get(id) != null, true);
  const dag2 = (await call('GET', `/api/familieplan/uke?start=${iMorgen}`)).body.dager.find((d) => d.dato === iMorgen);
  assert.equal(dag2.gjoremal.find((x) => x.id === id).ledig, false);
});

test('varsler: API-et lagrer innstillingene, og jobben sender én gang per dato', async () => {
  const r = await call('PUT', '/api/familieplan/varsler', { kveld: '20:00', epost: true });
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.kveld, r.body.morgen, r.body.push, r.body.epost], ['20:00', null, true, true]);
  assert.equal((await call('PUT', '/api/familieplan/varsler', { kveld: 'snart' })).status, 400);
  const me = (await call('GET', '/api/familieplan/maler')).body.personer.find((p) => p.self);
  const m = await FP.lagMal(me.userId, { tittel: 'Svømming', ukedag: ukedagIMorgen, start: '18:00', slutt: '19:00', person: me.userId, kjoring: 'bringing' });
  assert.ok(m.mal);
  const kl20 = osloAt(idag, '20:15');
  kv.set(me.userId, 'familieplan_sendt', {});
  const n = await FP.sendFamilieplanVarsler(kl20);
  assert.ok(n >= 1, 'push (og e-post i demodata) ble sendt');
  assert.ok(kv.get(me.userId, 'familieplan_sendt', {})[`kveld:${iMorgen}`]);
  assert.equal(await FP.sendFamilieplanVarsler(kl20 + 60_000), 0, 'ikke to ganger');
  FP.slettMal(me.userId, m.mal.id);
  await call('PUT', '/api/familieplan/varsler', { kveld: null, epost: false });
});

test('uka uten innlogging gir 401, og ugyldig start gir denne uka', async () => {
  assert.equal((await app.request('/api/familieplan/uke')).status, 401);
  const w = await call('GET', '/api/familieplan/uke?start=tull');
  assert.equal(w.body.start, U.mandag(idag));
  assert.equal(w.body.dager.length, 7);
  for (const d of w.body.dager) assert.ok(d.middag === null || typeof d.middag.navn === 'string');
});
