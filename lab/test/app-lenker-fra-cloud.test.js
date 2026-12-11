// App-lenker fra Skjold Cloud: uten APPLE_TEAM_ID og ANDROID_CERT_SHA256 i env bruker /.well-known/ verdiene eieren av Skjold
// Cloud har satt i Valhalla, når Skjoldlab er koblet. Env vinner. Hentes høyst én gang i timen, og glemmes ved frakobling.
import { test, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'hl-app-lenker-'));
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-applenker';
process.env.NODE_ENV = 'test';
process.env.OCR_FALLBACK = '0';
process.env.SKJOLD_CLOUD_URL = 'https://cloud.eksempel.no';
delete process.env.MOCK_DATA;
delete process.env.SKJOLD_CLOUD_KEY;
delete process.env.APPLE_TEAM_ID;
delete process.env.APPLE_APP_ID;
delete process.env.ANDROID_CERT_SHA256;

const { default: app } = await import('../server/index.js');
const cloud = await import('../server/cloud/kobling.js');
const { kv, OWNER } = await import('../server/db.js');
const { sealSecret } = await import('../server/settings.js');

const FP = Array.from({ length: 32 }, (_, i) => (i * 3).toString(16).padStart(2, '0').toUpperCase().slice(-2)).join(':');
const FP_ENV = Array.from({ length: 32 }, () => 'AB').join(':');
const ID = 'srv_1abc', HEMMELIG = 'sks_hemmelig_app_lenker';
const F = { kall: [], status: 200, svar: { apple_team_id: 'ABCDE12345', android_sha256_cert_fingerprints: [FP, 'ugyldig'], ios_apps: ['no.kristo.finanshub'], paths: ['/l/*', '/join/*'] } };
cloud._setCloudFetch(async (url, init = {}) => {
  const u = new URL(url);
  F.kall.push({ sti: u.pathname, auth: init.headers?.authorization });
  if (u.pathname !== `/api/cloud/servers/${ID}/app-lenker`) return new Response('{}', { status: 404 });
  if (init.headers?.authorization !== `Basic ${Buffer.from(`${ID}:${HEMMELIG}`).toString('base64')}`) return new Response('{}', { status: 401 });
  return new Response(JSON.stringify(F.svar), { status: F.status, headers: { 'content-type': 'application/json' } });
});
after(() => cloud._setCloudFetch(null));

const koblet = () => kv.set(OWNER, 'skjold_cloud', { instanser: {}, meldt: {}, kalender: false, servere: { lab: { serverId: ID, hemmelighet: sealSecret(HEMMELIG), kobletAt: Date.now() } } });
const aasa = async () => { const r = await app.request('/.well-known/apple-app-site-association'); return { status: r.status, body: await r.json() }; };
const links = async () => (await app.request('/.well-known/assetlinks.json')).json();

beforeEach(() => {
  kv.del(OWNER, 'skjold_cloud');
  Object.assign(F, { kall: [], status: 200 });
  delete process.env.APPLE_TEAM_ID; delete process.env.ANDROID_CERT_SHA256;
});

test('ikke koblet: ingenting hentes, og filene er tomme som før', async () => {
  assert.equal(await cloud.hentAppLenker({ tving: true }), null);
  assert.equal(F.kall.length, 0);
  assert.equal((await aasa()).status, 404);
  assert.deepEqual(await links(), []);
});

test('koblet: verdiene fra Skjold Cloud gir AASA med /l/ og /join/, og assetlinks med gyldige fingeravtrykk', async () => {
  koblet();
  const v = await cloud.hentAppLenker();
  assert.deepEqual(v, { teamId: 'ABCDE12345', androidSha256: [FP] }, 'ugyldige verdier forkastes');
  const a = await aasa();
  assert.equal(a.status, 200);
  const d = a.body.applinks.details[0];
  assert.equal(d.appID, 'ABCDE12345.no.kristo.finanshub');
  assert.ok(d.paths.includes('/l/*') && d.paths.includes('/join/*') && d.paths.includes('/app-auth'));
  assert.deepEqual(a.body.webcredentials.apps, ['ABCDE12345.no.kristo.finanshub', 'ABCDE12345.no.kristo.kalender', 'ABCDE12345.no.kristo.kalender.mac']);
  const l = await links();
  assert.deepEqual(l[0].target, { namespace: 'android_app', package_name: 'no.kristo.finanshub', sha256_cert_fingerprints: [FP] });
  // Hentes ikke igjen før det har gått en time
  await cloud.hentAppLenker();
  assert.equal(F.kall.length, 1);
});

test('env vinner over Skjold Cloud', async () => {
  koblet();
  await cloud.hentAppLenker({ tving: true });
  process.env.APPLE_TEAM_ID = 'ZZZZZ99999'; process.env.ANDROID_CERT_SHA256 = FP_ENV;
  assert.equal((await aasa()).body.applinks.details[0].appID, 'ZZZZZ99999.no.kristo.finanshub');
  assert.deepEqual((await links())[0].target.sha256_cert_fingerprints, [FP_ENV]);
});

test('nettfeil beholder de forrige verdiene, 404 (eldre Skjold Cloud) gir ingen, og frakobling glemmer dem', async () => {
  koblet();
  await cloud.hentAppLenker({ tving: true });
  F.status = 503;
  await cloud.hentAppLenker({ tving: true });
  assert.equal((await aasa()).status, 200, 'forrige verdi brukes fortsatt');
  F.status = 404;
  await cloud.hentAppLenker({ tving: true });
  assert.equal((await aasa()).status, 404);
  F.status = 200;
  await cloud.hentAppLenker({ tving: true });
  await cloud.kobleFra();
  assert.equal(cloud.appLenkerFraCloud(), null);
  assert.equal((await aasa()).status, 404);
});
