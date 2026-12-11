// Google Kalender fra Skjold-kontoen (server/kalender/birthdays.js, google-megler.js): brukeren har koblet Google Kalender én gang i
// Skjold Cloud, og Skjoldlab-brukeren er koblet til Skjold-kontoen. Testen bruker en falsk Skjold Cloud (_setCloudFetch) og et falskt
// Google Calendar API (_setGoogleFetch): ett klikk når tilgangen er gitt, samtykkesiden første gang, at ingen token lagres her, at
// denne måten foretrekkes framfor håndtaket per server, at fjernet tilgang kobler fra, og at «Logg ut» bare stopper bruken her.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-gkonto-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-gkonto';
process.env.USER_NAME = 'Sebastian';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.PUBLIC_URL = 'https://lab.eksempel.no';
process.env.LOCAL_URL = 'http://192.168.1.20:3000';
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
const { lagreSkjoldKonto, fjernSkjoldKonto } = await import('../server/cloud/konto.js');
const { kv, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');

/* ---------------- Falsk Skjold Cloud ---------------- */
const SRV = 'srv_lab1abc', HEMMELIG = 'sks_hemmelig_lab_123456', SUB = 'SkjoldSub1234567890abcdefABCDEF12';
const HANDTAK = 'gr_abcdefghijklmnop.' + 'H'.repeat(40);
const F = { kall: [], tilgang: false, koblet: true, utlopt: false, fremmedUrl: false };
function falskCloud(url, init = {}) {
  const u = new URL(url), body = init.body ? JSON.parse(init.body) : null;
  F.kall.push({ metode: init.method, sti: u.pathname, body });
  const svar = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
  if (init.headers?.authorization !== `Basic ${Buffer.from(`${SRV}:${HEMMELIG}`).toString('base64')}`) return svar({ error: 'invalid_client' }, 401);
  if (u.pathname === `/api/cloud/servers/${SRV}/google/konto-token`) {
    if (body.sub !== SUB || !F.koblet) return svar({ error: 'consent_required', connected: false, url: `https://cloud.eksempel.no/google/konto?server=${SRV}` }, 403);
    if (F.utlopt) return svar({ error: 'invalid_grant', error_description: 'trukket tilbake' }, 400);
    if (!F.tilgang) {
      const q = new URLSearchParams({ server: SRV, ...(body.return_url ? { retur: body.return_url } : {}) });
      return svar({ error: 'consent_required', connected: true, url: F.fremmedUrl ? `https://ond.eksempel.no/google/konto?${q}` : `https://cloud.eksempel.no/google/konto?${q}` }, 403);
    }
    return svar({ access_token: 'at-konto', expires_in: 3600, scope: 'openid email https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly', token_type: 'Bearer', email: 'kari@gmail.com' });
  }
  if (u.pathname === `/api/cloud/servers/${SRV}/google/token`) return svar({ access_token: 'at-handtak', expires_in: 3600 });
  if (/\/google\/gr_[a-z2-7]{16}$/.test(u.pathname)) return svar({ ok: true });
  return svar({ error: 'finnes ikke' }, 404);
}

/* ---------------- Falskt Google Calendar API ---------------- */
const G = { kall: [] };
function falskGoogle(url, init = {}) {
  const u = new URL(url);
  G.kall.push({ url: u.href, auth: init.headers?.authorization ?? '' });
  const svar = (data, status = 200) => Promise.resolve(new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } }));
  if (u.hostname === 'oauth2.googleapis.com') return svar({});
  if (!['Bearer at-konto', 'Bearer at-handtak'].includes(init.headers?.authorization)) return svar({ error: { message: 'unauthorized' } }, 401);
  if (u.pathname.endsWith('/users/me/calendarList')) return svar({ items: [{ id: 'kari@gmail.com', summary: 'kari@gmail.com', primary: true, accessRole: 'owner' }] });
  if (/\/calendars\/[^/]+\/events$/.test(u.pathname)) return svar({ items: [], nextSyncToken: 's1' });
  return svar({ error: { message: 'not found' } }, 404);
}
cloud._setCloudFetch(falskCloud);
bd._setGoogleFetch(falskGoogle);
kv.set(OWNER, 'skjold_cloud', { instanser: {}, servere: { lab: { serverId: SRV, hemmelighet: sealSecret(HEMMELIG), kobletAt: Date.now(), auto: true } }, meldt: {}, kalender: true });

const r0 = await app.request('/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'sebastian', password: 'testpassord1' }) });
const cookie = r0.headers.get('set-cookie').split(';')[0];
const A = async (path, method = 'GET', body) => {
  const r = await app.request(path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: 'manual' });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch { /* */ }
  return { status: r.status, body: j, text: t, headers: r.headers };
};
const alive = setInterval(() => {}, 1000);
test.after(() => { clearInterval(alive); cloud._setCloudFetch(null); });
const RETUR = '/#/kalender?settings=kal';

test('uten koblet Skjold-konto: knappen vises ikke, og kallet sier hva som mangler', async () => {
  const r = await A('/api/birthdays');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.google.skjoldKonto, false);
  const p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  assert.equal(p.status, 409);
  assert.match(p.body.error, /Skjold-kontoen først/);
});

test('første gang: samtykkesiden i Skjold Cloud, så tilbake og koblet', async () => {
  assert.deepEqual(lagreSkjoldKonto(OWNER, { sub: SUB, email: 'kari@eksempel.no' }), { ok: true });
  let r = await A('/api/birthdays');
  assert.equal(r.body.google.skjoldKonto, true);
  assert.equal(r.body.google.connected, false);

  F.tilgang = false;
  const p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.body.consent, true);
  const samtykke = new URL(p.body.url);
  assert.equal(samtykke.origin + samtykke.pathname, 'https://cloud.eksempel.no/google/konto');
  const kall = F.kall.findLast((k) => k.sti.endsWith('/google/konto-token'));
  assert.equal(kall.body.sub, SUB, 'Skjold-kontoens sub sendes til Skjold Cloud (aldri til nettleseren)');
  assert.ok(!p.text.includes(SUB));
  const retur = new URL(samtykke.searchParams.get('retur'));
  assert.equal(retur.pathname, '/api/birthdays/google/konto-callback');

  // Brukeren gir tilgang i Skjold Cloud, som sender tilbake med google_konto=ok
  F.tilgang = true;
  retur.searchParams.set('google_konto', 'ok');
  r = await A(retur.pathname + retur.search);
  assert.equal(r.status, 302, r.text);
  const loc = new URL(r.headers.get('location'));
  assert.equal(loc.searchParams.get('google'), 'ok', r.headers.get('location'));
  assert.equal(loc.hash, '#/kalender?settings=kal', 'tilbake dit brukeren startet');
  // Tilstanden er engangs
  assert.equal((await A(retur.pathname + retur.search)).status, 400);

  r = await A('/api/birthdays');
  assert.equal(r.body.google.connected, true);
  assert.equal(r.body.google.linkVia, 'skjold-konto');
  assert.equal(r.body.google.email, 'kari@gmail.com');
  const lagret = kv.get(OWNER, 'bd_google', {});
  assert.equal(lagret.konto, true);
  assert.ok(!lagret.megler && !lagret.refresh, 'ingen token eller håndtak lagres i Skjoldlab');
  assert.ok(!JSON.stringify(lagret).includes('at-konto'));

  // Kalender bruker tokenet fra Skjold-kontoen
  bd._setGoogleFetch(falskGoogle); // tøm token-cachen
  r = await A('/api/kalender/calendars/google');
  assert.equal(r.status, 200, r.text);
  assert.ok(G.kall.some((k) => k.url.includes('/users/me/calendarList') && k.auth === 'Bearer at-konto'));
});

test('Kalender-klientene ser knappen: skjoldKonto og linkVia i /api/kalender/calendars/google, ?kort=1 uten kall mot Google', async () => {
  let r = await A('/api/kalender/calendars/google');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.skjoldKonto, true);
  assert.equal(r.body.linkVia, 'skjold-konto');
  G.kall.length = 0;
  bd._setGoogleFetch(falskGoogle); // tøm token-cachen
  F.kall.length = 0;
  r = await A('/api/kalender/calendars/google?kort=1');
  assert.equal(r.status, 200, r.text);
  assert.deepEqual({ connected: r.body.connected, skjoldKonto: r.body.skjoldKonto, linkVia: r.body.linkVia, calendars: r.body.calendars }, { connected: true, skjoldKonto: true, linkVia: 'skjold-konto', calendars: [] });
  assert.equal(G.kall.length, 0, 'ingen kall mot Google');
  assert.equal(F.kall.length, 0, 'ingen token hentes for bare statusen');
  assert.ok(!r.text.includes('at-konto'), 'tokenet sendes aldri til klienten');
});

test('appene: samtykkesiden og tilbake til finanshub://bursdager', async () => {
  await A('/api/birthdays/google', 'DELETE');
  F.tilgang = false;
  const p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: 'finanshub://bursdager' });
  assert.equal(p.body.consent, true, p.text);
  const retur = new URL(new URL(p.body.url).searchParams.get('retur'));
  F.tilgang = true;
  retur.searchParams.set('google_konto', 'ok');
  const r = await A(retur.pathname + retur.search);
  assert.equal(r.status, 302, r.text);
  assert.match(r.headers.get('location'), /^finanshub:\/\/bursdager\?.*google=ok/);
  const k = await A('/api/kalender/calendars/google?kort=1');
  assert.equal(k.body.connected, true);
});

test('ett klikk når tilgangen allerede er gitt', async () => {
  await A('/api/birthdays/google', 'DELETE');
  const p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.body.ok, true);
  assert.equal(p.body.google.linkVia, 'skjold-konto');
});

test('avslag på samtykkesiden og en samtykkeadresse utenfor Skjold Cloud', async () => {
  await A('/api/birthdays/google', 'DELETE');
  F.tilgang = false;
  let p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  const retur = new URL(new URL(p.body.url).searchParams.get('retur'));
  retur.searchParams.set('google_konto', 'avvist');
  const r = await A(retur.pathname + retur.search);
  assert.equal(r.status, 302);
  assert.match(new URL(r.headers.get('location')).searchParams.get('error'), /Du ga ikke Skjoldlab tilgang/);
  assert.equal((await A('/api/birthdays')).body.google.connected, false);

  F.fremmedUrl = true;
  p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  F.fremmedUrl = false;
  assert.equal(p.status, 409, 'nettleseren sendes aldri til en adresse utenfor Skjold Cloud');
  assert.ok(!p.text.includes('ond.eksempel.no'));
});

test('Skjold-kontoen foretrekkes: håndtaket per server trekkes tilbake når brukeren bytter', async () => {
  kv.set(OWNER, 'bd_google', { ...kv.get(OWNER, 'bd_google', {}), konto: false, megler: sealSecret(HANDTAK), email: 'kari@gmail.com', calendarId: 'primary' });
  let r = await A('/api/birthdays');
  assert.equal(r.body.google.linkVia, 'skjold-cloud');
  assert.equal(r.body.google.skjoldKonto, true, 'byttet tilbys');
  F.tilgang = true;
  F.kall.length = 0;
  const p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  assert.equal(p.body.google.linkVia, 'skjold-konto');
  await new Promise((ok) => setTimeout(ok, 20));
  assert.ok(F.kall.some((k) => k.metode === 'DELETE' && k.sti.endsWith('/google/gr_abcdefghijklmnop')), 'det gamle håndtaket er sluppet');
  assert.equal(kv.get(OWNER, 'bd_google', {}).megler, null);
});

test('fjernet tilgang i Skjold Cloud eller trukket i Google: brukeren bes koble til på nytt', async () => {
  bd._setGoogleFetch(falskGoogle);
  F.tilgang = false;
  let r = await A('/api/kalender/calendars/google');
  assert.notEqual(r.status, 200);
  let s = await A('/api/birthdays');
  assert.equal(s.body.google.connected, false);
  assert.match(s.body.google.error, /Bruk Google Kalender fra Skjold-kontoen/);

  F.tilgang = true;
  await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  bd._setGoogleFetch(falskGoogle);
  F.utlopt = true;
  r = await A('/api/kalender/calendars/google');
  F.utlopt = false;
  s = await A('/api/birthdays');
  assert.equal(s.body.google.connected, false);
  assert.match(s.body.google.error, /Koble til på nytt/);
});

test('«Logg ut» stopper bare bruken her, og en frakoblet Skjold-konto slår av måten', async () => {
  await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  F.kall.length = 0;
  let r = await A('/api/birthdays/google', 'DELETE');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.google.connected, false);
  assert.ok(!F.kall.some((k) => k.metode === 'DELETE'), 'koblingen på Skjold-kontoen styres i Skjold Cloud');

  await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  fjernSkjoldKonto(OWNER);
  bd._setGoogleFetch(falskGoogle);
  r = await A('/api/kalender/calendars/google');
  assert.notEqual(r.status, 200);
  const s = await A('/api/birthdays');
  assert.equal(s.body.google.connected, false);
  assert.equal(s.body.google.skjoldKonto, false);
});

/* ---------------- Av seg selv (5.10.1) ---------------- */
const kontoKall = () => F.kall.filter((k) => k.sti.endsWith('/google/konto-token')).length;
const nullstill = (g = {}) => { kv.set(OWNER, 'bd_google', g); bd._setGoogleFetch(falskGoogle); F.kall.length = 0; }; // tømmer også forsøkene

test('av seg selv: Skjold-kontoen brukes uten knappen når Skjold Cloud gir tilgang', async () => {
  assert.deepEqual(lagreSkjoldKonto(OWNER, { sub: SUB, email: 'kari@eksempel.no' }), { ok: true });
  nullstill();
  F.tilgang = true;
  const r = await A('/api/birthdays');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.google.connected, true);
  assert.equal(r.body.google.linkVia, 'skjold-konto');
  assert.equal(r.body.google.email, 'kari@gmail.com');
  assert.equal(kontoKall(), 1);
  assert.ok(!r.text.includes('at-konto'), 'tokenet sendes aldri til klienten');
  const lagret = kv.get(OWNER, 'bd_google', {});
  assert.ok(lagret.konto && !lagret.megler && !lagret.refresh);
});

test('av seg selv i Kalender: ?kort=1 viser koblet fra Skjold-kontoen', async () => {
  nullstill();
  F.tilgang = true;
  const r = await A('/api/kalender/calendars/google?kort=1');
  assert.equal(r.status, 200, r.text);
  assert.equal(r.body.connected, true);
  assert.equal(r.body.linkVia, 'skjold-konto');
});

test('av seg selv: nei fra Skjold Cloud vises som før, og Cloud spørres høyst hvert 10. minutt', async () => {
  nullstill();
  F.tilgang = false;
  let r = await A('/api/birthdays');
  assert.equal(r.body.google.connected, false);
  assert.equal(r.body.google.skjoldKonto, true, 'knappen står der som reserve');
  assert.equal(r.body.google.error, null, 'ingen feilmelding for et automatisk forsøk');
  await A('/api/birthdays');
  await A('/api/kalender/calendars/google?kort=1');
  assert.equal(kontoKall(), 1, 'ikke spam mot Skjold Cloud');
  // Gir Cloud tilgang senere, plukkes det opp etter pausen (her: forsøkene tømt)
  F.tilgang = true;
  assert.equal((await A('/api/birthdays')).body.google.connected, false, 'fortsatt i pausen');
  bd._setGoogleFetch(falskGoogle);
  assert.equal((await A('/api/birthdays')).body.google.linkVia, 'skjold-konto');
});

test('av seg selv overstyrer ikke en annen Google-kobling eller «Logg ut»', async () => {
  // Koblet via håndtaket per server: beholdes
  nullstill({ megler: sealSecret(HANDTAK), email: 'kari@gmail.com', calendarId: 'primary' });
  F.tilgang = true;
  let r = await A('/api/birthdays');
  assert.equal(r.body.google.linkVia, 'skjold-cloud');
  assert.equal(kontoKall(), 0);

  // «Logg ut» huskes: ikke koblet igjen av seg selv
  nullstill();
  assert.equal((await A('/api/birthdays')).body.google.linkVia, 'skjold-konto');
  r = await A('/api/birthdays/google', 'DELETE');
  assert.equal(r.body.google.connected, false);
  bd._setGoogleFetch(falskGoogle);
  F.kall.length = 0;
  r = await A('/api/birthdays');
  assert.equal(r.body.google.connected, false);
  assert.equal(r.body.google.skjoldKonto, true);
  await A('/api/kalender/calendars/google?kort=1');
  assert.equal(kontoKall(), 0, 'ingen forsøk etter at brukeren har logget ut');

  // Knappen slår det på igjen
  const p = await A('/api/birthdays/google/skjold-konto', 'POST', { return: RETUR });
  assert.equal(p.body.ok, true, p.text);
  assert.equal(kv.get(OWNER, 'bd_google', {}).kontoAv, false);
});
