// Tester for Google Kalender fra Skjold-kontoen (google.js), med falsk database, falsk Skjold Cloud og falskt Google Calendar API.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createGoogle, fromGoogle, toGoogle, osloParts, osloMidnight } from '../google.js';

const CLOUD = 'https://hjem.eksempel.no', SRV = 'srv_notat1', HEMMELIG = 'sks_hemmelig_notat', SUB = 'SkjoldSub123';

test('Oslo-tid: dato, klokkeslett og midnatt med sommertid', () => {
  assert.deepEqual(osloParts('2026-12-10T09:30:00Z'), { date: '2026-12-10', time: '10:30' });
  assert.deepEqual(osloParts('2026-07-01T22:30:00Z'), { date: '2026-07-02', time: '00:30' });
  assert.equal(osloMidnight('2026-12-10'), '2026-12-09T23:00:00.000Z');
  assert.equal(osloMidnight('2026-07-01'), '2026-06-30T22:00:00.000Z');
});

test('fromGoogle og toGoogle', () => {
  assert.deepEqual(fromGoogle({ id: 'a', summary: 'Tannlege', start: { dateTime: '2026-12-10T10:00:00+01:00' }, end: { dateTime: '2026-12-10T11:00:00+01:00' }, organizer: { self: true } }),
    { id: 'a', title: 'Tannlege', date: '2026-12-10', allDay: false, startTime: '10:00', endTime: '11:00', location: null, editable: true });
  const hel = fromGoogle({ id: 'b', start: { date: '2026-12-24' }, end: { date: '2026-12-25' }, recurringEventId: 'x' });
  assert.equal(hel.allDay, true); assert.equal(hel.title, 'Uten tittel'); assert.equal(hel.editable, false);
  assert.equal(fromGoogle({ id: 'c', status: 'cancelled', start: { date: '2026-12-24' } }), null);
  assert.deepEqual(toGoogle({ title: ' Møte ', date: '2026-12-10', start: '09:00' }).body,
    { summary: 'Møte', start: { dateTime: '2026-12-10T09:00:00', timeZone: 'Europe/Oslo' }, end: { dateTime: '2026-12-10T10:00:00', timeZone: 'Europe/Oslo' } });
  assert.deepEqual(toGoogle({ title: 'Ferie', date: '2026-12-31' }).body.end, { date: '2027-01-01' });
  assert.ok(toGoogle({ title: '', date: '2026-12-10' }).error);
  assert.ok(toGoogle({ title: 'x', date: '10.12.2026' }).error);
  assert.deepEqual(toGoogle({ title: 'Nytt navn' }, { partial: true }).body, { summary: 'Nytt navn' });
});

function make({ paired = true, sub = SUB } = {}) {
  const rows = new Map(), users = new Map([[1, { skjold_sub: sub }], [2, { skjold_sub: null }]]), logs = [];
  const C = { tilgang: true, koblet: true, utlopt: false, fremmed: false, kall: [] }, G = { kall: [], items: [] };
  const db = { async query(sql, p = []) {
    sql = sql.replace(/\s+/g, ' ').trim();
    if (sql.startsWith('SELECT skjold_sub')) return { rows: users.has(p[0]) ? [users.get(p[0])] : [] };
    if (sql.startsWith('SELECT email, error, av FROM google_konto')) return { rows: rows.has(p[0]) ? [rows.get(p[0])] : [] };
    if (sql.startsWith('INSERT INTO google_konto')) { rows.set(p[0], sql.includes('NULL,NULL,true') ? { email: null, error: null, av: true } : { email: p[1] ?? rows.get(p[0])?.email ?? null, error: null, av: false }); return { rows: [] }; }
    if (sql.startsWith('UPDATE google_konto SET error')) { if (rows.has(p[0])) rows.get(p[0]).error = p[1]; return { rows: [] }; }
    if (sql.startsWith('DELETE FROM google_konto')) { rows.delete(p[0]); return { rows: [] }; }
    throw new Error('Uventet SQL: ' + sql);
  } };
  const skjold = { kobling: () => (paired ? { url: CLOUD, server_id: SRV, server_secret: HEMMELIG } : null), publicUrl: () => 'https://notat.eksempel.no' };
  const fetchImpl = async (url, init = {}) => {
    const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
    if (u.origin === CLOUD) {
      C.kall.push({ sti: u.pathname, body, auth: init.headers.Authorization });
      if (init.headers.Authorization !== 'Basic ' + Buffer.from(`${SRV}:${HEMMELIG}`).toString('base64')) return Response.json({ error: 'invalid_client' }, { status: 401 });
      if (!C.koblet || !C.tilgang) return Response.json({ error: 'consent_required', connected: C.koblet, url: `${C.fremmed ? 'https://ond.eksempel.no' : CLOUD}/google/konto?server=${SRV}${body.return_url ? '&retur=' + encodeURIComponent(body.return_url) : ''}` }, { status: 403 });
      if (C.utlopt) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return Response.json({ access_token: 'at-hemmelig', expires_in: 3600, scope: 'openid email calendar.events calendar.readonly', token_type: 'Bearer', email: 'kari@gmail.com' });
    }
    G.kall.push({ url: u, method: init.method || 'GET', body, auth: init.headers.Authorization });
    if (init.headers.Authorization !== 'Bearer at-hemmelig') return Response.json({ error: { message: 'unauthorized' } }, { status: 401 });
    if (u.pathname === '/calendar/v3/calendars/primary/events' && (init.method || 'GET') === 'GET') return Response.json({ items: G.items });
    if (u.pathname === '/calendar/v3/calendars/primary/events' && init.method === 'POST') return Response.json({ id: 'ny1', ...body, start: { dateTime: body.start.dateTime + '+01:00' }, end: { dateTime: body.end.dateTime + '+01:00' }, organizer: { self: true } });
    if (u.pathname.startsWith('/calendar/v3/calendars/primary/events/') && init.method === 'PATCH') return Response.json({ id: 'ev1', summary: 'Gammel', start: { date: '2026-12-10' }, end: { date: '2026-12-11' }, ...body, organizer: { self: true } });
    if (u.pathname.startsWith('/calendar/v3/calendars/primary/events/') && init.method === 'DELETE') return new Response(null, { status: 204 });
    return Response.json({ error: {} }, { status: 404 });
  };
  const g = createGoogle({ db, skjold, fetchImpl, readJson: async req => req.body || {}, send: (res, code, b) => { res.code = code; res.body = b; },
    publicBase: () => 'https://notat.eksempel.no', log: { warn: m => logs.push(m) } });
  const call = async (key, uid, { body, url } = {}) => {
    const res = { writeHead(code, h) { res.code = code; res.headers = h; }, end(t) { res.text = t; } };
    await g.routes[key]({ url: url || key.split(' ')[1], body, headers: {} }, res, uid);
    return res;
  };
  return { g, call, rows, C, G, logs, users };
}

test('status: bare når Notat er koblet til Skjold Cloud og brukeren har Skjold-konto', async () => {
  let t = make({ paired: false });
  let r = await t.call('GET /api/google/konto', 1);
  assert.equal(r.body.available, false); assert.match(r.body.reason, /Skjold Cloud/);
  t = make();
  r = await t.call('GET /api/google/konto', 2);
  assert.equal(r.body.available, false); assert.match(r.body.reason, /Logg inn med Skjold/);
  r = await t.call('POST /api/google/konto', 2, { body: {} });
  assert.equal(r.code, 409);
  assert.equal(t.C.kall.length, 0, 'ingen kall til Skjold Cloud uten Skjold-konto');
  r = await t.call('GET /api/google/konto', 1);
  assert.deepEqual(r.body, { available: true, connected: false, email: null, error: null });
});

test('første gang: samtykkesiden i Skjold Cloud, så tilbake og i bruk', async () => {
  const t = make();
  t.C.tilgang = false;
  let r = await t.call('POST /api/google/konto', 1, { body: {} });
  assert.equal(r.code, 200); assert.equal(r.body.consent, true);
  assert.equal(t.C.kall[0].body.sub, SUB, 'sub sendes bare til Skjold Cloud');
  assert.ok(!JSON.stringify(r.body).includes(SUB));
  const retur = new URL(new URL(r.body.url).searchParams.get('retur'));
  assert.equal(retur.origin + retur.pathname, 'https://notat.eksempel.no/api/google/konto/callback');
  assert.ok(t.g.publicKeys.includes('GET /api/google/konto/callback'));

  // Avslag: ingenting endres, og tilstanden er brukt opp
  r = await t.call('GET /api/google/konto/callback', null, { url: retur.pathname + retur.search + '&google_konto=avvist' });
  assert.equal(r.code, 400); assert.match(r.text, /Ingenting er endret/);
  assert.equal(t.rows.size, 0);

  r = await t.call('POST /api/google/konto', 1, { body: {} });
  const retur2 = new URL(new URL(r.body.url).searchParams.get('retur'));
  t.C.tilgang = true;
  r = await t.call('GET /api/google/konto/callback', null, { url: retur2.pathname + retur2.search + '&google_konto=ok' });
  assert.equal(r.code, 200, r.text);
  assert.ok(!r.text.includes('at-hemmelig'));
  r = await t.call('GET /api/google/konto/callback', null, { url: retur2.pathname + retur2.search + '&google_konto=ok' });
  assert.equal(r.code, 400, 'tilstanden kan bare brukes én gang');
  r = await t.call('GET /api/google/konto', 1);
  assert.deepEqual(r.body, { available: true, connected: true, email: 'kari@gmail.com', error: null });
  assert.deepEqual(t.rows.get(1), { email: 'kari@gmail.com', error: null, av: false }, 'ingen token lagres');
});

test('en samtykkeadresse utenfor Skjold Cloud åpnes aldri', async () => {
  const t = make();
  t.C.tilgang = false; t.C.fremmed = true;
  const r = await t.call('POST /api/google/konto', 1, { body: {} });
  assert.equal(r.code, 409);
  assert.ok(!JSON.stringify(r.body).includes('ond.eksempel.no'));
});

test('hendelser: leses fra Google med tokenet, som aldri sendes til appen', async () => {
  const t = make();
  await t.call('POST /api/google/konto', 1, { body: {} });
  t.G.items = [
    { id: 'ev1', summary: 'Tannlege', start: { dateTime: '2026-12-10T10:00:00+01:00' }, end: { dateTime: '2026-12-10T11:00:00+01:00' }, organizer: { self: true } },
    { id: 'ev2', summary: 'Jul', start: { date: '2026-12-24' }, end: { date: '2026-12-25' } }
  ];
  const r = await t.call('GET /api/google/hendelser', 1, { url: '/api/google/hendelser?from=2026-12-01&to=2026-12-31' });
  assert.equal(r.body.connected, true);
  assert.deepEqual(r.body.events.map(e => [e.id, e.date, e.startTime]), [['ev1', '2026-12-10', '10:00'], ['ev2', '2026-12-24', null]]);
  assert.ok(!JSON.stringify(r.body).includes('at-hemmelig'));
  const q = t.G.kall.at(-1).url.searchParams;
  assert.equal(q.get('timeMin'), '2026-11-30T23:00:00.000Z');
  assert.equal(q.get('timeMax'), '2026-12-31T23:00:00.000Z');
  assert.equal(q.get('singleEvents'), 'true');
  // Tokenet gjenbrukes til det går ut
  const n = t.C.kall.length;
  await t.call('GET /api/google/hendelser', 1);
  assert.equal(t.C.kall.length, n);
  // Uten kobling: tomt
  assert.deepEqual((await t.call('GET /api/google/hendelser', 2)).body, { connected: false, events: [] });
  // Skjold-kontoen er ikke lenger koblet (users.skjold_sub mangler), men Google Kalender er valgt: si fra
  t.rows.set(2, { email: 'ola@gmail.com', error: null });
  const u2 = (await t.call('GET /api/google/hendelser', 2)).body;
  assert.equal(u2.connected, false); assert.match(u2.error, /Logg inn med Skjold/);
});

test('opprett, endre og slett i hovedkalenderen', async () => {
  const t = make();
  await t.call('POST /api/google/konto', 1, { body: {} });
  let r = await t.call('POST /api/google/hendelser', 1, { body: { action: 'create', title: 'Møte', date: '2026-12-10', start: '09:00', end: '09:30' } });
  assert.equal(r.code, 200, JSON.stringify(r.body));
  assert.equal(r.body.event.startTime, '09:00');
  assert.deepEqual(t.G.kall.at(-1).body.end, { dateTime: '2026-12-10T09:30:00', timeZone: 'Europe/Oslo' });
  r = await t.call('POST /api/google/hendelser', 1, { body: { action: 'update', id: 'ev1', title: 'Nytt', date: '2026-12-11' } });
  assert.equal(r.code, 200);
  assert.equal(t.G.kall.at(-1).method, 'PATCH');
  assert.deepEqual(t.G.kall.at(-1).body.start, { date: '2026-12-11' });
  r = await t.call('POST /api/google/hendelser', 1, { body: { action: 'delete', id: 'ev1' } });
  assert.deepEqual(r.body, { ok: true, event: null });
  r = await t.call('POST /api/google/hendelser', 1, { body: { action: 'create', title: 'x', date: 'i morgen' } });
  assert.equal(r.code, 400);
  r = await t.call('POST /api/google/hendelser', 1, { body: { action: 'delete', id: '../../x' } });
  assert.equal(r.code, 400);
});

test('fjernet tilgang i Skjold Cloud eller hos Google: brukeren bes trykke på nytt', async () => {
  // Raden finnes fra før (brukeren har trykket tidligere), og det trengs et nytt token.
  const t = make(); t.rows.set(1, { email: 'kari@gmail.com', error: null }); t.C.utlopt = true;
  let r = await t.call('GET /api/google/hendelser', 1);
  assert.equal(r.body.connected, false); assert.match(r.body.error, /trukket tilbake/);
  r = await t.call('GET /api/google/konto', 1);
  assert.equal(r.body.connected, false); assert.match(r.body.error, /trukket tilbake/);
  // Også neste gang kalenderen åpnes: feilen vises, ikke en tom kalender uten forklaring
  r = await t.call('GET /api/google/hendelser', 1);
  assert.equal(r.body.connected, false); assert.deepEqual(r.body.events, []); assert.match(r.body.error, /trukket tilbake/);
  const t2 = make(); t2.rows.set(1, { email: 'kari@gmail.com', error: null }); t2.C.tilgang = false;
  r = await t2.call('GET /api/google/hendelser', 1);
  assert.equal(r.body.connected, false); assert.match(r.body.error, /Bruk Google Kalender fra Skjold-kontoen/);
  // Trykker brukeren igjen og har tilgang, er feilen borte
  t2.C.tilgang = true;
  r = await t2.call('POST /api/google/konto', 1, { body: {} });
  assert.equal(r.body.connected, true); assert.equal(r.body.error, null);
});

test('«Slutt å bruke» stopper bare bruken i Notat', async () => {
  const t = make();
  await t.call('POST /api/google/konto', 1, { body: {} });
  const n = t.C.kall.length;
  const r = await t.call('POST /api/google/konto', 1, { body: { remove: true } });
  assert.equal(r.body.connected, false);
  assert.equal(t.rows.get(1).av, true, 'valget huskes');
  assert.equal(t.C.kall.length, n, 'koblingen på Skjold-kontoen styres i Skjold Cloud');
  // Slås ikke på igjen av seg selv når kalenderen åpnes
  assert.deepEqual((await t.call('GET /api/google/hendelser', 1)).body, { connected: false, events: [] });
  assert.equal(t.C.kall.length, n);
  // Trykker brukeren «Bruk» igjen, er den i bruk
  assert.equal((await t.call('POST /api/google/konto', 1, { body: {} })).body.connected, true);
});

test('automatisk: koblet på Skjold-kontoen og Notat har lov → i bruk første gang kalenderen åpnes', async () => {
  const t = make();
  t.G.items = [{ id: 'ev1', summary: 'Tannlege', start: { dateTime: '2026-12-10T10:00:00+01:00' }, end: { dateTime: '2026-12-10T11:00:00+01:00' } }];
  const r = await t.call('GET /api/google/hendelser', 1, { url: '/api/google/hendelser?from=2026-12-01&to=2026-12-31' });
  assert.equal(r.body.connected, true);
  assert.deepEqual(r.body.events.map(e => e.id), ['ev1']);
  assert.equal(t.rows.get(1).email, 'kari@gmail.com');
  assert.equal((await t.call('GET /api/google/konto', 1)).body.connected, true);
  assert.ok(!JSON.stringify(r.body).includes('at-hemmelig'));
});

test('automatisk: koblet i Skjold Cloud, men Notat mangler samtykke → tilbud, og Skjold Cloud spørres ikke hver gang', async () => {
  const t = make(); t.C.tilgang = false;
  let r = await t.call('GET /api/google/hendelser', 1);
  assert.deepEqual(r.body, { connected: false, events: [], tilbud: true });
  const n = t.C.kall.length;
  await t.call('GET /api/google/hendelser', 1);
  assert.equal(t.C.kall.length, n, 'svaret huskes en stund');
  assert.equal(t.rows.size, 0, 'ingenting lagres uten samtykke');
  // Ikke koblet i Skjold Cloud i det hele tatt: ingen tilbud
  const t2 = make(); t2.C.koblet = false;
  assert.deepEqual((await t2.call('GET /api/google/hendelser', 1)).body, { connected: false, events: [] });
  // Uten Skjold-konto eller uten Skjold Cloud: ingen kall
  const t3 = make({ paired: false });
  assert.deepEqual((await t3.call('GET /api/google/hendelser', 1)).body, { connected: false, events: [] });
  assert.equal(t3.C.kall.length, 0);
});
