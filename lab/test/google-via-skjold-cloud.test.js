// Google Kalender med ett klikk via Skjold Cloud (server/kalender/google-megler.js): uten egen Google-klient, men koblet til Skjold Cloud,
// går innloggingen via Google-megleren i Skjold Cloud. Testen bruker en falsk Skjold Cloud (_setCloudFetch) og et falskt Google Calendar API
// (_setGoogleFetch): start → samtykke → cloud-callback → claim, at hovedkalenderen er valgt med en gang, at tilgangstokens hentes fra
// Skjold Cloud (aldri med egen klient), at håndtaket ikke når nettleseren, at utløpt tilgang kobler fra, og at «Logg ut» fjerner koblingen.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-gcloud-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-gcloud';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.LOCAL_URL = 'http://192.168.1.20:3000';
process.env.SKJOLD_TAILSCALE_URL = 'http://homelab.tailnet-eksempel.ts.net:3000';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.GOOGLE_CLIENT_ID;
delete process.env.GOOGLE_CLIENT_SECRET;
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');

const { default: app } = await import('../server/index.js');
const cloud = await import('../server/cloud/kobling.js');
const bd = await import('../server/kalender/birthdays.js');
const { kv, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');

/* ---------------- Falsk Skjold Cloud (Google-megleren) ---------------- */
const SRV = 'srv_lab1abc', HEMMELIG = 'sks_hemmelig_lab_123456';
const HANDTAK = 'gr_abcdefghijklmnop.' + 'H'.repeat(40);
const F = { kall: [], koder: new Map(), handtak: new Set(), tokenFeil: null, startFeil: null };
function falskCloud(url, init = {}) {
  const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
  F.kall.push({ metode: init.method, sti: u.pathname, body, auth: init.headers?.authorization ?? '' });
  const svar = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
  assert.equal(u.origin, 'https://cloud.eksempel.no');
  if (init.headers?.authorization !== `Basic ${Buffer.from(`${SRV}:${HEMMELIG}`).toString('base64')}`) return svar({ error: 'invalid_client' }, 401);
  const m = new RegExp(`^/api/cloud/servers/${SRV}/google/(start|claim|token|gr_[a-z2-7]{16})$`).exec(u.pathname);
  if (!m) return svar({ error: 'finnes ikke' }, 404);
  if (m[1] === 'start') {
    if (F.startFeil) return svar(F.startFeil.data, F.startFeil.status);
    const r = new URL(body.return_url);
    if (!['https://lab.eksempel.no', 'http://192.168.1.20:3000', 'http://homelab.tailnet-eksempel.ts.net:3000'].includes(r.origin)) return svar({ error: 'invalid_request' }, 400);
    F.sisteRetur = body.return_url; F.sisteScopes = body.scopes; F.sisteMellomside = body.mellomside;
    const google = `https://accounts.google.com/o/oauth2/v2/auth?client_id=cloud-klient&state=cloudstate`;
    // Ny Skjold Cloud gir mellomsiden når Skjoldlab ber om den; F.gammelCloud = eldre Skjold Cloud som alltid gir Google-adressen
    if (F.startUrl) return svar({ url: F.startUrl, expires_in: 600 });
    if (body.mellomside === true && !F.gammelCloud) return svar({ url: `https://cloud.eksempel.no/google/fortsett?state=cloudstate`, mellomside: true, expires_in: 600 });
    return svar({ url: google, expires_in: 600 });
  }
  if (m[1] === 'claim') {
    if (!F.koder.has(body.code)) return svar({ error: 'invalid_grant', error_description: 'koden er ukjent, brukt eller utløpt' }, 400);
    F.koder.delete(body.code);
    F.handtak.add(HANDTAK);
    return svar({ refresh_handle: HANDTAK, email: 'ola@gmail.com', sub: 'g1', scopes: ['openid', 'email', 'https://www.googleapis.com/auth/calendar.events', 'https://www.googleapis.com/auth/calendar.readonly'] });
  }
  if (m[1] === 'token') {
    if (F.tokenFeil) return svar(F.tokenFeil, 400);
    if (!F.handtak.has(body.refresh_handle)) return svar({ error: 'invalid_grant' }, 400);
    return svar({ access_token: 'at-fra-cloud', expires_in: 3600, scope: 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly', token_type: 'Bearer' });
  }
  F.handtak.delete(body?.refresh_handle);
  return svar({ ok: true });
}

/* ---------------- Falsk Google Calendar API ---------------- */
const G = { kall: [] };
function falskGoogle(url, init = {}) {
  const u = new URL(url);
  G.kall.push({ url: u.href, auth: init.headers?.authorization ?? '' });
  const svar = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
  if (u.hostname === 'oauth2.googleapis.com') return svar({ error: 'invalid_client' }, 401); // egen klient skal aldri brukes her
  if (init.headers?.authorization !== 'Bearer at-fra-cloud') return svar({ error: { message: 'unauthorized' } }, 401);
  if (u.pathname.endsWith('/users/me/calendarList')) return svar({ items: [{ id: 'ola@gmail.com', summary: 'ola@gmail.com', primary: true, accessRole: 'owner', backgroundColor: '#4285f4' }, { id: 'jobb@group.calendar.google.com', summary: 'Jobb', accessRole: 'owner' }] });
  if (/\/calendars\/[^/]+\/events$/.test(u.pathname)) return svar({ items: [], nextSyncToken: 's1' });
  return svar({ error: { message: 'not found' } }, 404);
}

cloud._setCloudFetch(falskCloud);
bd._setGoogleFetch(falskGoogle);

const r0 = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
const cookie = r0.headers.get('set-cookie').split(';')[0];
const A = async (path, method = 'GET', body, headers = {}) => {
  const r = await app.request(path, { method, headers: { cookie, ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* */ }
  return { status: r.status, body: j, text: t, headers: r.headers };
};
const alive = setInterval(() => {}, 1000);
test.after(() => { clearInterval(alive); cloud._setCloudFetch(null); });

/** Start koblingen som appen gjør (POST /google/start → /google/auth), og «godkjenn hos Google» (Cloud sender tilbake med kode). */
async function kobleTil(retur = '/#/innstillinger/kalendere') {
  let r = await A('/api/birthdays/google/start', 'POST', { return: retur });
  assert.equal(r.status, 200, r.text);
  r = await A(r.body.url);
  assert.equal(r.status, 302, r.text);
  assert.equal(F.sisteMellomside, true, 'Skjoldlab ber om mellomsiden');
  const forventet = F.gammelCloud ? /^https:\/\/accounts\.google\.com\// : /^https:\/\/cloud\.eksempel\.no\/google\/fortsett\?state=/;
  assert.match(r.headers.get('location'), forventet, 'nettleseren går via mellomsiden i Skjold Cloud');
  const ret = new URL(F.sisteRetur);
  assert.equal(ret.pathname, '/api/birthdays/google/cloud-callback');
  const kode = 'K'.repeat(40);
  F.koder.set(kode, true);
  ret.searchParams.set('google_code', kode);
  return A(ret.pathname + ret.search);
}

test('uten Skjold Cloud og uten egen klient: ikke satt opp', async () => {
  const r = await A('/api/birthdays');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.google.configured, false);
  assert.equal(r.body.google.via, null);
});

test('koblet til Skjold Cloud: ett klikk kobler Google Kalender, og hovedkalenderen er valgt med en gang', async () => {
  kv.set(OWNER, 'skjold_cloud', { instanser: {}, servere: { lab: { serverId: SRV, hemmelighet: sealSecret(HEMMELIG), kobletAt: Date.now(), auto: true } }, meldt: {}, kalender: true });
  let r = await A('/api/birthdays');
  assert.equal(r.body.google.configured, true);
  assert.equal(r.body.google.via, 'skjold-cloud');
  assert.equal(r.body.google.connected, false);

  r = await kobleTil();
  assert.equal(r.status, 302, r.text);
  const loc = new URL(r.headers.get('location'), 'http://x');
  assert.equal(loc.searchParams.get('google'), 'ok', r.headers.get('location'));
  assert.ok(F.sisteScopes.includes('https://www.googleapis.com/auth/calendar.events'));
  assert.ok(!r.headers.get('location').includes(HANDTAK));

  r = await A('/api/birthdays');
  assert.equal(r.body.google.connected, true);
  assert.equal(r.body.google.linkVia, 'skjold-cloud');
  assert.equal(r.body.google.email, 'ola@gmail.com');
  assert.ok(!r.text.includes(HANDTAK) && !r.text.includes('H'.repeat(40)), 'håndtaket når aldri nettleseren');
  const lagret = kv.get(OWNER, 'bd_google', {}) ?? {};
  assert.match(String(lagret.megler), /^enc1:/, 'håndtaket er kryptert');
  assert.equal(lagret.mainCalendarId, 'primary', 'hovedkalenderen er valgt');

  // Kalender: tokenet hentes fra Skjold Cloud, og Google-kalendrene vises
  r = await A('/api/kalender/calendars/google');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.connected, true);
  assert.equal(r.body.main.id, 'primary');
  assert.ok(F.kall.some((k) => k.sti.endsWith('/google/token') && k.body.refresh_handle === HANDTAK));
  assert.ok(!G.kall.some((k) => k.url.startsWith('https://oauth2.googleapis.com/token')), 'egen klient brukes ikke');
  assert.ok(G.kall.some((k) => k.url.includes('/users/me/calendarList') && k.auth === 'Bearer at-fra-cloud'));
});

test('en brukt eller falsk kode fra nettleseren kobler ingenting', async () => {
  const r = await A('/api/birthdays/google/cloud-callback?state=finnes-ikke&google_code=' + 'X'.repeat(40));
  assert.equal(r.status, 400);
});

test('avslag hos Google gir en norsk feilmelding tilbake', async () => {
  let r = await A('/api/birthdays/google/start', 'POST', { return: '/#/innstillinger/kalendere' });
  r = await A(r.body.url);
  const ret = new URL(F.sisteRetur);
  ret.searchParams.set('google_error', 'access_denied');
  r = await A(ret.pathname + ret.search);
  assert.equal(r.status, 302);
  assert.match(new URL(r.headers.get('location'), 'http://x').searchParams.get('error'), /Du ga ikke tilgang i Google/);
});

test('Skjold Cloud uten Google-klient: start gir meldingen fra Skjold Cloud', async () => {
  F.startFeil = { status: 503, data: { error: 'unavailable', error_description: 'Google Kalender er ikke satt opp i Skjold Cloud ennå.' } };
  let r = await A('/api/birthdays/google/start', 'POST', { return: '/' });
  r = await A(r.body.url);
  F.startFeil = null;
  assert.equal(r.status, 502);
  assert.match(r.text, /ikke satt opp i Skjold Cloud/);
});

test('eldre Skjold Cloud uten mellomside: Skjoldlab sender rett til Google som før', async () => {
  F.gammelCloud = true;
  try {
    const r = await kobleTil('/');
    assert.equal(new URL(r.headers.get('location'), 'http://x').searchParams.get('google'), 'ok');
  } finally { F.gammelCloud = false; }
});

test('en adresse som verken er mellomsiden eller Google, godtas ikke', async () => {
  for (const u of ['https://angriper.eksempel.no/google/fortsett?state=x', 'https://cloud.eksempel.no.angriper.eksempel.no/google/fortsett?state=x']) {
    F.startUrl = u;
    let r = await A('/api/birthdays/google/start', 'POST', { return: '/' });
    r = await A(r.body.url);
    F.startUrl = null;
    assert.equal(r.status, 502, u);
    assert.ok(!String(r.headers.get('location') ?? '').startsWith(u), u);
  }
});

test('trukket tilgang i Google: koblingen fjernes og brukeren bes koble til på nytt', async () => {
  bd._setGoogleFetch(falskGoogle); // tøm token-cachen
  F.tokenFeil = { error: 'invalid_grant', error_description: 'trukket tilbake' };
  const r = await A('/api/kalender/calendars/google');
  F.tokenFeil = null;
  assert.notEqual(r.status, 200);
  const s = await A('/api/birthdays');
  assert.equal(s.body.google.connected, false);
  assert.match(s.body.google.error, /Koble til på nytt/);
});

test('logg ut: håndtaket fjernes i Skjold Cloud og her', async () => {
  let r = await kobleTil('/');
  assert.equal(new URL(r.headers.get('location'), 'http://x').searchParams.get('google'), 'ok');
  r = await A('/api/birthdays/google', 'DELETE');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.google.connected, false);
  assert.ok(F.kall.some((k) => k.metode === 'DELETE' && k.sti.endsWith('/google/gr_abcdefghijklmnop') && k.body.refresh_handle === HANDTAK));
  assert.equal(kv.get(OWNER, 'bd_google', {}).megler, null);
});

test('egen Google-klient går foran Skjold Cloud (uendret flyt)', async () => {
  const gammel = kv.get(OWNER, 'cfg', {}) ?? {};
  kv.set(OWNER, 'cfg', { ...gammel, googleClientId: 'egen-klient.apps.googleusercontent.com', googleClientSecret: sealSecret('egen-hemmelighet') });
  try {
    let r = await A('/api/birthdays');
    assert.equal(r.body.google.via, 'egen');
    r = await A('/api/birthdays/google/start', 'POST', { return: '/' });
    r = await A(r.body.url);
    assert.equal(r.status, 302);
    const loc = new URL(r.headers.get('location'));
    assert.equal(loc.searchParams.get('client_id'), 'egen-klient.apps.googleusercontent.com');
    assert.equal(new URL(loc.searchParams.get('redirect_uri')).pathname, '/api/birthdays/google/callback');
  } finally {
    kv.set(OWNER, 'cfg', gammel);
  }
});
