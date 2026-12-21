// Tester for Stack per bolig: nett-reglene (CIDR), /api/bolig/ping, hjerteslaget med boligen og videresendingsregelen.
// Kjør med: node --test test/*.test.js
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn: realSpawn } = require('node:child_process');
const { gyldigNett, iNett, privatIp, lokalForesporsel, lagPing } = require('../bolig');
const { createCloud, createRoutes, lokaleNett, nettAv } = require('../cloud');
const { skalVidere, siden } = require('../public/bolig.js');

const SECRET = 'hemmelig-server-secret';
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { if (await fn()) return; await wait(10) }
  throw new Error('tidsavbrudd');
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'stack-bolig-'));

// Falsk forespørsel og falskt svar for pingen.
const req = (ip, { method = 'GET', headers = {} } = {}) => ({ method, headers, socket: { remoteAddress: ip } });
function res() {
  const r = { status: 0, headers: {}, body: '' };
  r.writeHead = (s, h) => { r.status = s; Object.assign(r.headers, h); return r };
  r.end = b => { r.body = b || '' };
  r.json = () => JSON.parse(r.body);
  return r;
}
const HJEM = 'https://hjem.skjold-lab.com';
const ping = lagPing({ bolig: () => ({ id: 'bol_abc123def456', navn: 'Hytta', nett: ['203.0.113.0/24'] }), opphav: () => [HJEM, 'https://sky.eksempel.no'] });
const kjør = (r, p = '/api/bolig/ping') => { const s = res(); const tatt = ping(r, s, p); return { tatt, ...s, json: s.json } };

test('CIDR: gyldige og ugyldige nett', () => {
  for (const n of ['192.168.1.0/24', '10.0.0.0/8', '0.0.0.0/0', '192.168.1.20/32', 'fd00::/64', '::1/128', '2001:db8::/32']) assert.equal(gyldigNett(n), true, n);
  for (const n of ['', 'ikke-et-nett', '192.168.1.0', '192.168.1.0/33', '256.1.1.1/24', '192.168.1/24', 'fd00::/129', '::ffff:1.2.3.4/96', 'g::/64', '192.168.1.0/24/1'])
    assert.equal(gyldigNett(n), false, n);
  assert.equal(iNett('192.168.1.77', '192.168.1.0/24'), true);
  assert.equal(iNett('::ffff:192.168.1.77', '192.168.1.0/24'), true, 'IPv4 via IPv6-socket');
  assert.equal(iNett('192.168.2.1', '192.168.1.0/24'), false);
  assert.equal(iNett('fd00::1234', 'fd00::/64'), true);
  assert.equal(iNett('fd01::1', 'fd00::/64'), false);
  assert.equal(nettAv('192.168.1.20', 24), '192.168.1.0/24');
  assert.equal(nettAv('10.20.30.40', 16), '10.20.0.0/16');
});

test('private adresser: hjemmenett ja, offentlige og Tailscale nei', () => {
  for (const ip of ['192.168.1.20', '10.0.0.5', '172.16.0.1', '172.31.255.1', '127.0.0.1', '::1', 'fd12::1', 'fe80::1', '::ffff:192.168.1.5']) assert.equal(privatIp(ip.replace(/^::ffff:/, '')), true, ip);
  for (const ip of ['203.0.113.10', '8.8.8.8', '172.32.0.1', '100.100.1.1', '2001:db8::1', '']) assert.equal(privatIp(ip), false, ip);
});

test('ping: svarer fra privat IP, med bare id og navn', () => {
  const r = kjør(req('192.168.1.50'));
  assert.equal(r.tatt, true);
  assert.equal(r.status, 200);
  assert.deepEqual(r.json(), { ok: true, bolig: 'bol_abc123def456', navn: 'Hytta' });
  assert.equal(r.headers['Cache-Control'], 'no-store');
  assert.equal(r.headers['Access-Control-Allow-Origin'], undefined, 'uten Origin: ingen CORS');
  assert.equal(kjør(req('::ffff:10.0.0.9')).status, 200);
  assert.equal(kjør(req('192.168.1.50'), '/api/annet').tatt, false, 'andre stier går videre');
});

test('ping: offentlig IP, tunnelen og offentlig X-Forwarded-For får 404', () => {
  assert.equal(kjør(req('8.8.8.8')).status, 404);
  assert.equal(kjør(req('100.100.1.1')).status, 404);
  assert.equal(kjør(req('127.0.0.1', { headers: { 'cf-connecting-ip': '192.168.1.5' } })).status, 404, 'via tunnelen');
  assert.equal(kjør(req('127.0.0.1', { headers: { 'cf-ray': 'abc' } })).status, 404);
  assert.equal(kjør(req('172.17.0.1', { headers: { 'x-forwarded-for': '8.8.8.8, 192.168.1.1' } })).status, 404, 'proxy på hjemmenettet med offentlig klient');
  assert.equal(kjør(req('172.17.0.1', { headers: { 'x-forwarded-for': '192.168.1.9' } })).status, 200);
  assert.equal(kjør(req('8.8.8.8', { headers: { 'x-forwarded-for': '192.168.1.9' } })).status, 404, 'hodet kan ikke gjøre en offentlig socket lokal');
  // Boligens eget nett teller som lokalt, selv om det er offentlige adresser
  assert.equal(kjør(req('203.0.113.77')).status, 200);
  assert.equal(lokalForesporsel(req('203.0.113.77'), []), false);
  assert.equal(JSON.stringify(kjør(req('8.8.8.8')).json()).includes('Hytta'), false, 'ingenting om boligen utenfra');
});

test('ping: CORS bare til Skjold Cloud, og OPTIONS med Private Network Access', () => {
  const ok = kjør(req('192.168.1.50', { headers: { origin: HJEM } }));
  assert.equal(ok.status, 200);
  assert.equal(ok.headers['Access-Control-Allow-Origin'], HJEM);
  assert.equal(ok.headers.Vary, 'Origin');
  assert.equal(ok.headers['Access-Control-Allow-Credentials'], undefined);
  assert.equal(kjør(req('192.168.1.50', { headers: { origin: 'https://sky.eksempel.no' } })).headers['Access-Control-Allow-Origin'], 'https://sky.eksempel.no', 'opphav fra konfig');
  const ond = kjør(req('192.168.1.50', { headers: { origin: 'https://ond.eksempel.no' } }));
  assert.equal(ond.status, 403);
  assert.equal(ond.headers['Access-Control-Allow-Origin'], undefined);
  assert.equal(kjør(req('192.168.1.50', { headers: { origin: 'http://hjem.skjold-lab.com' } })).status, 403, 'http er et annet opphav');

  const pre = kjør(req('192.168.1.50', { method: 'OPTIONS', headers: { origin: HJEM, 'access-control-request-method': 'GET', 'access-control-request-private-network': 'true' } }));
  assert.equal(pre.status, 204);
  assert.equal(pre.headers['Access-Control-Allow-Origin'], HJEM);
  assert.equal(pre.headers['Access-Control-Allow-Private-Network'], 'true');
  assert.equal(pre.headers['Access-Control-Allow-Methods'], 'GET');
  assert.equal(pre.body, '');
  assert.equal(kjør(req('192.168.1.50', { method: 'OPTIONS', headers: { origin: 'https://ond.eksempel.no' } })).status, 403);
  assert.equal(kjør(req('8.8.8.8', { method: 'OPTIONS', headers: { origin: HJEM } })).status, 404);
  assert.equal(kjør(req('192.168.1.50', { method: 'POST' })).status, 405);
});

test('videresending: bare via tunnelen, bare ved IP-treff i en annen bolig, og aldri i løkke', () => {
  const her = (id, grunn = 'ip', valgt = null) => ({ bolig: { id, navn: 'X' }, grunn, valgt });
  const T = { viaTunnel: true };
  assert.equal(skalVidere(her('bol_hytta'), 'bol_hjem', T), 'bol_hytta');
  assert.equal(skalVidere(her('bol_hytta'), 'bol_hjem', { viaTunnel: false }), '', 'lokal tilgang');
  assert.equal(skalVidere(her('bol_hjem'), 'bol_hjem', T), '', 'du er alt her');
  for (const g of ['delt-ip', 'sist', 'standard', 'nyest', 'ingen']) assert.equal(skalVidere(her('bol_hytta', g), 'bol_hjem', T), '', g);
  assert.equal(skalVidere(her('bol_hytta', 'ip', 'bol_hjem'), 'bol_hjem', T), '', 'du valgte denne selv');
  assert.equal(skalVidere(her('bol_hytta', 'ip', 'bol_annen'), 'bol_hjem', T), 'bol_hytta');
  assert.equal(skalVidere(her('bol_hytta'), 'bol_hjem', { ...T, sendt: true }), '', 'nettopp sendt (cookie)');
  assert.equal(skalVidere(her('bol_hytta'), 'bol_hjem', { ...T, bli: true }), '', '?bli');
  assert.equal(skalVidere(her('bol_hytta'), '', T), '', 'denne boligen er ikke meldt ennå');
  assert.equal(skalVidere(null, 'bol_hjem', T), '');
  assert.equal(skalVidere({ grunn: 'ip', bolig: null }, 'bol_hjem', T), '');
  const naa = 1_800_000_000_000;
  assert.equal(siden(naa / 1000 - 30, naa), 'sett nå');
  assert.equal(siden(naa / 1000 - 300, naa), 'sett for 5 min siden');
  assert.equal(siden(0, naa), 'aldri sett');
});

test('lokale nett: fra nettverkskortene og DOCKER_HOST_IP, uten Docker, Tailscale og localhost', () => {
  const kort = {
    lo: [{ family: 'IPv4', internal: true, address: '127.0.0.1', cidr: '127.0.0.1/8' }],
    eth0: [{ family: 'IPv4', internal: false, address: '192.168.1.20', cidr: '192.168.1.20/24' }, { family: 'IPv6', internal: false, address: 'fe80::1', cidr: 'fe80::1/64' }],
    docker0: [{ family: 'IPv4', internal: false, address: '172.17.0.1', cidr: '172.17.0.1/16' }],
    tailscale0: [{ family: 'IPv4', internal: false, address: '100.101.102.103', cidr: '100.101.102.103/32' }]
  };
  assert.deepEqual(lokaleNett([], kort), ['192.168.1.0/24']);
  assert.deepEqual(lokaleNett(['10.0.5.9'], kort), ['192.168.1.0/24', '10.0.5.0/24']);
  assert.deepEqual(lokaleNett(['172.18.0.2', 'nas.lan', ''], {}), []);
});

// Falsk Skjold Cloud for hjerteslaget og boligene.
async function fakeCloud() {
  const calls = [];
  const srv = http.createServer((rq, rs) => {
    const c = []; rq.on('data', d => c.push(d));
    rq.on('end', () => {
      const raw = Buffer.concat(c).toString(), body = raw ? JSON.parse(raw) : null;
      calls.push({ method: rq.method, url: rq.url, headers: rq.headers, body });
      let r = { ok: true };
      if (rq.url === '/api/cloud/pair/auto') r = { server_id: 'srv_abc', server_secret: SECRET, account: { sub: 'u1', email: 'ola@eksempel.no' }, remote: { enabled: false } };
      if (rq.method === 'PUT' && rq.url === '/api/cloud/servers/srv_abc') r = { ok: true, bolig: { id: 'bol_abc123def456', navn: (body.bolig && body.bolig.navn) || 'Skjold Stack' } };
      if (rq.url === '/api/cloud/servers/srv_abc/boliger') r = { boliger: [{ id: 'bol_abc123def456', navn: 'Hjemme', sett: 1 }, { id: 'bol_hytta0000000', navn: 'Hytta', sett: 2 }], denne: 'bol_abc123def456', velger: 'https://hjem.skjold-lab.com/stack?velg=1' };
      rs.writeHead(200, { 'content-type': 'application/json' }); rs.end(JSON.stringify(r));
    });
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  return { url: 'http://127.0.0.1:' + srv.address().port, calls, puts: () => calls.filter(c => c.method === 'PUT'), close: () => new Promise(r => srv.close(r)) };
}
const kort = { eth0: [{ family: 'IPv4', internal: false, address: '192.168.1.20', cidr: '192.168.1.20/24' }] };
const lag = (dir, url, extra = {}) => createCloud({ dataDir: dir, env: { SKJOLD_CLOUD_URL: url, SKJOLD_CLOUD_KEY: 'skk_testnokkel1234567890', ...(extra.env || {}) },
  log: () => {}, port: 7575, retryMs: 30, retryMaxMs: 200, localHost: () => '', grensesnitt: kort, ...extra.valg });

test('hjerteslaget sender boligen (STED hjem → «Hjemme») og lagrer id-en fra svaret', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const c = lag(tmp(), fc.url, { valg: { sted: 'hjem', hjerteslagMs: 40 } }); t.after(() => c.stop());
  await c.start();
  const parAuto = fc.calls.find(x => x.url === '/api/cloud/pair/auto');
  assert.deepEqual(parAuto.body.bolig, { navn: 'Hjemme', nett: ['192.168.1.0/24'] });
  await until(() => fc.puts().length >= 3);   // første med en gang, så hvert hjerteslag
  assert.deepEqual(fc.puts()[0].body.bolig, { navn: 'Hjemme', nett: ['192.168.1.0/24'] });
  assert.equal(fc.puts()[0].headers.authorization, 'Basic ' + Buffer.from('srv_abc:' + SECRET).toString('base64'));
  await until(() => c.bolig().id === 'bol_abc123def456');
  const b = c.status().bolig;
  assert.equal(b.navn, 'Hjemme'); assert.equal(b.kilde, 'sted'); assert.deepEqual(b.forslag, ['192.168.1.0/24']);
  assert.equal(JSON.stringify(c.status()).includes(SECRET), false);
});

test('navnet: innstillingene foran STACK_BOLIG foran STED, og ugyldig nett avvises', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const dir = tmp();
  const c = lag(dir, fc.url, { env: { STACK_BOLIG: 'Leiligheten' }, valg: { sted: 'hjem', hjerteslagMs: 0 } }); t.after(() => c.stop());
  await c.start();
  assert.equal(c.bolig().lokaltNavn, 'Leiligheten'); assert.equal(c.bolig().kilde, 'env');
  const api = createRoutes(c);
  const kall = async (metode, sti, kropp) => {
    const r = res(), rq = Object.assign(require('node:stream').Readable.from([Buffer.from(JSON.stringify(kropp))]), { method: metode, headers: { 'content-type': 'application/json', host: 'x' } });
    await api(rq, r, sti); return r;
  };
  const feil = await kall('PUT', '/api/cloud/bolig', { nett: ['192.168.1.0/24', '999.1.1.1/24'] });
  assert.equal(feil.status, 400);
  assert.match(feil.json().error, /CIDR/);
  const ok = await kall('PUT', '/api/cloud/bolig', { navn: '  Hytta <i>  ', nett: '192.168.50.0/24, fd00::/64' });
  assert.equal(ok.status, 200);
  assert.equal(ok.json().bolig.lokaltNavn, 'Hytta i', 'tegn som < og > fjernes');
  assert.deepEqual(ok.json().bolig.nett, ['192.168.50.0/24', 'fd00::/64']);
  assert.equal(ok.json().bolig.egneNett, true);
  // Meldt til Skjold Cloud med en gang
  assert.deepEqual(fc.puts().at(-1).body.bolig, { navn: 'Hytta i', nett: ['192.168.50.0/24', 'fd00::/64'] });
  // Lagret på disk: ny start husker det
  const c2 = lag(dir, fc.url, { valg: { hjerteslagMs: 0 } }); t.after(() => c2.stop());
  assert.equal(c2.bolig().lokaltNavn, 'Hytta i'); assert.equal(c2.bolig().kilde, 'innstillinger');
  // Tomt navn og tomme nett: tilbake til STACK_BOLIG og nettene Stack finner selv
  await c.setBolig({ navn: '', nett: [] });
  assert.equal(c.bolig().lokaltNavn, 'Leiligheten'); assert.deepEqual(c.bolig().nett, ['192.168.1.0/24']);
});

test('boligene hentes fra Skjold Cloud med servernøkkelen og huskes litt', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const c = lag(tmp(), fc.url, { valg: { hjerteslagMs: 0 } }); t.after(() => c.stop());
  assert.deepEqual(await c.boliger(), { boliger: [], denne: '', velger: '' }, 'ikke koblet');
  await c.start();
  const d = await c.boliger();
  assert.equal(d.boliger.length, 2); assert.equal(d.denne, 'bol_abc123def456'); assert.match(d.velger, /\/stack\?velg=1$/);
  await c.boliger();
  const get = fc.calls.filter(x => x.url === '/api/cloud/servers/srv_abc/boliger');
  assert.equal(get.length, 1, 'huskes i 30 s');
  assert.equal(get[0].headers.authorization, 'Basic ' + Buffer.from('srv_abc:' + SECRET).toString('base64'));
});

test('reserve-modus (hytta med kopi) sender ingen hjerteslag', async t => {
  const fc = await fakeCloud(); t.after(fc.close);
  const c = lag(tmp(), fc.url, { valg: { reserve: true, sted: 'hytta', hjerteslagMs: 20 } }); t.after(() => c.stop());
  await c.start(); await wait(80);
  assert.equal(fc.puts().length, 0);
  assert.equal(c.bolig().lokaltNavn, 'Hytta');
});

test('server.js: /api/bolig/ping svarer før innloggingen, /api/stack/boliger uten Skjold Cloud', async t => {
  const dir = tmp();
  const port = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)) }) });
  const env = { ...process.env, PORT: String(port), DATA_DIR: dir, STACK_BOLIG: 'Hjemme', SKJOLD_RESERVE_STED: 'hjem', CLOUDFLARED_BIN: '/finnes/ikke' };
  delete env.SKJOLD_CLOUD_KEY;
  env.SKJOLD_CLOUD_URL = HJEM;
  delete env.STACK_BOLIG_OPPHAV;
  const child = realSpawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { env, stdio: 'ignore' });
  t.after(() => child.kill('SIGTERM'));
  const u = 'http://127.0.0.1:' + port;
  let r;
  await until(async () => { try { r = await fetch(u + '/api/bolig/ping', { headers: { origin: HJEM } }); return true } catch (e) { return false } }, 8000);
  assert.equal(r.status, 200);
  assert.equal((await fetch(u + '/api/bolig/ping', { headers: { origin: 'https://annen.example.org' } })).status, 403);
  assert.deepEqual(await r.json(), { ok: true, bolig: '', navn: 'Hjemme' });
  assert.equal(r.headers.get('access-control-allow-origin'), HJEM);
  assert.equal(r.headers.get('x-skjold-sted'), null, 'pingen sier ikke noe om stedet');
  const pre = await fetch(u + '/api/bolig/ping', { method: 'OPTIONS', headers: { origin: HJEM, 'access-control-request-private-network': 'true' } });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get('access-control-allow-private-network'), 'true');
  assert.equal((await fetch(u + '/api/bolig/ping', { headers: { 'cf-ray': 'x', 'cf-connecting-ip': '8.8.8.8' } })).status, 404, 'via tunnelen');
  const b = await (await fetch(u + '/api/stack/boliger')).json();
  assert.equal(b.koblet, false); assert.deepEqual(b.boliger, []); assert.equal(b.denne.navn, 'Hjemme');
});
