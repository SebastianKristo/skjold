// Værvideoene (server/backgrounds/video.js): valg av video (værtype × tid i Oslo), nedlasting med kontrollsum og Range.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { lagMidlertidig } from './lib/midlertidig.mjs';

process.env.DATA_DIR = lagMidlertidig('hl-bgvideo-');
process.env.BG_FILES_DIR = lagMidlertidig('hl-bgvideo-files-');
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-12';
process.env.MOCK_DATA = '1';
process.env.OLLAMA_URL = 'http://127.0.0.1:9';
process.env.BG_VIDEO_BASE = 'https://release.test/v';
const { hashPassword } = await import('../server/auth/password.js');
process.env.APP_PASSWORD_HASH = hashPassword('testpassord1');
const { default: fin } = await import('../server/finans/routes.js');
const { default: bg } = await import('../server/background.js');
const V = await import('../server/backgrounds/video.js');

const login = await fin.request('/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'testpassord1', device: 'test' }) });
const { token } = await login.json();
const H = { authorization: `Bearer ${token}` };
// 12:00 og 22:00 i Oslo (vintertid, UTC+1).
const NOON = Date.parse('2026-12-08T11:00:00Z'), NIGHT = Date.parse('2026-12-08T21:00:00Z'), DAWN = Date.parse('2026-12-08T05:30:00Z');

test('værtype fra MET-symbolet', () => {
  assert.equal(V.videoType('clearsky_day'), 'klart');
  assert.equal(V.videoType('fair_night'), 'klart');
  assert.equal(V.videoType('partlycloudy_day', 'partly'), 'sky');
  assert.equal(V.videoType('heavysleetshowers_day'), 'regn');
  assert.equal(V.videoType('lightsnow'), 'sno');
  assert.equal(V.videoType('fog'), 'take');
  assert.equal(V.videoType('rainandthunder'), 'torden');
  assert.equal(V.videoType('', ''), 'sky');
});

test('tid på døgnet regnes i Oslo', () => {
  assert.equal(V.videoPeriod(DAWN), 'morgen');
  assert.equal(V.videoPeriod(NOON), 'dag');
  assert.equal(V.videoPeriod(Date.parse('2026-12-08T17:00:00Z')), 'kveld');
  assert.equal(V.videoPeriod(NIGHT), 'natt');
  // Sommertid (UTC+2): 07:30 UTC er 09:30 i Oslo.
  assert.equal(V.videoPeriod(Date.parse('2026-06-08T07:30:00Z')), 'dag');
});

test('nabotiden lånes når kombinasjonen mangler', () => {
  assert.equal(V.videoKey('klart', 'kveld'), 'klart_kveld');
  assert.equal(V.videoKey('regn', 'kveld'), 'regn_natt');
  assert.equal(V.videoKey('regn', 'morgen'), 'regn_dag');
  assert.equal(V.videoKey('take', 'natt'), 'take_dag');
  assert.equal(V.videoKey('torden', 'natt'), 'torden');
  assert.equal(V.videoKey('sno', 'morgen', ['sky_dag']), 'sky_dag');
  assert.equal(V.videoKey('sno', 'morgen', []), null);
});

// Små falske filer med egne kontrollsummer.
const files = new Map();
const sums = {};
for (const k of V.VIDEO_KEYS) for (const ext of ['mp4', 'jpg']) {
  const name = `vaer-${k}.${ext}`;
  const buf = Buffer.from(`${name}:`.padEnd(1000, 'x'));
  files.set(name, buf);
  sums[name] = createHash('sha256').update(buf).digest('hex');
}
function withFetch(handler) {
  const orig = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts) => { calls.push(String(url)); return handler(String(url), opts); };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}

test('uten nedlastede filer: ingen video, og serveren svarer 404 på fila', async () => {
  V._videoReset(sums);
  const r = await bg.request('/?type=weather&w=400', { headers: H });
  const b = await r.json();
  assert.equal(b.type, 'weather');
  assert.equal(b.video, null);
  const f = await bg.request('/video/klart_dag.mp4', { headers: H });
  assert.equal(f.status, 404);
});

test('feil kontrollsum lagres ikke, og det prøves ikke igjen før det har gått en time', async () => {
  V._videoReset(sums);
  const f = withFetch(async () => new Response(Buffer.from('ødelagt')));
  try {
    assert.equal(await V.ensureVideos(NOON), 0);
    const n = f.calls.length;
    assert.equal(await V.ensureVideos(NOON + 60_000), 0);
    assert.equal(f.calls.length, n, 'ingen nye forsøk innen en time');
  } finally { f.restore(); }
  assert.equal(existsSync(join(V._videoDir(), 'vaer-klart_morgen.jpg')), false);
});

test('laster ned alle filene fra releasen og velger video etter været', async () => {
  V._videoReset(sums);
  const f = withFetch(async (url) => {
    const name = url.split('/').pop();
    return files.has(name) ? new Response(files.get(name)) : new Response('nei', { status: 404 });
  });
  try { assert.equal(await V.ensureVideos(NOON), V.VIDEO_KEYS.length); } finally { f.restore(); }
  assert.ok(f.calls.every((u) => u.startsWith('https://release.test/v/vaer-')));
  assert.equal(f.calls.length, V.VIDEO_KEYS.length * 2);

  assert.deepEqual(await V.videoFor({ symbol: 'lightrain_night', now: NIGHT }), {
    key: 'regn_natt', url: '/api/background/video/regn_natt.mp4', poster_url: '/api/background/video/regn_natt.jpg', loop: true, muted: true,
  });
  assert.equal((await V.videoFor({ symbol: 'clearsky_day', now: DAWN })).key, 'klart_morgen');

  // MOCK_DATA-været er «partlycloudy_day»: skyet.
  const b = await (await bg.request('/?type=weather&w=400', { headers: H })).json();
  assert.match(b.video?.key ?? '', /^sky_/);
  assert.ok(b.image_url || b.gradient, 'bildet er fortsatt med som reserve');
});

test('Vær-siden: type fra WMO-koden og tid fra sola på stedet', async () => {
  assert.equal(V.videoTypeOfCode(0), 'klart');
  assert.equal(V.videoTypeOfCode(1), 'klart');
  assert.equal(V.videoTypeOfCode(2), 'sky');
  assert.equal(V.videoTypeOfCode(3), 'sky');
  assert.equal(V.videoTypeOfCode(45), 'take');
  assert.equal(V.videoTypeOfCode(61), 'regn');
  assert.equal(V.videoTypeOfCode(81), 'regn');
  assert.equal(V.videoTypeOfCode(73), 'sno');
  assert.equal(V.videoTypeOfCode(86), 'sno');
  assert.equal(V.videoTypeOfCode(95), 'torden');
  const sol = { sunrise: '2026-12-11T09:12', sunset: '2026-12-11T15:14' };
  assert.equal(V.videoPeriodAt({ isDay: false, ...sol, now: '2026-12-11T18:16' }), 'natt');
  assert.equal(V.videoPeriodAt({ isDay: true, ...sol, now: '2026-12-11T10:00' }), 'morgen');
  assert.equal(V.videoPeriodAt({ isDay: true, ...sol, now: '2026-12-11T12:00' }), 'dag');
  assert.equal(V.videoPeriodAt({ isDay: true, ...sol, now: '2026-12-11T14:30' }), 'kveld');
  assert.equal(V.videoPeriodAt({ isDay: true, now: '2026-12-11T12:00' }), 'dag', 'uten soltider: dag');
  // Klart og kaldt om kvelden (skjermbildet fra Strömstad): klarvær-videoen for natta.
  const v = await V.videoForWeather({ current: { code: 0, isDay: false }, today: sol }, Date.parse('2026-12-11T17:16:00Z'));
  assert.equal(v.key, 'klart_natt');
  assert.equal(v.url, '/api/background/video/klart_natt.mp4');
  assert.equal(await V.videoForWeather(null), null);
});

test('serverer fila med Range og ETag', async () => {
  const full = await bg.request('/video/sky_dag.mp4', { headers: H });
  assert.equal(full.status, 200);
  assert.equal(full.headers.get('content-type'), 'video/mp4');
  assert.equal(full.headers.get('accept-ranges'), 'bytes');
  assert.equal((await full.arrayBuffer()).byteLength, 1000);

  const part = await bg.request('/video/sky_dag.mp4', { headers: { ...H, range: 'bytes=10-19' } });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 10-19/1000');
  assert.equal(Buffer.from(await part.arrayBuffer()).toString(), files.get('vaer-sky_dag.mp4').subarray(10, 20).toString());

  const tail = await bg.request('/video/sky_dag.mp4', { headers: { ...H, range: 'bytes=-5' } });
  assert.equal(tail.headers.get('content-range'), 'bytes 995-999/1000');

  const bad = await bg.request('/video/sky_dag.mp4', { headers: { ...H, range: 'bytes=5000-' } });
  assert.equal(bad.status, 416);

  const etag = full.headers.get('etag');
  assert.equal((await bg.request('/video/sky_dag.mp4', { headers: { ...H, 'if-none-match': etag } })).status, 304);

  const jpg = await bg.request('/video/sky_dag.jpg', { headers: H });
  assert.equal(jpg.headers.get('content-type'), 'image/jpeg');
});

test('bare kjente nøkler, og bare innloggede', async () => {
  assert.equal((await bg.request('/video/..%2Fhomelab.db', { headers: H })).status, 404);
  assert.equal((await bg.request('/video/ukjent_dag.mp4', { headers: H })).status, 404);
  assert.equal((await bg.request('/video/sky_dag.webm', { headers: H })).status, 404);
  assert.notEqual((await bg.request('/video/sky_dag.mp4')).status, 200);
});
