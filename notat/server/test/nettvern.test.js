// Tester for SSRF-vernet: kalenderabonnement (iCal), bilder fra Notion-importen og webhooks fra gjester.
// Bruker en lokal HTTP-server på 127.0.0.1 og falske DNS-oppslag. Kjør med: cd server && npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { lagTryggFetch, lesMaks } from '../trygg-tilkobling.js';
import { privateIp } from '../kalender.js';

const FILES = fs.mkdtempSync(path.join(os.tmpdir(), 'notat-nettvern-'));
process.env.FILES_DIR = FILES;
const { createFeatures } = await import('../features.js');
const { createCollab, bildeType } = await import('../collab.js');

const ICS = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nSUMMARY:Møte\r\nDTSTART:20261212T100000Z\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
let server, port, treff = [];
before(async () => {
  server = http.createServer((q, s) => {
    treff.push(q.url);
    if (q.url === '/hopp') { s.writeHead(302, { location: `http://localhost:${port}/hemmelig` }); return s.end(); }
    if (q.url === '/stor') { s.writeHead(200, { 'content-length': String(6 * 1024 * 1024) }); return s.end(); }
    s.writeHead(200, { 'content-type': 'text/calendar' }); s.end(ICS);
  });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  port = server.address().port;
});
after(() => server.close());

const lag = (settings = {}, { slåOpp = async () => ['127.0.0.1'], roller = {} } = {}) => createFeatures({
  db: { async query(sql, p) { if (/SELECT role FROM users/.test(sql)) return { rows: [{ role: roller[p[0]] || 'member' }] }; return { rows: [] }; } },
  send: () => {}, readJson: async () => ({}), audit: () => {}, isAdmin: async () => false, hash: x => x, verify: () => false,
  settings: { ical_urls: '', kalender_hosts: '', ...settings }, saveSetting: async (k, v) => { settings[k] = v }, cors: {},
  slåOpp, lookup: async h => (await slåOpp(h)).map(address => ({ address }))
});

test('IP-adresser skrevet rett inn sjekkes (Node slår dem ikke opp)', async () => {
  const f = lagTryggFetch({ forbudt: privateIp });
  await assert.rejects(f(`http://127.0.0.1:${port}/`), { code: 'EFORBUDT' });
  await assert.rejects(f('http://[::1]:9/'), { code: 'EFORBUDT' });
  await assert.rejects(f('http://2130706433:9/'), { code: 'EFORBUDT' });   // 127.0.0.1 skrevet som tall
});

test('iCal: et offentlig navn som peker til en privat adresse avvises', async () => {
  treff = [];
  const f = lag();
  await assert.rejects(f.hentIcal(`http://kal.eksempel.no:${port}/k.ics`), { code: 'EFORBUDT' });
  assert.deepEqual(treff, []);
});

test('iCal: lokal adresse valgt av administratoren virker, men omdirigering til en annen vert stoppes', async () => {
  const f = lag();
  assert.match(await f.hentIcal(`http://127.0.0.1:${port}/k.ics`), /SUMMARY:Møte/);
  treff = [];
  await assert.rejects(f.hentIcal(`http://127.0.0.1:${port}/hopp`), { code: 'EFORBUDT' });
  assert.deepEqual(treff, ['/hopp']);
});

test('iCal: godkjent vert (kalender_hosts) kan peke til lokalnettet', async () => {
  const f = lag({ kalender_hosts: 'nas.eksempel.no' });
  assert.match(await f.hentIcal(`http://nas.eksempel.no:${port}/k.ics`), /VEVENT/);
  await assert.rejects(lag().hentIcal(`http://nas.eksempel.no:${port}/k.ics`), { code: 'EFORBUDT' });
});

test('iCal: bare http og https, uten brukernavn, og høyst 5 MB', async () => {
  const f = lag();
  await assert.rejects(f.hentIcal('file:///etc/passwd'), { code: 'EFORBUDT' });
  await assert.rejects(f.hentIcal(`http://bruker:pass@127.0.0.1:${port}/`), { code: 'EFORBUDT' });
  await assert.rejects(f.hentIcal(`http://127.0.0.1:${port}/stor`), { code: 'ESTOR' });
});

test('iCal: administratoren lagrer en lokal adresse, og verten godkjennes', async () => {
  const s = { kalender_hosts: 'a.eksempel.no' };
  const f = lag(s, { slåOpp: async h => h === 'nas.eksempel.no' ? ['192.168.1.20'] : ['93.184.216.34'] });
  assert.deepEqual(await f.godkjennIcalVerter('webcal://nas.eksempel.no/k.ics https://kalender.eksempel.no/x.ics'), ['nas.eksempel.no']);
  assert.equal(s.kalender_hosts, 'a.eksempel.no nas.eksempel.no');
});

test('lesMaks stopper store svar', async () => {
  await assert.rejects(lesMaks(new Response('x'.repeat(100)), 10), { code: 'ESTOR' });
  assert.equal((await lesMaks(new Response('abc'), 10)).toString(), 'abc');
});

test('Notion-bilder: private adresser og http hentes ikke, adressen beholdes', async () => {
  treff = [];
  const c = createCollab({ db: { query: async () => ({ rows: [] }) }, send: () => {}, readJson: async () => ({}), audit: () => {}, isAdmin: async () => false,
    settings: {}, saveWs: async () => {}, workspace: async () => ({ pages: {} }), FILES, cors: {}, hash: x => x, skjold: {}, publicBase: () => '' });
  for (const u of [`https://127.0.0.1:${port}/b.png`, `http://127.0.0.1:${port}/b.png`, 'https://[::ffff:a9fe:a9fe]/latest/meta-data']) assert.equal(await c.storeRemote(u, 1), u);
  assert.deepEqual(treff, []);
});

test('bildeType kjenner igjen vanlige bilder', () => {
  assert.equal(bildeType(Buffer.from('89504e470d0a1a0a0000', 'hex')), 'image/png');
  assert.equal(bildeType(Buffer.from('ffd8ffe000', 'hex')), 'image/jpeg');
  assert.equal(bildeType(Buffer.from('<svg onload=alert(1)>')), null);
});

test('webhooks: gjester kan ikke sende til lokalnettet', async () => {
  let svar;
  const f = createFeatures({
    db: { async query(sql, p) { if (/SELECT role FROM users/.test(sql)) return { rows: [{ role: p[0] === 7 ? 'guest' : 'member' }] }; if (/INSERT INTO webhooks/.test(sql)) return { rows: [] }; return { rows: [] }; } },
    send: (res, code, b) => { svar = { code, b } }, readJson: async () => ({ url: `http://192.168.1.20/hook` }), audit: () => {}, isAdmin: async () => false,
    hash: x => x, verify: () => false, settings: {}, saveSetting: async () => {}, cors: {}, lookup: async () => [{ address: '192.168.1.20' }]
  });
  await f.routes['POST /api/webhooks']({}, {}, 7);
  assert.equal(svar.code, 400);
  await f.routes['POST /api/webhooks']({}, {}, 2);
  assert.equal(svar.code, 200);
});
