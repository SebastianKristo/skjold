// Direkte-TV med AES-128-kryptert HLS (NRK): medielisten kortes ned til live-kanten, nøkkelen hentes slik en
// nettleserspiller gjør (Origin/Referer fra kanalens side), «Test» dekrypterer segmentet, og adressene Jellyfin får er
// signert. Siste test spiller en ekte kryptert strøm laget med ffmpeg gjennom Skjold (hoppes over uten ffmpeg).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

// Ingen henting av kanallogoer fra nettet i testene
process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-hls-'));

const hls = await import('../src/livetv/hls.js');
const { parseMediaPlaylist, rewriteMediaPlaylist, ivFor, decryptAes128, maskUrl, keyHeaderSets, describeKeyFailure, fetchKey, forgetKeys } = hls;
const { presetById } = await import('../src/livetv/presets.js');
const { diagnoseStream, inspectSegment } = await import('../src/livetv/diagnose.js');

const nrk1 = presetById('nrk1')!;
const KEY = Buffer.from('00112233445566778899aabbccddeeff', 'hex');

/** Minste MPEG-TS med PAT og PMT (strømtypene i PMT). */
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
  return Buffer.concat([pkt(0, pat), pkt(0x100, pmt), pkt(0x101, [])]);
}
const encrypt = (b: Buffer, key: Buffer, iv: Buffer) => {
  const c = crypto.createCipheriv('aes-128-cbc', key, iv);
  return Buffer.concat([c.update(b), c.final()]);
};

/** En NRK-lignende medieliste: EVENT, lang, relativ nøkkeladresse med token, sekvens fra 1000. */
function nrkMedia(count: number, opts: { iv?: string; disc?: number } = {}) {
  const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:4', '#EXT-X-MEDIA-SEQUENCE:1000', '#EXT-X-PLAYLIST-TYPE:EVENT'];
  lines.push(`#EXT-X-KEY:METHOD=AES-128,URI="../keys/k1.key?token=hemmelig"${opts.iv ? `,IV=${opts.iv}` : ''}`);
  for (let i = 0; i < count; i++) {
    if (opts.disc === i) lines.push('#EXT-X-DISCONTINUITY');
    lines.push(`#EXT-X-PROGRAM-DATE-TIME:2026-12-02T12:${String(i % 60).padStart(2, '0')}:00Z`, '#EXTINF:4.000,', `seg${1000 + i}.ts`);
  }
  return `${lines.join('\n')}\n`;
}

describe('medielisten (rene funksjoner)', () => {
  test('leser nøkkel, IV, sekvens og listetype', () => {
    const m = parseMediaPlaylist(nrkMedia(3), 'https://nrk.eksempel.no/nrk1/v/index.m3u8');
    assert.equal(m.playlistType, 'EVENT');
    assert.equal(m.mediaSequence, 1000);
    assert.equal(m.encryption, 'AES-128');
    assert.equal(m.drm, false);
    assert.equal(m.key!.uri, 'https://nrk.eksempel.no/nrk1/keys/k1.key?token=hemmelig', 'relativ nøkkeladresse blir absolutt');
    assert.deepEqual(m.entries.map((e) => e.seq), [1000, 1001, 1002]);
    assert.equal(m.entries[2]!.duration, 4);
  });

  test('kortes ned til live-kanten: sekvens, nøkkel og tidslinje stemmer, EVENT blir vanlig direkte-liste', () => {
    const out = rewriteMediaPlaylist(nrkMedia(3394, { disc: 5 }), 'https://nrk.eksempel.no/nrk1/v/index.m3u8', {
      keep: 10,
      keyUrl: (u) => `http://127.0.0.1:7979/key?u=${encodeURIComponent(u)}`,
    });
    const segs = out.split('\n').filter((l) => l && !l.startsWith('#'));
    assert.equal(segs.length, 10);
    assert.equal(segs[0], 'https://nrk.eksempel.no/nrk1/v/seg4384.ts', 'segmentene peker rett til CDN-et (absolutt)');
    assert.match(out, /^#EXTM3U\n/);
    assert.match(out, /#EXT-X-MEDIA-SEQUENCE:4384\n/);
    assert.match(out, /#EXT-X-DISCONTINUITY-SEQUENCE:1\n/);
    assert.doesNotMatch(out, /PLAYLIST-TYPE:EVENT/);
    assert.doesNotMatch(out, /ENDLIST/);
    // Nøkkelen fra starten av listen følger med til det første segmentet som beholdes, med Skjold-adressen
    const keyLine = out.split('\n').find((l) => l.startsWith('#EXT-X-KEY'))!;
    assert.equal(keyLine, `#EXT-X-KEY:METHOD=AES-128,URI="http://127.0.0.1:7979/key?u=${encodeURIComponent('https://nrk.eksempel.no/nrk1/keys/k1.key?token=hemmelig')}"`);
    assert.ok(out.indexOf(keyLine) < out.indexOf('seg4384.ts'));
    // Den nye listen leses likt: samme sekvensnummer (= IV) for det samme segmentet
    const again = parseMediaPlaylist(out, 'http://127.0.0.1/');
    assert.equal(again.entries.at(-1)!.seq, 4393);
    assert.equal(again.entries[0]!.uri, 'https://nrk.eksempel.no/nrk1/v/seg4384.ts');
  });

  test('korte lister, VOD og lav-latens-tagger', () => {
    const short = rewriteMediaPlaylist(nrkMedia(4), 'https://x.no/v.m3u8');
    assert.equal(short.split('\n').filter((l) => l && !l.startsWith('#')).length, 4);
    assert.match(short, /PLAYLIST-TYPE:EVENT/, 'urørt når den ikke kortes ned');
    const vod = rewriteMediaPlaylist(`${nrkMedia(30)}#EXT-X-ENDLIST\n`, 'https://x.no/v.m3u8', { keep: 5 });
    assert.equal(vod.split('\n').filter((l) => l && !l.startsWith('#')).length, 30);
    assert.match(vod, /#EXT-X-ENDLIST\n$/);
    const ll = rewriteMediaPlaylist('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXT-X-SERVER-CONTROL:CAN-BLOCK-RELOAD=YES\n#EXT-X-PART:DURATION=1,URI="p1.ts"\n#EXTINF:4,\ns1.ts\n#EXT-X-PRELOAD-HINT:TYPE=PART,URI="p2.ts"\n', 'https://x.no/v.m3u8');
    assert.doesNotMatch(ll, /PART|PRELOAD|SERVER-CONTROL/);
    assert.match(ll, /https:\/\/x\.no\/s1\.ts/);
  });

  test('SAMPLE-AES og FairPlay røres ikke (DRM)', () => {
    const text = '#EXTM3U\n#EXT-X-KEY:METHOD=SAMPLE-AES,URI="skd://abc",KEYFORMAT="com.apple.streamingkeydelivery"\n#EXTINF:4,\ns.ts\n';
    const out = rewriteMediaPlaylist(text, 'https://x.no/v.m3u8', { keyUrl: () => 'http://skjold/key' });
    assert.match(out, /URI="skd:\/\/abc"/);
    assert.equal(parseMediaPlaylist(text, 'https://x.no/v.m3u8').drm, true);
  });

  test('IV fra taggen eller sekvensnummeret; dekryptering tåler et avkortet segment', () => {
    assert.equal(ivFor({ iv: null }, 1000).toString('hex'), '000000000000000000000000000003e8');
    assert.equal(ivFor({ iv: '0x0000000000000000000000000000ABCD' }, 5).toString('hex'), '0000000000000000000000000000abcd');
    const plain = Buffer.concat([tsWith([0x1b, 0x0f]), Buffer.alloc(188 * 20, 0x47)]);
    const iv = ivFor({ iv: null }, 1234);
    const enc = encrypt(plain, KEY, iv);
    assert.equal(inspectSegment(enc).format, 'ukjent', 'kryptert: ingen spor å se');
    const dec = decryptAes128(enc.subarray(0, 1000), KEY, iv);
    assert.equal(dec.length, 992);
    assert.deepEqual(inspectSegment(dec), { format: 'ts', video: 'h264', audio: ['aac'], encrypted: false });
  });

  test('adresser med token maskeres', () => {
    assert.equal(maskUrl('https://nrk.eksempel.no/nrk1/keys/k1.key?token=hemmelig'), 'https://nrk.eksempel.no/nrk1/keys/k1.key?…');
    assert.equal(maskUrl('https://cdn.eksempel.no/hdntl=exp=1~acl=%2f*~hmac=abc/nrk1/v.m3u8'), 'https://cdn.eksempel.no/…/nrk1/v.m3u8');
    assert.equal(maskUrl('https://cdn.eksempel.no/live/a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6e7/k'), 'https://cdn.eksempel.no/live/…/k');
  });

  test('overskriftene kommer fra kanalens egen side; feilen sier tydelig hva som skjedde', () => {
    assert.deepEqual(keyHeaderSets(nrk1).map((s) => s.headers), [{}, { Origin: 'https://tv.nrk.no', Referer: 'https://tv.nrk.no/' }]);
    assert.equal(keyHeaderSets(presetById('svt1'))[1]!.headers.Origin, 'https://www.svtplay.se');
    assert.equal(keyHeaderSets(presetById('dr1'))[1]!.headers.Origin, 'https://www.dr.dk');
    const msg = describeKeyFailure([{ label: 'uten overskrifter', status: 403, bytes: 0, ok: false }], nrk1, 'https://nrk.eksempel.no/k');
    assert.match(msg, /^NRK ga 403 på nøkkelen – strømmen kan bare ses fra Norge/);
    assert.match(describeKeyFailure([{ label: 'x', status: 200, bytes: 120, ok: false }], nrk1, 'https://x/k'), /120 byte på nøkkelen, ikke 16/);
  });
});

/** Falsk NRK: hovedliste → medieliste (EVENT, lang) → nøkkel (krever Origin fra tv.nrk.no når `strict`) → krypterte segmenter. */
function fakeNrk(opts: { strict?: boolean; keyStatus?: number; count?: number } = {}) {
  const count = opts.count ?? 3394;
  const master = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=700000,RESOLUTION=480x270,CODECS="avc1.42e01e,mp4a.40.2"\nv270/index.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=3900000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\nv720/index.m3u8\n';
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const fetcher = async (url: string, o: { headers?: Record<string, string> } = {}) => {
    seen.push({ url, headers: o.headers ?? {} });
    const p = new URL(url).pathname;
    if (p.endsWith('/muxed.m3u8')) return { status: 200, url, type: '', body: Buffer.from(master) };
    if (p.endsWith('/index.m3u8')) return { status: 200, url, type: '', body: Buffer.from(nrkMedia(count)) };
    if (p.endsWith('.key')) {
      if (opts.keyStatus) return { status: opts.keyStatus, url, type: '', body: Buffer.from('<html>forbidden</html>') };
      if (opts.strict && o.headers?.Origin !== 'https://tv.nrk.no') return { status: 403, url, type: '', body: Buffer.alloc(0) };
      return { status: 200, url, type: '', body: KEY };
    }
    const seq = Number(/seg(\d+)\.ts$/.exec(p)?.[1]);
    return { status: 206, url, type: '', body: encrypt(tsWith([0x1b, 0x0f]), KEY, ivFor({ iv: null }, seq)) };
  };
  return { fetcher, seen };
}

describe('«Test» med AES-128', () => {
  before(() => forgetKeys());

  test('nøkkelen virker bare med Origin/Referer: diagnosen sier det, dekrypterer og finner bilde og lyd', async () => {
    const { fetcher, seen } = fakeNrk({ strict: true });
    const d = await diagnoseStream('https://nrk.eksempel.no/nrk1/muxed.m3u8', { source: 'NRK muxed', fetcher, preset: nrk1 });
    assert.equal(d.ok, true, d.verdict);
    assert.equal(d.hasVideo, true);
    assert.deepEqual(d.playlist, { type: 'EVENT', mediaSequence: 1000, segments: 3394, targetDuration: 4, live: true, event: true, discontinuities: 0 });
    assert.equal(d.key!.host, 'nrk.eksempel.no');
    assert.equal(d.key!.address, 'https://nrk.eksempel.no/nrk1/keys/k1.key?…', 'tokenet vises ikke');
    assert.deepEqual(d.key!.attempts.map((a) => [a.status, a.ok]), [[403, false], [200, true]]);
    assert.equal(d.key!.works, 'med Origin/Referer fra tv.nrk.no');
    assert.equal(d.key!.iv, 'sekvensnummeret');
    const labels = d.steps.map((s) => s.label);
    assert.deepEqual(labels, ['Hovedlisten', 'Valgt variant', 'Medielisten', 'Lang liste', 'Nøkkelen', 'Segment (dekryptert)']);
    assert.match(d.steps[2]!.detail, /3394 segmenter à 4 s, direkte, kryptert \(AES-128\) · type EVENT .* · sekvens fra 1000/);
    assert.match(d.steps[3]!.detail, /≈ 3,8 t tidsforskyvning – Skjold gir Jellyfin bare de siste 10/);
    assert.match(d.steps[4]!.detail, /uten overskrifter: 403 · med Origin\/Referer fra tv\.nrk\.no: 200, 16 byte ✓ · IV fra sekvensnummeret \(4393\)/);
    assert.match(d.steps[5]!.detail, /MPEG-TS: bilde h264, lyd aac/);
    assert.match(d.verdict, /etter dekryptering.*nøkkelen virker bare med Origin\/Referer fra tv\.nrk\.no/);
    assert.ok(!JSON.stringify(d).includes(KEY.toString('hex')) && !JSON.stringify(d).includes('hemmelig'), 'nøkkelen og tokenet vises aldri');
    assert.ok(seen.some((s) => s.url.endsWith('seg4393.ts')), 'segmentet fra live-kanten leses');
  });

  test('403 på nøkkelen: tydelig konklusjon', async () => {
    forgetKeys();
    const { fetcher } = fakeNrk({ keyStatus: 403 });
    const d = await diagnoseStream('https://nrk.eksempel.no/nrk1/muxed.m3u8', { source: 'NRK muxed', fetcher, preset: nrk1 });
    assert.equal(d.ok, false);
    assert.equal(d.key!.works, null);
    assert.match(d.verdict, /^NRK ga 403 på nøkkelen – strømmen kan bare ses fra Norge.*bildet blir svart/);
    assert.equal(d.steps.at(-1)!.label, 'Nøkkelen');
  });

  test('fetchKey husker hvilke overskrifter som virket og bufrer nøkkelen kort', async () => {
    forgetKeys();
    const { fetcher, seen } = fakeNrk({ strict: true });
    const a = await fetchKey('https://nrk.eksempel.no/nrk1/keys/k1.key', { preset: nrk1, fetcher });
    assert.equal(a.via, 'med Origin/Referer fra tv.nrk.no');
    assert.equal(seen.length, 2);
    await fetchKey('https://nrk.eksempel.no/nrk1/keys/k1.key', { preset: nrk1, fetcher });
    assert.equal(seen.length, 2, 'bufret');
    await fetchKey('https://nrk.eksempel.no/nrk1/keys/k2.key', { preset: nrk1, fetcher });
    assert.equal(seen.length, 3, 'ny nøkkel: rett på overskriftene som virket');
    assert.equal(seen[2]!.headers.Origin, 'https://tv.nrk.no');
  });
});

// ---------------------------------------------------------------- rutene, signeringen og en ekte strøm (ffmpeg)

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

describe('strømmen Jellyfin får (ruter)', () => {
  let app: FastifyInstance;
  let base = '';
  let cdn: http.Server;
  let cdnBase = '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-hls-cdn-'));
  const keyRequests: Record<string, string | undefined>[] = [];

  before(async () => {
    // Kryptert HLS laget med ffmpeg (nøkkelen ligger relativt med token, IV = sekvensnummeret), ellers syntetisk
    fs.writeFileSync(path.join(dir, 'k.key'), KEY);
    if (hasFfmpeg) {
      fs.writeFileSync(path.join(dir, 'keyinfo'), `../keys/k.key?token=hemmelig\n${path.join(dir, 'k.key')}\n`);
      const r = spawnSync('ffmpeg', [
        '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '14',
        '-c:v', 'libx264', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-f', 'hls', '-hls_time', '1', '-hls_list_size', '0',
        '-hls_playlist_type', 'event', '-hls_key_info_file', path.join(dir, 'keyinfo'), '-hls_segment_filename', path.join(dir, 's%03d.ts'),
        path.join(dir, 'index.m3u8'),
      ]);
      assert.equal(r.status, 0, String(r.stderr));
      // Strømmen er fortsatt «direkte» (ingen ENDLIST), som hos NRK
      fs.writeFileSync(path.join(dir, 'index.m3u8'), fs.readFileSync(path.join(dir, 'index.m3u8'), 'utf8').replace('#EXT-X-ENDLIST\n', ''));
    } else {
      fs.writeFileSync(path.join(dir, 'index.m3u8'), nrkMedia(30).replace('../keys/k1.key', '../keys/k.key'));
    }
    cdn = http.createServer((rq, rs) => {
      const u = new URL(rq.url!, 'http://x');
      if (u.pathname === '/nrk1/muxed.m3u8') {
        rs.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        return rs.end('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=3900000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\nv720/index.m3u8\n');
      }
      if (u.pathname === '/nrk1/keys/k.key') {
        keyRequests.push({ origin: rq.headers.origin, referer: rq.headers.referer });
        // Som et CDN som bare gir nøkkelen til spilleren på kringkasterens egen side
        if (rq.headers.origin !== 'https://tv.nrk.no' || u.searchParams.get('token') !== 'hemmelig') return rs.writeHead(403).end();
        return rs.end(KEY);
      }
      const f = path.join(dir, path.basename(u.pathname));
      if (u.pathname.startsWith('/nrk1/v720/') && fs.existsSync(f)) return rs.end(fs.readFileSync(f));
      rs.writeHead(404).end();
    });
    await new Promise<void>((r) => cdn.listen(0, '127.0.0.1', r));
    cdnBase = `http://127.0.0.1:${(cdn.address() as AddressInfo).port}`;

    const { ensurePresetSource, setLiveSettings } = await import('../src/livetv/store.js');
    const { run } = await import('../src/db.js');
    ensurePresetSource();
    run("INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, enabled) VALUES ('nrk1', 'presets', 'nrk1', 'skjold.nrk1', 'NRK1', 1, 1)");
    // Oppslaget hos NRK (psapi) gir adressen til den falske NRK-en (bufres 5 min, som ved avspilling)
    const { resolveStream, forgetResolved } = await import('../src/livetv/resolve.js');
    forgetResolved();
    const url = await resolveStream(nrk1, async (u) =>
      u.includes('psapi') ? { status: 200, json: { playable: { assets: [{ format: 'HLS', url: `${cdnBase}/nrk1/muxed.m3u8` }] } } } : { status: 404, json: null },
    );
    assert.equal(url, `${cdnBase}/nrk1/muxed.m3u8`);

    const Fastify = (await import('fastify')).default;
    const { default: livetvRoutes } = await import('../src/routes/livetv.js');
    const { HttpError } = await import('../src/util/misc.js');
    app = Fastify();
    app.decorateRequest('user', null as any);
    app.setErrorHandler((err: any, _r, reply) => {
      reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
    });
    await app.register(livetvRoutes);
    await app.listen({ port: 0, host: '127.0.0.1' });
    base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
    setLiveSettings({ internalUrl: base });
    forgetKeys();
  });

  after(async () => {
    await app.close();
    cdn.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const feed = async () => {
    const { feedKey } = await import('../src/livetv/store.js');
    return `${base}/api/livetv/feed/ch/nrk1.m3u8?k=${encodeURIComponent(feedKey())}`;
  };

  test('stiene er offentlige (Jellyfin har ingen innlogging), men bare med gyldig signatur', async () => {
    const { LIVETV_PUBLIC } = await import('../src/routes/livetv.js');
    assert.ok(LIVETV_PUBLIC.test('/api/livetv/stream/nrk1/media.m3u8'));
    const master = await (await fetch(await feed())).text();
    const mediaUrl = master.split('\n').find((l) => l.startsWith('http'))!;
    assert.ok(mediaUrl.startsWith(`${base}/api/livetv/stream/nrk1/media.m3u8?r=v&u=`), master);
    assert.equal((await fetch(mediaUrl)).status, 200);
    const u = new URL(mediaUrl);
    const tamper = (k: string, v: string) => {
      const x = new URL(u);
      x.searchParams.set(k, v);
      return x.toString();
    };
    assert.equal((await fetch(tamper('u', 'http://169.254.169.254/latest'))).status, 404, 'kan ikke brukes til å hente andre adresser');
    assert.equal((await fetch(tamper('x', '1000'))).status, 404, 'utløpt');
    assert.equal((await fetch(tamper('s', 'A'.repeat(32)))).status, 404);
    assert.equal((await fetch(mediaUrl.replace('/nrk1/', '/dw-en/'))).status, 404, 'signaturen gjelder én kanal');
    assert.equal((await fetch(`${base}/api/livetv/stream/nrk1/key?u=${encodeURIComponent(`${cdnBase}/nrk1/keys/k.key?token=hemmelig`)}&x=9999999999&s=x`)).status, 404);
  });

  test('medielisten: live-kanten, nøkkelen via Skjold med Origin/Referer, segmentene rett til CDN-et', async () => {
    const master = await (await fetch(await feed())).text();
    const media = await (await fetch(master.split('\n').find((l) => l.startsWith('http'))!)).text();
    const segs = media.split('\n').filter((l) => l && !l.startsWith('#'));
    assert.equal(segs.length, 10);
    assert.ok(segs.every((s) => s.startsWith(`${cdnBase}/nrk1/v720/`)));
    assert.doesNotMatch(media, /PLAYLIST-TYPE:EVENT/);
    const keyUrl = /URI="([^"]+)"/.exec(media.split('\n').find((l) => l.startsWith('#EXT-X-KEY'))!)![1]!;
    assert.ok(keyUrl.startsWith(`${base}/api/livetv/stream/nrk1/key?u=`));
    keyRequests.length = 0;
    const k = await fetch(keyUrl);
    assert.equal(k.status, 200);
    assert.deepEqual(Buffer.from(await k.arrayBuffer()), KEY);
    assert.deepEqual(keyRequests.at(-1), { origin: 'https://tv.nrk.no', referer: 'https://tv.nrk.no/' });
    // Samme nøkkeladresse ved neste oppdatering av listen (ffmpeg henter da ikke nøkkelen på nytt)
    const media2 = await (await fetch(master.split('\n').find((l) => l.startsWith('http'))!)).text();
    assert.ok(media2.includes(keyUrl));
  });

  test('nøkkelen nektes: kanalen og loggen sier det tydelig', async () => {
    const { streamProblem } = await import('../src/livetv/hls.js');
    const { streamUrl } = await import('../src/livetv/stream.js');
    const bad = streamUrl('nrk1', 'key', `${cdnBase}/nrk1/keys/k.key?token=utlopt`);
    const r = await fetch(bad);
    assert.equal(r.status, 502);
    assert.match((await r.json()).error, /^NRK ga 403 på nøkkelen – strømmen kan bare ses fra Norge/);
    assert.match(streamProblem('nrk1')!.message, /NRK ga 403 på nøkkelen/);
    const { channelById } = await import('../src/livetv/store.js');
    assert.ok(channelById('nrk1'));
    // Virker nøkkelen igjen, forsvinner feilen
    const good = streamUrl('nrk1', 'key', `${cdnBase}/nrk1/keys/k.key?token=hemmelig`);
    assert.equal((await fetch(good)).status, 200);
    assert.equal(streamProblem('nrk1'), null);
  });

  test('ffmpeg spiller den krypterte strømmen gjennom Skjold (og ikke uten)', { skip: !hasFfmpeg && 'ffmpeg mangler' }, async () => {
    // Asynkront: serverne i testen må kunne svare mens ffprobe kjører
    const probe = (url: string) =>
      new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
        const p = spawn('ffprobe', ['-v', 'error', '-rw_timeout', '5000000', '-show_entries', 'stream=codec_type,codec_name', '-of', 'json', url]);
        let stdout = '';
        let stderr = '';
        p.stdout.on('data', (c) => (stdout += c));
        p.stderr.on('data', (c) => (stderr += c));
        const t = setTimeout(() => p.kill('SIGKILL'), 30_000);
        p.on('close', (status) => (clearTimeout(t), resolve({ status, stdout, stderr })));
      });
    const streamsOf = (r: { status: number | null; stdout: string }) =>
      r.status === 0 ? ((JSON.parse(r.stdout).streams ?? []) as any[]).map((s) => `${s.codec_type}:${s.codec_name}`).sort() : [];
    // Direkte fra «NRK»: ffmpeg sender ikke Origin, får 403 på nøkkelen og finner ikke bildet (svart bilde)
    const direct = await probe(`${cdnBase}/nrk1/v720/index.m3u8`);
    assert.ok(!streamsOf(direct).includes('video:h264'), `uten Skjold skal bildet mangle: ${direct.stdout}`);
    assert.match(direct.stderr, /key|403|Forbidden/i);
    const via = await probe(await feed());
    assert.equal(via.status, 0, via.stderr);
    assert.deepEqual(streamsOf(via), ['audio:aac', 'video:h264']);
  });

  test('utløpt token på medielisten: kanalen slås opp på nytt og samme variant brukes', async () => {
    const { mediaPlaylistFor } = await import('../src/livetv/stream.js');
    const dw = presetById('dw-en')!;
    const calls: string[] = [];
    const fetcher = async (url: string) => {
      calls.push(url);
      if (url.includes('gammel')) return { status: 403, url, type: '', body: Buffer.alloc(0) };
      if (url === (dw.stream as { url: string }).url) return { status: 200, url, type: '', body: Buffer.from('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720\nny/v.m3u8?token=fersk\n') };
      return { status: 200, url, type: '', body: Buffer.from('#EXTM3U\n#EXT-X-TARGETDURATION:4\n#EXTINF:4,\ns1.ts\n') };
    };
    const out = await mediaPlaylistFor('dw-en', dw, 'v', 'https://dw.eksempel.no/gammel/v.m3u8?token=utlopt', fetcher);
    assert.match(out, /\/ny\/s1\.ts/);
    assert.ok(calls.at(-1)!.endsWith('/ny/v.m3u8?token=fersk'));
    calls.length = 0;
    await mediaPlaylistFor('dw-en', dw, 'v', 'https://dw.eksempel.no/gammel/v.m3u8?token=utlopt', fetcher);
    assert.equal(calls.length, 1, 'husker den nye adressen');
  });
});
