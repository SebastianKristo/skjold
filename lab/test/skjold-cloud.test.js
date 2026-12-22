// Skjold Cloud (server/cloud/) mot en falsk Skjold Cloud: kobling med kode (én kode for begge, start og poll), kobling med nøkkel
// (auto, ett kall for begge), reserve mot en eldre Skjold Cloud uten `servers`, adressene (PUT), Kalender av/på, koble fra,
// admin-krav, at ingen hemmelighet når frontend, at «/» går til /kalender/ på Kalenders vertsnavn (KALENDER_HOST), og statusen for appene
// (GET /api/admin/cloud/status med app-token, «Send adressene nå» med grense).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-cloud-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-cloud';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.LOCAL_URL = 'http://192.168.1.20:3000';
process.env.SKJOLD_TAILSCALE_URL = 'http://homelab.tailnet-eksempel.ts.net:3000';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const cloud = await import('../server/cloud/kobling.js');
const appStatus = await import('../server/cloud/status.js');
const { kv, OWNER } = await import('../server/db.js');
const { createUser } = await import('../server/auth/session.js');
const tunnel = await import('../server/cloud/tunnel.js');
import { EventEmitter } from 'node:events';
/** Falsk cloudflared: husker tokenet og om den er stoppet. */
const startet = [];
tunnel._setSpawn((cmd, args, opts) => {
  const c = new EventEmitter();
  c.stderr = new EventEmitter();
  c.kill = () => { c.drept = true; };
  startet.push({ cmd, args, token: opts.env.TUNNEL_TOKEN, c });
  return c;
});

/* ---------------- Den falske Skjold Cloud ---------------- */
const NOKKEL = 'skk_testnokkel1234567890ABCDEF';
// gammel: oppfører seg som en Skjold Cloud fra før `servers` (leser bare feltene øverst og svarer uten `servers`).
const F = { kall: [], servere: new Map(), koder: new Map(), godkjent: new Set(), auto5xx: 0, n: 0, tunnel: false, gammel: false };
const hemmelighet = (id) => `sks_hemmelig_${id}_9f8e7d6c5b4a`;
function falskCloud(url, init = {}) {
  const u = new URL(url), body = init.body ? JSON.parse(init.body) : null, auth = init.headers?.authorization ?? '';
  F.kall.push({ metode: init.method, sti: u.pathname, body, auth });
  const svar = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
  assert.equal(u.origin, 'https://cloud.eksempel.no', 'Skjoldlab skal bare snakke med den valgte Skjold Cloud');
  const nyServer = (b) => {
    const id = `srv_${++F.n}abc`;
    F.servere.set(id, { kind: b.kind, name: b.name, urls: b.urls, instans: b.instance_id });
    return { server_id: id, server_secret: hemmelighet(id), oidc: null, account: { sub: 'sub1', email: 'eier@eksempel.no', name: 'Eier' },
      remote: F.tunnel ? { enabled: true, hostname: 'lab-hjemme.skjold-lab.com', url: 'https://lab-hjemme.skjold-lab.com', tunnel_id: 't1', tunnel_token: 'tunnel-token-hemmelig' } : { enabled: false } };
  };
  const liste = !F.gammel && Array.isArray(body?.servers) ? body.servers : null;
  if (u.pathname === '/api/cloud/pair/start' && liste) {
    F.koder.set('dc_begge', liste);
    return svar({ device_code: 'dc_begge', user_code: 'BEGG-ODE3', verification_uri: 'https://cloud.eksempel.no/koble', verification_uri_complete: 'https://cloud.eksempel.no/koble?kode=BEGG-ODE3', expires_in: 600, interval: 3,
      servers: liste.map((x) => ({ kind: x.kind, name: x.name, instance_id: x.instance_id })) });
  }
  if (u.pathname === '/api/cloud/pair/start') {
    if (!['skjold-lab', 'skjold-kalender'].includes(body.kind)) return svar({ error: 'invalid_request' }, 400);
    const dc = `dc_${body.kind}`, kode = body.kind === 'skjold-lab' ? 'LABK-ODE1' : 'KALK-ODE2';
    F.koder.set(dc, body);
    return svar({ device_code: dc, user_code: kode, verification_uri: 'https://cloud.eksempel.no/koble', verification_uri_complete: `https://cloud.eksempel.no/koble?kode=${kode}`, expires_in: 600, interval: 3 });
  }
  if (u.pathname === '/api/cloud/pair/poll') {
    const b = F.koder.get(body.device_code);
    if (!b) return svar({ error: 'expired_token' }, 400);
    if (!F.godkjent.has(body.device_code)) return svar({ error: 'authorization_pending' }, 428);
    F.koder.delete(body.device_code);
    return svar(Array.isArray(b) ? { servers: b.map((x) => ({ kind: x.kind, instance_id: x.instance_id, ...nyServer(x) })) } : nyServer(b));
  }
  if (u.pathname === '/api/cloud/pair/auto') {
    if (auth !== `Bearer ${NOKKEL}`) return svar({ error: 'invalid_client' }, 401);
    if (F.auto5xx > 0) { F.auto5xx--; return svar({ error: 'unavailable' }, 503); }
    return svar(liste ? { servers: liste.map((x) => ({ kind: x.kind, instance_id: x.instance_id, ...nyServer(x) })) } : nyServer(body));
  }
  const m = /^\/api\/cloud\/servers\/(srv_[a-z0-9]+)(\/remote)?$/.exec(u.pathname);
  if (m) {
    const srv = F.servere.get(m[1]);
    if (!srv || auth !== `Basic ${Buffer.from(`${m[1]}:${hemmelighet(m[1])}`).toString('base64')}`) return svar({ error: 'invalid_client' }, 401);
    if (m[2]) {
      if (!body?.enabled) return svar({ enabled: false });
      const vert = srv.kind === 'skjold-kalender' ? 'kalender.skjold-lab.com' : 'lab.skjold-lab.com';
      return svar({ enabled: true, hostname: vert, url: `https://${vert}${srv.kind === 'skjold-kalender' ? '/kalender/' : ''}`, tunnel_id: `t_${m[1]}`, tunnel_token: `tunnel-token-${m[1]}` });
    }
    if (init.method === 'PUT') { Object.assign(srv, { name: body.name, urls: body.urls, version: body.version }); return svar({ ok: true, server_id: m[1] }); }
    if (init.method === 'DELETE') { F.servere.delete(m[1]); return svar({ ok: true }); }
  }
  return svar({ error: 'finnes ikke' }, 404);
}
cloud._setCloudFetch(falskCloud);
test.after(() => cloud._setCloudFetch(null));

/* ---------------- Innlogging ---------------- */
const login = async (username, password) => {
  const r = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password }) });
  assert.equal(r.status, 200);
  return r.headers.get('set-cookie').split(';')[0];
};
const adminCookie = await login('sebastian', 'testpassord1');
createUser({ username: 'kari', password: 'karipassord1', role: 'bruker', name: 'Kari' });
const brukerCookie = await login('kari', 'karipassord1');
const A = async (path, method = 'GET', body, cookie = adminCookie) => {
  const r = await app.request(`/api/admin/cloud${path}`, { method, headers: { cookie, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await r.text();
  return { status: r.status, text, body: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};
/** Ingen hemmelighet i noe svar til nettleseren. */
const utenHemmeligheter = (text) => {
  assert.ok(!/sks_/.test(text), 'server_secret sendes aldri til frontend');
  assert.ok(!text.includes(NOKKEL), 'koblingsnøkkelen sendes aldri til frontend');
  assert.ok(!text.includes('tunnel-token'), 'tunnel-tokenet sendes aldri til frontend');
  assert.ok(!/dc_(skjold|begge)/.test(text), 'device_code blir på serveren');
};

beforeEach(async () => {
  tunnel.stoppAlle();
  startet.length = 0;
  delete process.env.SKJOLD_ADRESSE;
  cloud._nullstillCloud();
  appStatus._nullstillAppStatus();
  kv.del(OWNER, 'skjold_cloud');
  Object.assign(F, { kall: [], koder: new Map(), godkjent: new Set(), auto5xx: 0, tunnel: false, gammel: false });
  F.servere.clear();
});

test('bare admin med økt: uinnlogget 401, vanlig bruker 403', async () => {
  assert.equal((await A('', 'GET', undefined, '')).status, 401);
  for (const [sti, metode, body] of [['', 'GET'], ['/pair', 'POST'], ['/key', 'PUT', { key: NOKKEL }], ['', 'DELETE'], ['/report', 'POST'], ['/settings', 'PUT', { kalender: false }]]) {
    assert.equal((await A(sti, metode, body, brukerCookie)).status, 403, `${metode} ${sti}`);
  }
  assert.equal(F.kall.length, 0, 'ingenting sendes til Skjold Cloud for en bruker som ikke er admin');
});

test('status før kobling: ikke koblet, Kalender på, adressene som skal sendes', async () => {
  const r = await A('');
  assert.equal(r.status, 200);
  assert.equal(r.body.koblet, false);
  assert.equal(r.body.kalender, true);
  assert.equal(r.body.cloudUrl, 'https://cloud.eksempel.no');
  const [lab, kal] = r.body.servere;
  assert.deepEqual([lab.kind, kal.kind], ['skjold-lab', 'skjold-kalender']);
  assert.deepEqual(lab.adresser, { remote: 'https://lab.eksempel.no', local: ['http://192.168.1.20:3000', 'http://homelab.tailnet-eksempel.ts.net:3000'] });
  assert.deepEqual(kal.adresser, { remote: 'https://lab.eksempel.no/kalender/', local: ['http://192.168.1.20:3000/kalender/', 'http://homelab.tailnet-eksempel.ts.net:3000/kalender/'] });
});

test('kode: én kode for begge, poll venter (428), godkjent gir begge koblingene, adressene meldes, ingen hemmeligheter ut', async () => {
  const s = await A('/pair', 'POST');
  assert.equal(s.status, 200);
  assert.equal(s.body.koder.length, 1, 'én kode for Skjoldlab og Kalender');
  const [kode] = s.body.koder;
  assert.equal(kode.kode, 'BEGG-ODE3');
  assert.deepEqual(kode.tjenester, ['lab', 'kalender']);
  assert.equal(kode.navn, 'Skjoldlab og Skjold Kalender');
  assert.equal(kode.lenke, 'https://cloud.eksempel.no/koble?kode=BEGG-ODE3');
  utenHemmeligheter(s.text);
  const start = F.kall.filter((k) => k.sti === '/api/cloud/pair/start');
  assert.equal(start.length, 1, 'ett kall');
  const [lab, kal] = start[0].body.servers;
  assert.equal(start[0].body.kind, 'skjold-lab', 'den første står også øverst (for en eldre Skjold Cloud)');
  assert.equal(lab.kind, 'skjold-lab');
  assert.equal(lab.name, 'Skjoldlab');
  assert.match(lab.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(lab.urls.local, ['http://192.168.1.20:3000', 'http://homelab.tailnet-eksempel.ts.net:3000']);
  assert.deepEqual(lab.remote, { enabled: false }, 'Skjoldlab ber ikke om Skjold-adresse (tunnel)');
  assert.equal(kal.kind, 'skjold-kalender');
  assert.equal(kal.urls.remote, 'https://lab.eksempel.no/kalender/');
  assert.deepEqual(kal.remote, { enabled: false, path: '/kalender/' }, 'Kalender oppgir stien sin');
  assert.match(lab.instance_id, /^[A-Za-z0-9]{32}$/);
  assert.notEqual(lab.instance_id, kal.instance_id);
  // Tilbake-adressene for koblingen av Skjold-kontoen per bruker og for «Logg inn med Skjold». Kalender sender ingen.
  assert.deepEqual(lab.redirect_uris, ['https://lab.eksempel.no/api/me/skjold-konto/callback', 'http://192.168.1.20:3000/api/me/skjold-konto/callback', 'http://homelab.tailnet-eksempel.ts.net:3000/api/me/skjold-konto/callback',
    // «Logg inn med Skjold» (server/auth/skjold-innlogging.js) har sin egen tilbake-adresse på de samme adressene.
    'https://lab.eksempel.no/api/auth/skjold/callback', 'http://192.168.1.20:3000/api/auth/skjold/callback', 'http://homelab.tailnet-eksempel.ts.net:3000/api/auth/skjold/callback']);
  assert.ok(!('redirect_uris' in kal));

  const venter = await A('/pair/poll', 'POST');
  assert.equal(venter.body.koblet, false);
  assert.equal(venter.body.koder.length, 1);

  F.godkjent.add('dc_begge');
  const ferdig = await A('/pair/poll', 'POST');
  utenHemmeligheter(ferdig.text);
  assert.equal(ferdig.body.koblet, true);
  assert.equal(ferdig.body.koder.length, 0);
  assert.ok(ferdig.body.servere.every((x) => x.koblet && x.med === 'kode' && /^srv_/.test(x.serverId)));
  assert.notEqual(ferdig.body.servere[0].serverId, ferdig.body.servere[1].serverId);
  assert.equal(ferdig.body.servere[0].konto.email, 'eier@eksempel.no');
  assert.equal(F.servere.get(ferdig.body.servere[1].serverId).kind, 'skjold-kalender', 'Kalender får Kalender-serveren');
  // Etter koblingen meldes adressene med Basic server_id:server_secret.
  const put = F.kall.filter((k) => k.metode === 'PUT' && /^\/api\/cloud\/servers\/srv_[a-z0-9]+$/.test(k.sti));
  assert.equal(put.length, 2);
  assert.ok(!('kind' in put[0].body), 'typen sendes ikke ved oppdatering');
  assert.ok(put.every((k) => k.auth.startsWith('Basic ')));
  assert.ok(ferdig.body.servere.every((x) => x.sistMeldt?.ok));
  // Hemmeligheten ligger kryptert i databasen, ikke i klartekst.
  const lagret = JSON.stringify(kv.get(OWNER, 'skjold_cloud'));
  assert.ok(!lagret.includes('sks_'), 'server_secret lagres kryptert');
  assert.match(lagret, /enc1:/);
});

test('kode mot en eldre Skjold Cloud (uten servers): én kode per tjeneste, som før', async () => {
  F.gammel = true;
  const s = await A('/pair', 'POST');
  assert.deepEqual(s.body.koder.map((k) => [k.hvem, k.kode]), [['lab', 'LABK-ODE1'], ['kalender', 'KALK-ODE2']]);
  const start = F.kall.filter((k) => k.sti === '/api/cloud/pair/start');
  assert.equal(start.length, 2, 'først begge, så Kalender alene');
  assert.ok(Array.isArray(start[0].body.servers));
  assert.equal(start[1].body.kind, 'skjold-kalender');
  assert.ok(!('servers' in start[1].body));
  F.godkjent.add('dc_skjold-lab'); F.godkjent.add('dc_skjold-kalender');
  const ferdig = await A('/pair/poll', 'POST');
  utenHemmeligheter(ferdig.text);
  assert.ok(ferdig.body.servere.every((x) => x.koblet && x.med === 'kode'));
});

test('kode som avvises eller utløper, og avbryt', async () => {
  F.gammel = true; // to koder, så den ene kan utløpe
  await A('/pair', 'POST');
  F.koder.delete('dc_skjold-kalender'); // Skjold Cloud kjenner ikke koden lenger → expired_token
  const r = await A('/pair/poll', 'POST');
  assert.equal(r.body.koder.find((k) => k.hvem === 'kalender').tilstand, 'utlopt');
  assert.equal(r.body.koder.find((k) => k.hvem === 'lab').tilstand, 'venter');
  const av = await A('/pair', 'DELETE');
  assert.equal(av.body.koder.length, 0);
});

test('koblingsnøkkel: ugyldig format 400, avvist nøkkel 401 prøves ikke igjen, riktig nøkkel kobler begge med ett klikk', async () => {
  assert.equal((await A('/key', 'PUT', { key: 'feil' })).status, 400);
  const avvist = await A('/key', 'PUT', { key: 'skk_feilnokkel1234567890' });
  assert.equal(avvist.status, 200);
  assert.equal(avvist.body.nokkel.tilstand, 'ugyldig');
  assert.ok(!avvist.text.includes('skk_feilnokkel'), 'nøkkelen sendes ikke tilbake');
  const autoKall = () => F.kall.filter((k) => k.sti === '/api/cloud/pair/auto').length;
  const antall = autoKall();
  await cloud.jobb();
  assert.equal(autoKall(), antall, 'en avvist nøkkel prøves ikke igjen');

  const ok = await A('/key', 'PUT', { key: NOKKEL });
  utenHemmeligheter(ok.text);
  assert.equal(ok.body.koblet, true);
  assert.equal(ok.body.nokkel.lagret, true);
  assert.equal(ok.body.nokkel.tilstand, 'koblet');
  assert.ok(ok.body.servere.every((x) => x.koblet && x.med === 'nøkkel'));
  const auto = F.kall.filter((k) => k.sti === '/api/cloud/pair/auto' && k.auth === `Bearer ${NOKKEL}`);
  assert.equal(auto.length, 1, 'ett kall for begge');
  const [lab, kal] = auto[0].body.servers;
  assert.deepEqual([lab.kind, kal.kind], ['skjold-lab', 'skjold-kalender']);
  assert.deepEqual(lab.remote, { enabled: false }, 'Skjoldlab ber ikke om Skjold-adresse (tunnel)');
  assert.deepEqual(kal.remote, { enabled: false, path: '/kalender/' });
  assert.match(lab.instance_id, /^[A-Za-z0-9]{32}$/);
  assert.notEqual(lab.instance_id, kal.instance_id);
  assert.equal(F.servere.get(ok.body.servere[1].serverId).kind, 'skjold-kalender');
  assert.ok(!JSON.stringify(kv.get(OWNER, 'skjold_cloud')).includes(NOKKEL), 'nøkkelen lagres kryptert');
});

test('nøkkel mot en eldre Skjold Cloud (uten servers): Skjoldlab først, så Kalender i et eget kall', async () => {
  F.gammel = true;
  const r = await A('/key', 'PUT', { key: NOKKEL });
  assert.equal(r.body.koblet, true);
  assert.ok(r.body.servere.every((x) => x.koblet && x.med === 'nøkkel'));
  const auto = F.kall.filter((k) => k.sti === '/api/cloud/pair/auto');
  assert.equal(auto.length, 2);
  assert.equal(auto[1].body.kind, 'skjold-kalender');
  assert.deepEqual([...F.servere.values()].map((x) => x.kind).sort(), ['skjold-kalender', 'skjold-lab']);
});

test('nøkkel: 503 gir nytt forsøk senere fra planleggeren', async () => {
  F.auto5xx = 1;
  const r = await A('/key', 'PUT', { key: NOKKEL });
  assert.equal(r.body.nokkel.tilstand, 'venter');
  assert.ok(r.body.nokkel.nesteForsok);
  await cloud.jobb(); // ikke på tide ennå
  assert.equal((await A('')).body.koblet, false);
  cloud._nullstillCloud(); // tiden er ute
  await cloud.jobb();
  assert.equal((await A('')).body.koblet, true);
});

test('adressene: meldes på nytt når de endrer seg, ellers ikke før neste hjerteslag (2 min)', async () => {
  await A('/key', 'PUT', { key: NOKKEL });
  const puts = () => F.kall.filter((k) => k.metode === 'PUT' && /^\/api\/cloud\/servers\/srv_[a-z0-9]+$/.test(k.sti)).length;
  const n0 = puts();
  await cloud.jobb();
  assert.equal(puts(), n0, 'uendrede adresser sendes ikke før det er tid for neste hjerteslag');
  process.env.LOCAL_URL = 'http://192.168.1.30:3000';
  try {
    await cloud.jobb();
    assert.equal(puts(), n0 + 2);
    const lab = [...F.servere.values()].find((x) => x.kind === 'skjold-lab'), kal = [...F.servere.values()].find((x) => x.kind === 'skjold-kalender');
    assert.equal(lab.urls.local[0], 'http://192.168.1.30:3000');
    assert.equal(kal.urls.local[0], 'http://192.168.1.30:3000/kalender/');
  } finally { process.env.LOCAL_URL = 'http://192.168.1.20:3000'; }
  const r = await A('/report', 'POST');
  assert.equal(r.status, 200);
  assert.equal(r.body.resultat.lab.ok, true);
  assert.equal(puts(), n0 + 4, '«Send adressene nå» sender uansett');
});

test('Skjold-adresse (tunnel) fra en eldre Skjold Cloud slås av og tokenet lagres aldri', async () => {
  F.tunnel = true; F.gammel = true;
  await A('/pair', 'POST');
  F.godkjent.add('dc_skjold-lab'); F.godkjent.add('dc_skjold-kalender');
  const r = await A('/pair/poll', 'POST');
  utenHemmeligheter(r.text);
  assert.equal(F.kall.filter((k) => /\/remote$/.test(k.sti) && k.body?.enabled === false).length, 2);
  assert.equal(r.body.servere[0].skjoldAdresseAv, 'av');
  assert.ok(!JSON.stringify(kv.get(OWNER, 'skjold_cloud')).includes('tunnel-token'));
});

test('Skjold-adresse på: token fra Skjold Cloud, cloudflared per tjeneste, «/» på kalender.skjold-lab.com går til /kalender/, av stopper', async () => {
  await A('/key', 'PUT', { key: NOKKEL });
  let r = await A('', 'GET');
  assert.equal(r.body.koblet, true);
  assert.equal(r.body.skjoldAdresse, false);
  assert.equal(startet.length, 0, 'ingen tunnel når Skjold-adressen er av');
  r = await A('/settings', 'PUT', { skjoldAdresse: true });
  assert.equal(r.status, 200);
  utenHemmeligheter(r.text);
  assert.equal(r.body.skjoldAdresse, true);
  assert.deepEqual(r.body.servere.map((x) => x.skjoldAdresse?.hostname), ['lab.skjold-lab.com', 'kalender.skjold-lab.com']);
  assert.equal(F.kall.filter((k) => /\/remote$/.test(k.sti) && k.body?.enabled === true).length, 2);
  assert.equal(startet.length, 2);
  assert.ok(startet.every((x) => x.cmd === 'cloudflared' && /^tunnel-token-srv_/.test(x.token)));
  assert.ok(!JSON.stringify(kv.get(OWNER, 'skjold_cloud')).includes('tunnel-token'), 'tokenet lagres kryptert');
  // Tilkoblingen er oppe når cloudflared sier det
  startet[0].c.stderr.emit('data', 'INF Registered tunnel connection connIndex=0');
  assert.equal((await A('', 'GET')).body.servere[0].skjoldAdresse.tilstand, 'oppe');
  // Kalender-vertsnavnet sender «/» til /kalender/
  const k = await app.request('/', { headers: { host: 'kalender.skjold-lab.com' } });
  assert.equal(k.status, 302);
  assert.equal(k.headers.get('location'), '/kalender/');
  // Planleggeren starter ingen nye når alt er som før
  await cloud.jobb();
  assert.equal(startet.length, 2);
  // Av: Skjold Cloud får nei, og cloudflared stoppes
  F.kall.length = 0;
  r = await A('/settings', 'PUT', { skjoldAdresse: false });
  assert.equal(r.body.skjoldAdresse, false);
  assert.ok(startet.every((x) => x.c.drept));
  assert.equal(F.kall.filter((k) => /\/remote$/.test(k.sti) && k.body?.enabled === false).length, 2);
  assert.equal((await app.request('/', { headers: { host: 'kalender.skjold-lab.com' } })).headers.get('location'), '/login');
});

test('SKJOLD_ADRESSE=1: koblingen ber om Skjold-adresse, og tokenet fra koblingen brukes med en gang', async () => {
  process.env.SKJOLD_ADRESSE = '1';
  F.tunnel = true;
  await A('/key', 'PUT', { key: NOKKEL });
  const auto = F.kall.find((k) => k.sti === '/api/cloud/pair/auto');
  assert.ok(auto.body.servers.every((x) => x.remote.enabled === true));
  assert.equal(auto.body.servers[1].remote.path, '/kalender/');
  assert.equal(startet.length, 2);
  assert.equal(startet[0].token, 'tunnel-token-hemmelig');
  const r = await A('', 'GET');
  utenHemmeligheter(r.text);
  assert.equal(r.body.skjoldAdresseFraMiljo, true);
});

test('cloudflared som mangler i containeren gir en tydelig feil og ingen nye forsøk', async () => {
  tunnel._setSpawn(() => { const c = new EventEmitter(); c.kill = () => {}; setImmediate(() => c.emit('error', Object.assign(new Error('spawn cloudflared ENOENT'), { code: 'ENOENT' }))); return c; });
  try {
    tunnel.settTunnel('lab', 'tunnel-token-x');
    await new Promise((r) => setImmediate(r));
    assert.equal(tunnel.tunnelStatus('lab').tilstand, 'nede');
    assert.match(tunnel.tunnelStatus('lab').feil, /finnes ikke/);
  } finally {
    tunnel.stoppAlle();
    tunnel._setSpawn((cmd, args, opts) => { const c = new EventEmitter(); c.stderr = new EventEmitter(); c.kill = () => { c.drept = true; }; startet.push({ cmd, args, token: opts.env.TUNNEL_TOKEN, c }); return c; });
  }
});

test('Kalender av og på: av fjerner Kalender i Skjold Cloud, på kobler den igjen med nøkkelen', async () => {
  await A('/key', 'PUT', { key: NOKKEL });
  assert.equal(F.servere.size, 2);
  const av = await A('/settings', 'PUT', { kalender: false });
  assert.equal(av.body.kalender, false);
  assert.equal(F.servere.size, 1);
  assert.equal([...F.servere.values()][0].kind, 'skjold-lab');
  assert.equal(av.body.servere[1].koblet, false);
  const pa = await A('/settings', 'PUT', { kalender: true });
  assert.equal(pa.body.servere[1].koblet, true);
  assert.equal(F.servere.size, 2);
});

test('Kalender på uten nøkkel gir en egen kode for Kalender', async () => {
  await A('/settings', 'PUT', { kalender: false });
  await A('/pair', 'POST');
  F.godkjent.add('dc_skjold-lab');
  assert.equal((await A('/pair/poll', 'POST')).body.koblet, true);
  const pa = await A('/settings', 'PUT', { kalender: true });
  assert.deepEqual(pa.body.koder.map((k) => k.hvem), ['kalender']);
});

test('Cloud-adressen kan bare byttes når ingenting er koblet, og må være https', async () => {
  assert.equal((await A('/settings', 'PUT', { cloudUrl: 'http://usikker.eksempel.no' })).status, 400);
  await A('/key', 'PUT', { key: NOKKEL });
  assert.equal((await A('/settings', 'PUT', { cloudUrl: 'https://annen.eksempel.no' })).status, 409);
});

test('koble fra: fjerner begge i Skjold Cloud, glemmer hemmelighetene og bruker ikke SKJOLD_CLOUD_KEY igjen', async () => {
  process.env.SKJOLD_CLOUD_KEY = NOKKEL;
  try {
    await cloud.jobb(); // nøkkelen fra miljøet kobler til av seg selv
    assert.equal((await A('')).body.koblet, true);
    const r = await A('', 'DELETE');
    assert.equal(r.status, 200);
    assert.equal(r.body.koblet, false);
    assert.match(r.body.melding, /SKJOLD_CLOUD_KEY brukes ikke igjen/);
    assert.equal(F.servere.size, 0);
    assert.equal(F.kall.filter((k) => k.metode === 'DELETE').length, 2);
    const lagret = JSON.stringify(kv.get(OWNER, 'skjold_cloud'));
    assert.ok(!/serverId|enc1:/.test(lagret), 'ingen hemmeligheter igjen');
    const n = F.kall.length;
    await cloud.jobb();
    assert.equal(F.kall.length, n, 'kobler ikke til igjen av seg selv');
  } finally { delete process.env.SKJOLD_CLOUD_KEY; }
});

test('KALENDER_HOST: «/» går til /kalender/ på Kalenders vertsnavn, ellers som før', async () => {
  const hent = (host, sti = '/') => app.request(sti, { headers: { host } });
  process.env.KALENDER_HOST = 'kalender.eksempel.no, kal-hjemme.eksempel.no:443';
  try {
    for (const host of ['kalender.eksempel.no', 'KALENDER.eksempel.no:3000', 'kal-hjemme.eksempel.no']) {
      const r = await hent(host);
      assert.equal(r.status, 302, host);
      assert.equal(r.headers.get('location'), '/kalender/');
    }
    assert.equal((await hent('lab.eksempel.no')).headers.get('location'), '/login', 'Skjoldlab selv er som før');
    assert.equal((await hent('kalender.eksempel.no', '/login')).status, 200, 'bare roten sendes videre');
    // /kalender/ krever fortsatt innlogging: omdirigeringen gir ingen tilgang.
    assert.match((await hent('kalender.eksempel.no', '/kalender/')).headers.get('location'), /^\/login\?next=/);
  } finally { delete process.env.KALENDER_HOST; }
  assert.equal((await hent('kalender.eksempel.no')).headers.get('location'), '/login', 'uten KALENDER_HOST');
});

/* ---------------- Statusen for appene (app-token) ---------------- */
const appToken = async (username, password) => {
  const r = await app.request('/finans/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username, password, deviceName: 'Cloud-test' }) });
  assert.equal(r.status, 200);
  return (await r.json()).token;
};
const adminToken = await appToken('sebastian', 'testpassord1');
const brukerToken = await appToken('kari', 'karipassord1');
const T = async (path, method = 'GET', token = adminToken) => {
  const r = await app.request(`/api/admin/cloud${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {} });
  const text = await r.text();
  return { status: r.status, text, headers: r.headers, body: (() => { try { return JSON.parse(text); } catch { return null; } })() };
};

test('appene: /status godtar app-token bare for admin, aldri under «Logg inn som»; resten av /api/admin/cloud krever fortsatt økt', async () => {
  assert.equal((await T('/status', 'GET', '')).status, 401);
  assert.equal((await T('/status', 'GET', brukerToken)).status, 403);
  assert.equal((await T('/status/report', 'POST', brukerToken)).status, 403);
  assert.equal((await T('/status')).status, 200);
  assert.equal((await A('/status')).status, 200, 'økt på web virker også');
  // Endringene og den fulle statusen godtar ikke app-token.
  for (const [sti, metode] of [['', 'GET'], ['/pair', 'POST'], ['/key', 'PUT'], ['', 'DELETE'], ['/report', 'POST'], ['/settings', 'PUT'], ['/pair/poll', 'POST']]) {
    assert.equal((await T(sti, metode)).status, 401, `${metode} ${sti} med app-token`);
  }
  // «Logg inn som»: tokenet gjelder brukeren admin er logget inn som, og den slipper ikke inn.
  const kariId = (await (await app.request('/api/me', { headers: { cookie: brukerCookie } })).json()).id;
  const imp = await app.request('/api/admin/impersonate', { method: 'POST', headers: { cookie: adminCookie, 'content-type': 'application/json' }, body: JSON.stringify({ userId: kariId }) });
  assert.equal(imp.status, 201);
  assert.equal((await T('/status', 'GET', (await imp.json()).token)).status, 403);
  assert.equal(F.kall.length, 0, 'statusen spør aldri Skjold Cloud');
});

test('appene: status før kobling har ferdige tekster og adressene med type, uten hemmeligheter', async () => {
  const r = await T('/status');
  assert.equal(r.headers.get('cache-control'), 'no-store');
  assert.equal(r.body.koblet, false);
  assert.equal(r.body.label, 'Ikke koblet til Skjold Cloud');
  assert.equal(r.body.ikon, 'venter');
  assert.equal(r.body.kanSende, false);
  assert.equal(r.body.webSti, '/#/innstillinger/konto');
  assert.equal(r.body.kalender, true);
  const [lab, kal] = r.body.tjenester;
  assert.deepEqual([lab.navn, lab.tilstand, lab.label, lab.ikon], ['Skjoldlab', 'ikke-koblet', 'Ikke koblet', 'venter']);
  assert.deepEqual(lab.adresser, [
    { type: 'ute', label: 'Ute', url: 'https://lab.eksempel.no' },
    { type: 'hjemme', label: 'Hjemme', url: 'http://192.168.1.20:3000' },
    { type: 'tailscale', label: 'Tailscale', url: 'http://homelab.tailnet-eksempel.ts.net:3000' },
  ]);
  assert.equal(kal.adresser[0].url, 'https://lab.eksempel.no/kalender/');
  assert.equal(lab.sistSendtTekst, '');
  assert.ok(!('serverId' in lab) && !('koder' in r.body) && !('nokkel' in r.body), 'ingen serverId, koder eller nøkkeltilstand');
});

test('appene: koblet status med konto, «Sist sendt» i Oslo-tid og feil per tjeneste; ingen hemmeligheter', async () => {
  await A('/key', 'PUT', { key: NOKKEL });
  const r = await T('/status');
  utenHemmeligheter(r.text);
  assert.ok(!/srv_/.test(r.text), 'serverId sendes ikke til appene');
  assert.equal(r.body.koblet, true);
  assert.equal(r.body.label, 'Koblet til Skjold Cloud');
  assert.equal(r.body.ikon, 'ok');
  assert.equal(r.body.kontoTekst, 'Eier · eier@eksempel.no');
  assert.equal(r.body.kanSende, true);
  assert.ok(r.body.tjenester.every((t) => t.tilstand === 'koblet' && t.ikon === 'ok' && t.feil === ''));
  assert.match(r.body.sistSendtTekst, /^I dag kl\. \d{2}:\d{2}$/);
  assert.match(r.body.tjenester[0].kobletTekst, /^Koblet i dag kl\. \d{2}:\d{2} med koblingsnøkkel$/);
  // Siste sending for Kalender feilet: raden og sammendraget sier det.
  const s = kv.get(OWNER, 'skjold_cloud');
  s.meldt.kalender = { ...s.meldt.kalender, ok: false, status: 503, feil: 'Skjold Cloud svarte ikke (HTTP 503)' };
  kv.set(OWNER, 'skjold_cloud', s);
  const f = await T('/status');
  assert.equal(f.body.ikon, 'feil');
  assert.equal(f.body.label, 'Koblet, men noe må sjekkes');
  assert.deepEqual([f.body.tjenester[1].tilstand, f.body.tjenester[1].feil], ['feil', 'Skjold Cloud svarte ikke (HTTP 503)']);
  // Kalender av: raden sier «Av».
  await A('/settings', 'PUT', { kalender: false });
  const av = await T('/status');
  assert.deepEqual([av.body.kalender, av.body.tjenester[1].tilstand, av.body.tjenester[1].label], [false, 'av', 'Av']);
});

test('appene: tidTekst er Oslo-tid (i dag, i går, ellers dd.mm.åååå)', () => {
  const naa = Date.parse('2026-12-04T10:00:00Z'); // 11:00 i Oslo
  assert.equal(appStatus.tidTekst('2026-12-04T08:05:00.000Z', naa), 'I dag kl. 09:05');
  assert.equal(appStatus.tidTekst('2026-12-03T23:30:00.000Z', naa), 'I dag kl. 00:30', 'etter midnatt i Oslo, men i går i UTC');
  assert.equal(appStatus.tidTekst('2026-12-03T12:00:00.000Z', naa), 'I går kl. 13:00');
  assert.equal(appStatus.tidTekst('2026-07-01T06:00:00.000Z', naa), '01.07.2026 kl. 08:00', 'sommertid');
  assert.equal(appStatus.tidTekst(null, naa), '');
});

test('appene: «Send adressene nå» sender med app-token, høyst én gang i minuttet', async () => {
  await A('/key', 'PUT', { key: NOKKEL });
  const puts = () => F.kall.filter((k) => k.metode === 'PUT' && /^\/api\/cloud\/servers\/srv_[a-z0-9]+$/.test(k.sti)).length;
  const n0 = puts();
  const r = await T('/status/report', 'POST');
  assert.equal(r.status, 200);
  utenHemmeligheter(r.text);
  assert.equal(puts(), n0 + 2);
  assert.equal(r.body.koblet, true);
  const igjen = await T('/status/report', 'POST');
  assert.equal(igjen.status, 429);
  assert.equal(igjen.body.code, 'RATE_LIMITED');
  assert.ok(Number(igjen.headers.get('retry-after')) > 0);
  assert.equal(puts(), n0 + 2, 'ikke sendt på nytt');
});

test('eldre paring bruker bare entydig HTTPS-utsteder fra egen Lab', async () => {
  const { cloudUrl } = await import('../server/cloud/kobling.js');
  const koblet = issuer => ({ serverId: 'srv_test', oidc: { clientId: 'lab', issuer } });
  const s = { servere: { lab: koblet('https://cloud.example.org/') } };
  assert.equal(cloudUrl(s, {}), 'https://cloud.example.org');
  assert.equal(cloudUrl({ ...s, cloudUrl: 'https://valgt.example.org' }, {}), 'https://valgt.example.org');
  assert.equal(cloudUrl(s, { SKJOLD_CLOUD_URL: 'https://env.example.org' }), 'https://env.example.org');
  assert.equal(cloudUrl({}, {}), '');
  assert.equal(cloudUrl({servere:{kalender:s.servere.lab}}, {}), '');
  for (const issuer of ['http://cloud.example.org','https://a@cloud.example.org','https://cloud.example.org/path','ugyldig','']) {
    assert.equal(cloudUrl({servere:{lab:koblet(issuer)}}, {}), '');
  }
  s.servere.kalender = koblet('https://annen.example.org');
  assert.equal(cloudUrl(s, {}), '');
});
