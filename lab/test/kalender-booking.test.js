// Booking-lenker: reglene, ledighetsberegningen (tid og dager, hele uker fredag–fredag, buffer, minste varsel, hvor langt frem),
// lenketokenet, passord, robotsperre (honningkrukke og tidssjekk), takstgrense, godkjenning med kalenderinvitasjon og kilden
// «Bookinger» i Kalender.
import './lib/day-clock.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-kal-booking-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-booking';
process.env.USER_NAME = 'Kari';
process.env.NODE_ENV = 'test';
process.env.MOCK_DATA = '1';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.OLLAMA_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const R = await import('../server/kalender/booking-regler.js');
const B = await import('../server/kalender/booking.js');
const { osloAt } = await import('../server/media/helpers.js');
const { osloDate } = await import('../server/dates/oslo.js');
const { q } = await import('../server/db.js');

const login = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'kari', password: 'testpassord1' }) });
const cookie = login.headers.get('set-cookie').split(';')[0];
async function call(method, path, body) {
  const r = await app.request(path, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  let json = null; try { json = JSON.parse(text); } catch { /* tekst */ }
  return { status: r.status, body: json, text };
}
/** Gjesten: skjema-POST uten innlogging, fra en gitt adresse. */
async function gjest(path, felt, { ip = '203.0.113.10', kapsel = '' } = {}) {
  const r = await app.request(path, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'cf-connecting-ip': ip, ...(kapsel ? { cookie: kapsel } : {}) }, body: new URLSearchParams(felt).toString() });
  return { status: r.status, text: await r.text(), headers: r.headers };
}

// Mandag 4. januar 2027 kl. 09.00 i Oslo.
const NA = osloAt('2027-01-04', '09:00');
const T = (d, hm) => osloAt(d, hm);

/* ---------------- Reglene ---------------- */

test('regler: standardverdier, kontroll og hele uker rundes til 7 netter', () => {
  const tid = R.normaliserRegler({ type: 'tid' }).regler;
  assert.deepEqual(tid, { type: 'tid', varighet: 30, ukedager: [1, 2, 3, 4, 5], fra: '09:00', til: '16:00', buffer: 0, minVarselTimer: 12, maksDagerFrem: 60 });
  assert.match(R.normaliserRegler({ type: 'tid', ukedager: [] }).error, /ukedag/);
  assert.match(R.normaliserRegler({ type: 'tid', fra: '09:00', til: '09:20', varighet: 30 }).error, /plass/);
  assert.match(R.normaliserRegler({ type: 'tid', fra: '9', til: '10:00' }).error, /klokkeslett/);
  assert.match(R.normaliserRegler({ type: 'tid', maksDagerFrem: 0 }).error, /langt frem/);
  assert.match(R.normaliserRegler({ type: 'hytte' }).error, /tid eller dager/);
  const uke = R.normaliserRegler({ type: 'dager', heleUker: true, minNetter: 3, maksNetter: 20 }).regler;
  assert.equal(uke.minNetter, 7);
  assert.equal(uke.maksNetter, 14);
  assert.equal(uke.byttedag, 5, 'fredag er standard byttedag');
  assert.match(R.normaliserRegler({ type: 'dager', minNetter: 5, maksNetter: 2 }).error, /Største lengde/);
  // PATCH: feltene som ikke er med, beholdes
  assert.equal(R.normaliserRegler({ buffer: 10 }, tid).regler.varighet, 30);
  assert.equal(R.reglerTekst(uke), 'Hele uker, fredag til fredag, 1 uke–2 uker');
  assert.equal(R.reglerTekst(tid), '30 minutter, mandag–fredag kl. 09.00–16.00');
});

test('opptatt: heldag (eksklusiv sluttdato) og hendelser med klokkeslett', () => {
  const o = R.opptattFra([{ allDay: true, date: '2027-01-10', end: '2027-01-12' }, { allDay: false, start: '2027-01-05T09:15:00.000Z', end: '2027-01-05T09:45:00.000Z' }], [{ start: 5, slutt: 9 }]);
  assert.deepEqual(o[0], { s: 5, e: 9 });
  assert.deepEqual(o.find((x) => x.s === T('2027-01-10', '00:00')), { s: T('2027-01-10', '00:00'), e: T('2027-01-12', '00:00') });
  assert.ok(o.some((x) => x.s === Date.parse('2027-01-05T09:15:00.000Z')));
});

/* ---------------- tid ---------------- */

const SAMTALE = R.normaliserRegler({ type: 'tid', varighet: 60, ukedager: [1, 2, 3, 4, 5], fra: '09:00', til: '12:00', buffer: 15, minVarselTimer: 2, maksDagerFrem: 3 }).regler;
// Tirsdag 10.15–10.45 er opptatt.
const OPPTATT = R.opptattFra([{ allDay: false, start: new Date(T('2027-01-05', '10:15')).toISOString(), end: new Date(T('2027-01-05', '10:45')).toISOString() }]);

test('ledighet (tid): minste varsel, buffer rundt opptatt, ukedager og hvor langt frem', () => {
  const l = R.ledighet(SAMTALE, OPPTATT, NA);
  assert.equal(l.type, 'tid');
  const tider = Object.fromEntries(l.dager.map((d) => [d.dato, d.tider.map((t) => t.tid)]));
  assert.deepEqual(tider['2027-01-04'], ['11:00'], 'i dag: bare tider minst 2 timer frem');
  assert.deepEqual(tider['2027-01-05'], ['09:00', '11:00'], 'tirsdag: 10.00 er opptatt; bufferen på 15 min rører akkurat ikke 09.00 og 11.00');
  assert.deepEqual(tider['2027-01-06'], ['09:00', '10:00', '11:00']);
  assert.equal(l.dager.at(-1).dato, '2027-01-07', 'høyst 3 dager frem');
  assert.ok(!JSON.stringify(l).includes('10:15'), 'gjesten ser ikke hva som er opptatt');
  // Med 30 min buffer blir 09.00 og 11.00 også opptatt.
  const l2 = R.ledighet({ ...SAMTALE, buffer: 30 }, OPPTATT, NA);
  assert.equal(l2.dager.find((d) => d.dato === '2027-01-05'), undefined);
});

test('forespørsel (tid): ledig tid godtas, opptatt, skjev tid, for tidlig og for langt frem avvises', () => {
  const ok = R.sjekkForesporsel(SAMTALE, OPPTATT, { start: new Date(T('2027-01-05', '09:00')).toISOString() }, NA);
  assert.deepEqual(ok, { ok: true, start: T('2027-01-05', '09:00'), slutt: T('2027-01-05', '10:00') });
  assert.match(R.sjekkForesporsel(SAMTALE, OPPTATT, { start: new Date(T('2027-01-05', '10:00')).toISOString() }, NA).error, /ikke ledig/);
  assert.match(R.sjekkForesporsel(SAMTALE, OPPTATT, { start: new Date(T('2027-01-05', '09:30')).toISOString() }, NA).error, /passer ikke/);
  assert.match(R.sjekkForesporsel(SAMTALE, OPPTATT, { start: new Date(T('2027-01-04', '10:00')).toISOString() }, NA).error, /minst 2 timer/);
  assert.match(R.sjekkForesporsel(SAMTALE, OPPTATT, { start: new Date(T('2027-01-11', '09:00')).toISOString() }, NA).error, /3 dager frem/);
  assert.match(R.sjekkForesporsel(SAMTALE, OPPTATT, { start: new Date(T('2027-01-09', '09:00')).toISOString() }, NA).error, /passer ikke/, 'lørdag er ikke med');
  assert.match(R.sjekkForesporsel(SAMTALE, OPPTATT, { start: 'tull' }, NA).error, /Velg en tid/);
});

/* ---------------- dager ---------------- */

const HYTTA = R.normaliserRegler({ type: 'dager', heleUker: true, byttedag: 5, minNetter: 7, maksNetter: 14, minVarselTimer: 0, maksDagerFrem: 40 }).regler;
// Uke 2 (fredag 15. til fredag 22. januar) er booket.
const BOOKET = R.opptattFra([], [{ start: T('2027-01-15', '15:00'), slutt: T('2027-01-22', '11:00') }]);

test('ledighet (hele uker fredag–fredag): booket uke er opptatt, nabouker ledige; buffer i dager', () => {
  const l = R.ledighet(HYTTA, BOOKET, NA);
  assert.deepEqual(l.uker.map((u) => [u.start, u.slutt, u.ledig]), [
    ['2027-01-08', '2027-01-15', true], ['2027-01-15', '2027-01-22', false], ['2027-01-22', '2027-01-29', true], ['2027-01-29', '2027-02-05', true],
    ['2027-02-05', '2027-02-12', true],
  ], 'fem uker innen 40 dager');
  assert.equal(l.uker[0].uke, 2);
  assert.equal(l.dager.find((d) => d.dato === '2027-01-15').ledig, false);
  assert.equal(l.dager.find((d) => d.dato === '2027-01-14').ledig, true, 'utreisedagen er ledig (natten før)');
  assert.equal(l.dager.find((d) => d.dato === '2027-01-22').ledig, true, 'samme dag som noen reiser, kan neste komme');
  const medBuffer = R.ledighet({ ...HYTTA, bufferDager: 1 }, BOOKET, NA);
  assert.deepEqual(medBuffer.uker.map((u) => u.ledig), [false, false, false, true, true], '1 dags buffer gjør naboukene for tette');
});

test('forespørsel (dager): bare fredag, bare hele uker, største lengde, opptatt og fritt antall netter', () => {
  assert.equal(R.sjekkForesporsel(HYTTA, BOOKET, { fra: '2027-01-08', netter: 7 }, NA).ok, true);
  const r = R.sjekkForesporsel(HYTTA, BOOKET, { fra: '2027-01-22', netter: 7 }, NA);
  assert.deepEqual([r.fra, r.til, r.start, r.slutt], ['2027-01-22', '2027-01-29', T('2027-01-22', '15:00'), T('2027-01-29', '11:00')]);
  assert.match(R.sjekkForesporsel(HYTTA, BOOKET, { fra: '2027-01-09', netter: 7 }, NA).error, /fredag/);
  assert.match(R.sjekkForesporsel(HYTTA, BOOKET, { fra: '2027-01-08', netter: 10 }, NA).error, /Største lengde|hele uker/);
  assert.match(R.sjekkForesporsel(HYTTA, BOOKET, { fra: '2027-01-08', netter: 14 }, NA).error, /opptatt/);
  assert.match(R.sjekkForesporsel(HYTTA, BOOKET, { fra: '2027-02-12', netter: 7 }, NA).error, /40 dager frem/);
  // Fritt antall netter (2–5), med en heldagshendelse søndag 10. januar. Den gjør nettene til lørdag og søndag opptatt
  // (natten regnes fra kl. 15 til kl. 11 dagen etter).
  const fri = R.normaliserRegler({ type: 'dager', minNetter: 2, maksNetter: 5, minVarselTimer: 0, maksDagerFrem: 30 }).regler;
  const o = R.opptattFra([{ allDay: true, date: '2027-01-10', end: '2027-01-11' }]);
  const l = R.ledighet(fri, o, NA);
  assert.ok(l.starter.includes('2027-01-07'), '7.–9. (2 netter) er ledig');
  assert.ok(!l.starter.includes('2027-01-08'), '8.–10. treffer søndag');
  assert.ok(l.starter.includes('2027-01-11'));
  assert.equal(l.dager.find((d) => d.dato === '2027-01-09').ledig, false);
  assert.equal(l.uker, undefined);
  assert.match(R.sjekkForesporsel(fri, o, { fra: '2027-01-07', netter: 1 }, NA).error, /Minste lengde er 2 netter/);
  assert.match(R.sjekkForesporsel(fri, o, { fra: '2027-01-08', netter: 2 }, NA).error, /opptatt/);
  assert.match(R.sjekkForesporsel(fri, o, { fra: '2027-01-03', netter: 2 }, NA).error, /vært/);
});

/* ---------------- Token og robotsperre ---------------- */

test('token: lenken er signert, en endret lenke virker ikke, ny lenke gjør den gamle ugyldig', async () => {
  const r = await call('POST', '/api/kalender/booking/sider', { tittel: 'Book en samtale', regler: { type: 'tid', minVarselTimer: 0 }, kalendere: ['ingen-kalender'] });
  assert.equal(r.status, 201);
  const s = r.body.side, token = s.sti.split('/').pop();
  assert.match(s.lenke, /^https:\/\/lab\.eksempel\.no\/book\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{22}$/);
  assert.equal(B.lesLenkeToken(token)?.id, s.id);
  const [slug, sig] = token.split('.');
  assert.equal(B.lesLenkeToken(`${slug}.${sig.slice(0, -1)}${sig.at(-1) === 'A' ? 'B' : 'A'}`), null);
  assert.equal(B.lesLenkeToken(`${slug}x.${sig}`), null);
  assert.equal(B.lesLenkeToken('tull'), null);
  const side = await app.request(s.sti);
  assert.equal(side.status, 200);
  assert.match(side.headers.get('content-security-policy'), /default-src 'none'/);
  assert.match(await side.text(), /Book en samtale/);
  const ny = await call('POST', `/api/kalender/booking/sider/${s.id}/ny-lenke`);
  assert.notEqual(ny.body.side.sti, s.sti);
  assert.equal((await app.request(s.sti)).status, 404, 'den gamle lenken virker ikke lenger');
  assert.equal((await app.request(ny.body.side.sti)).status, 200);
  assert.equal((await call('DELETE', `/api/kalender/booking/sider/${s.id}`)).status, 200);
});

test('skjematid: for raskt, for gammelt og forfalsket avvises', () => {
  const t = B.lagSkjemaTid('abc', 1_000_000_000_000);
  assert.equal(B.sjekkSkjemaTid('abc', t, 1_000_000_010_000), null);
  assert.match(B.sjekkSkjemaTid('abc', t, 1_000_000_001_000), /fort/);
  assert.match(B.sjekkSkjemaTid('abc', t, 1_000_000_000_000 + 3 * 3_600_000), /lenge/);
  assert.match(B.sjekkSkjemaTid('annen', t, 1_000_000_010_000), /på nytt/);
  assert.match(B.sjekkSkjemaTid('abc', t.replace(/^1/, '2'), 1_000_000_010_000), /på nytt/);
});

test('takstgrense: glidende vindu per nøkkel', () => {
  B._nullstillTakst();
  for (let i = 0; i < 3; i++) assert.equal(B.takstgrense('k', 3, 1000, 10 + i), false);
  assert.equal(B.takstgrense('k', 3, 1000, 20), true);
  assert.equal(B.takstgrense('k', 3, 1000, 1015), false, 'ute av vinduet igjen');
  assert.equal(B.takstgrense('annen', 3, 1000, 20), false);
});

/* ---------------- Hele flyten ---------------- */

test('flyt: passord, honningkrukke, forespørsel, godkjenning med invitasjon og kilden «Bookinger» i Kalender', async () => {
  B._nullstillTakst();
  const idag = osloDate();
  const r = await call('POST', '/api/kalender/booking/sider', { tittel: 'Book hytta', sted: 'Hytta, Eksempelvik', passord: 'hemmelig1', kalendere: ['ingen-kalender'],
    regler: { type: 'dager', minNetter: 2, maksNetter: 4, minVarselTimer: 0, maksDagerFrem: 30 } });
  assert.equal(r.status, 201);
  const s = r.body.side, sti = s.sti;
  assert.equal(s.passord, true);
  assert.equal(s.reglerTekst, '2–4 netter');

  // Passord
  const lukket = await (await app.request(sti)).text();
  assert.match(lukket, /type="password"/);
  assert.doesNotMatch(lukket, /kb-rute/, 'uten passord vises ikke ledigheten');
  assert.equal((await gjest(`${sti}/passord`, { passord: 'feil' })).status, 401);
  const inn = await gjest(`${sti}/passord`, { passord: 'hemmelig1' });
  assert.equal(inn.status, 303);
  const kapsel = inn.headers.get('set-cookie').split(';')[0];
  assert.match(inn.headers.get('set-cookie'), /HttpOnly/i);
  const apen = await (await app.request(sti, { headers: { cookie: kapsel } })).text();
  assert.match(apen, /kb-rute/);
  assert.match(apen, /name="nettside"/, 'honningkrukka finnes');

  // Valget: første ledige natt, 2 netter
  const fra = /<select name="valg"[^>]*><option value="(\d{4}-\d{2}-\d{2})"/.exec(apen)?.[1];
  assert.ok(fra >= idag);
  const t = B.lagSkjemaTid(s.id, Date.now() - 10_000);
  const felt = { valg: fra, netter: '2', navn: 'Ola Nordmann', epost: 'ola@eksempel.no', melding: 'Vi er fire', t };

  // Honningkrukka: samme kvittering, men ingenting lagres
  const robot = await gjest(sti, { ...felt, nettside: 'https://spam.eksempel.no' }, { kapsel });
  assert.equal(robot.status, 200);
  assert.equal(q('SELECT count(*) FROM kal_booking WHERE side_id=?').pluck().get(s.id), 0);
  // For raskt
  assert.match((await gjest(sti, { ...felt, t: B.lagSkjemaTid(s.id) }, { kapsel })).text, /for fort/);
  // Uten passordkapsel
  assert.equal((await gjest(sti, felt)).status, 401);

  // Ekte forespørsel
  const ok = await gjest(sti, felt, { kapsel });
  assert.equal(ok.status, 200);
  assert.match(ok.text, /Forespørselen er sendt/);
  const liste = await call('GET', '/api/kalender/booking/foresporsler');
  assert.equal(liste.body.venter, 1);
  const f = liste.body.foresporsler[0];
  assert.deepEqual([f.navn, f.epost, f.status, f.fra, f.netter], ['Ola Nordmann', 'ola@eksempel.no', 'venter', fra, 2]);
  // Samme netter kan ikke bookes to ganger mens den første venter
  assert.match((await gjest(sti, { ...felt, epost: 'per@eksempel.no' }, { kapsel, ip: '203.0.113.11' })).text, /opptatt|Velg en startdato/);

  // Godkjenning: kalenderinvitasjon (demodata: utboksen fører den) og hendelsen i Kalender
  const g = await call('POST', `/api/kalender/booking/foresporsler/${f.id}/godkjenn`);
  assert.equal(g.status, 200);
  assert.equal(g.body.foresporsel.status, 'godkjent');
  assert.equal(g.body.epost.status, 'sent');
  const ut = q("SELECT * FROM mail44_outbox WHERE event_id=? ORDER BY id DESC").get(`booking-${f.id}`);
  assert.equal(ut.to_addr, 'ola@eksempel.no');
  assert.match(ut.ics, /METHOD:REQUEST/);
  assert.match(ut.ics.replace(/\r\n[ \t]/g, ''), /UID:booking-\d+@skjold-kalender/);
  assert.match(ut.ics, /DTSTART;VALUE=DATE:/);
  const kal = await call('GET', `/api/kalender?from=${fra}&to=${fra}`);
  const ev = kal.body.events.find((e) => e.source === 'booking');
  assert.ok(ev, 'bookingen vises i Kalender');
  assert.match(ev.title, /Book hytta · Ola Nordmann/);

  // Avlysning gir CANCEL
  const a = await call('POST', `/api/kalender/booking/foresporsler/${f.id}/avlys`);
  assert.equal(a.body.foresporsel.status, 'avlyst');
  assert.match(q("SELECT ics FROM mail44_outbox WHERE event_id=? ORDER BY id DESC").get(`booking-${f.id}`).ics, /METHOD:CANCEL/);
  assert.equal((await call('POST', `/api/kalender/booking/foresporsler/${f.id}/godkjenn`)).status, 409);
});

test('auto-godkjenning og takstgrense per adresse', async () => {
  B._nullstillTakst();
  const r = await call('POST', '/api/kalender/booking/sider', { tittel: 'Book en samtale', autoGodkjenn: true, kalendere: ['ingen-kalender'],
    regler: { type: 'tid', varighet: 30, ukedager: [1, 2, 3, 4, 5, 6, 7], fra: '08:00', til: '20:00', minVarselTimer: 0, maksDagerFrem: 14 } });
  const s = r.body.side;
  const html = await (await app.request(s.sti)).text();
  const tider = [...html.matchAll(/name="valg" value="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(tider.length > 6);
  const send = (i, ip = '198.51.100.7') => gjest(s.sti, { valg: tider[i], navn: `Gjest ${i}`, epost: `gjest${i}@eksempel.no`, t: B.lagSkjemaTid(s.id, Date.now() - 5000) }, { ip });
  const f = await send(0);
  assert.match(f.text, /Bookingen er bekreftet/);
  assert.equal(q("SELECT status FROM kal_booking WHERE side_id=? AND navn='Gjest 0'").pluck().get(s.id), 'godkjent');
  for (let i = 1; i < 5; i++) assert.equal((await send(i)).status, 200);
  assert.equal((await send(5)).status, 429, 'sjette forespørsel fra samme adresse på ti minutter');
  assert.equal((await send(5, '198.51.100.8')).status, 200, 'en annen adresse slipper til');
  // Eierens API er bare for innloggede, og bare egne sider
  assert.equal((await app.request('/api/kalender/booking/sider')).status, 401);
  assert.equal((await call('PATCH', '/api/kalender/booking/sider/finnes-ikke', { tittel: 'x' })).status, 404);
  assert.equal((await call('PATCH', `/api/kalender/booking/sider/${s.id}`, { aktiv: false })).body.side.aktiv, false);
  assert.match(await (await app.request(s.sti)).text(), /stengt/);
});
