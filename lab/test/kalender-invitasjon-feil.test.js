// Kalenderinvitasjoner som ikke kan sendes på e-post: SMTP for hele serveren (SKJOLD_EPOST_SMTP_URL, som Bilder og Drive),
// feilmeldinger som sier hva som er galt og hva eieren kan gjøre, og en ekte SMTP-økt mot en liten testserver på 127.0.0.1.
import './lib/day-clock.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-kal-feil-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-kalfeil';
process.env.USER_NAME = 'Kari';
process.env.NODE_ENV = 'test';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.OLLAMA_URL;
delete process.env.SKJOLD_EPOST_SMTP_URL;
delete process.env.SKJOLD_EPOST_FRA;
delete process.env.SKJOLD_EPOST_SVAR_TIL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const { serverSmtp, utsendingStatus, transport, forklarSmtpFeil, forklarCloudFeil, sendKalenderEpost, _setServerSmtp, IKKE_KLAR } = await import('../server/kalender/utsending.js');
const { osloDate } = await import('../server/dates/oslo.js');
const { setUserCfg } = await import('../server/settings.js');
const { OWNER } = await import('../server/db.js');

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
const medEnv = async (vars, fn) => {
  const gammel = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  for (const [k, v] of Object.entries(vars)) { if (v == null) delete process.env[k]; else process.env[k] = v; }
  try { return await fn(); } finally { for (const [k, v] of Object.entries(gammel)) { if (v == null) delete process.env[k]; else process.env[k] = v; } }
};
after(() => _setServerSmtp(null));

/* ---------------- Oppsettet fra miljøet ---------------- */

test('SKJOLD_EPOST_SMTP_URL: smtps og smtp, prosent-koding, avsender fra brukernavnet og tydelige feil', () => {
  assert.deepEqual(serverSmtp({}), { oppsett: null, feil: '' });
  const a = serverSmtp({ SKJOLD_EPOST_SMTP_URL: 'smtps://ikke-svar%40eksempel.no:hemmelig%2Fpass@smtp.eksempel.no', SKJOLD_EPOST_FRA: 'Skjold Lab <ikke-svar@eksempel.no>', SKJOLD_EPOST_SVAR_TIL: 'post@eksempel.no' }).oppsett;
  assert.deepEqual(a, { host: 'smtp.eksempel.no', port: 465, tls: true, user: 'ikke-svar@eksempel.no', pass: 'hemmelig/pass', from: 'ikke-svar@eksempel.no', fromName: 'Skjold Lab', replyTo: 'post@eksempel.no' });
  const b = serverSmtp({ SKJOLD_EPOST_SMTP_URL: 'smtp://ola%40eksempel.no:pw@smtp.eksempel.no' }).oppsett;
  assert.equal(b.port, 587); assert.equal(b.tls, false); assert.equal(b.from, 'ola@eksempel.no'); assert.equal(b.fromName, 'Skjold');
  assert.match(serverSmtp({ SKJOLD_EPOST_SMTP_URL: 'https://smtp.eksempel.no' }).feil, /må starte med smtps:\/\/ .* eller smtp:\/\//);
  assert.match(serverSmtp({ SKJOLD_EPOST_SMTP_URL: 'smtps://bruker:pw@smtp.eksempel.no' }).feil, /SKJOLD_EPOST_FRA mangler/);
  assert.match(serverSmtp({ SKJOLD_EPOST_SMTP_URL: 'smtps://bruker:pw@smtp.eksempel.no', SKJOLD_EPOST_FRA: 'Skjold' }).feil, /SKJOLD_EPOST_FRA er ikke en gyldig avsender/);
  assert.match(serverSmtp({ SKJOLD_EPOST_SMTP_URL: 'smtps://a b@' }).feil, /ikke en gyldig adresse/);
});

test('status: uten oppsett sier hva eieren kan gjøre; ugyldig variabel og halvferdig egen SMTP nevnes', async () => {
  assert.equal(transport('kari'), null);
  const s = (await call('GET', '/api/kalender/invitasjon-status')).body;
  assert.equal(s.klar, false);
  assert.equal(s.melding, IKKE_KLAR);
  for (const ord of ['Innstillinger → Tilkoblinger → E-post', 'SKJOLD_EPOST_SMTP_URL', 'Skjold Cloud']) assert.ok(s.melding.includes(ord), ord);
  await medEnv({ SKJOLD_EPOST_SMTP_URL: 'smtps://bruker:pw@smtp.eksempel.no' }, async () => {
    const m = (await call('GET', '/api/kalender/invitasjon-status')).body.melding;
    assert.match(m, /^E-post er ikke satt opp på serveren: SKJOLD_EPOST_FRA mangler/);
  });
  // Halvferdig egen SMTP: bare server fylt inn.
  setUserCfg(OWNER, { smtp_host: 'smtp.eksempel.no' });
  try {
    assert.equal(transport(OWNER), null);
    assert.match(utsendingStatus(OWNER).melding, /^E-post er ikke satt opp: E-post \(SMTP\) under Innstillinger → Tilkoblinger → E-post mangler brukernavn og app-passord\./);
  } finally { setUserCfg(OWNER, { smtp_host: '' }); }
});

/* ---------------- Hele flyten med SMTP på serveren ---------------- */

test('SMTP på serveren: invitasjonen sendes «Kari via Skjold» fra serverens adresse, med .ics og svarlenker', async () => {
  const sendt = [];
  _setServerSmtp(async (m) => { sendt.push(m); return { ok: true }; });
  await medEnv({ SKJOLD_EPOST_SMTP_URL: 'smtps://ikke-svar%40eksempel.no:pw@smtp.eksempel.no:465', SKJOLD_EPOST_FRA: 'Skjold <ikke-svar@eksempel.no>' }, async () => {
    assert.equal(transport('kari'), 'server-smtp');
    const st = (await call('GET', '/api/kalender/invitasjon-status')).body;
    assert.deepEqual([st.klar, st.via], [true, 'server-smtp']);
    assert.match(st.melding, /ikke-svar@eksempel\.no \(SMTP på serveren\)/);
    const c = await call('POST', '/api/kalender/events', { title: 'Middag', date: addDays(TODAY, 5), start: '18:00', end: '20:00', calendar: 'privat', attendees: [{ email: 'ola@eksempel.no', name: 'Ola' }] });
    assert.equal(c.status, 201, c.text);
    const inv = await call('POST', `/api/kalender/events/${encodeURIComponent(c.body.event.id)}/invite`, {});
    assert.equal(inv.status, 200, inv.text);
    assert.equal(inv.body.ok, true, JSON.stringify(inv.body));
    assert.deepEqual(inv.body.sent.map((x) => [x.to, x.via, x.mail]), [['ola@eksempel.no', 'server-smtp', 'sent']]);
    assert.deepEqual(inv.body.manuell, []);
    assert.equal(sendt.length, 1);
    assert.match(sendt[0].raw, /^From: Kari via Skjold <ikke-svar@eksempel\.no>$/m);
    assert.match(sendt[0].raw, /^To: <ola@eksempel\.no>$/m);
    assert.match(sendt[0].raw, /text\/calendar; method=REQUEST/);
    assert.match(sendt[0].raw, /filename="invite\.ics"/);
  });
});

test('SMTP på serveren feiler: invitasjonen lagres, feilen sier hva som er galt, og lenken kan deles', async () => {
  _setServerSmtp(async () => { throw Object.assign(new Error('Feil brukernavn eller app-passord (SMTP 535)'), { midlertidig: false }); });
  await medEnv({ SKJOLD_EPOST_SMTP_URL: 'smtps://ikke-svar%40eksempel.no:pw@smtp.eksempel.no:465' }, async () => {
    const c = await call('POST', '/api/kalender/events', { title: 'Kino', date: addDays(TODAY, 6), start: '18:00', end: '20:00', calendar: 'privat', attendees: [{ email: 'per@eksempel.no' }] });
    const inv = await call('POST', `/api/kalender/events/${encodeURIComponent(c.body.event.id)}/invite`, {});
    assert.equal(inv.status, 200, inv.text);
    assert.equal(inv.body.ok, false);
    assert.match(inv.body.error, /app-passord/);
    assert.equal(inv.body.attendees[0].mail, 'failed');
    assert.equal(inv.body.manuell.length, 1);
    assert.match(inv.body.manuell[0].lenke, /^https:\/\/lab\.eksempel\.no\/kalender\/svar\//);
    const ut = (await call('GET', '/api/kalender/outbox')).body.items[0];
    assert.deepEqual([ut.status, ut.via, ut.attempts], ['failed', 'server-smtp', 1], 'permanent feil prøves ikke igjen');
  });
});

/* ---------------- Feilene forklart ---------------- */

test('forklarSmtpFeil og forklarCloudFeil: hva som er galt og hva eieren kan gjøre', () => {
  const conf = { host: 'smtp.eksempel.no', port: 587, from: 'kari@eksempel.no' };
  assert.match(forklarSmtpFeil(Object.assign(new Error('x'), { code: 'ENOTFOUND' }), 'smtp', conf), /^Fikk ikke kontakt med SMTP-serveren din smtp\.eksempel\.no:587: fant ikke vertsnavnet \(ENOTFOUND\).*Innstillinger → Tilkoblinger → E-post/);
  assert.match(forklarSmtpFeil(Object.assign(new Error('x'), { code: 'ECONNREFUSED' }), 'server-smtp', conf), /tilkoblingen ble nektet.*SKJOLD_EPOST_SMTP_URL/);
  assert.match(forklarSmtpFeil(Object.assign(new Error('Feil brukernavn eller app-passord (SMTP 535)'), { steg: 'auth', smtp: 535 }), 'smtp', conf), /godtok ikke brukernavnet eller passordet \(SMTP 535\)\. Gmail, iCloud og Outlook krever et app-passord/);
  assert.match(forklarSmtpFeil(Object.assign(new Error('x'), { steg: 'fra', smtp: 553 }), 'server-smtp', conf), /godtok ikke avsenderen kari@eksempel\.no.*Rett SKJOLD_EPOST_FRA/);
  assert.match(forklarSmtpFeil(Object.assign(new Error('x'), { steg: 'til', smtp: 550 }), 'smtp', conf, 'ola@eksempel.no'), /Mottakeren ola@eksempel\.no ble avvist/);
  assert.match(forklarSmtpFeil(Object.assign(new Error('x'), { utenTls: true }), 'server-smtp', conf), /tilbyr ikke STARTTLS/);
  assert.match(forklarCloudFeil(null).tekst, /ikke koblet til Skjold Cloud/);
  assert.match(forklarCloudFeil({ status: 200, data: { sendt: false, grunn: 'ikke_satt_opp' } }).tekst, /Skjold Post er ikke satt opp i Skjold Cloud.*SKJOLD_EPOST_SMTP_URL/);
  assert.match(forklarCloudFeil({ status: 401, data: { error: 'invalid_client' } }).tekst, /Koble Skjoldlab fra og til igjen/);
  assert.deepEqual([forklarCloudFeil({ status: 429, data: {} }).midlertidig, forklarCloudFeil({ status: 502, data: { grunn: 'midlertidig_feil' } }).midlertidig, forklarCloudFeil({ status: 0, data: {} }).midlertidig], [true, true, true]);
  assert.equal(forklarCloudFeil({ status: 400, data: { error_description: 'ics må være en VCALENDAR med METHOD:REQUEST' } }).midlertidig, false);
});

/* ---------------- Ekte SMTP-økt mot en testserver ---------------- */

/** En liten SMTP-server på 127.0.0.1 uten TLS (lokal videresender er lov uten STARTTLS). auth: 'login+plain' | 'plain' | 'avvis'. */
async function smtpServer(auth) {
  const logg = [];
  const srv = createServer((s) => {
    let buf = '', data = false, melding = '';
    s.write('220 test ESMTP\r\n');
    s.on('data', (d) => {
      buf += d.toString('utf8');
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data) { if (line === '.') { data = false; logg.push({ melding }); s.write('250 OK\r\n'); } else melding += `${line}\n`; continue; }
        logg.push(line);
        if (/^EHLO/i.test(line)) s.write(`250-test\r\n250 AUTH ${auth === 'plain' ? 'PLAIN' : 'LOGIN PLAIN'}\r\n`);
        else if (/^AUTH PLAIN /i.test(line)) s.write(auth === 'avvis' ? '535 5.7.8 Bad credentials\r\n' : '235 OK\r\n');
        else if (/^AUTH LOGIN/i.test(line)) s.write('334 VXNlcm5hbWU6\r\n');
        else if (logg.at(-2) === 'AUTH LOGIN') s.write('334 UGFzc3dvcmQ6\r\n');
        else if (logg.at(-3) === 'AUTH LOGIN') s.write(auth === 'avvis' ? '535 5.7.8 Username and Password not accepted\r\n' : '235 OK\r\n');
        else if (/^MAIL FROM/i.test(line)) s.write('250 OK\r\n');
        else if (/^RCPT TO/i.test(line)) s.write(/avvist@/.test(line) ? '550 5.1.1 No such user\r\n' : '250 OK\r\n');
        else if (/^DATA/i.test(line)) { data = true; s.write('354 Go\r\n'); }
        else if (/^QUIT/i.test(line)) s.end('221 Bye\r\n');
        else s.write('500 ?\r\n');
      }
    });
    s.on('error', () => {});
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, logg, lukk: () => new Promise((r) => srv.close(r)) };
}

test('ekte SMTP-økt: AUTH PLAIN når serveren bare tilbyr den, avvist innlogging og avvist mottaker forklares', async () => {
  _setServerSmtp(null);
  const data = { fraNavn: 'Kari', tittel: 'Lunsj', naar: 'fredag kl. 12.00', gjester: [] };
  const ok = await smtpServer('plain');
  try {
    await medEnv({ SKJOLD_EPOST_SMTP_URL: `smtp://ikke-svar%40eksempel.no:pw@127.0.0.1:${ok.port}` }, async () => {
      const r = await sendKalenderEpost('kari', { type: 'invitasjon', to: 'ola@eksempel.no', eventId: 'e1', data, ics: 'BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nEND:VCALENDAR\r\n', method: 'REQUEST' });
      assert.deepEqual([r.status, r.via], ['sent', 'server-smtp'], JSON.stringify(r));
      assert.ok(ok.logg.includes(`AUTH PLAIN ${Buffer.from('\0ikke-svar@eksempel.no\0pw').toString('base64')}`));
      assert.ok(ok.logg.includes('MAIL FROM:<ikke-svar@eksempel.no>'));
      assert.match(ok.logg.find((x) => x.melding)?.melding ?? '', /^From: Kari via Skjold <ikke-svar@eksempel\.no>$/m);
      const avvist = await sendKalenderEpost('kari', { type: 'invitasjon', to: 'avvist@eksempel.no', eventId: 'e1', data });
      assert.equal(avvist.status, 'failed');
      assert.match(avvist.error, /^Mottakeren avvist@eksempel\.no ble avvist av SMTP-serveren på serveren \(SMTP 550\)/);
    });
  } finally { await ok.lukk(); }
  const nei = await smtpServer('avvis');
  try {
    await medEnv({ SKJOLD_EPOST_SMTP_URL: `smtp://ikke-svar%40eksempel.no:feil@127.0.0.1:${nei.port}` }, async () => {
      const r = await sendKalenderEpost('kari', { type: 'invitasjon', to: 'ola@eksempel.no', eventId: 'e2', data });
      assert.equal(r.status, 'failed', 'feil passord prøves ikke igjen');
      assert.match(r.error, /godtok ikke brukernavnet eller passordet \(SMTP 535\).*app-passord.*SKJOLD_EPOST_SMTP_URL/);
      assert.ok(nei.logg.includes('AUTH LOGIN'));
    });
  } finally { await nei.lukk(); }
  // Ingen server på porten: midlertidig, prøves igjen.
  const tom = await smtpServer('plain'); const port = tom.port; await tom.lukk();
  await medEnv({ SKJOLD_EPOST_SMTP_URL: `smtp://a%40eksempel.no:pw@127.0.0.1:${port}` }, async () => {
    const r = await sendKalenderEpost('kari', { type: 'invitasjon', to: 'ola@eksempel.no', eventId: 'e3', data });
    assert.equal(r.status, 'queued');
    assert.match(r.error, /Fikk ikke kontakt med SMTP-serveren på serveren 127\.0\.0\.1:\d+: tilkoblingen ble nektet \(ECONNREFUSED\)/);
  });
});
