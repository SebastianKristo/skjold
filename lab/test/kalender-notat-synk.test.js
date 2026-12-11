// Synk mellom Skjold Kalender og Skjold Notat (server/kalender/notat.js), med en falsk Notat-server:
//  - Notat → Kalender: kobling med adresse + nøkkel, kalenderen «Notat» i lista og hendelsene, skriving tilbake (PATCH/DELETE).
//  - Kalender → Notat: nøkkel med bare kalender:synk, lese/lage/endre/slette hendelser, ingenting annet med den nøkkelen.
//  - Sikkerhet: nøkkelen til Notat lagres kryptert og sendes aldri ut; lokale adresser krever en administrator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-notatsynk-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-ns';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
delete process.env.MOCK_DATA;
delete process.env.SCHOOL_ICAL_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const realFetch = globalThis.fetch;
globalThis.fetch = async () => { throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } }); };
test.after(() => { globalThis.fetch = realFetch; });

const { default: app } = await import('../server/index.js');
const { kv } = await import('../server/db.js');
const L = await import('../server/net/local-fetch.js');
const N = await import('../server/kalender/notat.js');

const DNS = { 'notat.eksempel.no': ['93.184.216.34'], 'intern.eksempel.no': ['192.168.1.20'] };
L._setNet86({ resolve: async (h) => { if (!DNS[h]) throw Object.assign(new Error('ENOTFOUND'), { code: 'ENOTFOUND' }); return DNS[h]; } });
test.after(() => L._setNet86(null));

// Falsk Notat
const NOKKEL = `marg_${'n'.repeat(32)}`;
const rows = [
  { id: 'pAb-1', title: 'Levere rapport', date: '2026-12-10', time: null, database: 'Oppgaver', status: 'Pågår' },
  { id: 'pX_2', title: 'Planlegging', date: '2026-12-10', time: '09:30', database: 'Møter', status: null },
];
const notatCalls = [];
N._setNotatFetch(async (url, init) => {
  const u = new URL(url);
  notatCalls.push({ url, method: init.method ?? 'GET', auth: init.headers.Authorization, redirect: init.redirect, body: init.body ? JSON.parse(init.body) : null });
  if (init.headers.Authorization !== `Bearer ${NOKKEL}`) return new Response('{"error":"Ikke innlogget"}', { status: 401 });
  if (u.pathname === '/api/kalender/notat/hendelser') {
    const from = u.searchParams.get('from'), to = u.searchParams.get('to');
    return Response.json({ events: rows.filter((r) => r.date >= from && r.date <= to) });
  }
  if (u.pathname === '/api/kalender/notat/rad' && init.method === 'POST') {
    const b = JSON.parse(init.body), r = rows.find((x) => x.id === b.id);
    if (!r) return Response.json({ error: 'Fant ikke raden' }, { status: 404 });
    if (b.title) r.title = b.title;
    if (b.remove) r.date = '0000-00-00';
    else if (b.date) { r.date = b.date.slice(0, 10); r.time = b.date.slice(11) || null; }
    return Response.json({ ok: true });
  }
  return Response.json({ error: 'Ikke funnet' }, { status: 404 });
});
test.after(() => N._setNotatFetch(null));

async function login(username, password) {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200, await r.clone().text());
  return r.headers.get('set-cookie').split(';')[0];
}
const client = (headers) => async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* ikke JSON */ }
  return { status: r.status, body: json, text };
};
const S = client({ cookie: await login('sebastian', 'testpassord1') });
assert.equal((await S('/api/users', 'POST', { username: 'kari', password: 'kariPassord123', role: 'bruker', name: 'Kari' })).status, 200);
const K = client({ cookie: await login('kari', 'kariPassord123') });
const sebId = (await S('/api/me')).body?.id ?? 'owner';

test('Koble til Notat: nøkkelen sjekkes, lagres kryptert og sendes aldri ut', async () => {
  assert.equal((await S('/api/kalender/notat/kobling', 'POST', { url: 'notat.eksempel.no', token: 'feil' })).status, 400);
  const r = await S('/api/kalender/notat/kobling', 'POST', { url: 'notat.eksempel.no/', token: NOKKEL });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.body.calendar.id, 'notat-kalender');
  assert.equal(r.body.calendar.source, 'notat');
  assert.equal(r.body.calendar.url, 'https://notat.eksempel.no');
  assert.equal(notatCalls.at(-1).redirect, 'manual');
  assert.ok(!r.text.includes(NOKKEL));
  const lagret = JSON.stringify(kv.get(sebId, 'kal_notat', null) ?? kv.get('owner', 'kal_notat', null));
  assert.ok(lagret && !lagret.includes(NOKKEL) && lagret.includes('enc1:'), 'kryptert i kv');
  const st = await S('/api/kalender/notat/kobling');
  assert.equal(st.body.connected, true);
  assert.ok(!st.text.includes(NOKKEL));
  const cals = await S('/api/kalender/calendars');
  const nc = cals.body.calendars.find((c) => c.id === 'notat-kalender');
  assert.ok(nc, cals.text.slice(0, 300));
  assert.equal(nc.kind, 'notat');
  assert.equal(nc.badge, 'NOTAT');
  assert.equal(nc.sourceLabel, 'Skjold Notat · notat.eksempel.no');
  assert.equal(nc.removable, true);
  assert.ok(!cals.text.includes(NOKKEL));
});

test('Notat-radene vises i Kalender som kalenderen «Notat»', async () => {
  const r = await S('/api/kalender?from=2026-12-07&to=2026-12-13');
  assert.equal(r.status, 200, r.text.slice(0, 300));
  const ev = r.body.events.filter((e) => e.source === 'notat');
  assert.equal(ev.length, 2);
  const heldag = ev.find((e) => e.notatId === 'pAb-1'), timed = ev.find((e) => e.notatId === 'pX_2');
  assert.equal(heldag.allDay, true);
  assert.equal(heldag.id, 'notat-r-pAb-1-20261210');
  assert.equal(heldag.note, 'Oppgaver · Pågår');
  assert.equal(heldag.appCalendar, 'notat-kalender');
  assert.equal(timed.time, '09:30–10:30');
  assert.equal(timed.start, '2026-12-10T08:30:00.000Z');
});

test('Endre og slette en Notat-hendelse i Kalender skriver tilbake til Notat', async () => {
  const p = await S('/api/kalender/events/notat-r-pAb-1-20261210', 'PATCH', { title: 'Rapport ferdig', date: '2026-12-11' });
  assert.equal(p.status, 200, p.text);
  const sent = notatCalls.filter((c) => c.url.endsWith('/api/kalender/notat/rad')).at(-1);
  assert.deepEqual(sent.body, { id: 'pAb-1', title: 'Rapport ferdig', date: '2026-12-11' });
  assert.equal(p.body.event.title, 'Rapport ferdig');
  assert.equal(p.body.event.date, '2026-12-11');
  const t = await S('/api/kalender/events/notat-r-pX_2-20261210T0930', 'PATCH', { allDay: false, start: '13:00' });
  assert.equal(t.status, 200, t.text);
  assert.equal(notatCalls.at(-2).body.date, '2026-12-10T13:00');
  const d = await S('/api/kalender/events/notat-r-pAb-1-20261211', 'DELETE');
  assert.equal(d.status, 200, d.text);
  assert.deepEqual(notatCalls.filter((c) => c.url.endsWith('/api/kalender/notat/rad')).at(-1).body, { id: 'pAb-1', remove: true });
  assert.equal((await K('/api/kalender/events/notat-r-pAb-1-20261211', 'DELETE')).status, 404, 'Kari har ingen Notat-kobling');
});

test('Lokale adresser til Notat krever en administrator', async () => {
  const n = notatCalls.length;
  const r = await K('/api/kalender/notat/kobling', 'POST', { url: 'http://intern.eksempel.no:3000', token: NOKKEL });
  assert.equal(r.status, 403, r.text);
  assert.equal(notatCalls.length, n, 'ingen kall med nøkkelen');
});

test('Nøkkel for Notat: bare kalender:synk, lese og skrive hendelser, ingenting annet', async () => {
  assert.equal((await client({})('/api/kalender/notat/nokkel', 'POST')).status, 401);
  const k = await S('/api/kalender/notat/nokkel', 'POST');
  assert.equal(k.status, 201);
  assert.match(k.body.token, /^fh_/);
  const T = client({ authorization: `Bearer ${k.body.token}` });
  assert.equal((await T('/api/kalender/notat/nokkel', 'POST')).status, 401, 'nøkkelen kan ikke lage nøkler');
  assert.equal((await T('/api/kalender/notat/kobling')).status, 401);
  assert.equal((await T('/api/kalender?from=2026-12-07&to=2026-12-13')).status, 401, 'ikke resten av Kalender');
  assert.equal((await T('/finans/api/transactions')).status === 200, false, 'ikke Økonomi');

  const c = await T('/api/kalender/notat/hendelser', 'POST', { title: 'Tannlege', date: '2026-12-12', start: '10:00' });
  assert.equal(c.status, 201, c.text);
  assert.equal(c.body.event.startTime, '10:00');
  assert.equal(c.body.event.endTime, '11:00');
  const h = await T('/api/kalender/notat/hendelser?from=2026-12-07&to=2026-12-13');
  assert.equal(h.status, 200, h.text);
  assert.ok(h.body.events.some((e) => e.title === 'Tannlege' && e.editable));
  assert.ok(!h.body.events.some((e) => e.id.startsWith('notat-r-')), 'Notats egne rader sendes ikke tilbake');
  assert.ok(!h.text.includes('googleId'));
  const id = h.body.events.find((e) => e.title === 'Tannlege').id;
  const p = await T(`/api/kalender/notat/hendelser/${encodeURIComponent(id)}`, 'PATCH', { title: 'Tannlege (flyttet)', start: '11:00' });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.body.event.title, 'Tannlege (flyttet)');
  assert.equal((await T(`/api/kalender/notat/hendelser/${encodeURIComponent(p.body.event.id)}`, 'DELETE')).status, 200);
  assert.ok(!(await T('/api/kalender/notat/hendelser?from=2026-12-07&to=2026-12-13')).body.events.some((e) => e.title.startsWith('Tannlege')));
  assert.equal((await T('/api/kalender/notat/hendelser/notat-r-pX_2-20261210T1300', 'PATCH', { title: 'x' })).status, 400);

  const k2 = await S('/api/kalender/notat/nokkel', 'POST');
  assert.equal((await T('/api/kalender/notat/hendelser')).status, 401, 'den gamle nøkkelen er trukket tilbake');
  assert.equal((await client({ authorization: `Bearer ${k2.body.token}` })('/api/kalender/notat/hendelser')).status, 200);
});

test('Kalenderen «Notat» kan få nytt navn og fjernes som et abonnement', async () => {
  const p = await S('/api/kalender/calendars/notat-kalender', 'PATCH', { name: 'Notater', color: '#2b5d8a' });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.body.calendar.name, 'Notater');
  assert.equal((await S('/api/kalender/calendars/notat-kalender', 'DELETE')).status, 200);
  assert.equal((await S('/api/kalender/notat/kobling')).body.connected, false);
  const r = await S('/api/kalender?from=2026-12-07&to=2026-12-13');
  assert.ok(!r.body.events.some((e) => e.source === 'notat'));
});
