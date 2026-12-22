// «Logg inn med Skjold» (server/auth/skjold-innlogging.js) mot en falsk Skjold Cloud med ekte ES256-signerte id_token.
// Modellen: Skjold-kontoen erstatter passordet, bare for en konto som er koblet til en bruker, og fra internett kreves alltid
// Skjoldlab-tofaktor. Hjemme gjelder reglene fra passordinnloggingen, og en pålitelig enhet hopper over tofaktor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { lagMidlertidig } from './lib/midlertidig.mjs';

process.env.DATA_DIR = lagMidlertidig('hl-skjold-inn-');
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-inn';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.LOCAL_URL = 'http://192.168.1.20:3000';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.SKJOLD_TAILSCALE_URL;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const cloud = await import('../server/cloud/kobling.js');
const konto = await import('../server/cloud/konto.js');
const inn = await import('../server/auth/skjold-innlogging.js');
const { kv, db, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');
const auth = await import('../server/auth/session.js');
const totp = await import('../server/auth/totp.js');

const ISS = 'https://cloud.eksempel.no', KLIENT = 'skjold_lab1', HEMMELIGHET = 'oidc-klienthemmelighet-1234567890';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const annenNokkel = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
const JWK = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'ES256', use: 'sig' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function jwt(claims, { key = privateKey, kid = 'k1', alg = 'ES256' } = {}) {
  const data = `${b64({ alg, typ: 'JWT', kid })}.${b64(claims)}`;
  return `${data}.${sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
}

// Den falske Skjold Cloud: koden «kode-ok» gir et id_token for F.sub med nonce fra authorize. F.endre kan ødelegge tokenet.
const F = { sub: 'sub_sebastian_abcdef', nonce: '', endre: null, nokkel: privateKey, tokenKall: [] };
const FAKE = async (url, init = {}) => {
  const u = new URL(url);
  const svar = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
  if (u.pathname === '/.well-known/openid-configuration') return svar({ issuer: ISS, authorization_endpoint: `${ISS}/oauth/authorize`, token_endpoint: `${ISS}/oauth/token`, userinfo_endpoint: `${ISS}/oauth/userinfo`, jwks_uri: `${ISS}/.well-known/jwks.json` });
  if (u.pathname === '/.well-known/jwks.json') return svar({ keys: [JWK] });
  if (u.pathname === '/oauth/bilde/'+F.sub && init.redirect==='error') return new Response('eget bilde',{headers:{'content-type':'image/png'}});
  if (u.pathname === '/oauth/token') {
    const b = new URLSearchParams(init.body);
    F.tokenKall.push(b);
    if (b.get('code') !== 'kode-ok' || b.get('client_secret') !== HEMMELIGHET || !b.get('code_verifier')) return svar({ error: 'invalid_grant' }, 400);
    const naa = Math.floor(Date.now() / 1000);
    let claims = { iss: ISS, aud: KLIENT, sub: F.sub, iat: naa, exp: naa + 300, nonce: F.nonce, email: 'eier@eksempel.no' };
    if (F.endre) claims = F.endre(claims);
    return svar({ access_token: 'at_1', token_type: 'Bearer', id_token: jwt(claims, { key: F.nokkel }) });
  }
  return svar({}, 200);
};
cloud._setCloudFetch(FAKE);

const kobleServer = () => kv.set(OWNER, 'skjold_cloud', { instanser: {}, servere: { lab: { serverId: 'srv_1', hemmelighet: sealSecret('sks_1'), kobletAt: Date.now(), oidc: { issuer: ISS, clientId: KLIENT, hemmelighet: sealSecret(HEMMELIGHET) } } }, meldt: {}, kalender: false });
const INTERNETT = { 'cf-connecting-ip': '84.210.10.20' }, HJEMME = { 'cf-connecting-ip': '192.168.1.50' };
// Egen adresse per forsøk der innloggingen skal feile, så sperren (5 feil per IP) ikke slår inn midt i testen.
let nr = 100;
const nyHjemme = () => ({ 'cf-connecting-ip': `192.168.1.${nr++}` });
const cookies = (r) => (r.headers.getSetCookie?.() ?? []).map((s) => s.split(';')[0]).filter((s) => !s.endsWith('='));
const cookieAv = (r, navn) => cookies(r).find((s) => s.startsWith(`${navn}=`)) ?? null;

/** Start → (falsk Skjold Cloud) → callback. → {start, cb, jar} */
async function logginn({ query = '', ip = INTERNETT, kode = 'kode-ok', jar = '', origin = 'https://lab.eksempel.no', fiklState = null, utenCookie = false, error = '' } = {}) {
  const start = await app.request(new Request(`${origin}/api/auth/skjold/start${query}`, { headers: { ...ip, ...(jar ? { cookie: jar } : {}) } }));
  assert.equal(start.status, 302, await start.clone().text());
  const til = new URL(start.headers.get('location'));
  if (til.origin !== ISS) return { start, til };
  F.nonce = til.searchParams.get('nonce');
  const sk = cookieAv(start, 'hl_sk');
  const kake = [jar, utenCookie ? '' : sk].filter(Boolean).join('; ');
  const state = fiklState ?? til.searchParams.get('state');
  const cb = await app.request(new Request(`${origin}/api/auth/skjold/callback?state=${encodeURIComponent(state)}&code=${kode}${error ? `&error=${error}` : ''}`, { headers: { ...ip, ...(kake ? { cookie: kake } : {}) } }));
  return { start, til, cb, jar: [kake, ...cookies(cb)].filter(Boolean).join('; '), state };
}

test('uten OIDC-klient: statusen sier nei, og start forklarer hvorfor', async () => {
  assert.equal((await (await app.request('/api/setup/status')).json()).skjoldInnlogging, false);
  assert.equal((await (await app.request('/api/discovery')).json()).skjoldInnlogging, false);
  const r = await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/start'));
  assert.equal(r.status, 409);
  assert.match(await r.text(), /ikke klart/);
});

test('redirect_uris: innloggings-adressen meldes ved siden av konto-adressen (også i hjerteslaget)', async () => {
  const a = { remote: 'https://lab.eksempel.no', local: ['http://192.168.1.20:3000'] };
  assert.deepEqual(cloud.innloggingRedirects(a), ['https://lab.eksempel.no/api/auth/skjold/callback', 'http://192.168.1.20:3000/api/auth/skjold/callback']);
  assert.deepEqual(cloud.alleRedirects(a), [...cloud.kontoRedirects(a), ...cloud.innloggingRedirects(a)]);
  kobleServer();
  const sendt = [];
  cloud._setCloudFetch(async (url, init = {}) => { sendt.push({ url, body: init.body }); return new Response('{"ok":true}', { status: 200, headers: { 'content-type': 'application/json' } }); });
  await cloud.meld('lab', { tving: true });
  const puls = JSON.parse(sendt.find((x) => x.url.endsWith('/api/cloud/servers/srv_1')).body);
  assert.ok(puls.redirect_uris.includes('https://lab.eksempel.no/api/auth/skjold/callback'), 'en server som alt er koblet, får adressen i hjerteslaget');
  assert.ok(puls.redirect_uris.includes('https://lab.eksempel.no/api/me/skjold-konto/callback'));
});

test('start: PKCE, state og nonce til Skjold Cloud, med en meldt tilbake-adresse og en cookie som binder flyten til nettleseren', async () => {
  // Hjerteslag-testen byttet fetch; sett den falske Cloud tilbake.
  cloud._setCloudFetch(FAKE);
  kobleServer();
  assert.equal((await (await app.request('/api/setup/status')).json()).skjoldInnlogging, true);
  assert.equal((await (await app.request('/api/discovery')).json()).skjoldInnlogging, true);
  const r = await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/start', { headers: INTERNETT }));
  assert.equal(r.status, 302);
  const til = new URL(r.headers.get('location'));
  assert.equal(til.origin + til.pathname, `${ISS}/oauth/authorize`);
  assert.equal(til.searchParams.get('client_id'), KLIENT);
  assert.equal(til.searchParams.get('redirect_uri'), 'https://lab.eksempel.no/api/auth/skjold/callback');
  assert.equal(til.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(til.searchParams.get('state') && til.searchParams.get('nonce') && til.searchParams.get('code_challenge'));
  assert.ok(!til.search.includes(HEMMELIGHET));
  assert.ok(cookieAv(r, 'hl_sk'), 'flyten er bundet til nettleseren');
  // Lokal adresse: tilbake dit.
  const lokal = new URL((await app.request(new Request('http://192.168.1.20:3000/api/auth/skjold/start', { headers: HJEMME }))).headers.get('location'));
  assert.equal(lokal.searchParams.get('redirect_uri'), 'http://192.168.1.20:3000/api/auth/skjold/callback');
  // Ukjent vert: ingen flyt (Host kan ikke styre hvor koden går).
  assert.equal((await app.request(new Request('https://angriper.eksempel.no/api/auth/skjold/start'))).status, 400);
  // Appen: bare kjente apper og deres egen retur-adresse.
  assert.equal((await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/start?client=kalender&redirect=https://angriper.eksempel.no/x&state=abcdefghij&cc=' + 'a'.repeat(43)))).status, 400);
  assert.equal((await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/start?client=ukjent&redirect=kalender://auth&state=abcdefghij&cc=' + 'a'.repeat(43)))).status, 400);
});

test('Android bak HTTPS-tunnel uten X-Forwarded-Host bruker registrert HTTPS-adresse', async (t) => {
  kobleServer();
  t.after(kobleServer);
  const start = (host) => app.request(new Request(`http://${host}/api/auth/skjold/start?client=skjoldlab&redirect=homelab%3A%2F%2Fskjold-login&state=abcdefghij&cc=${'a'.repeat(43)}&cc_method=S256`,
    { headers: { ...INTERNETT, host, 'x-forwarded-proto': 'https' } }));
  const sjekk = async (host) => {
    const r = await start(host);
    const til = new URL(r.headers.get('location'));
    assert.equal(til.origin, ISS);
    assert.equal(til.searchParams.get('redirect_uri'), `https://${host}/api/auth/skjold/callback`);
    assert.ok(cookieAv(r, 'hl_sk'));
  };
  await sjekk('lab.eksempel.no');
  const st = kv.get(OWNER, 'skjold_cloud');
  st.servere.lab.tunnel = { url: 'https://tunnel.eksempel.no' };
  kv.set(OWNER, 'skjold_cloud', { ...st, skjoldAdresse: true });
  await sjekk('tunnel.eksempel.no');
  kv.set(OWNER, 'skjold_cloud', { ...st, skjoldAdresse: false });
  const avvist = new URL((await start('tunnel.eksempel.no')).headers.get('location'));
  assert.equal(avvist.searchParams.get('error_description'), inn.FEIL.adresse);
});

test('ukjent sub avvises med en tydelig norsk feil', async () => {
  F.sub = 'sub_ingen_kobling_123';
  const { cb, jar } = await logginn({ ip: nyHjemme(), origin: 'http://192.168.1.20:3000' });
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('location'), '/login?skjold=1');
  assert.equal(cookieAv(cb, 'hl_sid'), null, 'ingen økt');
  const st = await (await app.request(new Request('http://192.168.1.20:3000/api/auth/skjold/status', { headers: { cookie: jar } }))).json();
  assert.equal(st.feil, 'Denne Skjold-kontoen er ikke koblet til en bruker her. Logg inn med passord og koble den under Innstillinger.');
  F.sub = 'sub_sebastian_abcdef';
});

test('state, nonce og id_token valideres (engangs-state, samme nettleser, signatur, iss, aud, exp)', async () => {
  konto.lagreSkjoldKonto(OWNER, { sub: F.sub, email: 'eier@eksempel.no' });
  const ingenOkt = (r) => assert.equal(cookieAv(r, 'hl_sid'), null);
  // Ukjent state.
  const a = await logginn({ ip: nyHjemme(), origin: 'http://192.168.1.20:3000', fiklState: 'ukjent-state' });
  assert.equal(a.cb.status, 400); ingenOkt(a.cb);
  // Samme state to ganger.
  const ipB = nyHjemme();
  const b = await logginn({ ip: ipB, origin: 'http://192.168.1.20:3000' });
  assert.equal(b.cb.status, 302);
  const igjen = await app.request(new Request(`http://192.168.1.20:3000/api/auth/skjold/callback?state=${b.state}&code=kode-ok`, { headers: { ...ipB, cookie: b.jar } }));
  assert.equal(igjen.status, 400, 'state er engangs'); ingenOkt(igjen);
  // Uten cookien fra start (lenke sendt fra noen andre): avvist.
  const c = await logginn({ ip: nyHjemme(), origin: 'http://192.168.1.20:3000', utenCookie: true });
  assert.equal(c.cb.status, 403); ingenOkt(c.cb);
  // Ødelagte id_token: feil nonce, feil aud, feil iss, utløpt, feil nøkkel.
  for (const [navn, endre, nokkel] of [
    ['nonce', (x) => ({ ...x, nonce: 'en-annen-nonce' })],
    ['aud', (x) => ({ ...x, aud: 'en-annen-klient' })],
    ['iss', (x) => ({ ...x, iss: 'https://falsk.eksempel.no' })],
    ['exp', (x) => ({ ...x, exp: Math.floor(Date.now() / 1000) - 3600 })],
    ['signatur', null, annenNokkel],
  ]) {
    F.endre = endre; F.nokkel = nokkel ?? privateKey;
    const r = await logginn({ ip: nyHjemme(), origin: 'http://192.168.1.20:3000' });
    assert.equal(r.cb.headers.get('location'), '/login?skjold=1', navn);
    ingenOkt(r.cb);
    const st = await (await app.request(new Request('http://192.168.1.20:3000/api/auth/skjold/status', { headers: { cookie: r.jar } }))).json();
    assert.match(st.feil, /Fikk ikke bekreftet/, navn);
  }
  F.endre = null; F.nokkel = privateKey;
  // Avbrutt i Skjold Cloud.
  const d = await logginn({ ip: nyHjemme(), origin: 'http://192.168.1.20:3000', error: 'access_denied' });
  ingenOkt(d.cb);
  // Ugyldig kode.
  const e = await logginn({ ip: nyHjemme(), origin: 'http://192.168.1.20:3000', kode: 'feil-kode' });
  ingenOkt(e.cb);
});

test('fra internett uten tofaktor: avvist med forklaring', async () => {
  const { cb, jar } = await logginn({ ip: { 'cf-connecting-ip': '84.210.10.99' } });
  assert.equal(cb.headers.get('location'), '/login?skjold=1');
  assert.equal(cookieAv(cb, 'hl_sid'), null);
  const st = await (await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/status', { headers: { cookie: jar } }))).json();
  assert.match(st.feil, /tofaktor/);
});

test('hjemme uten tofaktor: rett inn, som passordinnloggingen', async () => {
  const { cb } = await logginn({ ip: HJEMME, origin: 'http://192.168.1.20:3000' });
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('location'), '/');
  assert.ok(cookieAv(cb, 'hl_sid'), 'økt');
  assert.ok(cookieAv(cb, 'hl_dev'), 'husk enheten (lokalt nett)');
  const me = await app.request(new Request('http://192.168.1.20:3000/api/me', { headers: { ...HJEMME, cookie: cookieAv(cb, 'hl_sid') } }));
  assert.equal(me.status, 200);
});

test('egen app bruker bare signert Cloud-bekreftelse uten ekstra Lab-forespørsel', async () => {
  const {writeFileSync,unlinkSync} = await import('node:fs');
  const fil = process.env.DATA_DIR + '/innlogging.json';
  const antall = () => db.prepare('SELECT count(*) FROM sec51_approvals').pluck().get();
  const før = antall();
  try {
    for (const rolle of ['kalender','finans']) {
      process.env.SKJOLD_APP = rolle;
      const origin = 'https://'+rolle+'.eksempel.no';
      writeFileSync(fil,JSON.stringify({rolle,origin,issuer:ISS,clientId:KLIENT,hemmelighet:HEMMELIGHET}));
      F.endre = null;
      const svak = await logginn({origin});
      assert.equal(svak.til.searchParams.get('acr_values'),'urn:skjold:bekreftet');
      assert.equal(svak.cb.status,403);
      assert.equal(cookieAv(svak.cb,'hl_sid'),null);
      F.endre = c=>({...c,acr:'urn:skjold:bekreftet'});
      const {cb} = await logginn({origin});
      assert.ok(cookieAv(cb,'hl_sid'));
      assert.equal(cookieAv(cb,'hl_dev'),null);
      assert.equal(antall(),før);
      const sti = origin+'/api/auth/skjold/profilbilde?sub=annen';
      assert.equal((await app.request(sti)).status,401);
      const bilde = await app.request(sti,{headers:{cookie:cookieAv(cb,'hl_sid')}});
      assert.equal(bilde.headers.get('content-type'),'image/png');
      assert.equal(bilde.headers.get('cache-control'),'no-store');
      assert.equal(await bilde.text(),'eget bilde');
      const client = rolle === 'finans' ? 'skjoldfinans' : 'kalender';
      const redirect = rolle === 'finans' ? 'com.skjold.finans:/skjold-login' : 'kalender://auth';
      const verifier = 'v'.repeat(50);
      const query = '?' + new URLSearchParams({client,redirect,state:'mobil-test-1234567',cc:PKCE(verifier)});
      const mobil = await logginn({origin,query});
      const code = new URL(mobil.cb.headers.get('location')).searchParams.get('code');
      assert.ok(code);
      const post = (path,body) => app.request(origin+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
      const payload = {client,redirect,code,code_verifier:verifier};
      const token = await post('/api/auth/token',payload);
      assert.equal(token.status,200);
      const access = (await token.json()).token;
      assert.ok(access);
      if (rolle === 'finans') {
        const headers = { authorization: 'Bearer ' + access };
        const profile = await app.request(origin+'/api/me', { headers });
        assert.equal(profile.status, 200);
        assert.equal((await profile.json()).avatarUrl, '/api/me/avatar');
        const url = origin+'/api/me/avatar?sub=annen';
        assert.equal((await app.request(url)).status, 401);
        const image = await app.request(url, { headers });
        assert.equal(image.status, 200);
        assert.equal(image.headers.get('content-type'), 'image/png');
        assert.equal(image.headers.get('cache-control'), 'no-store');
        assert.equal(await image.text(), 'eget bilde');
      }
      assert.equal((await post('/api/auth/token',payload)).status,400);
      for (const sti of ['/api/auth/login','/finans/api/auth/token','/api/auth/app-code'])
        assert.equal((await post(sti,{})).status,403);
      assert.equal((await app.request(origin+'/api/auth/skjold/start?client=skjoldlab')).status,403);
    }
  } finally {
    delete process.env.SKJOLD_APP;
    F.endre = null;
    unlinkSync(fil);
  }
});

let hemmelighet, gjenoppretting, dev;
test('koblet sub fra internett med tofaktor: 2FA-steget kreves før økten blir gyldig', async () => {
  auth.startTotpSetup(OWNER);
  const pending = JSON.parse(db.prepare("SELECT value FROM kv WHERE user=? AND key='totp_pending'").get(OWNER).value);
  hemmelighet = totp.decryptSecret(pending.enc);
  gjenoppretting = auth.confirmTotpSetup(OWNER, totp.totpNow(hemmelighet));
  const { cb, jar } = await logginn({ ip: INTERNETT });
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get('location'), '/login?skjold=1');
  assert.equal(cookieAv(cb, 'hl_sid'), null, 'ingen økt før koden');
  const pre = cookieAv(cb, 'hl_pre');
  assert.ok(pre, 'billetten til 2FA-steget');
  const st = await (await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/status', { headers: { cookie: jar } }))).json();
  assert.equal(st.steg, 'tofaktor');
  // Feil kode: ingen økt.
  const feil = await app.request(new Request('https://lab.eksempel.no/api/auth/totp', { method: 'POST', headers: { ...INTERNETT, 'content-type': 'application/json', cookie: jar }, body: JSON.stringify({ code: '000000' }) }));
  assert.equal(feil.status, 401);
  assert.equal(cookieAv(feil, 'hl_sid'), null);
  // Riktig kode, men ny enhet fra internett: må fortsatt godkjennes fra en kjent enhet (security.js), ingen økt ennå.
  const venter = await app.request(new Request('https://lab.eksempel.no/api/auth/totp', { method: 'POST', headers: { ...INTERNETT, 'content-type': 'application/json', cookie: jar }, body: JSON.stringify({ code: gjenoppretting[0], remember: true }) }));
  assert.equal(venter.status, 403);
  assert.equal((await venter.json()).code, 'DEVICE_APPROVAL_REQUIRED');
  assert.equal(cookieAv(venter, 'hl_sid'), null);
  // Uten godkjenning av nye enheter (Innstillinger → Sikkerhet): økt etter koden.
  kv.set(OWNER, 'sec51_policy', { deviceApproval: false });
  const igjen = await logginn({ ip: INTERNETT });
  const ok = await app.request(new Request('https://lab.eksempel.no/api/auth/totp', { method: 'POST', headers: { ...INTERNETT, 'content-type': 'application/json', cookie: igjen.jar }, body: JSON.stringify({ code: gjenoppretting[4], remember: true }) }));
  assert.equal(ok.status, 200, await ok.clone().text());
  assert.ok(cookieAv(ok, 'hl_sid'));
  // Revisjonsloggen viser metoden.
  const sist = db.prepare("SELECT method FROM sec51_audit WHERE user=? AND kind='login' ORDER BY id DESC LIMIT 1").get(OWNER);
  assert.equal(sist.method, 'skjold-2fa');
});

test('hjemme med tofaktor: kode kreves uten pålitelig enhet, men en pålitelig enhet hopper over', async () => {
  const uten = await logginn({ ip: HJEMME, origin: 'http://192.168.1.20:3000' });
  assert.equal(uten.cb.headers.get('location'), '/login?skjold=1');
  assert.equal(cookieAv(uten.cb, 'hl_sid'), null);
  // Pålitelig enhet: logg inn med passord + kode hjemme og husk enheten.
  const steg1 = await app.request(new Request('http://192.168.1.20:3000/api/auth/login', { method: 'POST', headers: { ...HJEMME, 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1', remember: true }) }));
  const { ticket } = await steg1.json();
  const steg2 = await app.request(new Request('http://192.168.1.20:3000/api/auth/totp', { method: 'POST', headers: { ...HJEMME, 'content-type': 'application/json' }, body: JSON.stringify({ ticket, code: gjenoppretting[1], remember: true }) }));
  assert.equal(steg2.status, 200);
  dev = cookieAv(steg2, 'hl_dev');
  assert.ok(dev);
  const med = await logginn({ ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  assert.equal(med.cb.headers.get('location'), '/', 'pålitelig enhet hjemme: ingen kode');
  // Samme enhetscookie fra internett teller ikke.
  const ute = await logginn({ ip: INTERNETT, jar: dev });
  assert.equal(ute.cb.headers.get('location'), '/login?skjold=1');
  assert.equal(cookieAv(ute.cb, 'hl_sid'), null);
});

const PKCE = (v) => createHash('sha256').update(v).digest('base64url');
test('appene: koden kommer tilbake til appen og byttes mot et token (Kalender og Skjoldlab)', async () => {
  // Hjemme med pålitelig enhet: rett tilbake til appen.
  const verifier = 'v'.repeat(50), state = 'app-state-123';
  const q = `?client=kalender&redirect=${encodeURIComponent('kalender://auth')}&state=${state}&cc=${PKCE(verifier)}`;
  const r = await logginn({ query: q, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const til = new URL(r.cb.headers.get('location'));
  assert.equal(`${til.protocol}//${til.host}`, 'kalender://auth');
  assert.equal(til.searchParams.get('state'), state);
  const tok = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: til.searchParams.get('code'), code_verifier: verifier, client: 'kalender', redirect: 'kalender://auth', device: 'Test' }) });
  assert.equal(tok.status, 200);
  assert.ok((await tok.json()).token);

  // Skjoldlab-appen fra internett: 2FA i nettleseren først, så kode til homelab://skjold-login og et fh_-token. Nettleseren beholder ingen økt.
  const v2 = 'w'.repeat(50), s2 = 'app-state-456';
  const q2 = `?client=skjoldlab&redirect=${encodeURIComponent('homelab://skjold-login')}&state=${s2}&cc=${PKCE(v2)}`;
  const ute = await logginn({ query: q2, ip: INTERNETT });
  assert.equal(ute.cb.headers.get('location'), `/login?skjold=1&next=${encodeURIComponent('/api/auth/skjold/app')}`);
  assert.equal(cookieAv(ute.cb, 'hl_sid'), null);
  // Uten 2FA: /app sender tilbake til innloggingen.
  const forTidlig = await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/app', { headers: { ...INTERNETT, cookie: ute.jar } }));
  assert.match(forTidlig.headers.get('location'), /^\/login\?skjold=1/);
  const kode = await app.request(new Request('https://lab.eksempel.no/api/auth/totp', { method: 'POST', headers: { ...INTERNETT, 'content-type': 'application/json', cookie: ute.jar }, body: JSON.stringify({ code: gjenoppretting[3] }) }));
  assert.equal(kode.status, 200, await kode.clone().text());
  const jar = [ute.jar, ...cookies(kode)].join('; ');
  const tilApp = await app.request(new Request('https://lab.eksempel.no/api/auth/skjold/app', { headers: { ...INTERNETT, cookie: jar } }));
  const u2 = new URL(tilApp.headers.get('location'));
  assert.equal(`${u2.protocol}//${u2.host}`, 'homelab://skjold-login');
  assert.equal(u2.searchParams.get('state'), s2);
  assert.ok((tilApp.headers.getSetCookie?.() ?? []).some((x) => /^hl_sid=;/.test(x) || /^hl_sid=.*Max-Age=0/i.test(x)), 'økten i nettleseren fjernes');
  const fh = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: u2.searchParams.get('code'), code_verifier: v2, client: 'skjoldlab', redirect: 'homelab://skjold-login', device: 'iPhone' }) });
  assert.equal(fh.status, 200);
  const j = await fh.json();
  assert.match(j.token, /^fh_/);
  assert.equal(j.user.id, OWNER);
  // Feil verifier: avvist.
  const igjen = await logginn({ query: q2, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const u3 = new URL(igjen.cb.headers.get('location'));
  const feil = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: u3.searchParams.get('code'), code_verifier: 'x'.repeat(50), client: 'skjoldlab', redirect: 'homelab://skjold-login' }) });
  assert.equal(feil.status, 400);
  // Ukjent sub i appen: feilen kommer tilbake til appen med appens state.
  F.sub = 'sub_ingen_kobling_123';
  const ukjent = await logginn({ query: q2, ip: nyHjemme(), origin: 'http://192.168.1.20:3000' });
  const u4 = new URL(ukjent.cb.headers.get('location'));
  assert.equal(u4.searchParams.get('state'), s2);
  assert.match(u4.searchParams.get('error_description'), /ikke koblet til en bruker her/);
  F.sub = 'sub_sebastian_abcdef';
});

test('Pakker får kun tilgang til egne pakker etter Cloud-retur', async () => {
  const v = 'p'.repeat(50), state = 'pakker-state-789', redirect = 'parcelpocket://auth', client = 'skjoldpakker';
  const query = '?' + new URLSearchParams({ client, redirect, state, cc: PKCE(v) });
  const r = await logginn({ query, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const til = new URL(r.cb.headers.get('location'));
  assert.equal(til.searchParams.get('state'), state);
  assert.equal(til.protocol + '//' + til.host, redirect);
  const tok = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code: til.searchParams.get('code'), code_verifier: v, client, redirect }) });
  const {token, scopes} = await tok.json();
  assert.deepEqual(scopes, ['pakker']);
  const headers = { authorization: 'Bearer ' + token };
  assert.equal((await app.request('/api/pakker', { headers })).status, 200);
  for (const path of ['/api/tracking/keys', '/api/me', '/api/tracking']) {
    assert.ok([401,403].includes((await app.request(path, {headers})).status), path);
  }
});

test('Skjold Huske: koden kommer tilbake til huske://auth og byttes mot et eget fh_-token', async () => {
  const v = 'h'.repeat(50), state = 'huske-state-789';
  const q = `?client=huske&redirect=${encodeURIComponent('huske://auth')}&state=${state}&cc=${PKCE(v)}`;
  const r = await logginn({ query: q, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const til = new URL(r.cb.headers.get('location'));
  assert.equal(`${til.protocol}//${til.host}`, 'huske://auth');
  assert.equal(til.searchParams.get('state'), state);
  // Feil retur-adresse godtas ikke.
  const galt = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: til.searchParams.get('code'), code_verifier: v, client: 'huske', redirect: 'kalender://auth' }) });
  assert.equal(galt.status, 400);
  const igjen = await logginn({ query: q, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const u = new URL(igjen.cb.headers.get('location'));
  const tok = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: u.searchParams.get('code'), code_verifier: v, client: 'huske', redirect: 'huske://auth', device: 'iPhone' }) });
  assert.equal(tok.status, 200);
  const j = await tok.json();
  assert.match(j.token, /^fh_/);
  assert.equal(j.app, 'huske');
  assert.equal(j.user.id, OWNER);
});

test('Skjold Finans: koden kommer tilbake til com.skjold.finans:/skjold-login og byttes mot et eget fh_-token', async () => {
  const v = 'h'.repeat(50), state = 'skjoldfinans-state-789';
  const q = `?client=skjoldfinans&redirect=${encodeURIComponent('com.skjold.finans:/skjold-login')}&state=${state}&cc=${PKCE(v)}`;
  const r = await logginn({ query: q, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const til = new URL(r.cb.headers.get('location'));
  assert.equal(til.href.split("?")[0], 'com.skjold.finans:/skjold-login');
  assert.equal(til.searchParams.get('state'), state);
  // Feil retur-adresse godtas ikke.
  const galt = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: til.searchParams.get('code'), code_verifier: v, client: 'skjoldfinans', redirect: 'kalender://auth' }) });
  assert.equal(galt.status, 400);
  const igjen = await logginn({ query: q, ip: HJEMME, origin: 'http://192.168.1.20:3000', jar: dev });
  const u = new URL(igjen.cb.headers.get('location'));
  const tok = await app.request('/api/auth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: u.searchParams.get('code'), code_verifier: v, client: 'skjoldfinans', redirect: 'com.skjold.finans:/skjold-login', device: 'iPhone' }) });
  assert.equal(tok.status, 200);
  const j = await tok.json();
  assert.match(j.token, /^fh_/);
  assert.equal(j.app, 'skjoldfinans');
  assert.equal((await app.request('/api/discovery')).headers.get('X-Skjold-Finans'), '1');
  const expired = await logginn({ query:q, ip:HJEMME, origin:'http://192.168.1.20:3000', jar:dev });
  const code = new URL(expired.cb.headers.get('location')).searchParams.get('code');
  const {db:finance} = await import('../server/finans/db.js');
  finance.prepare('UPDATE fh_app_codes SET exp=? WHERE code_hash=?').run(Date.now()-1, createHash('sha256').update(code).digest('hex'));
  const late = await app.request('/api/auth/token',{method:'POST',body:JSON.stringify({code})});
  assert.equal((await late.json()).code,'expired');
  assert.equal(j.user.id, OWNER);
  assert.deepEqual(j.scopes, ['finance:read', 'glimt:ask', 'homes:remove']);
  assert.ok(!j.refresh);
  const replay = await app.request('/api/auth/token', { method:'POST', body:JSON.stringify({code:u.searchParams.get('code')}) });
  assert.match((await replay.json()).error, /allerede brukt/);
  const headers = { authorization: 'Bearer ' + j.token };
  const me = await app.request('/api/me', { headers });
  assert.equal(me.status, 200);
  assert.equal((await me.json()).id, OWNER);
  const { issueToken } = await import('../server/finans/routes.js');
  const logo = await app.request('/finans/api/merchants/logo/flash', { method:'POST', headers, body:JSON.stringify({name:'Willys',country:'SE'}) });
  assert.equal(logo.status, 200);
  assert.match((await logo.json()).icon, /^data:image\/png;base64,/);
  assert.ok([401,403].includes((await app.request('/finans/api/settings', {method:'PUT', headers, body:'{}'})).status));
  const writer = issueToken(OWNER, { name: 'Testbilde', scopes: ['finance:write'] });
  const photo = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x20, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(24, 1)]);
  const saved = await app.request('/api/me/avatar', { method:'PUT', headers:{ authorization:'Bearer '+writer.token, 'content-type':'image/webp' }, body:photo });
  assert.equal(saved.status, 200);
  const { avatarUrl } = await (await app.request('/api/me', { headers })).json();
  assert.match(avatarUrl, /^\/api\/me\/avatar\?v=/);
  const image = await app.request(avatarUrl, { headers });
  assert.equal(image.status, 200);
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), photo);
  assert.ok([401,403].includes((await app.request('/api/me/avatar', { method:'DELETE', headers })).status));
  assert.ok([401,403].includes((await app.request('/api/users/'+OWNER+'/avatar', { headers })).status));
  assert.equal((await app.request('/finans/api/auth/logout', { method:'POST', headers })).status, 200);
  assert.equal((await app.request('/api/me', { headers })).status, 401);
});

test('/api/auth/app-code kan ikke lage kode for Skjoldlab-appen (bare Skjold-innloggingen kan)', async () => {
  const r = await app.request(new Request('http://192.168.1.20:3000/api/auth/app-code', { method: 'POST', headers: { ...HJEMME, 'content-type': 'application/json', cookie: dev },
    body: JSON.stringify({ client: 'skjoldlab', redirect: 'homelab://skjold-login', state: 'abcdefghij', code_challenge: PKCE('x'.repeat(50)) }) }));
  assert.equal(r.status, 400);
});

test('klientene: knappen på web, iPhone/iPad, Mac og Android, bare når serveren sier ja, og samme retur som Skjoldlab-appen', async () => {
  const { readFileSync } = await import('node:fs');
  const les = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  // Web: status før innlogging, knappen er skjult til serveren sier ja.
  assert.match(les('public/login.html'), /id="g-skjold"[^>]*class="skjold-knapp"|class="skjold-knapp"[^>]*id="g-skjold"/);
  assert.match(les('public/js/login.js'), /skjoldInnlogging === true/);
  assert.match(les('public/js/login.js'), /\/api\/auth\/skjold\/start/);
  // Fargene kommer fra tokenene, ikke hex.
  assert.doesNotMatch(les('public/css/pages/login.css').split('.skjold-knapp')[1] ?? '', /#[0-9a-f]{6}\b/i);
  // iOS: felles knapp og nettleservindu; Kalender og Skjoldlab-appen hver for seg.
  const knapp = les('apps/ios/Kalender/Sources/SkjoldKontoKnapp.swift');
  assert.match(knapp, /DS\.SkjoldKonto\.fillStart/);
  assert.match(knapp, /skjoldInnlogging/);
  assert.match(les('apps/ios/Kalender/Sources/SkjoldWebInnlogging.swift'), /ASWebAuthenticationSession\(url: url, callbackURLScheme: scheme\)/);
  const kal = les('apps/ios/Kalender/Sources/KalLogin.swift');
  const start = kal.slice(kal.indexOf('struct KalLogin41Start'), kal.indexOf('struct KalLegacyLogin'));
  assert.match(start, /SkjoldKontoKnapp\(action: \{ m\.viaSkjold\(\) \}\)/);
  assert.doesNotMatch(start, /quickName|viaApp|m\.skjold|Skjoldlab/);
  for (const method of ['passkey', 'qr', 'passord']) assert.ok(start.includes('"' + method + '"'));
  const cloud = kal.slice(kal.indexOf('    func viaSkjold('), kal.indexOf('    func handleRedirect('));
  assert.doesNotMatch(cloud, /firstReachable|KalAuth41\.candidates/);
  assert.match(cloud, /KalAuth41\.begin\(base: base, cloud: true\)/);
  assert.match(kal, /"https:\/\/kalender\." \+ domain/);
  assert.match(les('apps/ios/SharedKal/Core/KalAuthCore.swift'), /if p\.cloud == true \{\s*bases = \[p\.base\]/);
  assert.match(kal, /\/api\/auth\/skjold\/start\?" \+ KalAuth41\.query\(p\)/);
  assert.doesNotMatch(les('apps/ios/Kalender/Sources/KalLinks.swift'), /s\.adoptHomelab/);
  assert.match(kal, /error_description/);
  const lab = les('apps/ios/FinansHub/Sources/SkjoldInnloggingLab.swift');
  assert.match(lab, /homelab:\/\/skjold-login/);
  assert.match(lab, /guard q\("state"\) == state/);
  assert.match(les('apps/ios/FinansHub/Sources/PaperGate.swift'), /SkjoldLabInnloggingKnapp\(\)/);
  const mac = les('apps/ios/KalenderMac/Sources/MacLogin.swift');
  assert.match(mac, /SkjoldKontoKnapp\(action: \{ m\.viaSkjold\(\) \}\)/);
  assert.match(les('apps/ios/project.yml'), /KalenderMac:[\s\S]*?- path: Kalender\/Sources\/SkjoldKontoKnapp\.swift/);
  // Android: Kalender (kalender://auth) og Skjoldlab-appen (homelab://skjold-login).
  const ak = les('apps/android/kalender/src/main/java/no/kristo/kalender/Innlogging.kt');
  assert.match(ak, /fun skjoldLink\(p: Pending, base: String\): Uri = Uri\.parse\(base\.trimEnd\('\/'\) \+ "\/api\/auth\/skjold\/start\?" \+ query\(p\)\)/);
  assert.match(ak, /error_description/);
  assert.match(les('apps/android/kalender/src/main/java/no/kristo/kalender/ui/Innloggingsskjerm.kt'), /if \(s\.skjold\) SkjoldKontoKnapp\(onClick = \{ s\.viaSkjold\(\) \}\)/);
  const aa = les('apps/android/app/src/main/java/no/kristo/finanshub/SkjoldInnlogging.kt');
  assert.match(aa, /const val REDIRECT = "homelab:\/\/skjold-login"/);
  assert.match(aa, /state != s/);
  assert.match(les('apps/android/app/src/main/java/no/kristo/finanshub/AppViewModel.kt'), /if \(skjoldLoginSvar\(uri\)\) return/);
  assert.match(les('apps/android/app/src/main/java/no/kristo/finanshub/ui/PapirSider.kt'), /if \(SkjoldLogin\.mulig\) \{\s*SkjoldKontoKnapp/);
  for (const f of ['apps/android/app/src/main/java/no/kristo/finanshub/ui/SkjoldKontoKnapp.kt', 'apps/android/kalender/src/main/java/no/kristo/kalender/ui/SkjoldKontoKnapp.kt']) {
    assert.doesNotMatch(les(f), /Color\(0x/, `${f}: ingen hex`);
    assert.match(les(f), /DsSkjoldKonto\.fillStart/, f);
  }
});
