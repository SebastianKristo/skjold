// Pluto TV og «Utgang via en annen Skjold-node» i Direkte-TV (docs/DIREKTE-TV.md):
//  - Pluto-adressene (jmp2.uk, v1-stitcher med tomme/plassholder-parametere) rettes, Pluto-økten (boot) og v2-adressen,
//    kanallisten og programoversikten leses, og skjøtene (#EXT-X-DISCONTINUITY) bevares og telles i «Test»
//  - noden: rutene (gruppe/kilde/kanal), tokenet, nodens egne feil, og at hele kanalen (oppslag, lister, segmenter)
//    går gjennom noden – mot en falsk node (samme protokoll som backup/videresend.js) og falske Pluto/SVT-servere.
// Ingen ekte nett: alt er syntetisk.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

// Ingen henting av kanallogoer fra nettet i testene
process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-pluto-'));

const pluto = await import('../src/livetv/pluto.js');
const net = await import('../src/livetv/net.js');
const { parseMediaPlaylist, rewriteMediaPlaylist } = await import('../src/livetv/hls.js');
const { parseMasterPlaylist } = await import('../src/livetv/m3u.js');
const { directVariants } = await import('../src/livetv/direct.js');
const { diagnoseStream } = await import('../src/livetv/diagnose.js');
const { presetById } = await import('../src/livetv/presets.js');
const { resolveStream, forgetResolved } = await import('../src/livetv/resolve.js');

const TG = '6202357dea93940007d723ca';
const ST = '693addd62bf6cf7414c4b2fc';

function tsWith(streamTypes: number[]): Buffer {
  const pkt = (pid: number, payload: number[]) => {
    const b = Buffer.alloc(188, 0xff);
    b[0] = 0x47;
    b[1] = 0x40 | (pid >> 8);
    b[2] = pid & 0xff;
    b[3] = 0x10;
    Buffer.from([0, ...payload]).copy(b, 4);
    return b;
  };
  const pat = [0x00, 0xb0, 13, 0, 1, 0xc1, 0, 0, 0, 1, 0xe1, 0x00, 0, 0, 0, 0];
  const es = streamTypes.flatMap((t, i) => [t, 0xe1, 0x01 + i, 0xf0, 0]);
  const pmt = [0x02, 0xb0, 13 + es.length, 0, 1, 0xc1, 0, 0, 0xe1, 0x01, 0xf0, 0, ...es, 0, 0, 0, 0];
  const head = Buffer.concat([pkt(0, pat), pkt(0x100, pmt)]);
  const fill = Buffer.alloc(188 * 20 - head.length);
  for (let i = 0; i < fill.length; i += 188) fill[i] = 0x47;
  return Buffer.concat([head, fill]);
}

/** Pluto-medieliste: program, reklame (annen vert, andre kodeker), program igjen. */
const PLUTO_MEDIA = [
  '#EXTM3U',
  '#EXT-X-VERSION:3',
  '#EXT-X-TARGETDURATION:6',
  '#EXT-X-MEDIA-SEQUENCE:500',
  '#EXT-X-DISCONTINUITY-SEQUENCE:7',
  '#EXTINF:6.0,',
  'prog/a1.ts',
  '#EXTINF:6.0,',
  'prog/a2.ts',
  '#EXT-X-DISCONTINUITY',
  '#EXTINF:5.0,',
  'https://ads.plutotv.net/ad/b1.ts',
  '#EXTINF:5.0,',
  'https://ads.plutotv.net/ad/b2.ts',
  '#EXT-X-DISCONTINUITY',
  '#EXTINF:6.0,',
  'prog/c1.ts',
  '',
].join('\n');

describe('Pluto TV: adresser, økt, kanalliste og guide (rene)', () => {
  test('gjenkjenner Pluto-adresser og finner kanal-id-en', () => {
    assert.ok(pluto.isPlutoUrl(`https://jmp2.uk/plu-${TG}.m3u8`));
    assert.ok(pluto.isPlutoUrl(`https://service-stitcher.clusters.pluto.tv/v1/stitch/embed/hls/channel/${TG}/master.m3u8?deviceId=`));
    assert.ok(!pluto.isPlutoUrl('https://pluto.tv/'));
    assert.ok(!pluto.isPlutoUrl('https://jmp2.uk/annet.m3u8'));
    assert.ok(!pluto.isPlutoUrl('https://cdn.eksempel.no/channel/x/master.m3u8'));
    assert.equal(pluto.plutoChannelId(`https://jmp2.uk/plu-${TG.toUpperCase()}.m3u8`), TG);
    assert.equal(pluto.plutoChannelId(`https://cfd-v4.prd.pluto.tv/v2/stitch/hls/channel/${ST}/master.m3u8?jwt=x`), ST);
    assert.equal(pluto.plutoChannelId('https://cdn.eksempel.no/live.m3u8'), null);
  });

  test('fyller inn deviceId, ny sid, deviceType=web og tømmer plassholdere – resten står', () => {
    const iptv =
      `https://service-stitcher.clusters.pluto.tv/v1/stitch/embed/hls/channel/${TG}/master.m3u8?advertisingId={{advertisingId}}&appName=web&appVersion=unknown` +
      '&deviceDNT=0&deviceId={{deviceId}}&deviceMake=Chrome&deviceModel=web&deviceType=&deviceVersion=unknown&includeExtendedEvents=false&sid=&userId=&serverSideAds=true';
    const out = new URL(pluto.fillPlutoParams(iptv, { deviceId: 'enhet-1', sid: 'okt-1' }, Date.UTC(2026, 11, 2)));
    const q = out.searchParams;
    assert.equal(q.get('deviceId'), 'enhet-1');
    assert.equal(q.get('sid'), 'okt-1');
    assert.equal(q.get('deviceType'), 'web');
    assert.equal(q.get('advertisingId'), '');
    assert.equal(q.get('includeExtendedEvents'), 'false');
    assert.equal(q.get('serverSideAds'), 'true', 'reklamen beholdes i strømmen');
    assert.equal(q.get('appVersion'), '9.0.0', '«unknown» erstattes');
    assert.equal(q.get('clientTime'), '2026-12-02T00:00:00.000Z');
    // Ny sid for hver avspilling, også når adressen hadde en
    const again = new URL(pluto.fillPlutoParams(out.toString(), { deviceId: 'enhet-1', sid: 'okt-2' }));
    assert.equal(again.searchParams.get('sid'), 'okt-2');
    assert.match(pluto.plutoV1Url(ST, { deviceId: 'd', sid: 's' }), new RegExp(`/v1/stitch/embed/hls/channel/${ST}/master\\.m3u8\\?.*deviceId=d.*sid=s`));
  });

  test('Pluto-økten (boot) gir v2-adressen med jwt; sid legges til når Pluto ikke har satt den', () => {
    const now = Date.UTC(2026, 11, 2, 12);
    const s = pluto.parseBoot({ sessionToken: 'jwt-1', servers: { stitcher: 'https://stitcher.pluto.tv/' }, stitcherParams: '?deviceId=x&serverSideAds=true', refreshInSec: 3600 }, now);
    assert.equal(s.stitcher, 'https://stitcher.pluto.tv');
    assert.equal(s.renewAt, now + 3540_000);
    const u = new URL(pluto.plutoV2Url(s, TG, 'sid-ny'));
    assert.equal(u.pathname, `/v2/stitch/hls/channel/${TG}/master.m3u8`);
    assert.equal(u.searchParams.get('jwt'), 'jwt-1');
    assert.equal(u.searchParams.get('sid'), 'sid-ny');
    assert.equal(u.searchParams.get('serverSideAds'), 'true');
    assert.equal(u.searchParams.get('masterJWTPassthrough'), 'true');
    const egen = new URL(pluto.plutoV2Url({ ...s, stitcherParams: 'sid=plutos' }, TG, 'sid-ny'));
    assert.equal(egen.searchParams.get('sid'), 'plutos');
    assert.throws(() => pluto.parseBoot({ servers: {} }), /ingen økt/);
  });

  test('kanallisten (begge formatene) og navneoppslag', () => {
    const v2 = pluto.parsePlutoChannels({ data: [{ id: TG, name: 'Top Gear', number: 120, images: [{ type: 'colorLogoPNG', url: 'https://images.pluto.tv/tg.png' }] }, { id: 'ugyldig', name: 'X' }] });
    assert.deepEqual(v2, [{ id: TG, name: 'Top Gear', slug: null, number: 120, logo: 'https://images.pluto.tv/tg.png', category: null }]);
    const old = pluto.parsePlutoChannels([
      { _id: ST, name: 'Star Trek: The Original Series', slug: 'star-trek-tos', number: 300, colorLogoPNG: { path: 'https://images.pluto.tv/st.png' } },
      { _id: 'aaaaaaaaaaaaaaaaaaaaaaaa', name: 'Come Dine with Me (720p)' },
    ]);
    assert.equal(old.length, 2);
    assert.equal(pluto.matchPlutoChannel(old, ['Star Trek: The Original Series', 'Star Trek'])?.id, ST);
    assert.equal(pluto.matchPlutoChannel(old, ['Come Dine with Me'])?.id, 'aaaaaaaaaaaaaaaaaaaaaaaa', '«(720p)» teller ikke');
    assert.equal(pluto.matchPlutoChannel(old, ['Star Trek'])?.id, ST, 'begynner med');
    assert.equal(pluto.matchPlutoChannel(old, ['BBC Food']), null);
  });

  test('programoversikten fra Plutos tidslinjer', () => {
    const tl = {
      data: [
        {
          channelId: TG,
          timelines: [
            { start: '2026-12-02T18:00:00Z', stop: '2026-12-02T19:00:00Z', title: 'Top Gear', episode: { name: 'Episode 3', description: 'Biler.', genre: 'Reality', season: 12, number: 3, series: { name: 'Top Gear', type: 'tv' } } },
            { start: '2026-12-02T19:00:00Z', stop: '2026-12-02T18:00:00Z', title: 'Feil tid' },
          ],
        },
        { channelId: 'ffffffffffffffffffffffff', timelines: [{ start: '2026-12-02T18:00:00Z', stop: '2026-12-02T19:00:00Z', title: 'Ukjent' }] },
      ],
    };
    const p = pluto.parsePlutoTimelines(tl, (id) => (id === TG ? 'skjold.pluto-topgear' : null));
    assert.equal(p.length, 1);
    assert.deepEqual(
      { ch: p[0]!.channel, title: p[0]!.title, sub: p[0]!.subTitle, desc: p[0]!.desc, s: p[0]!.season, e: p[0]!.episode },
      { ch: 'skjold.pluto-topgear', title: 'Top Gear', sub: 'Episode 3', desc: 'Biler.', s: 12, e: 3 },
    );
    assert.equal(p[0]!.start, Date.UTC(2026, 11, 2, 18));
  });
});

describe('Pluto TV: lange adresser og tydelige feil (rene)', () => {
  test('oppstarten ber om «ikke spor meg» (kortere økt-token)', () => {
    const u = new URL(pluto.bootUrl('enhet-1', Date.UTC(2026, 11, 3)));
    assert.equal(u.searchParams.get('isClientDNT'), 'true');
    assert.equal(u.searchParams.get('clientID'), 'enhet-1');
  });

  test('lange kildeadresser står som en kort referanse i Skjolds signerte adresser', async () => {
    const { packUpstream, unpackUpstream, streamUrl, verifyStream, LONG_UPSTREAM } = await import('../src/livetv/stream.js');
    const short = 'https://cdn.eksempel.no/v.m3u8';
    assert.equal(packUpstream(short), short, 'korte adresser står som før');
    const long = `https://stitcher.pluto.tv/v2/stitch/hls/channel/${TG}/720/playlist.m3u8?jwt=${'a'.repeat(3000)}`;
    const ref = packUpstream(long);
    assert.match(ref, /^ref:[\w-]{24}$/);
    assert.equal(unpackUpstream(ref), long);
    assert.equal(unpackUpstream('ref:finnes-ikke-finnes-ikke-x'), null);
    assert.equal(unpackUpstream('ftp://x'), null);
    // Jellyfin-veien: adressen er godt under 4096 tegn (grensen i ffmpeg), og signaturen gir den lange adressen tilbake
    const url = streamUrl(TG, 'v', long);
    assert.ok(url.length < LONG_UPSTREAM, `${url.length} tegn`);
    const q = new URL(url).searchParams;
    assert.equal(verifyStream(TG, 'v', q.get('u'), q.get('x'), q.get('s')), long);
    assert.equal(verifyStream(TG, 'a', q.get('u'), q.get('x'), q.get('s')), null, 'annen type');
    assert.equal(verifyStream('annen', 'v', q.get('u'), q.get('x'), q.get('s')), null, 'annen kanal');
    // Direkte avspilling: samme for medielisten og segmentene
    const { playMediaUrl, playSegmentUrl, verifyPlay } = await import('../src/livetv/direct.js');
    const auth = { userId: 'u1', exp: Math.floor(Date.now() / 1000) + 600 };
    const m = playMediaUrl(TG, auth, long);
    assert.ok(m.length < LONG_UPSTREAM, `${m.length} tegn`);
    const mq = Object.fromEntries(new URL(m, 'http://x').searchParams);
    assert.equal(verifyPlay('v', TG, mq, Date.now(), () => true)?.data, long);
    const sq = Object.fromEntries(new URL(playSegmentUrl(TG, auth, `${long}&seg=1.ts`), 'http://x').searchParams);
    assert.equal(verifyPlay('s', TG, sq, Date.now(), () => true)?.data, `${long}&seg=1.ts`);
    assert.equal(verifyPlay('v', TG, sq, Date.now(), () => true), null, 'en segmentsignatur er ingen mediesignatur');
  });

  test('uten Pluto-økt: tydelig norsk grunn, og den gamle stitcheren som reserve', async () => {
    pluto.forgetPluto();
    const fake = { key: 'test-403', fetchJson: async () => ({ status: 403, json: { message: 'Forbidden' } }) };
    assert.equal(await pluto.plutoSession(fake), null);
    assert.match(pluto.plutoBootError('test-403')!, /Pluto TV ga ingen økt \(boot\.pluto\.tv svarte 403 – Pluto TV finnes trolig ikke i landet/);
    assert.match(await pluto.plutoStreamUrl(TG, fake), /\/v1\/stitch\/embed\/hls\/channel\//);
    const { plutoMasterFailure } = await import('../src/livetv/direct.js');
    assert.equal(
      plutoMasterFailure(403, pluto.plutoBootError('test-403')),
      'Pluto TV ga 403 på hovedlisten – Pluto godtok ikke økten, eller kanalen sendes ikke i landet serveren (eller noden) står i. Pluto TV ga ingen økt (boot.pluto.tv svarte 403 – Pluto TV finnes trolig ikke i landet serveren (eller noden) står i)',
    );
    const down = { key: 'test-nede', fetchJson: async () => Promise.reject(new TypeError('fetch failed')) };
    assert.equal(await pluto.plutoSession(down), null);
    assert.match(pluto.plutoBootError('test-nede')!, /får ikke kontakt med boot\.pluto\.tv/);
    pluto.forgetPluto();
  });
});

describe('skjøter (#EXT-X-DISCONTINUITY) – reklameavbrudd', () => {
  test('medielisten: antall skjøter og hvilken del hvert segment hører til', () => {
    const m = parseMediaPlaylist(PLUTO_MEDIA, 'https://stitcher.pluto.tv/v2/x/720/playlist.m3u8');
    assert.equal(m.discontinuities, 2);
    assert.deepEqual(m.entries.map((e) => e.part), [0, 0, 1, 1, 2]);
  });

  test('omskrivingen beholder skjøtene og justerer DISCONTINUITY-SEQUENCE når listen kortes ned', () => {
    const out = rewriteMediaPlaylist(PLUTO_MEDIA, 'https://stitcher.pluto.tv/v2/x/720/playlist.m3u8', { keep: 2, startAtEdge: true });
    const lines = out.trim().split('\n');
    assert.ok(lines.includes('#EXT-X-MEDIA-SEQUENCE:503'));
    assert.ok(lines.includes('#EXT-X-DISCONTINUITY-SEQUENCE:8'), 'skjøten foran b1 ble kuttet bort sammen med b1');
    assert.equal(lines.filter((l) => l === '#EXT-X-DISCONTINUITY').length, 1);
    // Skjøten står foran segmentet etter reklamen, og reklamen peker til sin egen vert
    const i = lines.indexOf('#EXT-X-DISCONTINUITY');
    assert.equal(lines[i + 2], 'https://stitcher.pluto.tv/v2/x/720/prog/c1.ts');
    assert.ok(lines.includes('https://ads.plutotv.net/ad/b2.ts'));
    // Hele listen (ingen kutt): begge skjøtene og den opprinnelige DISCONTINUITY-SEQUENCE
    const all = rewriteMediaPlaylist(PLUTO_MEDIA, 'https://stitcher.pluto.tv/v2/x/720/playlist.m3u8', { keep: 10 });
    assert.equal(all.split('\n').filter((l) => l === '#EXT-X-DISCONTINUITY').length, 2);
    assert.match(all, /#EXT-X-DISCONTINUITY-SEQUENCE:7/);
  });

  test('Pluto uten CODECS kan spilles direkte (H.264 + AAC er Plutos format); andre kilder må si det', () => {
    const master = parseMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\n720/playlist.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360\n360/playlist.m3u8\n');
    const no = directVariants(master);
    assert.equal(no.variants, null);
    const yes = directVariants(master, {}, true);
    assert.ok(yes.variants && yes.variants.length === 2);
    assert.deepEqual(yes.codecs, ['avc1', 'mp4a.40.2']);
  });

  test('«Test» viser skjøtene og at reklamen har andre kodeker', async () => {
    const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\n720/playlist.m3u8\n';
    const seg = (u: string) => (u.includes('/ad/') ? tsWith([0x1b, 0x81]) : tsWith([0x1b, 0x0f]));
    const fetcher = async (url: string) => {
      if (url.endsWith('master.m3u8')) return { status: 200, url, type: '', body: Buffer.from(master) };
      if (url.includes('playlist.m3u8')) return { status: 200, url, type: '', body: Buffer.from(PLUTO_MEDIA) };
      return { status: 200, url, type: 'video/mp2t', body: seg(url) };
    };
    const d = await diagnoseStream('https://stitcher.pluto.tv/v2/stitch/hls/channel/x/master.m3u8', { source: 'Pluto TV', fetcher });
    assert.ok(d.ok, d.verdict);
    assert.equal(d.playlist?.discontinuities, 2);
    assert.ok(d.discontinuity);
    assert.equal(d.discontinuity!.count, 2);
    assert.equal(d.discontinuity!.parts.length, 3);
    assert.deepEqual(d.discontinuity!.parts.map((p) => p.audio.join()), ['aac', 'ac3', 'aac']);
    assert.equal(d.discontinuity!.differentCodecs, true);
    const step = d.steps.find((s) => s.label === 'Reklameavbrudd')!;
    assert.match(step.detail, /2 skjøter/);
    assert.match(d.verdict, /skjøtene \(reklamen\) har ulike kodeker/);
  });
});

describe('ruter og node (rene)', () => {
  const relay = { id: 'n1', name: 'Hytta', url: 'http://hytta.eksempel.ts.net:8091', token: 't'.repeat(32), country: 'SE', checkedAt: null };
  test('kanal → gruppe/kilde, og «direkte» overstyrer gruppen', () => {
    const routes = { groups: { se: 'n1' }, sources: { egen: 'n1' }, channels: { svt2: 'direkte' } };
    assert.equal(net.routeFor({ id: 'svt1', preset_id: 'svt1', source_id: 'presets' }, routes, [relay])?.name, 'Hytta');
    assert.equal(net.routeFor({ id: 'svt2', preset_id: 'svt2', source_id: 'presets' }, routes, [relay]), null);
    assert.equal(net.routeFor({ id: 'nrk1', preset_id: 'nrk1', source_id: 'presets' }, routes, [relay]), null);
    assert.equal(net.routeFor({ id: 'c_1', preset_id: null, source_id: 'egen' }, routes, [relay])?.id, 'n1');
    assert.equal(net.routeFor({ id: 'c_1', preset_id: null, source_id: 'egen' }, routes, []), null, 'slettet node = direkte');
  });

  test('validering av adresse og token; landet i «hvor er jeg»-svarene', () => {
    assert.equal(net.validRelayUrl(' http://hytta.tailnet-navn.ts.net:8091/ '), 'http://hytta.tailnet-navn.ts.net:8091');
    assert.throws(() => net.validRelayUrl('ftp://x'), /http/);
    assert.throws(() => net.validRelayUrl('http://a:b@x'), /passord/);
    assert.throws(() => net.validRelayUrl('http://x/?u=1'), /\?/);
    assert.throws(() => net.validRelayToken('kort'), /16/);
    assert.throws(() => net.validRelayToken('a b'.repeat(10)), /mellomrom/);
    assert.equal(net.parseCountry('fl=1\nip=192.0.2.1\nloc=SE\ntls=TLSv1.3\n'), 'SE');
    assert.equal(net.parseCountry('{"country":"no"}'), 'NO');
    assert.equal(net.parseCountry('<html>'), null);
  });
});

// ---------------------------------------------------------------- falsk node + falske kilder

const TOKEN = 'delt-hemmelig-token-1234567890';
type Upstream = (u: URL, headers: http.IncomingHttpHeaders) => { status?: number; type?: string; body: string | Buffer; final?: string } | null;
const seen: { u: string; headers: http.IncomingHttpHeaders }[] = [];
let upstream: Upstream = () => null;
let allowed = ['svt.eksempel.no', 'pluto.tv', 'plutotv.net', 'api.svt.se'];

/** Samme protokoll som backup/videresend.js: token, tillatte verter, x-skjold-videresend og x-skjold-url. */
const relayServer = http.createServer((req, res) => {
  const fail = (code: number, error: string) => {
    res.writeHead(code, { 'content-type': 'application/json', 'x-skjold-videresend': 'feil' });
    res.end(JSON.stringify({ error }));
  };
  const url = new URL(req.url!, 'http://x');
  if (req.headers.authorization !== `Bearer ${TOKEN}`) return fail(401, 'Feil token');
  if (url.pathname === '/api/videresend/status') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, navn: 'Hytta', versjon: '3.8.0', land: 'SE', verter: allowed, på: true }));
  }
  if (url.pathname !== '/api/videresend') return fail(404, 'Ukjent');
  const target = new URL(url.searchParams.get('u')!);
  if (!allowed.some((h) => target.hostname === h || target.hostname.endsWith(`.${h}`))) return fail(403, `Vertsnavnet ${target.hostname} er ikke tillatt på noden`);
  seen.push({ u: target.toString(), headers: req.headers });
  const r = upstream(target, req.headers);
  if (!r) return fail(502, 'kilden svarte ikke');
  res.writeHead(r.status ?? 200, { 'content-type': r.type ?? 'application/octet-stream', 'x-skjold-videresend': 'ok', 'x-skjold-url': r.final ?? target.toString() });
  res.end(r.body);
});

describe('via en annen Skjold-node (falsk node, falske Pluto og SVT)', () => {
  let relayUrl = '';
  let app: FastifyInstance;
  const inject = async (method: string, url: string, body?: unknown) => {
    const r = await app.inject({ method: method as any, url, payload: body as any });
    let j: any = null;
    try {
      j = JSON.parse(r.body);
    } catch {
      /* tekst */
    }
    return { status: r.statusCode, body: j, raw: r.body };
  };

  before(async () => {
    await new Promise<void>((r) => relayServer.listen(0, '127.0.0.1', r));
    relayUrl = `http://127.0.0.1:${(relayServer.address() as AddressInfo).port}`;
    const Fastify = (await import('fastify')).default;
    const { default: livetvRoutes } = await import('../src/routes/livetv.js');
    const { HttpError } = await import('../src/util/misc.js');
    app = Fastify();
    app.decorateRequest('user', null as any);
    app.addHook('onRequest', async (r) => {
      (r as any).user = { id: 'admin', isAdmin: true };
    });
    app.setErrorHandler((err: any, _r, reply) => {
      reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
    });
    await app.register(livetvRoutes);
    await app.ready();
  });
  after(async () => {
    await app.close();
    relayServer.close();
  });

  test('legge til noden: SVT-gruppen går via den; ugyldig token avvises', async () => {
    assert.equal((await inject('POST', '/api/admin/livetv/relays', { name: 'Hytta', url: relayUrl, token: 'kort' })).status, 400);
    const r = await inject('POST', '/api/admin/livetv/relays', { name: 'Hytta', url: relayUrl, token: TOKEN });
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.body.relays.length, 1);
    assert.equal(r.body.relays[0].tokenSet, true);
    assert.ok(!JSON.stringify(r.body).includes(TOKEN), 'tokenet sendes aldri tilbake');
    assert.equal(r.body.routes.groups.se, r.body.relays[0].id);
    assert.equal(r.body.routes.groups.dk, undefined, 'DR bare som valg');
  });

  test('«Test forbindelse» viser landet til noden og om SVT svarer gjennom den', async () => {
    upstream = (u) => (u.hostname === 'api.svt.se' ? { type: 'application/json', body: JSON.stringify({ videoReferences: [{ format: 'hls', url: 'https://svt.eksempel.no/svt1/master.m3u8' }] }) } : null);
    const id = (await inject('GET', '/api/admin/livetv')).body.relays[0].id;
    const t = await inject('POST', `/api/admin/livetv/relays/${id}/test`);
    assert.equal(t.status, 200);
    assert.equal(t.body.ok, true, JSON.stringify(t.body));
    assert.equal(t.body.country, 'SE');
    assert.equal(t.body.countryName, 'Sverige');
    assert.equal(t.body.node, 'Hytta');
    assert.equal(t.body.svt, 'ok');
    assert.equal((await inject('GET', '/api/admin/livetv')).body.relays[0].country, 'SE');
    // Feil token
    await inject('PATCH', `/api/admin/livetv/relays/${id}`, { token: 'feil-token-feil-token-feil' });
    const bad = await inject('POST', `/api/admin/livetv/relays/${id}/test`);
    assert.equal(bad.body.ok, false);
    assert.match(bad.body.error, /Feil token/);
    await inject('PATCH', `/api/admin/livetv/relays/${id}`, { token: TOKEN });
  });

  test('en egen kilde via noden: hovedliste, medieliste og segmenter går gjennom noden, også for Jellyfin', async () => {
    const { run } = await import('../src/db.js');
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const { sourceM3u } = await import('../src/livetv/feeds.js');
    run("INSERT INTO livetv_sources (id, kind, name, m3u_url, enabled, created_at) VALUES ('sverige', 'm3u', 'Sverige', 'http://x/s.m3u', 1, '2026-01-01')");
    run("INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, stream_url, enabled) VALUES ('c_sv', 'sverige', NULL, 'sv', 'Kanal SE', 60, 'https://svt.eksempel.no/sv/master.m3u8', 1)");
    // Før ruten: Jellyfin henter adressen selv
    assert.match(sourceM3u('sverige')!, /\nhttps:\/\/svt\.eksempel\.no\/sv\/master\.m3u8\n/);
    const id = (await inject('GET', '/api/admin/livetv')).body.relays[0].id;
    assert.equal((await inject('PUT', '/api/admin/livetv/routes', { kind: 'source', key: 'sverige', relayId: id })).status, 200);
    assert.equal((await inject('PUT', '/api/admin/livetv/routes', { kind: 'source', key: 'finnes-ikke', relayId: id })).status, 400);
    assert.equal((await inject('PUT', '/api/admin/livetv/routes', { kind: 'group', key: 'se', relayId: 'direkte' })).status, 400);
    // Nå peker spillelisten for Jellyfin til Skjold
    assert.match(sourceM3u('sverige')!, /\/api\/livetv\/feed\/ch\/c_sv\.m3u8\?k=/);

    upstream = (u) => {
      if (u.pathname === '/sv/master.m3u8') return { body: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\n720/index.m3u8\n', final: 'https://svt.eksempel.no/sv/master.m3u8' };
      if (u.pathname === '/sv/720/index.m3u8') return { body: '#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-MEDIA-SEQUENCE:9\n#EXTINF:4,\ns9.ts\n#EXTINF:4,\ns10.ts\n' };
      if (u.pathname.endsWith('.ts')) return { type: 'video/mp2t', body: tsWith([0x1b, 0x0f]) };
      return null;
    };
    seen.length = 0;
    const row = store.channelById('c_sv')!;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(seen.some((s) => s.u === 'https://svt.eksempel.no/sv/master.m3u8'));
    assert.ok(seen.some((s) => s.u === 'https://svt.eksempel.no/sv/720/index.m3u8'));
    const auth = { userId: 'u1', exp: Math.floor(Date.now() / 1000) + 600 };
    const media = await direct.directMedia(row, auth, 'https://svt.eksempel.no/sv/720/index.m3u8');
    assert.match(media, /\/api\/livetv\/play\/c_sv\/seg\/s10\.ts\?/);
    seen.length = 0;
    const seg = await direct.openSegment(row, 'https://svt.eksempel.no/sv/720/s10.ts', { range: 'bytes=0-187' });
    assert.equal(seg.status, 200);
    assert.equal((await seg.arrayBuffer()).byteLength, 188 * 20);
    assert.equal(seen[0]!.u, 'https://svt.eksempel.no/sv/720/s10.ts');
    assert.equal(seen[0]!.headers.range, 'bytes=0-187', 'Range sendes videre');

    // Jellyfin-veien: hovedlisten via Skjold, medielisten med segmentene via Skjold (de må hentes fra nodens land)
    const ch = await inject('GET', `/api/livetv/feed/ch/c_sv.m3u8?k=${store.feedKey()}`);
    assert.equal(ch.status, 200, ch.raw);
    const mediaUrl = ch.raw.split('\n').find((l) => l.includes('/api/livetv/stream/c_sv/media.m3u8'))!;
    const jm = await inject('GET', mediaUrl.replace(/^https?:\/\/[^/]+/, ''));
    assert.equal(jm.status, 200, jm.raw);
    const segUrl = jm.raw.split('\n').find((l) => l.includes('/api/livetv/stream/c_sv/seg/'))!;
    assert.ok(segUrl, jm.raw);
    const js = await inject('GET', segUrl.replace(/^https?:\/\/[^/]+/, ''));
    assert.equal(js.status, 200);
    assert.equal(js.raw.length, 188 * 20);
  });

  test('noden avviser en vert som ikke er tillatt: tydelig feil, ingen henting', async () => {
    const relay = net.relays()[0]!;
    await assert.rejects(net.relayFetcher(relay)('https://annen.eksempel.org/x.m3u8'), /Hytta.*ikke tillatt/);
    assert.ok(!seen.some((s) => s.u.includes('annen.eksempel.org')));
  });

  test('Pluto TV via noden: økt, kanalliste, v2-adresse, ny sid per avspilling, skjøtene urørt og tablå fra Pluto', async () => {
    const id = net.relays()[0]!.id;
    await inject('PUT', '/api/admin/livetv/routes', { kind: 'group', key: 'pluto', relayId: id });
    let boots = 0;
    upstream = (u, h) => {
      if (u.hostname === 'boot.pluto.tv') {
        boots++;
        assert.equal(h.origin, 'https://pluto.tv');
        return { type: 'application/json', body: JSON.stringify({ sessionToken: 'jwt-hytta', servers: { stitcher: 'https://stitcher.pluto.tv' }, stitcherParams: 'deviceId=d1&serverSideAds=true', refreshInSec: 3600 }) };
      }
      if (u.pathname === '/v2/guide/channels') {
        assert.equal(h['x-skjold-authorization'], 'Bearer jwt-hytta', 'Plutos eget token går i en egen overskrift');
        return { type: 'application/json', body: JSON.stringify({ data: [{ id: TG, name: 'Top Gear' }, { id: ST, name: 'Star Trek: The Original Series' }] }) };
      }
      if (u.pathname === '/v2/guide/timelines') {
        return { type: 'application/json', body: JSON.stringify({ data: [{ channelId: TG, timelines: [{ start: new Date(Date.now() - 600_000).toISOString(), stop: new Date(Date.now() + 3000_000).toISOString(), title: 'Top Gear', episode: { name: 'Sesong 1', series: { name: 'Top Gear' } } }] }] }) };
      }
      if (u.pathname === `/v2/stitch/hls/channel/${TG}/master.m3u8`) return { body: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\n720/playlist.m3u8\n' };
      if (u.pathname.endsWith('/720/playlist.m3u8')) return { body: PLUTO_MEDIA };
      if (u.pathname.endsWith('.ts')) return { type: 'video/mp2t', body: tsWith([0x1b, 0x0f]) };
      return null;
    };
    const tg = presetById('pluto-topgear')!;
    const { fetchJson, key } = net.netOf(net.relays()[0]!);
    forgetResolved('pluto-topgear');
    const u1 = new URL(await resolveStream(tg, fetchJson, key));
    forgetResolved('pluto-topgear');
    const u2 = new URL(await resolveStream(tg, fetchJson, key));
    assert.equal(u1.pathname, `/v2/stitch/hls/channel/${TG}/master.m3u8`);
    assert.equal(u1.searchParams.get('jwt'), 'jwt-hytta');
    assert.notEqual(u1.searchParams.get('sid'), u2.searchParams.get('sid'), 'ny sid per avspilling');
    assert.equal(boots, 1, 'økten gjenbrukes');

    // Kanalen lagt til: spilles direkte (ingen CODECS hos Pluto), med reklamen og skjøtene i listen
    assert.equal((await inject('POST', '/api/admin/livetv/presets', { presetIds: ['pluto-topgear'] })).status, 200);
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const row = store.channelById('pluto-topgear')!;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    const auth = { userId: 'u1', exp: Math.floor(Date.now() / 1000) + 600 };
    const master = await direct.directMaster(row, auth, 'original');
    const mediaUp = decodeURIComponent(/u=([^&\n]+)/.exec(master)![1]!);
    const media = await direct.directMedia(row, auth, mediaUp);
    assert.equal(media.split('\n').filter((l) => l === '#EXT-X-DISCONTINUITY').length, 2);
    assert.match(media, /#EXT-X-DISCONTINUITY-SEQUENCE:7/);
    assert.match(media, /\/seg\/b1\.ts\?/, 'reklamen spilles');

    // «Test» viser Pluto og skjøtene
    const t = await inject('POST', '/api/admin/livetv/channels/pluto-topgear/test');
    assert.equal(t.status, 200, t.raw);
    assert.match(t.body.diagnosis.source, /Pluto TV \(med Pluto-økt, korte adresser\) · via Hytta/);
    assert.equal(t.body.diagnosis.discontinuity.count, 2);
    assert.equal(t.body.direct.ok, true);
    assert.equal(t.body.relay.name, 'Hytta');

    // Programoversikten fra Pluto (gjennom noden)
    const { presetProgrammes } = await import('../src/livetv/feeds.js');
    const g = await presetProgrammes([row]);
    assert.deepEqual(g.errors, []);
    assert.ok(g.programmes.some((p) => p.channel === row.tvg_id && p.title === 'Top Gear' && p.subTitle === 'Sesong 1'));
    assert.equal(g.withGuide, 1);
  });

  test('Pluto-adresser i en egen kilde (iptv-org) spilles med Skjolds Pluto-økt', async () => {
    const { run } = await import('../src/db.js');
    const store = await import('../src/livetv/store.js');
    const { sourceM3u, sourceHasPluto, plutoSourceXmltv } = await import('../src/livetv/feeds.js');
    const { resolveRow } = await import('../src/livetv/resolve.js');
    run("INSERT INTO livetv_sources (id, kind, name, m3u_url, enabled, created_at) VALUES ('plutono', 'm3u', 'Pluto TV – Norge', 'https://raw.githubusercontent.com/iptv-org/iptv/master/streams/no_pluto.m3u', 1, '2026-01-01')");
    run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, stream_url, enabled) VALUES ('c_tg', 'plutono', NULL, 'TopGear.uk@SD', 'Top Gear', 70, 'https://jmp2.uk/plu-${TG}.m3u8', 1)`);
    const id = net.relays()[0]!.id;
    await inject('PUT', '/api/admin/livetv/routes', { kind: 'source', key: 'plutono', relayId: id });
    assert.match(sourceM3u('plutono')!, /\/api\/livetv\/feed\/ch\/c_tg\.m3u8/);
    assert.ok(sourceHasPluto('plutono'));
    const u = new URL(await resolveRow(store.channelById('c_tg')!));
    assert.equal(u.hostname, 'stitcher.pluto.tv', 'ikke jmp2.uk');
    assert.equal(u.searchParams.get('jwt'), 'jwt-hytta');
    const xml = await plutoSourceXmltv('plutono');
    assert.match(xml, /<channel id="TopGear\.uk@SD">/);
    assert.match(xml, /<title[^>]*>Top Gear<\/title>/);
    const feed = await inject('GET', `/api/livetv/feed/plutono.xml?k=${store.feedKey()}`);
    assert.equal(feed.status, 200);
  });

  test('lange Pluto-adresser (økt-token på flere kB): korte adresser i listene, både direkte og for Jellyfin', async () => {
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const jwt = `eyJ${'x'.repeat(3200)}`;
    upstream = (u) => {
      if (u.hostname === 'boot.pluto.tv') return { type: 'application/json', body: JSON.stringify({ sessionToken: jwt, servers: { stitcher: 'https://stitcher.pluto.tv' }, stitcherParams: 'deviceId=d1&serverSideAds=true', refreshInSec: 3600 }) };
      if (u.pathname === '/v2/guide/channels') return { type: 'application/json', body: JSON.stringify({ data: [{ id: TG, name: 'Top Gear' }] }) };
      // Pluto gjentar tokenet i adressene til medielistene (masterJWTPassthrough)
      if (u.pathname === `/v2/stitch/hls/channel/${TG}/master.m3u8`) return { body: `#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\n720/playlist.m3u8?jwt=${jwt}&masterJWTPassthrough=true\n` };
      if (u.pathname.endsWith('/720/playlist.m3u8')) return u.searchParams.get('jwt') === jwt ? { body: PLUTO_MEDIA } : { status: 401, body: 'avkortet token' };
      if (u.pathname.endsWith('.ts')) return { type: 'video/mp2t', body: tsWith([0x1b, 0x0f]) };
      return null;
    };
    pluto.forgetPluto();
    forgetResolved('pluto-topgear');
    direct.forgetHosts();
    const row = store.channelById('pluto-topgear')!;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    const auth = { userId: 'u1', exp: Math.floor(Date.now() / 1000) + 600 };
    const master = await direct.directMaster(row, auth, 'original');
    for (const l of master.split('\n')) assert.ok(l.length < 1000, `for lang linje i hovedlisten (${l.length} tegn)`);
    const mq = Object.fromEntries(new URL(master.split('\n').find((l) => l.includes('/media.m3u8?'))!, 'http://x').searchParams);
    const media = await direct.directMedia(row, auth, direct.verifyPlay('v', row.id, mq, Date.now(), () => true)!.data);
    assert.equal(media.split('\n').filter((l) => l === '#EXT-X-DISCONTINUITY').length, 2);

    // Jellyfin-veien: ffmpeg kutter adresser over 4096 tegn – Skjolds adresse til medielisten er kort
    const ch = await inject('GET', `/api/livetv/feed/ch/pluto-topgear.m3u8?k=${store.feedKey()}`);
    assert.equal(ch.status, 200, ch.raw);
    const mediaUrl = ch.raw.split('\n').find((l) => l.includes('/api/livetv/stream/pluto-topgear/media.m3u8'))!;
    assert.ok(mediaUrl.length < 1000, `${mediaUrl.length} tegn`);
    const jm = await inject('GET', mediaUrl.replace(/^https?:\/\/[^/]+/, ''));
    assert.equal(jm.status, 200, jm.raw);
    assert.equal(jm.raw.split('\n').filter((l) => l === '#EXT-X-DISCONTINUITY').length, 2);
  });

  test('Pluto sender feilklippet: ny økt og nytt forsøk; varianter uten oppløsning spilles direkte; nettleser-brukeragent', async () => {
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const hls = await import('../src/livetv/hls.js');
    assert.equal(hls.plutoErrorClip('#EXTINF:5,\nhttps://siloh-ns1.plutotv.net/x/clip/58e5_plutotv_error_30_batch_20170404/hls_2400-00002.ts'), true);
    assert.equal(hls.plutoErrorClip(PLUTO_MEDIA), false);
    assert.match(hls.userAgentFor('https://boot.pluto.tv/v4/start'), /Mozilla/);
    assert.match(hls.userAgentFor('https://siloh-ns1.plutotv.net/a.ts'), /Mozilla/);
    assert.match(hls.userAgentFor('https://svt.eksempel.no/a.m3u8'), /SkjoldMedia/);
    assert.equal(hls.userAgentFor('https://boot.pluto.tv/', 'Egen/1'), 'Egen/1');
    let boots = 0;
    const ERR = '#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\nhttps://siloh.pluto.tv/clip/58e5_plutotv_error_30_batch_20170404/hls_2400-00001.ts\n';
    upstream = (u) => {
      if (u.hostname === 'boot.pluto.tv') {
        boots++;
        return { type: 'application/json', body: JSON.stringify({ sessionToken: `jwt-${boots}`, servers: { stitcher: 'https://stitcher.pluto.tv' }, stitcherParams: 'deviceId=d1', refreshInSec: 3600 }) };
      }
      if (u.pathname === '/v2/guide/channels') return { type: 'application/json', body: JSON.stringify({ data: [{ id: TG, name: 'Top Gear' }] }) };
      // Ingen RESOLUTION eller CODECS i hovedlisten (som Pluto ofte sender)
      if (u.pathname === `/v2/stitch/hls/channel/${TG}/master.m3u8`) return { body: `#EXTM3U\n#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=3300000\n720/playlist.m3u8?jwt=${u.searchParams.get('jwt')}\n` };
      // Den gamle stitcheren (tredje måte) uten økt
      if (u.pathname === `/v1/stitch/embed/hls/channel/${TG}/master.m3u8`) return { body: `#EXTM3U\n#EXT-X-STREAM-INF:PROGRAM-ID=1,BANDWIDTH=3300000\n720/playlist.m3u8?jwt=v1\n` };
      if (u.pathname.endsWith('/720/playlist.m3u8')) return { body: u.searchParams.get('jwt') === 'jwt-1' ? ERR : PLUTO_MEDIA };
      return null;
    };
    pluto.forgetPluto();
    forgetResolved('pluto-topgear');
    direct.forgetHosts();
    seen.length = 0;
    const row = store.channelById('pluto-topgear')!;
    const r = await direct.directPlayFor(row, 'u1', 'original');
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(boots, 2, 'ny Pluto-økt etter feilklippet');
    // Andre forsøk spør som nettleseren: reklamen i klienten, uten «ikke spor meg»
    const secondBoot = seen.filter((x) => /boot\.pluto\.tv/.test(x.u)).at(-1)!.u;
    assert.match(secondBoot, /serverSideAds=false/);
    assert.doesNotMatch(secondBoot, /isClientDNT/);

    // «Test» prøver også de andre måtene og sier hvilken som virket (første økt, jwt-1, gir feilklippet)
    boots = 0;
    pluto.forgetPluto();
    forgetResolved('pluto-topgear');
    const tested = await inject('POST', '/api/admin/livetv/channels/pluto-topgear/test');
    assert.equal(tested.status, 200, tested.raw);
    assert.ok(!tested.body.diagnosis.steps.some((x: any) => x.label === 'Pluto'), JSON.stringify(tested.body.diagnosis.steps));
    assert.ok(tested.body.diagnosis.steps.some((x: any) => x.label === 'Medielisten' && x.ok));
    assert.match(tested.body.diagnosis.source, /som nettleseren/);
    const toPluto = seen.filter((x) => /pluto\.tv/.test(x.u));
    assert.ok(toPluto.length > 0);
    for (const x of toPluto) if (x.headers['user-agent']) assert.match(String(x.headers['user-agent']), /Mozilla/, x.u);

    // Gir Pluto bare feilklippet, sier Skjold det tydelig (etter nye forsøk)
    upstream = ((prev) => (u: URL) => (u.pathname.endsWith('/720/playlist.m3u8') ? { body: ERR } : prev(u)))(upstream);
    pluto.forgetPluto();
    forgetResolved('pluto-topgear');
    const bad = await direct.directPlayFor(row, 'u1', 'original');
    assert.equal(bad.ok, false);
    assert.ok(!bad.ok && bad.fetchFailed && /feilklippet/.test(bad.reason), JSON.stringify(bad));
    pluto.forgetPluto();
    forgetResolved('pluto-topgear');

    // Etter fristen startes ingen nye forsøk (svaret må komme før proxyen foran Skjold gir opp)
    const before = boots;
    const quick = await direct.directPlayFor(row, 'u1', 'original', undefined, 0, Date.now() - 1);
    assert.ok(!quick.ok && /feilklippet/.test(quick.reason), JSON.stringify(quick));
    assert.equal(boots - before, 1, 'bare ett forsøk');
    pluto.forgetPluto();
    forgetResolved('pluto-topgear');
  });

  test('noden avviser Pluto-vertene: nodens feil vises (ikke en uklar feil fra den gamle stitcheren)', async () => {
    const store = await import('../src/livetv/store.js');
    const direct = await import('../src/livetv/direct.js');
    const before = allowed;
    allowed = ['svt.eksempel.no', 'api.svt.se'];
    try {
      pluto.forgetPluto();
      forgetResolved('pluto-topgear');
      direct.forgetHosts();
      const { fetchJson, key } = net.netOf(net.relays()[0]!);
      await assert.rejects(resolveStream(presetById('pluto-topgear')!, fetchJson, key), /Hytta.*boot\.pluto\.tv er ikke tillatt på noden.*Avvist nylig/);
      const r = await direct.directPlayFor(store.channelById('pluto-topgear')!, 'u1', 'original');
      assert.equal(r.ok, false);
      assert.ok(!r.ok && r.fetchFailed, 'avspillingen faller ikke stille tilbake til Jellyfin');
      assert.ok(!r.ok && /boot\.pluto\.tv er ikke tillatt/.test(r.reason), JSON.stringify(r));
    } finally {
      allowed = before;
      pluto.forgetPluto();
      forgetResolved('pluto-topgear');
    }
  });

  test('slette noden fjerner rutene', async () => {
    const id = net.relays()[0]!.id;
    const r = await inject('DELETE', `/api/admin/livetv/relays/${id}`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.relays, []);
    assert.deepEqual(r.body.routes.groups, {});
    assert.deepEqual(r.body.routes.sources, {});
  });
});
