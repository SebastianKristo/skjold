// Tester for synken med Skjold Kalender (kalender.js), med falsk database og falsk Skjoldlab.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lagTryggFetch } from '../trygg-tilkobling.js';
import { createKalender, rowEvents, applyRowEdit, normalizeBase, isLocalHost, privateIp, scopeAllows, SCOPE } from '../kalender.js';

const TOKEN = 'fh_pat_' + 'a'.repeat(32);
const ws0 = () => ({ pages: {
  db1: { title: 'Oppgaver', schema: { props: [{ id: 'd', name: 'Frist', type: 'date' }, { id: 's', name: 'Status', type: 'select' }] } },
  db2: { title: 'Skjult', schema: { skjoldKalender: false, props: [{ id: 'd', name: 'Dato', type: 'date' }] } },
  r1: { rowOf: 'db1', title: 'Levere rapport', vals: { d: '2026-12-10', s: 'Pågår' }, t: 1 },
  r2: { rowOf: 'db1', title: 'Møte', vals: { d: '2026-12-11T09:30' }, t: 1 },
  r3: { rowOf: 'db1', title: 'Slettet', vals: { d: '2026-12-10' }, trashed: 5 },
  r4: { rowOf: 'db2', title: 'Privat', vals: { d: '2026-12-10' } },
  r5: { rowOf: 'db1', title: 'Uten dato', vals: {} },
  p1: { title: 'Vanlig side' }
} });

test('rowEvents: daterte rader, uten papirkurv og databaser som er slått av', () => {
  const ev = rowEvents(ws0());
  assert.deepEqual(ev.map(e => e.id), ['r1', 'r2']);
  assert.equal(ev[0].status, 'Pågår');
  assert.equal(ev[0].database, 'Oppgaver');
  assert.equal(ev[1].time, '09:30');
  assert.deepEqual(rowEvents(ws0(), { from: '2026-12-11', to: '2026-12-31' }).map(e => e.id), ['r2']);
});

test('applyRowEdit: tittel, dato og fjerning av dato', () => {
  const a = applyRowEdit(ws0(), { id: 'r1', title: ' Ny  tittel ', date: '2026-12-24' });
  assert.equal(a.pages.r1.title, 'Ny tittel');
  assert.equal(a.pages.r1.vals.d, '2026-12-24');
  assert.equal(a.pages.r1.vals.s, 'Pågår');
  assert.ok(a.pages.r1.t > 1);
  assert.equal(applyRowEdit(ws0(), { id: 'r1', remove: true }).pages.r1.vals.d, undefined);
  assert.equal(applyRowEdit(ws0(), { id: 'p1', title: 'x' }).status, 404);
  assert.equal(applyRowEdit(ws0(), { id: 'r1', date: '24.12.2026' }).status, 400);
  assert.equal(applyRowEdit(ws0(), { id: 'r1', title: '' }).status, 400);
  const locked = ws0(); locked.pages.db1.locked = true;
  assert.equal(applyRowEdit(locked, { id: 'r1', title: 'x' }).status, 403);
});

test('normalizeBase og lokale adresser', async () => {
  assert.equal(normalizeBase('lab.eksempel.no/'), 'https://lab.eksempel.no');
  assert.equal(normalizeBase('http://192.168.1.20:8080'), 'http://192.168.1.20:8080');
  assert.equal(normalizeBase('ftp://x'), null);
  assert.equal(normalizeBase('https://a:b@lab.eksempel.no'), null);
  assert.ok(privateIp('10.0.0.1') && privateIp('172.20.0.2') && privateIp('::1') && privateIp('fd00::1') && !privateIp('8.8.8.8'));
  const lookup = async h => [{ address: h === 'intern.eksempel.no' ? '192.168.1.20' : '93.184.216.34' }];
  assert.equal(await isLocalHost('homelab', lookup), true);
  assert.equal(await isLocalHost('nas.local', lookup), true);
  assert.equal(await isLocalHost('intern.eksempel.no', lookup), true);
  assert.equal(await isLocalHost('lab.eksempel.no', lookup), false);
});

test('scopeAllows: Kalender-nøkkelen gjelder bare /api/kalender/notat/*', () => {
  assert.equal(scopeAllows(null, '/api/workspace'), true);
  assert.equal(scopeAllows(SCOPE, '/api/kalender/notat/hendelser?from=2026-01-01'), true);
  assert.equal(scopeAllows(SCOPE, '/api/workspace'), false);
  assert.equal(scopeAllows(SCOPE, '/api/kalender/skjold'), false);
});

// Falsk database og Skjoldlab
function make({ admin = false, hosts = '', lookup = async h => [{ address: /^lab\./.test(h) ? '93.184.216.34' : '192.168.1.20' }], offentligFetchImpl } = {}) {
  const kob = new Map(), tokens = [], calls = [], settings = { kalender_hosts: hosts, workspace_name: 'Notat' };
  let ws = ws0();
  const db = { async query(sql, p = []) {
    sql = sql.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('SELECT url, token')) return { rows: kob.has(p[0]) ? [kob.get(p[0])] : [] };
    if (sql.startsWith('INSERT INTO kalender_kobling')) { kob.set(p[0], { url: p[1], token: p[2], error: null }); return { rows: [] }; }
    if (sql.startsWith('UPDATE kalender_kobling')) { if (kob.has(p[0])) kob.get(p[0]).error = p[1]; return { rows: [] }; }
    if (sql.startsWith('DELETE FROM kalender_kobling')) { kob.delete(p[0]); return { rows: [] }; }
    if (sql.startsWith('DELETE FROM api_tokens')) { for (let i = tokens.length - 1; i >= 0; i--) if (tokens[i].user === p[0] && tokens[i].scope === p[1]) tokens.splice(i, 1); return { rows: [] }; }
    if (sql.startsWith('INSERT INTO api_tokens')) { tokens.push({ hash: p[0], user: p[1], name: p[2], scope: p[3] }); return { rows: [] }; }
    throw new Error('Uventet SQL: ' + sql);
  } };
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const u = new URL(url);
    if (init.headers.Authorization !== `Bearer ${TOKEN}`) return new Response('{"error":"Ikke innlogget"}', { status: 401 });
    if (u.pathname === '/api/kalender/notat/hendelser' && (init.method || 'GET') === 'GET') return Response.json({ events: [{ id: 'loc-1~20261210', title: 'Tannlege', date: '2026-12-10', allDay: false, time: '10:00–11:00' }] });
    if (u.pathname === '/api/kalender/notat/hendelser' && init.method === 'POST') return Response.json({ ok: true, event: { id: 'loc-2', ...JSON.parse(init.body) } }, { status: 201 });
    if (u.pathname.startsWith('/api/kalender/notat/hendelser/') && init.method === 'DELETE') return Response.json({ ok: true });
    return new Response('{"error":"Ikke funnet"}', { status: 404 });
  };
  const k = createKalender({ db, send: (res, code, body) => { res.code = code; res.body = body; }, readJson: async req => req.body || {},
    isAdmin: async () => admin, workspace: async () => ws, saveWs: async (uid, f) => { ws = f(ws); },
    encrypt: s => 'enc:' + Buffer.from(s).toString('base64'), decrypt: s => Buffer.from(s.slice(4), 'base64').toString(),
    settings, saveSetting: async (key, v) => { settings[key] = v; }, fetchImpl, offentligFetchImpl, lookup });
  const call = async (key, { body, url = key.split(' ')[1], headers = {} } = {}) => { const res = {}; await k.routes[key]({ url, body, headers }, res, 7); return res; };
  return { call, kob, tokens, calls, settings, ws: () => ws };
}

test('kobling: nøkkelen sendes som Bearer, lagres kryptert og vises aldri', async () => {
  const t = make();
  const r = await t.call('POST /api/kalender/kobling', { body: { url: 'lab.eksempel.no', token: TOKEN } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(t.calls[0].init.redirect, 'manual');
  assert.ok(t.calls[0].url.startsWith('https://lab.eksempel.no/api/kalender/notat/hendelser'));
  assert.notEqual(t.kob.get(7).token, TOKEN);
  const s = await t.call('GET /api/kalender/kobling');
  assert.deepEqual(Object.keys(s.body).sort(), ['checkedAt', 'connected', 'error', 'url']);
  assert.ok(!JSON.stringify(s.body).includes(TOKEN));
  assert.equal((await t.call('POST /api/kalender/kobling', { body: { url: 'lab.eksempel.no', token: 'feil' } })).code, 400);
});

test('kobling: lokal adresse krever administrator, og administratoren godkjenner verten', async () => {
  const m = make();
  const r = await m.call('POST /api/kalender/kobling', { body: { url: 'http://192.168.1.20:8080', token: TOKEN } });
  assert.equal(r.code, 403);
  assert.equal(m.calls.length, 0);
  const a = make({ admin: true });
  assert.equal((await a.call('POST /api/kalender/kobling', { body: { url: 'http://192.168.1.20:8080', token: TOKEN } })).code, 200);
  assert.equal(a.settings.kalender_hosts, '192.168.1.20');
  const g = make({ hosts: '192.168.1.20' });
  assert.equal((await g.call('POST /api/kalender/kobling', { body: { url: 'http://192.168.1.20:8080', token: TOKEN } })).code, 200);
});

test('Skjold Kalender i Notat: lese, lage og slette', async () => {
  const t = make();
  assert.deepEqual((await t.call('GET /api/kalender/skjold')).body, { connected: false, events: [] });
  await t.call('POST /api/kalender/kobling', { body: { url: 'https://lab.eksempel.no', token: TOKEN } });
  const r = await t.call('GET /api/kalender/skjold', { url: '/api/kalender/skjold?from=2026-12-01&to=2026-12-31' });
  assert.equal(r.body.events[0].title, 'Tannlege');
  assert.equal(r.body.events[0].source, 'skjold');
  assert.ok(t.calls.at(-1).url.endsWith('from=2026-12-01&to=2026-12-31'));
  const c = await t.call('POST /api/kalender/skjold', { body: { action: 'create', title: 'Fra Notat', date: '2026-12-12', start: '12:00' } });
  assert.equal(c.code, 200);
  assert.equal(JSON.parse(t.calls.at(-1).init.body).title, 'Fra Notat');
  assert.equal((await t.call('POST /api/kalender/skjold', { body: { action: 'delete', id: 'loc-2' } })).code, 200);
  assert.equal(t.calls.at(-1).url, 'https://lab.eksempel.no/api/kalender/notat/hendelser/loc-2');
  assert.equal((await t.call('POST /api/kalender/skjold', { body: { action: 'create', title: 'x', date: 'i morgen' } })).code, 400);
});

test('avvist nøkkel gir en forklaring, ikke nøkkelen', async () => {
  const t = make();
  await t.call('POST /api/kalender/kobling', { body: { url: 'https://lab.eksempel.no', token: TOKEN } });
  t.kob.get(7).token = 'enc:' + Buffer.from('fh_pat_' + 'b'.repeat(32)).toString('base64');
  const r = await t.call('GET /api/kalender/skjold');
  assert.match(r.body.error, /avviste nøkkelen/);
  assert.ok(!JSON.stringify(r.body).includes('fh_pat_'));
});

test('Kalender leser og skriver tilbake til Notat', async () => {
  const t = make();
  const h = await t.call('GET /api/kalender/notat/hendelser', { url: '/api/kalender/notat/hendelser?from=2026-12-01&to=2026-12-31' });
  assert.deepEqual(h.body.events.map(e => e.id), ['r1', 'r2']);
  const w = await t.call('POST /api/kalender/notat/rad', { body: { id: 'r1', title: 'Rapport', date: '2026-12-15' } });
  assert.equal(w.code, 200);
  assert.equal(t.ws().pages.r1.title, 'Rapport');
  assert.equal(w.body.event.date, '2026-12-15');
  assert.equal((await t.call('POST /api/kalender/notat/rad', { body: { id: 'p1', title: 'x' } })).code, 404);
});

test('nøkkel for Kalender: scope kalender, én om gangen, ikke med en API-nøkkel', async () => {
  const t = make();
  const a = await t.call('POST /api/kalender/nokkel');
  assert.match(a.body.token, /^marg_/);
  await t.call('POST /api/kalender/nokkel');
  assert.equal(t.tokens.length, 1);
  assert.equal(t.tokens[0].scope, SCOPE);
  assert.equal((await t.call('POST /api/kalender/nokkel', { headers: { authorization: 'Bearer marg_x' } })).code, 403);
});

test('privateIp: IPv4 pakket i IPv6 på heksform er også privat', () => {
  for (const ip of ['::ffff:a9fe:a9fe', '::ffff:7f00:1', '::ffff:192.168.1.20', '169.254.169.254', '100.64.0.1', 'fe80::1', 'ff02::1', 'ikke-ip']) assert.equal(privateIp(ip), true, ip);
  for (const ip of ['93.184.216.34', '2606:4700:4700::1111']) assert.equal(privateIp(ip), false, ip);
});

test('DNS-rebinding: offentlig ved sjekken og 127.0.0.1 ved tilkoblingen avvises (nøkkelen sendes ikke)', async () => {
  let treff = 0;
  const srv = http.createServer((req, res) => { treff++; res.end('{}'); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    let kall = 0;
    // Første oppslag (isLocalHost) gir en offentlig adresse, det neste (tilkoblingen) 127.0.0.1.
    const vippe = async () => [{ address: kall++ === 0 ? '93.184.216.34' : '127.0.0.1' }];
    const t = make({ lookup: vippe, offentligFetchImpl: lagTryggFetch({ forbudt: privateIp, slåOpp: async h => (await vippe(h)).map(x => x.address) }) });
    const r = await t.call('POST /api/kalender/kobling', { body: { url: `http://lab.eksempel.no:${port}`, token: TOKEN } });
    assert.equal(r.code, 403, JSON.stringify(r.body));
    assert.equal(treff, 0);
    assert.equal(t.calls.length, 0);
    // Godkjente verter (administratoren) hentes som før, uten dette vernet.
    const g = make({ hosts: 'lab.eksempel.no', lookup: vippe, offentligFetchImpl: async () => { throw new Error('skal ikke brukes'); } });
    assert.equal((await g.call('POST /api/kalender/kobling', { body: { url: 'https://lab.eksempel.no', token: TOKEN } })).code, 200);
  } finally { srv.close(); }
});

test('tilkoblingen: offentlige adresser gis videre, IPv4 i IPv6 avvises', async () => {
  const f = lagTryggFetch({ forbudt: privateIp, slåOpp: async () => ['::ffff:a9fe:a9fe'] });
  await assert.rejects(f('http://meta.eksempel.no/'), e => e.code === 'EFORBUDT');
  const { lagOppslag } = await import('../trygg-tilkobling.js');
  const opp = lagOppslag(privateIp, async () => ['93.184.216.34']);
  assert.deepEqual(await new Promise(r => opp('lab.eksempel.no', { all: true }, (e, l) => r(l))), [{ address: '93.184.216.34', family: 4 }]);
});


test('tilkoblingen: komprimerte JSON-svar (gzip, br, chunked) leses riktig, og nøkkelen sendes med', async () => {
  const zlib = await import('node:zlib');
  const svar = JSON.stringify({ from: '2026-12-01', to: '2026-12-31', events: [{ id: 'k1', title: 'Tannlege', date: '2026-12-10', startTime: '10:00' }] });
  let auth = null;
  const srv = http.createServer((req, res) => {
    auth = req.headers.authorization;
    const enc = new URL(req.url, 'http://x').searchParams.get('enc');
    const kropp = enc === 'gzip' ? zlib.gzipSync(svar) : enc === 'br' ? zlib.brotliCompressSync(svar) : Buffer.from(svar);
    const h = { 'Content-Type': 'application/json' };
    if (enc === 'gzip' || enc === 'br') h['Content-Encoding'] = enc;
    if (enc !== 'chunked') h['Content-Length'] = kropp.length;
    res.writeHead(200, h); res.end(kropp);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  try {
    // Testserveren står på 127.0.0.1; her er ingen adresse forbudt, så selve lesingen av svaret testes.
    const f = lagTryggFetch({ forbudt: () => false, slåOpp: async () => ['127.0.0.1'] });
    for (const enc of ['', 'gzip', 'br', 'chunked']) {
      const r = await f(`http://lab.eksempel.no:${port}/api/kalender/notat/hendelser?enc=${enc}`, { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: { Accept: 'application/json', Authorization: 'Bearer ' + TOKEN } });
      assert.equal(r.status, 200, enc);
      assert.equal(r.headers.get('content-encoding'), null, enc);
      assert.deepEqual(JSON.parse(await r.text()).events.map(e => e.title), ['Tannlege'], enc);
      assert.equal(auth, 'Bearer ' + TOKEN, enc);
    }
  } finally { srv.close(); }
});
