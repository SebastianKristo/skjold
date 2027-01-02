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

test('feiler lyden, hentes én ny adresse. Feiler den også, går sangen via serveren', async () => {
  const r = rigg(() => json(ok()), false);
  await r.yt.finn(SPOR);
  assert.equal(r.yt.meldFeil(SPOR), true);
  assert.equal(r.yt.adresse(SPOR), null);
  assert.equal((await r.yt.finn(SPOR))?.uri, M4A);
  assert.equal(r.kall.length, 2);
  assert.equal(r.yt.meldFeil(SPOR), false);
  assert.equal(await r.yt.finn(SPOR), null);
  assert.equal(r.kall.length, 2);
});

test('bytter telefonen nett, hentes adressene på nytt', async () => {
  const r = rigg(() => json(ok()), false);
  await r.yt.finn(SPOR);
  r.yt.nyttNett();
  assert.equal(r.yt.adresse(SPOR), null);
  assert.ok(await r.yt.finn(SPOR));
  assert.equal(r.kall.length, 2);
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
  // Hver sang får én ny adresse først. Det er sangene som ender hos serveren, som telles.
  const stum = async (n: number) => { assert.ok(await spill(n)); assert.equal(r.yt.meldFeil(`youtube:${id(n)}`), true); assert.ok(await spill(n)); assert.equal(r.yt.meldFeil(`youtube:${id(n)}`), false); };
  await stum(1);
  assert.ok(await spill(2)); r.yt.meldLyd();
  await stum(3);
  await stum(4);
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

test('er den første klienten treg, spørres reserven samtidig, og det første svaret med lyd vinner', async () => {
  const navn = (o: RequestInit) => JSON.parse(String(o.body)).context.client.clientName as string;
  const treg = (ms: number, v: Response) => new Promise<Response>((f) => setTimeout(() => f(v), ms));
  const kall: string[] = [];
  const lag = (svar: (n: string) => Response | Promise<Response>, parallell: number) => lagYtDirekte({ hent: async (_, o) => { kall.push(navn(o)); return svar(navn(o)); }, hls: false, paa: () => true, parallell });
  const reserve = ok({ streamingData: { adaptiveFormats: ok().streamingData.adaptiveFormats } });
  const a = await lag((n) => (n === 'IOS' ? json(reserve) : treg(150, json(ok()))), 15).finn(SPOR);
  assert.match(a?.headers['User-Agent'] ?? '', /ios\.youtube/);
  assert.deepEqual(kall, ['VISIONOS', 'IOS']);
  // Svarer den første i tide, spørres ingen andre.
  kall.length = 0;
  assert.ok(await lag(() => json(ok()), 50).finn(SPOR));
  await new Promise((f) => setTimeout(f, 80));
  assert.deepEqual(kall, ['VISIONOS']);
  // Ber den første om innlogging mens reserven er spurt, gir vi oss likevel.
  kall.length = 0;
  assert.equal(await lag((n) => (n === 'IOS' ? treg(120, json(reserve)) : treg(40, json({ playabilityStatus: { status: 'LOGIN_REQUIRED' } }))), 10).finn(SPOR), null);
});

test('en smakebit av sangen brukes ikke', () => {
  const f = (ms: number) => [{ mimeType: 'audio/mp4; codecs="mp4a.40.2"', url: M4A, bitrate: 130000, approxDurationMs: String(ms) }];
  assert.equal(m4aLyd(f(30_000), 200), null);
  assert.equal(m4aLyd(f(199_000), 200), M4A);
  assert.equal(m4aLyd(f(30_000), 40), M4A);
  assert.equal(m4aLyd(f(30_000)), M4A);
});

test('reserven prøves midt i fila, og et nei der gir serveren', async () => {
  const STOR = `${M4A}&clen=6000000`;
  const lag = (midt: number) => rigg((url, o) => {
    if (url === STOR) return new Response('', { status: midt });
    return json(JSON.parse(String(o.body)).context.client.clientName === 'IOS' ? ok({ streamingData: { adaptiveFormats: [{ mimeType: 'audio/mp4; codecs="mp4a.40.2"', url: STOR, bitrate: 130000 }] } }) : { playabilityStatus: { status: 'UNPLAYABLE', reason: 'Not available' } });
  }, false);
  const nei = lag(403);
  assert.equal(await nei.yt.finn(SPOR), null);
  assert.equal(nei.kall.filter((k) => k === STOR).length, 1);
  const ja = lag(206);
  assert.equal((await ja.yt.finn(SPOR))?.uri, STOR);
  // En uklar feil stopper ikke sangen.
  assert.equal((await lag(503).yt.finn(SPOR))?.uri, STOR);
});

test('ber YouTube oss vente (429), spør vi ikke igjen før tiden er ute', async () => {
  const r = rigg(() => new Response('', { status: 429, headers: { 'Retry-After': '90' } }));
  assert.equal(await r.yt.finn(SPOR), null);
  const kall = r.kall.length;
  r.tid += 60_000;
  assert.equal(await r.yt.finn('youtube:aaaaaaaaaaa'), null);
  assert.equal(r.kall.length, kall);
  r.tid += 40_000;
  await r.yt.finn('youtube:bbbbbbbbbbb');
  assert.ok(r.kall.length > kall);
});

test('besøks-ID-en fra YouTube sendes med, og første avslag uten den spørres én gang til', async () => {
  const BESOK = 'CgtBQkNERUZHSElKSyiA%3D%3D';
  const robot = { responseContext: { visitorData: BESOK }, playabilityStatus: { status: 'UNPLAYABLE', reason: 'Sign in to confirm you’re not a bot' } };
  const sendt: (string | undefined)[] = [];
  const r = rigg((url, o) => {
    if (url !== 'https://youtubei.googleapis.com/youtubei/v1/player?prettyPrint=false') return json(ok());
    const b = JSON.parse(String(o.body));
    sendt.push(b.context.client.visitorData);
    assert.equal((o.headers as Record<string, string>)['X-Goog-Visitor-Id'], b.context.client.visitorData);
    return json(b.context.client.visitorData === BESOK ? ok({ responseContext: { visitorData: BESOK }, videoDetails: { videoId: b.videoId } }) : robot);
  }, false);
  assert.ok(await r.yt.finn(SPOR));
  assert.ok(await r.yt.finn('youtube:aaaaaaaaaaa'));
  assert.deepEqual(sendt, [undefined, BESOK, BESOK]);
  assert.doesNotMatch(r.logg.join(), /CgtBQ/);
  // Avvist også med besøks-ID: vi gir oss, og neste sang begynner på nytt uten.
  const alltid = rigg(() => json(robot), false);
  assert.equal(await alltid.yt.finn(SPOR), null);
  assert.equal(alltid.kall.length, 2);
  assert.equal(await alltid.yt.finn('youtube:aaaaaaaaaaa'), null);
  assert.equal(alltid.kall.length, 3);
  // Et rart svar brukes ikke som besøks-ID.
  const rar = rigg(() => json({ ...robot, responseContext: { visitorData: 'a b\n<script>' } }), false);
  assert.equal(await rar.yt.finn(SPOR), null);
  assert.equal(rar.kall.length, 1);
});

test('nektes lyden, spørres YouTube én gang til med ny besøks-ID, og en bestått prøve gjelder en stund', async () => {
  const BIT = 'https://rr1---sn-abc.googlevideo.com/videoplayback/bit0';
  const spilleliste = `#EXTM3U\n#EXTINF:5.0,\n${BIT}`;
  let nr = 0, nekt = 1;
  const sendt: (string | undefined)[] = [];
  const r = rigg((url, o) => {
    if (url === HLS) return new Response(LISTE);
    if (url === LYD) return new Response(spilleliste);
    if (url === BIT) return new Response('', { status: nekt-- > 0 ? 403 : 200 });
    const b = JSON.parse(String(o.body));
    sendt.push(b.context.client.visitorData);
    return json(ok({ responseContext: { visitorData: `CgtBQkNERUZHSElKSyiA${++nr}` }, videoDetails: { videoId: b.videoId } }));
  });
  assert.equal((await r.yt.finn(SPOR))?.uri, LYD);
  assert.deepEqual(sendt, [undefined, undefined]);
  assert.equal(r.kall.filter((k) => k === BIT).length, 2);
  // Neste sang prøves ikke på nytt.
  assert.ok(await r.yt.finn('youtube:aaaaaaaaaaa'));
  assert.equal(r.kall.filter((k) => k === BIT).length, 2);
  // Etter en avspillingsfeil prøves lyden igjen.
  r.yt.meldFeil(SPOR);
  assert.ok(await r.yt.finn(SPOR));
  assert.equal(r.kall.filter((k) => k === BIT).length, 3);
  // Nektes lyden hver gang, brukes serveren.
  nekt = 99;
  r.yt.meldFeil('youtube:aaaaaaaaaaa');
  assert.equal(await r.yt.finn('youtube:aaaaaaaaaaa'), null);
});
