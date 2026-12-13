// Kalenderinvitasjoner på e-post: iCalendar (RFC 5545/5546), MIME, svartoken og svarsiden, utsending via Skjold Post
// (falsk Skjold Cloud), endring (høyere SEQUENCE), fjernet gjest og avlysning (CANCEL), utboks med nye forsøk og påminnelser.
import './lib/day-clock.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-kal-inv-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-kalinv';
process.env.USER_NAME = 'Kari';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.OLLAMA_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const { buildInviteIcs, foldLine, escText, paramValue } = await import('../server/kalender/ics.js');
const { mime, encWord, lagSvarToken, lesSvarToken, provUtboksen, utsendingStatus, IKKE_KLAR } = await import('../server/kalender/utsending.js');
const { naarTekst, omTekst, kalenderEpost } = await import('../server/kalender/invitasjon-epost.js');
const { sendPaminnelser } = await import('../server/kalender/paminnelser.js');
const cloud = await import('../server/cloud/kobling.js');
const { kv, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');
const { osloDate } = await import('../server/dates/oslo.js');

const login = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'kari', password: 'testpassord1' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
async function call(method, path, body) {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* tekst */ }
  return { status: r.status, body: json, text };
}
const TODAY = osloDate();
const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86400e3).toISOString().slice(0, 10);
const unfold = (s) => s.replace(/\r\n[ \t]/g, '');

/* ---------------- Falsk Skjold Cloud ---------------- */
const ID = 'srv_kal1', HEMMELIG = 'sks_hemmelig_kalender';
const SKY = { post: [], svar: () => ({ status: 200, body: { sendt: true } }) };
cloud._setCloudFetch(async (url, init = {}) => {
  const u = new URL(url);
  if (u.pathname !== '/api/cloud/epost/kalender') return new Response('{}', { status: 404 });
  if (init.headers?.authorization !== `Basic ${Buffer.from(`${ID}:${HEMMELIG}`).toString('base64')}`) return new Response('{}', { status: 401 });
  const body = JSON.parse(init.body);
  SKY.post.push(body);
  const r = SKY.svar(body);
  return new Response(JSON.stringify(r.body), { status: r.status, headers: { 'content-type': 'application/json' } });
});
after(() => cloud._setCloudFetch(null));
const koble = () => kv.set(OWNER, 'skjold_cloud', { instanser: {}, meldt: {}, kalender: true, servere: { kalender: { serverId: ID, hemmelighet: sealSecret(HEMMELIG), kobletAt: Date.now() } } });
const frakoble = () => kv.del(OWNER, 'skjold_cloud');

/* ---------------- iCalendar ---------------- */

test('ics: REQUEST med VTIMEZONE, TZID Europe/Oslo, stabil UID, SEQUENCE, gjester, RRULE og VALARM, bare CRLF', () => {
  const ev = { id: 'loc-1', title: 'Julebord; mat, drikke \\ moro', allDay: false, date: '2026-12-17', start: '2026-12-17T17:00:00.000Z', end: '2026-12-17T21:00:00.000Z',
    room: 'Storgata 1, Oslo', note: 'Linje 1\nLinje 2', recurrence: 'weekly', reminder: '1h' };
  const ics = buildInviteIcs(ev, { method: 'REQUEST', uid: 'loc-1@nordlys', seq: 3, organizer: { email: 'kari@eksempel.no', name: 'Kari Nordmann' },
    attendees: [{ email: 'ola@eksempel.no', name: 'Ola, venn', status: 'accepted' }, { email: 'per@eksempel.no', name: 'Per' }], now: Date.UTC(2026, 11, 10, 12) });
  assert.ok(!/(^|[^\r])\n/.test(ics), 'bare CRLF');
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  const u = unfold(ics);
  for (const l of ['METHOD:REQUEST', 'BEGIN:VTIMEZONE', 'TZID:Europe/Oslo', 'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU', 'UID:loc-1@nordlys', 'SEQUENCE:3', 'DTSTAMP:20261210T120000Z',
    'DTSTART;TZID=Europe/Oslo:20261217T180000', 'DTEND;TZID=Europe/Oslo:20261217T220000', 'RRULE:FREQ=WEEKLY', 'STATUS:CONFIRMED',
    'SUMMARY:Julebord\\; mat\\, drikke \\\\ moro', 'LOCATION:Storgata 1\\, Oslo', 'DESCRIPTION:Linje 1\\nLinje 2',
    'ORGANIZER;CN=Kari Nordmann:mailto:kari@eksempel.no',
    'ATTENDEE;CN="Ola, venn";CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=ACCEPTED;RSVP=TRUE:mailto:ola@eksempel.no',
    'ATTENDEE;CN=Per;CUTYPE=INDIVIDUAL;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:per@eksempel.no',
    'BEGIN:VALARM', 'TRIGGER:-PT1H']) assert.ok(u.split('\r\n').includes(l), `mangler ${l}`);
  // sommertid: juli er +02:00
  const sommer = unfold(buildInviteIcs({ ...ev, recurrence: null, start: '2026-07-01T16:00:00.000Z', end: '2026-07-01T17:00:00.000Z' }, { uid: 'x@nordlys', organizer: { email: 'k@eksempel.no' } }));
  assert.match(sommer, /DTSTART;TZID=Europe\/Oslo:20260701T180000/);
});

test('ics: heldag (DTEND eksklusiv), CANCEL uten VALARM og PUBLISH uten gjester', () => {
  const ev = { id: 'loc-2', title: 'Hytta', allDay: true, date: '2026-12-24', end: '2026-12-27', reminder: 'day' };
  const req = unfold(buildInviteIcs(ev, { uid: 'loc-2@nordlys', organizer: { email: 'k@eksempel.no' }, attendees: [{ email: 'a@eksempel.no' }] }));
  assert.match(req, /DTSTART;VALUE=DATE:20261224\r\nDTEND;VALUE=DATE:20261227/);
  assert.ok(!req.includes('VTIMEZONE'), 'heldag trenger ikke tidssone');
  assert.match(req, /TRIGGER:-P1D/);
  const en = unfold(buildInviteIcs({ ...ev, end: undefined }, { uid: 'u', organizer: { email: 'k@eksempel.no' } }));
  assert.match(en, /DTEND;VALUE=DATE:20261225/);
  const c = unfold(buildInviteIcs(ev, { method: 'CANCEL', uid: 'loc-2@nordlys', seq: 2, organizer: { email: 'k@eksempel.no' }, attendees: [{ email: 'a@eksempel.no' }] }));
  assert.match(c, /METHOD:CANCEL/); assert.match(c, /STATUS:CANCELLED/); assert.match(c, /SEQUENCE:2/); assert.match(c, /RSVP=FALSE/);
  assert.ok(!c.includes('VALARM'));
  const p = unfold(buildInviteIcs(ev, { method: 'PUBLISH', uid: 'loc-2@nordlys', organizer: { email: 'k@eksempel.no' }, attendees: [{ email: 'a@eksempel.no' }] }));
  assert.match(p, /METHOD:PUBLISH/); assert.ok(!p.includes('ATTENDEE'));
  assert.throws(() => buildInviteIcs(ev, { method: 'REPLY', uid: 'u', organizer: { email: 'k@eksempel.no' } }));
});

test('ics: bretting ved 75 oktetter deler aldri et UTF-8-tegn, og escaping', () => {
  const lang = `SUMMARY:${escText('Æøå '.repeat(40) + '😀'.repeat(10))}`;
  const f = foldLine(lang);
  for (const l of f.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75, `for lang: ${Buffer.byteLength(l)}`);
  assert.ok(f.split('\r\n').slice(1).every((l) => l.startsWith(' ')));
  assert.equal(unfold(f), lang);
  assert.ok(!f.includes('�'));
  assert.equal(foldLine('KORT:x'), 'KORT:x');
  assert.equal(escText('a;b,c\\d\r\ne\u0007'), 'a\\;b\\,c\\\\d\\ne');
  assert.equal(paramValue('Ola "Nord" mann'), 'Ola Nord mann');
  assert.equal(paramValue('Nordmann: Ola'), '"Nordmann: Ola"');
});

/* ---------------- MIME, tekst og token ---------------- */

test('mime: multipart/mixed med tekst, HTML og text/calendar; method=REQUEST, pluss invite.ics som vedlegg', () => {
  const ics = 'BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nEND:VCALENDAR\r\n';
  const raw = mime({ from: 'kari@eksempel.no', fromName: 'Kari Nordmann', to: 'ola@eksempel.no', subject: 'Invitasjon: Julebord · torsdag 17. desember', text: 'Hei', html: '<p>Hei</p>', ics, method: 'REQUEST' });
  assert.ok(!/(^|[^\r])\n/.test(raw), 'bare CRLF');
  const ytre = /^Content-Type: multipart\/mixed; boundary="([^"]+)"$/m.exec(raw)[1];
  const indre = /Content-Type: multipart\/alternative; boundary="([^"]+)"/.exec(raw)[1];
  const deler = raw.split(`--${indre}`).slice(1, -1);
  assert.deepEqual(deler.map((d) => /Content-Type: ([^;\r]+)/.exec(d)[1]), ['text/plain', 'text/html', 'text/calendar']);
  assert.match(deler[2], /text\/calendar; method=REQUEST; charset=UTF-8/);
  assert.equal(Buffer.from(deler[2].split('\r\n\r\n')[1].replace(/\s+/g, ''), 'base64').toString(), ics);
  assert.match(raw, /Content-Type: application\/ics; name="invite\.ics"\r\nContent-Disposition: attachment; filename="invite\.ics"/);
  assert.ok(raw.includes(`--${ytre}--`));
  assert.match(raw, /^Subject: =\?UTF-8\?B\?/m);
  // uten ics: bare alternativ
  const p = mime({ from: 'k@eksempel.no', to: 'o@eksempel.no', subject: 'Påminnelse', text: 'x', html: '<p>x</p>' });
  assert.match(p, /^Content-Type: multipart\/alternative;/m); assert.ok(!p.includes('text/calendar'));
  // lange emner brettes i ord på høyst 45 byte
  const e = encWord('Ærlig talt '.repeat(12));
  assert.ok(e.split('\r\n ').every((w) => /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/.test(w) && w.length <= 75));
});

test('tid på norsk og e-posten for egen SMTP', () => {
  assert.equal(naarTekst({ allDay: false, start: '2026-12-17T17:00:00.000Z', end: '2026-12-17T21:00:00.000Z' }), 'torsdag 17. desember 2026 kl. 18.00–22.00');
  assert.equal(naarTekst({ allDay: true, date: '2026-12-24', end: '2026-12-25' }), 'torsdag 24. desember 2026 (hele dagen)');
  assert.equal(naarTekst({ allDay: true, date: '2026-12-24', end: '2026-12-27' }), 'torsdag 24. desember 2026 – lørdag 26. desember 2026');
  assert.match(naarTekst({ allDay: false, start: '2026-12-17T17:00:00.000Z', end: '2026-12-17T18:00:00.000Z', recurrence: 'weekly' }), /, gjentas hver uke$/);
  assert.deepEqual([omTekst(10), omTekst(60), omTekst(1440), omTekst(1)], ['om 10 minutter', 'om 1 time', 'om 1 dag', 'om 1 minutt']);
  const m = kalenderEpost({ type: 'invitasjon', fraNavn: 'Kari', tittel: 'Kino <b>', naar: 'fredag', sted: 'Colosseum', gjester: [{ navn: 'Ola', status: 'accepted' }],
    svar: { ja: 'https://lab.eksempel.no/kalender/svar/t?s=ja', kanskje: 'https://lab.eksempel.no/kalender/svar/t?s=kanskje', nei: 'https://lab.eksempel.no/kalender/svar/t?s=nei' } });
  assert.equal(m.emne, 'Invitasjon: Kino <b> · fredag');
  assert.ok(m.html.includes('Kino &lt;b&gt;') && !m.html.includes('<b>'));
  assert.ok(!/<img/i.test(m.html), 'ingen sporingspiksler');
  assert.match(m.tekst, /Ola \(Ja\)/); assert.match(m.tekst, /Kommer du\?/);
});

test('svartoken: signert per gjest; endret token eller signatur avvises', () => {
  const t = lagSvarToken('u1', 'loc-abc', 'nonce123');
  assert.deepEqual(lesSvarToken(t), { org: 'u1', eid: 'loc-abc', nonce: 'nonce123' });
  const [p, s] = t.split('.');
  assert.equal(lesSvarToken(`${p}.${s.slice(0, -1)}${s.endsWith('A') ? 'B' : 'A'}`), null);
  const p2 = Buffer.from(JSON.stringify(['u2', 'loc-abc', 'nonce123'])).toString('base64url');
  assert.equal(lesSvarToken(`${p2}.${s}`), null);
  assert.equal(lesSvarToken('tull'), null);
});

/* ---------------- Hele flyten ---------------- */

test('uten SMTP og uten Skjold Cloud: tydelig melding, ingen krasj, og lenken å dele selv', async () => {
  frakoble();
  const mock = process.env.MOCK_DATA;
  const date = addDays(TODAY, 9);
  const c = await call('POST', '/api/kalender/events', { title: 'Uten vei', date, start: '12:00', end: '13:00', calendar: 'privat', attendees: [{ email: 'x@eksempel.no' }] });
  assert.equal(c.status, 201, c.text);
  delete process.env.MOCK_DATA;
  try {
    assert.deepEqual((await call('GET', '/api/kalender/invitasjon-status')).body, { klar: false, via: null, melding: IKKE_KLAR });
    const inv = await call('POST', `/api/kalender/events/${encodeURIComponent(c.body.event.id)}/invite`, {});
    assert.equal(inv.status, 200, inv.text);
    assert.equal(inv.body.ok, false);
    assert.equal(inv.body.error, IKKE_KLAR);
    assert.match(inv.body.error, /^E-post er ikke satt opp på serveren: /);
    assert.equal(inv.body.failed[0].code, 'CLOUD_MANGLER');
    assert.equal(inv.body.attendees[0].status, 'pending');
    // Invitasjonen er lagret: eieren får svarlenken og .ics-fila, og de virker uten innlogging.
    assert.equal(inv.body.manuell.length, 1);
    const d = inv.body.manuell[0];
    assert.equal(d.to, 'x@eksempel.no');
    assert.match(d.lenke, /^https:\/\/lab\.eksempel\.no\/kalender\/svar\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{32}$/);
    assert.equal(d.ics, `${d.lenke}/invite.ics`);
    assert.equal(inv.body.failed[0].lenke, d.lenke);
    assert.match(inv.body.text, /lagret.*del lenken selv/);
    const side = await app.request(new URL(d.lenke).pathname);
    assert.equal(side.status, 200);
    assert.match(await side.text(), /Uten vei/);
    const fil = await app.request(new URL(d.ics).pathname);
    assert.equal(fil.status, 200);
    assert.match(await fil.text(), /BEGIN:VCALENDAR/);
    // Samme lenke neste gang (samme nonce), så en lenke som alt er delt, fortsetter å virke.
    const igjen = await call('POST', `/api/kalender/events/${encodeURIComponent(c.body.event.id)}/invite`, {});
    assert.equal(igjen.body.manuell[0].lenke, d.lenke);
  } finally { process.env.MOCK_DATA = mock; }
});

test('Skjold Post: invitasjon med svarlenker, svarsiden uten innlogging, endring, fjernet gjest og avlysning', async () => {
  koble(); SKY.post.length = 0;
  assert.equal(utsendingStatus('x').via, 'cloud');
  const date = addDays(TODAY, 10);
  const c = await call('POST', '/api/kalender/events', { title: 'Julebord', date, start: '18:00', end: '22:00', calendar: 'privat', location: 'Storgata 1, Oslo', note: 'Ta med godt humør',
    reminder: '1h', emailInvites: true, attendees: [{ email: 'Ola@Eksempel.no', name: 'Ola' }, { email: 'per@eksempel.no', name: 'Per' }] });
  assert.equal(c.status, 201, c.text);
  const ev = c.body.event, id = encodeURIComponent(ev.id);
  assert.equal(ev.emailInvites, true);
  assert.equal(c.body.invite.sent.length, 2, JSON.stringify(c.body.invite));
  assert.deepEqual(ev.attendees.map((a) => [a.email, a.status, a.mail]), [['ola@eksempel.no', 'invited', 'sent'], ['per@eksempel.no', 'invited', 'sent']]);
  assert.ok(ev.attendees.every((a) => !('rsvp' in a)), 'svar-nonce sendes aldri ut');
  assert.equal(SKY.post.length, 2);
  const b = SKY.post.find((x) => x.til[0] === 'ola@eksempel.no');
  assert.equal(b.type, 'invitasjon');
  assert.equal(b.fra_navn, 'Kari');
  assert.equal(b.hendelse.tittel, 'Julebord');
  assert.match(b.hendelse.naar, /kl\. 18\.00–22\.00$/);
  assert.equal(b.hendelse.sted, 'Storgata 1, Oslo');
  assert.match(unfold(b.ics), /METHOD:REQUEST/);
  assert.match(unfold(b.ics), /SEQUENCE:0/);
  assert.match(unfold(b.ics), /UID:loc-[0-9a-f]{10}@nordlys/);
  assert.match(b.lenker.ja, /^https:\/\/lab\.eksempel\.no\/kalender\/svar\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{32}\?s=ja$/);
  const perSti = new URL(SKY.post.find((x) => x.til[0] === 'per@eksempel.no').lenker.ja).pathname;
  assert.notEqual(new URL(b.lenker.ja).pathname, perSti, 'ett token per gjest');

  // Svarsiden: GET endrer ingenting
  const sti = new URL(b.lenker.ja).pathname;
  const g = await app.request(`${sti}?s=ja`);
  assert.equal(g.status, 200);
  const html = await g.text();
  assert.match(html, /Julebord/); assert.match(html, /Trykk «Ja» for å sende svaret/);
  assert.match(g.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal((await call('GET', `/api/kalender/events/${id}`)).body.event.attendees[0].status, 'invited');
  // POST lagrer svaret
  const p = await app.request(sti, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 's=ja' });
  assert.equal(p.status, 200);
  assert.match(await p.text(), /Du har svart «Ja»/);
  const etter = (await call('GET', `/api/kalender/events/${id}`)).body.event;
  assert.equal(etter.attendees.find((a) => a.email === 'ola@eksempel.no').status, 'accepted');
  assert.ok(etter.attendees.find((a) => a.email === 'ola@eksempel.no').answeredAt);
  // «Legg til i kalender»
  const ics = await app.request(`${sti}/invite.ics`);
  assert.equal(ics.status, 200);
  assert.match(ics.headers.get('content-type'), /^text\/calendar/);
  assert.match(await ics.text(), /METHOD:PUBLISH/);
  // Ødelagt token
  assert.equal((await app.request(sti.replace(/.$/, (x) => (x === 'A' ? 'B' : 'A')))).status, 404);

  // Endring: ny REQUEST med høyere SEQUENCE og «endring» til alle som har fått den
  SKY.post.length = 0;
  const e1 = await call('PATCH', `/api/kalender/events/${id}`, { start: '19:00', end: '23:00' });
  assert.equal(e1.status, 200, e1.text);
  assert.equal(SKY.post.length, 2);
  assert.ok(SKY.post.every((x) => x.type === 'endring'));
  assert.match(unfold(SKY.post[0].ics), /SEQUENCE:1/);
  assert.match(unfold(SKY.post[0].ics), /PARTSTAT=ACCEPTED;RSVP=TRUE:mailto:ola@eksempel\.no/);
  // Lagring uten endring sender ingenting
  SKY.post.length = 0;
  await call('PATCH', `/api/kalender/events/${id}`, { note: 'Ta med godt humør' });
  assert.equal(SKY.post.length, 0);

  // Fjernet gjest: CANCEL bare til Per
  const now = (await call('GET', `/api/kalender/events/${id}`)).body.event;
  const r = await call('PATCH', `/api/kalender/events/${id}`, { attendees: now.attendees.filter((a) => a.email !== 'per@eksempel.no') });
  assert.equal(r.status, 200, r.text);
  assert.equal(SKY.post.length, 1);
  assert.equal(SKY.post[0].type, 'avlysning');
  assert.deepEqual(SKY.post[0].til, ['per@eksempel.no']);
  const cu = unfold(SKY.post[0].ics);
  assert.match(cu, /METHOD:CANCEL/); assert.match(cu, /SEQUENCE:2/); assert.ok(!cu.includes('ola@eksempel.no'));
  // Pers lenke virker ikke lenger
  assert.equal((await app.request(perSti)).status, 404);

  // Sletting: CANCEL til de gjenværende
  SKY.post.length = 0;
  assert.equal((await call('DELETE', `/api/kalender/events/${id}`)).status, 200);
  for (let i = 0; i < 50 && !SKY.post.length; i++) await new Promise((res) => setTimeout(res, 10));
  assert.equal(SKY.post[0]?.type, 'avlysning');
  assert.deepEqual(SKY.post[0].til, ['ola@eksempel.no']);
  assert.match(unfold(SKY.post[0].ics), /STATUS:CANCELLED/);
  assert.equal((await app.request(sti)).status, 404, 'svarlenken virker ikke etter avlysning');
});

test('utboks: midlertidig feil gir nytt forsøk i bakgrunnen, og «Send på nytt» til én gjest', async () => {
  koble(); SKY.post.length = 0;
  SKY.svar = () => ({ status: 502, body: { sendt: false, grunn: 'midlertidig_feil' } });
  const date = addDays(TODAY, 11);
  const c = await call('POST', '/api/kalender/events', { title: 'Kino', date, start: '18:00', end: '20:00', calendar: 'privat', attendees: [{ email: 'kø@eksempel.no' }, { email: 'b@eksempel.no' }] });
  const id = encodeURIComponent(c.body.event.id);
  const inv = await call('POST', `/api/kalender/events/${id}/invite`, { only: ['b@eksempel.no'] });
  assert.equal(inv.status, 200, inv.text);
  assert.equal(inv.body.sent.length, 1);
  assert.equal(inv.body.sent[0].mail, 'queued');
  assert.match(inv.body.text, /1 venter/);
  assert.equal(inv.body.attendees.find((a) => a.email === 'kø@eksempel.no').status, 'pending', 'bare den valgte gjesten');
  const ut = (await call('GET', '/api/kalender/outbox')).body.items[0];
  assert.equal(ut.status, 'queued'); assert.equal(ut.attempts, 1); assert.equal(ut.via, 'cloud');
  // Ikke før ventetiden er ute
  assert.equal(await provUtboksen(Date.now()), 0);
  SKY.svar = () => ({ status: 200, body: { sendt: true } });
  assert.equal(await provUtboksen(Date.now() + 2 * 60_000), 1);
  const ut2 = (await call('GET', '/api/kalender/outbox')).body.items[0];
  assert.equal(ut2.status, 'sent'); assert.equal(ut2.attempts, 2);
  const a = (await call('GET', `/api/kalender/events/${id}`)).body.event.attendees.find((x) => x.email === 'b@eksempel.no');
  assert.equal(a.mail, 'sent'); assert.equal(a.mailText, 'Sendt');
  // Permanent feil prøves ikke igjen
  SKY.svar = () => ({ status: 400, body: { error: 'invalid_request', error_description: 'lenkene må peke på en av adressene til serveren' } });
  const f = await call('POST', `/api/kalender/events/${id}/invite`, { only: ['kø@eksempel.no'] });
  assert.equal(f.body.failed.length, 1);
  assert.match(f.body.failed[0].error, /lenkene må peke/);
  assert.match(f.body.failed[0].error, /PUBLIC_URL/, 'sier hva eieren kan gjøre');
  assert.ok(f.body.manuell[0].lenke, 'lenken å dele selv');
  // Skjold Post er ikke satt opp i Skjold Cloud: sagt rett ut, med hva eieren kan gjøre i stedet.
  SKY.svar = () => ({ status: 200, body: { sendt: false, grunn: 'ikke_satt_opp' } });
  const g = await call('POST', `/api/kalender/events/${id}/invite`, { only: ['kø@eksempel.no'] });
  assert.equal(g.body.ok, false);
  assert.match(g.body.error, /^Skjold Post er ikke satt opp i Skjold Cloud/);
  assert.match(g.body.error, /SKJOLD_EPOST_SMTP_URL/);
  SKY.svar = () => ({ status: 200, body: { sendt: true } });
});

test('påminnelse på e-post: til gjester som har sagt ja, én gang per forekomst', async () => {
  koble(); SKY.post.length = 0;
  const date = addDays(TODAY, 12);
  const c = await call('POST', '/api/kalender/events', { title: 'Tannlege', date, start: '09:00', end: '10:00', calendar: 'privat', emailReminder: '1h',
    attendees: [{ email: 'ja@eksempel.no' }, { email: 'nei@eksempel.no' }] });
  assert.equal(c.status, 201, c.text);
  assert.equal(c.body.event.emailReminder, '1h');
  assert.equal((await call('POST', '/api/kalender/events', { title: 'x', date, start: '09:00', calendar: 'privat', emailReminder: '5m' })).status, 400);
  const id = encodeURIComponent(c.body.event.id);
  await call('POST', `/api/kalender/events/${id}/invite`, {});
  const lenke = (adr) => new URL(SKY.post.find((x) => x.til[0] === adr).lenker.ja).pathname;
  await app.request(lenke('ja@eksempel.no'), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 's=ja' });
  await app.request(lenke('nei@eksempel.no'), { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 's=nei' });
  SKY.post.length = 0;
  const start = Date.parse(c.body.event.start);
  assert.equal(await sendPaminnelser(start - 2 * 3600_000), 0, 'for tidlig');
  assert.equal(await sendPaminnelser(start - 30 * 60_000), 1);
  assert.equal(SKY.post.length, 1);
  assert.equal(SKY.post[0].type, 'paminnelse');
  assert.deepEqual(SKY.post[0].til, ['ja@eksempel.no']);
  assert.equal(SKY.post[0].hendelse.om, 'om 30 minutter');
  assert.ok(!SKY.post[0].ics, 'påminnelsen er vanlig e-post');
  assert.equal(await sendPaminnelser(start - 20 * 60_000), 0, 'ikke to ganger');
});
