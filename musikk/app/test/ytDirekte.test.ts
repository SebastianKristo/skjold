import assert from 'node:assert/strict';
import test from 'node:test';
import { erLydvert, hlsLyd, lagYtDirekte, m4aLyd, videoId } from '../src/ytDirekte.ts';

const ID = 'dQw4w9WgXcQ';
const SPOR = `youtube:${ID}`;
const HLS = 'https://manifest.googlevideo.com/api/manifest/hls_variant/x.m3u8';
const LYD = 'https://manifest.googlevideo.com/api/manifest/hls_playlist/234/index.m3u8';
const M4A = 'https://rr1---sn-abc.googlevideo.com/videoplayback?itag=140';
const LISTE = `#EXTM3U
#EXT-X-MEDIA:URI="https://manifest.googlevideo.com/lav.m3u8",TYPE=AUDIO,GROUP-ID="233",NAME="Default",DEFAULT=YES
#EXT-X-MEDIA:URI="https://manifest.googlevideo.com/dub.m3u8",TYPE=AUDIO,GROUP-ID="234",NAME="Dub",DEFAULT=NO
#EXT-X-MEDIA:URI="${LYD}",TYPE=AUDIO,GROUP-ID="234",NAME="Default",DEFAULT=YES
#EXT-X-STREAM-INF:BANDWIDTH=300000,AUDIO="234"
https://manifest.googlevideo.com/video.m3u8`;
const ok = (o: object = {}) => ({
  playabilityStatus: { status: 'OK' }, videoDetails: { videoId: ID },
  streamingData: { expiresInSeconds: '21540', hlsManifestUrl: HLS, adaptiveFormats: [{ mimeType: 'audio/mp4; codecs="mp4a.40.2"', url: M4A, bitrate: 130000 }] }, ...o,
});
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

function rigg(svar: (url: string, o: RequestInit, nr: number) => Response | Promise<Response>, hls = true) {
  const r = { kall: [] as string[], logg: [] as string[], paa: true, tid: 1_000_000, yt: null as unknown as ReturnType<typeof lagYtDirekte> };
  r.yt = lagYtDirekte({ hls, paa: () => r.paa, naa: () => r.tid, logg: (t) => r.logg.push(t), hent: async (url, o) => { r.kall.push(url); return svar(url, o, r.kall.length); } });
  return r;
}

test('velger originalsporet i vanlig kvalitet fra HLS-lista', () => {
  assert.equal(hlsLyd(LISTE), LYD);
  assert.equal(hlsLyd('#EXTM3U\nhttps://manifest.googlevideo.com/video.m3u8'), null);
});

test('tar bare imot adresser hos YouTubes lydservere', () => {
  assert.ok(erLydvert(M4A));
  for (const u of ['http://rr1.googlevideo.com/x', 'https://googlevideo.com.eksempel.no/x', 'https://eksempel.no/?https://a.googlevideo.com/', undefined]) assert.equal(erLydvert(u), false);
  assert.equal(hlsLyd('#EXT-X-MEDIA:URI="https://eksempel.no/a.m3u8",TYPE=AUDIO,GROUP-ID="234"'), null);
  assert.equal(m4aLyd([{ mimeType: 'audio/webm; codecs="opus"', url: M4A }]), null);
});

test('bare YouTube-sanger slås opp', async () => {
  assert.equal(videoId('navidrome:abc'), null);
  const r = rigg(() => json(ok()));
  assert.equal(await r.yt.finn('navidrome:abc'), null);
  assert.equal(r.kall.length, 0);
});

test('iPhone får HLS, Android m4a', async () => {
  const i = rigg((u) => (u === HLS ? new Response(LISTE) : json(ok())));
  assert.equal((await i.yt.finn(SPOR))?.uri, LYD);
  const a = rigg(() => json(ok()), false);
  assert.equal((await a.yt.finn(SPOR))?.uri, M4A);
  assert.equal(a.kall.length, 1);
});

test('av betyr av: ingen kall og ingen adresse', async () => {
  const r = rigg(() => json(ok()), false);
  await r.yt.finn(SPOR);
  r.paa = false;
  assert.equal(r.yt.adresse(SPOR), null);
  assert.equal(await r.yt.finn('youtube:aaaaaaaaaaa'), null);
  assert.equal(r.kall.length, 1);
});

test('samtidige spørsmål deler ett oppslag, og svaret huskes til det nærmer seg utløp', async () => {
  const r = rigg(() => json(ok()), false);
  await Promise.all([r.yt.finn(SPOR), r.yt.finn(SPOR), r.yt.klar(SPOR)]);
  assert.equal(r.kall.length, 1);
  assert.ok(r.yt.adresse(SPOR));
  r.tid += 21540_000 - 20 * 60_000;
  assert.equal(r.yt.adresse(SPOR), null);
});

test('andre versjon spørres bare ved HTTP 400', async () => {
  const r = rigg((_, o, nr) => (nr === 1 ? json({}, 400) : json(ok())), false);
  assert.ok(await r.yt.finn(SPOR));
  assert.equal(r.kall.length, 2);
  const n = rigg(() => json({ playabilityStatus: { status: 'LOGIN_REQUIRED' } }), false);
  assert.equal(await n.yt.finn(SPOR), null);
  assert.equal(n.kall.length, 1);
});

test('tre nei på rad gir pause, så trykkene ikke blir tregere', async () => {
  const r = rigg(() => json({}, 403), false);
  for (const id of ['a', 'b', 'c', 'd']) assert.equal(await r.yt.finn('youtube:' + id.repeat(11)), null);
  assert.equal(r.kall.length, 3);
  r.tid += 10 * 60_000 + 1;
  await r.yt.finn(SPOR);
  assert.equal(r.kall.length, 4);
});

test('feil sang, direktesending og nettfeil gir serveren', async () => {
  for (const svar of [ok({ videoDetails: { videoId: 'xxxxxxxxxxx' } }), ok({ videoDetails: { videoId: ID, isLive: true } }), ok({ streamingData: {} })]) assert.equal(await rigg(() => json(svar), false).yt.finn(SPOR), null);
  assert.equal(await rigg(() => { throw new TypeError('nett'); }).yt.finn(SPOR), null);
});

test('et trykk venter aldri lenger enn fristen', async () => {
  const r = rigg(() => new Promise((ferdig) => setTimeout(() => ferdig(json(ok())), 120)), false);
  assert.equal(await r.yt.klar(SPOR, 20), null);
  assert.ok(await r.yt.finn(SPOR));
});

test('en sang som ikke lot seg spille, går via serveren etterpå', async () => {
  const r = rigg(() => json(ok()), false);
  await r.yt.finn(SPOR);
  r.yt.meldFeil(SPOR);
  assert.equal(r.yt.adresse(SPOR), null);
  assert.equal(await r.yt.finn(SPOR), null);
  assert.equal(r.kall.length, 1);
});

test('loggen inneholder verken adresse eller sang', async () => {
  const r = rigg(() => json(ok()), false);
  await r.yt.finn(SPOR);
  assert.match(r.logg.join(), /direkte oppslag: \d+ ms \(m4a\)/);
  assert.doesNotMatch(r.logg.join(), /googlevideo|dQw4/);
});

test('to sanger på rad uten lyd gir pause, også når oppslaget svarer', async () => {
  const id = (n: number) => `aaaaaaaaaa${n}`;
  const r = rigg((_url, o) => json(ok({ videoDetails: { videoId: JSON.parse(String(o.body)).videoId } })), false);
  const spill = async (n: number) => Boolean(await r.yt.finn(`youtube:${id(n)}`));
  assert.ok(await spill(1)); r.yt.meldFeil(`youtube:${id(1)}`);
  assert.ok(await spill(2)); r.yt.meldLyd();
  assert.ok(await spill(3)); r.yt.meldFeil(`youtube:${id(3)}`);
  assert.ok(await spill(4)); r.yt.meldFeil(`youtube:${id(4)}`);
  assert.equal(await spill(5), false);
  r.tid += 11 * 60_000;
  assert.ok(await spill(5));
});

test('uten server prøves sangen selv om oppslagene har pause', async () => {
  let kall = 0;
  const y = lagYtDirekte({ hent: async () => { kall++; throw new Error('nei'); }, hls: false, paa: () => true });
  for (const id of ['aaaaaaaaaa1', 'aaaaaaaaaa2', 'aaaaaaaaaa3']) await y.finn(`youtube:${id}`);
  const foer = kall;
  await y.finn('youtube:aaaaaaaaaa4');
  assert.equal(kall, foer);
  await y.finn('youtube:aaaaaaaaaa4', true);
  assert.equal(kall, foer + 1);
});

test('mangler lyden hos den første klienten, spørres én til', async () => {
  const r = rigg((_, o) => json(JSON.parse(String(o.body)).context.client.clientName === 'IOS' ? ok({ streamingData: { adaptiveFormats: ok().streamingData.adaptiveFormats } }) : { playabilityStatus: { status: 'UNPLAYABLE', reason: 'Not available' } }));
  const a = await r.yt.finn(SPOR);
  assert.equal(a?.uri, M4A);
  assert.match(a?.headers['User-Agent'] ?? '', /ios\.youtube/);
  assert.equal(r.kall.length, 2);
});

test('ber YouTube om innlogging eller robotsjekk, gir vi oss', async () => {
  for (const s of [{ status: 'LOGIN_REQUIRED' }, { status: 'UNPLAYABLE', reason: 'Sign in to confirm you’re not a bot' }]) {
    const r = rigg(() => json({ playabilityStatus: s }));
    assert.equal(await r.yt.finn(SPOR), null);
    assert.equal(r.kall.length, 1);
  }
});
