// Deling med gjest uten konto (src/gjest.js) og e-posten fra det felles Skjold-oppsettet (SKJOLD_EPOST_*).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { loadConfig, lesEpostUrl } from '../src/config.js';
import { buildApp } from '../src/app.js';
import { createUser, newSession } from '../src/auth.js';
import { gjestMail } from '../src/mail.js';
import { maskerIp, gjestTillatt, UGYLDIG } from '../src/gjest.js';

let app, dir, smtp, eierTok, docId, annenDoc;
const H = t => ({ authorization: 'Bearer ' + t });
const brev = [];

// En liten SMTP-server som tar imot alt (bare for testen, uten TLS på 127.0.0.1).
function startSmtp() {
  return new Promise(ok => {
    smtp = createServer(s => {
      let data = false, buf = '';
      s.write('220 test ESMTP\r\n');
      s.on('data', d => {
        buf += d.toString('utf8');
        while (true) {
          if (data) {
            const i = buf.indexOf('\r\n.\r\n');
            if (i < 0) return;
            brev.push(buf.slice(0, i)); buf = buf.slice(i + 5); data = false; s.write('250 OK\r\n');
            continue;
          }
          const i = buf.indexOf('\r\n');
          if (i < 0) return;
          const linje = buf.slice(0, i); buf = buf.slice(i + 2);
          const k = linje.slice(0, 4).toUpperCase();
          if (k === 'EHLO' || k === 'HELO') s.write('250-test\r\n250 8BITMIME\r\n');
          else if (k === 'DATA') { data = true; s.write('354 Go\r\n') }
          else if (k === 'QUIT') { s.write('221 Bye\r\n'); s.end() }
          else s.write('250 OK\r\n');
        }
      });
    }).listen(0, '127.0.0.1', () => ok(smtp.address().port));
  });
}

before(async () => {
  const port = await startSmtp();
  dir = mkdtempSync(join(tmpdir(), 'kobling-gjest-'));
  const cfg = loadConfig({
    KOBLING_DATA: dir, KOBLING_ADMIN_EMAIL: 'admin@test.no', KOBLING_ADMIN_PASSWORD: 'hemmelig', KOBLING_PUBLIC_URL: 'https://skriv.eksempel.no', SMTP_HOST: '',
    SKJOLD_EPOST_SMTP_URL: `smtp://127.0.0.1:${port}`, SKJOLD_EPOST_FRA: 'Skjold <ikke-svar@eksempel.no>', SKJOLD_EPOST_SVAR_TIL: 'post@eksempel.no'
  });
  app = await buildApp(cfg, { background: false, compile: async () => ({ ok: true, pdf: Buffer.from('%PDF-1.5'), ms: 1 }) });
  const eier = createUser(app.db, { email: 'eier@eksempel.no', name: 'Ella Eier' });
  eierTok = newSession(app.db, eier.id);
  const ny = title => app.inject({ method: 'POST', url: '/api/docs', headers: H(eierTok), payload: { doc: { title, blocks: [] } } }).then(r => r.json().id);
  docId = await ny('Labrapport <b>3</b>');
  annenDoc = await ny('Hemmelig');
});
after(async () => { await app.close(); smtp.close(); rmSync(dir, { recursive: true, force: true }) });

const inviter = (email, extra = {}) => app.inject({ method: 'POST', url: `/api/docs/${docId}/invites`, headers: H(eierTok), payload: { email, role: 'Kan redigere', message: 'Se på figur 2, takk!', ...extra } }).then(r => r.json());
const nokkel = url => url.split('/g/')[1];
const post = (url, payload, headers = {}) => app.inject({ method: 'POST', url, payload, headers });
const apne = async (url, navn) => {
  const r = await post('/api/gjest/apne', { nokkel: nokkel(url), navn });
  return { r, cookie: (r.headers['set-cookie'] || '').split(';')[0] };
};

test('e-postoppsettet leses fra SKJOLD_EPOST_SMTP_URL', () => {
  assert.deepEqual(lesEpostUrl('smtps://ikke-svar%40eksempel.no:p%40ss@smtp.eksempel.no', '', 'post@eksempel.no'), {
    host: 'smtp.eksempel.no', port: 465, sec: 'tls', user: 'ikke-svar@eksempel.no', pass: 'p@ss', from: 'Skjold <ikke-svar@eksempel.no>', replyTo: 'post@eksempel.no', kilde: 'skjold-epost'
  });
  assert.equal(lesEpostUrl('smtp://bruker:x@smtp.eksempel.no').sec, 'starttls');
  assert.equal(lesEpostUrl('smtp://bruker:x@smtp.eksempel.no').port, 587);
  assert.equal(lesEpostUrl('smtp://bruker:x@smtp.eksempel.no').from, '', 'uten FRA og uten e-post som brukernavn sendes ingenting');
  assert.equal(lesEpostUrl('smtp://localhost:25').sec, 'none');
  assert.equal(lesEpostUrl('https://eksempel.no'), null);
  assert.equal(lesEpostUrl(''), null);
});

test('malen: mørk, escapet, med ren tekst og uten linjeskift i emnet', () => {
  const m = gjestMail({ fra: 'Ella\nEier', tittel: 'Rapport <script>', rolle: 'Kan kommentere', url: 'https://skriv.eksempel.no/g/abc.def', melding: 'Hei & takk', utloper: Date.UTC(2027, 0, 15) });
  assert.equal(m.subject, 'Ella Eier har delt «Rapport <script>» med deg');
  assert.ok(!m.html.includes('<script>'));
  assert.ok(m.html.includes('Rapport &lt;script&gt;'));
  assert.ok(m.html.includes('Hei &amp; takk'));
  assert.ok(m.html.includes('#0B0B0C') && m.html.includes('#D9A441') && m.html.includes('color-scheme'));
  assert.ok(!/<svg|<img|<script/i.test(m.html));
  assert.match(m.text, /Du kan se og kommentere\./);
  assert.match(m.text, /Åpne: https:\/\/skriv\.eksempel\.no\/g\/abc\.def/);
  assert.match(m.text, /Du trenger ingen konto/);
  assert.match(m.text, /Lenken virker til 15\. januar 2027/);
});

test('invitasjonen sendes på e-post med HTML og ren tekst, fra Skjold-avsenderen', async () => {
  const st = (await app.inject({ method: 'GET', url: '/api/epost', headers: H(eierTok) })).json();
  assert.deepEqual(st, { oppsett: 'smtp', fra: 'Skjold <ikke-svar@eksempel.no>' });
  const r = await inviter('gjest@eksempel.no');
  assert.deepEqual(r.email, { sent: true, via: 'smtp' });
  assert.match(r.url, /^https:\/\/skriv\.eksempel\.no\/g\/[\w-]+\.[\w-]+$/);
  const b = brev.at(-1);
  assert.match(b, /From: Skjold <ikke-svar@eksempel\.no>/);
  assert.match(b, /Reply-To: post@eksempel\.no/);
  assert.match(b, /To: gjest@eksempel\.no/);
  assert.match(b, /multipart\/alternative/);
  assert.match(b, /text\/plain/);
  assert.match(b, /text\/html/);
  assert.equal(r.invitasjon.status, 'invitert');
});

test('gjesten skriver navnet sitt og kommer bare til det ene dokumentet', async () => {
  const r = await inviter('kari@eksempel.no', { sendMail: false });
  const info = (await post('/api/gjest/info', { nokkel: nokkel(r.url) })).json();
  assert.deepEqual(info, { tjeneste: 'skriv', tittel: 'Labrapport <b>3</b>', type: 'dokument', eier: 'Ella Eier', rolle: 'Kan redigere', utloper: info.utloper });
  assert.ok(info.utloper > Date.now() + 29 * 864e5 && info.utloper < Date.now() + 31 * 864e5, 'standard 30 dager');
  assert.equal((await apne(r.url, '')).r.statusCode, 400);
  assert.equal((await apne(r.url, 'x'.repeat(61))).r.statusCode, 400);
  const { r: ok, cookie } = await apne(r.url, '  Kari   Gjest ');
  assert.deepEqual(ok.json(), { til: '/?doc=' + docId });
  assert.match(ok.headers['set-cookie'], /skjold_gjest=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=\d+/);
  const g = { cookie };
  const me = (await app.inject({ method: 'GET', url: '/api/me', headers: g })).json().user;
  assert.equal(me.name, 'Kari Gjest', 'navnet vises i sanntidssamarbeidet');
  assert.equal(me.role, 'gjest');
  const liste = (await app.inject({ method: 'GET', url: '/api/docs', headers: g })).json();
  assert.deepEqual(liste.map(d => [d.id, d.role]), [[docId, 'Kan redigere']]);
  assert.equal((await app.inject({ method: 'GET', url: '/api/docs/' + docId, headers: g })).json().role, 'Kan redigere');
  assert.equal((await app.inject({ method: 'GET', url: '/api/docs/' + annenDoc, headers: g })).statusCode, 404);
  // Alt utenfor dokumentet er stengt
  assert.equal((await app.inject({ method: 'POST', url: '/api/docs', headers: g, payload: { doc: { title: 'x' } } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: `/api/docs/${docId}/invites`, headers: g, payload: { email: 'a@eksempel.no' } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'PUT', url: '/api/me', headers: g, payload: { name: 'Admin' } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'GET', url: '/api/admin/users', headers: g })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: `/api/docs/${docId}/send`, headers: g, payload: { to: 'a@eksempel.no' } })).statusCode, 403);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/docs/' + docId, headers: g })).statusCode, 403);
  assert.equal((await app.inject({ method: 'POST', url: '/api/compile', headers: g, payload: { tex: '\\documentclass{article}\\begin{document}x\\end{document}' } })).statusCode, 200);
  // Eieren ser navnet og «Åpnet»
  const inv = (await app.inject({ method: 'GET', url: `/api/docs/${docId}/invitasjoner`, headers: H(eierTok) })).json().invitasjoner.find(i => i.email === 'kari@eksempel.no');
  assert.equal(inv.navn, 'Kari Gjest');
  assert.equal(inv.status, 'apnet');
  // Trekk tilbake: økten og lenken slutter å virke med en gang
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/invitasjoner/' + inv.id, headers: g })).statusCode, 403);
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/invitasjoner/' + inv.id, headers: H(eierTok) })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/docs/' + docId, headers: g })).statusCode, 401);
  const etter = await post('/api/gjest/info', { nokkel: nokkel(r.url) });
  assert.equal(etter.statusCode, 410);
  assert.equal(etter.json().error, UGYLDIG);
  const logg = app.db.prepare('SELECT hva, ip FROM invitasjon_logg WHERE invitasjon_id = ? ORDER BY id').all(inv.id).map(l => l.hva);
  assert.deepEqual(logg, ['apnet', 'fjernet']);
});

test('nøkkelen er bundet til e-post, dokument og utløp, og signaturen sjekkes', async () => {
  const r = await inviter('per@eksempel.no', { sendMail: false, dager: 3 });
  const [data, sig] = nokkel(r.url).split('.');
  const p = JSON.parse(Buffer.from(data, 'base64url').toString());
  assert.equal(p.s, 'skriv');
  assert.equal(p.r, docId);
  assert.equal(p.e.length, 16);
  const forfalsk = endring => Buffer.from(JSON.stringify({ ...p, ...endring })).toString('base64url') + '.' + sig;
  for (const n of [forfalsk({ r: annenDoc }), forfalsk({ x: p.x + 864e3 }), forfalsk({ e: '0000000000000000' }), data + '.' + sig.slice(0, -2) + 'AA', 'tull', ''])
    assert.equal((await post('/api/gjest/info', { nokkel: n })).statusCode, 410, n);
  // Utløpt invitasjon
  app.db.prepare('UPDATE invitasjoner SET utloper = ? WHERE email = ?').run(Date.now() - 1000, 'per@eksempel.no');
  assert.equal((await post('/api/gjest/info', { nokkel: nokkel(r.url) })).statusCode, 410);
});

test('send på nytt, glem meg og grenser', async () => {
  const r = await inviter('lise@eksempel.no', { sendMail: false });
  const send = () => app.inject({ method: 'POST', url: `/api/invitasjoner/${r.invitasjon.id}/send`, headers: H(eierTok), payload: { message: 'Påminnelse' } });
  assert.deepEqual((await send()).json().email, { sent: true, via: 'smtp' });
  for (let i = 0; i < 4; i++) await send();
  assert.equal((await send()).statusCode, 429, 'høyst 5 ganger i døgnet');
  const { cookie } = await apne(r.url, 'Lise');
  assert.equal((await post('/api/gjest/glem', {}, { cookie })).statusCode, 200);
  assert.equal((await app.inject({ method: 'GET', url: '/api/docs/' + docId, headers: { cookie } })).statusCode, 401);
  // Høyst 10 åpninger per invitasjon i timen
  let sist;
  for (let i = 0; i < 10; i++) sist = (await apne(r.url, 'Lise')).r.statusCode;
  assert.equal(sist, 429);
  // Feil nøkler: høyst 20 per IP i timen (testene over har brukt noen)
  const koder = [];
  for (let i = 0; i < 21; i++) koder.push((await post('/api/gjest/info', { nokkel: 'feil.feil' })).statusCode);
  assert.equal(koder[0], 410);
  assert.equal(koder.at(-1), 429);
});

test('siden gjesten lander på, og små hjelpere', async () => {
  const side = await app.inject({ method: 'GET', url: '/g/' + 'a'.repeat(300) + '.' + 'b'.repeat(43) });
  assert.equal(side.statusCode, 200);
  assert.match(side.headers['content-type'], /text\/html/);
  assert.equal(side.headers['referrer-policy'], 'no-referrer');
  assert.match(side.body, /Navnet ditt/);
  assert.equal(maskerIp('192.168.1.20'), '192.168.1.x');
  assert.equal(maskerIp('::ffff:10.0.0.7'), '10.0.0.x');
  assert.equal(maskerIp('2001:db8:1:2::5'), '2001:db8:1:x');
  assert.equal(gjestTillatt('GET', '/api/docs/abc'), true);
  assert.equal(gjestTillatt('DELETE', '/api/docs/abc'), false);
  assert.equal(gjestTillatt('GET', '/api/admin/settings'), false);
  assert.equal(gjestTillatt('GET', '/sync/abc'), true);
});
