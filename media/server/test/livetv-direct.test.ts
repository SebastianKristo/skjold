// Direkte avspilling av direkte-TV gjennom Skjold (livetv/direct.ts): hovedlisten med H.264 + AAC-variantene,
// medielisten kortet ned til live-kanten med nøkkelen og segmentene omskrevet til Skjold, signerte adresser per bruker
// og kanal, proxyen bare mot vertene i strømmen, og segmentene strømmet rett gjennom. Syntetiske AES-128-strømmer som
// i livetv-hls.test.ts; siste test spiller en ekte kryptert strøm laget med ffmpeg (hoppes over uten ffmpeg).
// Også feilsøkingen av Jellyfin-veien (livetv/jfdiag.ts): ffmpeg-kommandoen, tuner-adressen og konklusjonen.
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
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-livetv-direct-'));

const direct = await import('../src/livetv/direct.js');
const { directVariants, directMasterPlaylist, sameVariant, segmentName, segmentType, verifyPlay, playMasterUrl, playSegmentUrl, playKeyUrl, playMediaUrl, directVerdict } = direct;
const { parseMasterPlaylist } = await import('../src/livetv/m3u.js');
const { rewriteMediaPlaylist, ivFor, decryptAes128 } = await import('../src/livetv/hls.js');
const { inspectSegment } = await import('../src/livetv/diagnose.js');
const jfdiag = await import('../src/livetv/jfdiag.js');

const KEY = Buffer.from('0f1e2d3c4b5a69788796a5b4c3d2e1f0', 'hex');

/** Hovedliste som hos NRK: seks varianter, pluss en HEVC-variant, en ren lydvariant og undertekster. */
const MASTER = [
  '#EXTM3U',
  '#EXT-X-VERSION:4',
  '#EXT-X-INDEPENDENT-SEGMENTS',
  '#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID="subs",NAME="Norsk",LANGUAGE="no",URI="subs/no.m3u8"',
  '#EXT-X-STREAM-INF:BANDWIDTH=1200000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2",SUBTITLES="subs"',
  'v360/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=3900000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",SUBTITLES="subs"',
  'v720/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=7200000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2",SUBTITLES="subs"',
  'v1080/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080,CODECS="hvc1.2.4.L123.B0,mp4a.40.2"',
  'hevc/index.m3u8',
  '#EXT-X-STREAM-INF:BANDWIDTH=96000,CODECS="mp4a.40.2"',
  'a/index.m3u8',
  '',
].join('\n');

describe('hvilke kanaler som kan spilles direkte (rene funksjoner)', () => {
  test('bare H.264 + AAC med bilde; Skjolds valg først, så fra lav til høy', () => {
    const p = directVariants(parseMasterPlaylist(MASTER));
    assert.ok(p.variants);
    assert.deepEqual(p.variants.map((v) => v.resolution), ['1280x720', '640x360', '1920x1080']);
    assert.deepEqual(p.codecs.sort(), ['avc1.4d401e', 'avc1.640028', 'avc1.64001f', 'mp4a.40.2'].sort());
  });

  test('kvaliteten brukeren har valgt begrenser variantene', () => {
    const p = directVariants(parseMasterPlaylist(MASTER), { maxBandwidth: 2_000_000, maxHeight: 720 });
    assert.deepEqual(p.variants?.map((v) => v.resolution), ['640x360']);
    // Ingen passer: den laveste
    const low = directVariants(parseMasterPlaylist(MASTER), { maxBandwidth: 100_000 });
    assert.deepEqual(low.variants?.map((v) => v.resolution), ['640x360']);
  });

  test('HEVC, AC-3 eller ukjente kodeker spilles gjennom Jellyfin', () => {
    const hevc = directVariants(parseMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1920x1080,CODECS="hvc1.2.4.L123.B0,ec-3"\nh.m3u8\n'));
    assert.equal(hevc.variants, null);
    assert.match((hevc as { reason: string }).reason, /hvc1.*krever H\.264 og AAC/);
    const none = directVariants(parseMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1,RESOLUTION=1280x720\nv.m3u8\n'));
    assert.match((none as { reason: string }).reason, /sier ikke hvilke kodeker/);
    const media = directVariants(parseMasterPlaylist('#EXTM3U\n#EXTINF:4,\ns.ts\n'));
    assert.match((media as { reason: string }).reason, /medieliste/);
    assert.deepEqual(directVerdict(MASTER, true), { ok: false, codecs: directVerdict(MASTER, false).codecs, reason: 'strømmen er DRM-beskyttet' });
    assert.equal(directVerdict(MASTER, false).ok, true);
  });

  test('hovedlisten: medielistene og lydsporene via Skjold, uten undertekster og I-frames', () => {
    const master = parseMasterPlaylist(
      '#EXTM3U\n#EXT-X-VERSION:6\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="Norsk",LANGUAGE="no",DEFAULT=YES,URI="a/no.m3u8"\n' +
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="andre",NAME="X",URI="x.m3u8"\n' +
        '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",AUDIO="aud",SUBTITLES="s"\nv/720.m3u8\n' +
        '#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=100000,URI="iframe.m3u8"\n',
    );
    // Ingen variant med lyden i seg: egne lydspor spilles direkte (SVT), ikke gjennom Jellyfin
    assert.equal((directVariants(master) as { variants: unknown[] }).variants.length, 1);
    const out = directMasterPlaylist(master, 'https://cdn.eksempel.no/k/master.m3u8?token=abc', master.variants, (u) => `/skjold?u=${encodeURIComponent(u)}`);
    assert.match(out, /^#EXTM3U\n#EXT-X-VERSION:6\n/);
    assert.match(out, /URI="\/skjold\?u=https%3A%2F%2Fcdn\.eksempel\.no%2Fk%2Fa%2Fno\.m3u8"/);
    assert.doesNotMatch(out, /x\.m3u8|SUBTITLES|I-FRAME/, 'lydspor i andre grupper, undertekster og I-frames tas ikke med');
    assert.match(out, /\n\/skjold\?u=https%3A%2F%2Fcdn\.eksempel\.no%2Fk%2Fv%2F720\.m3u8\n$/);
  });

  test('SVT: fMP4 med lyden i eget spor spilles direkte, med originallyden som standard (ikke synstolking)', () => {
    const master = parseMasterPlaylist(
      '#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-INDEPENDENT-SEGMENTS\n' +
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",NAME="Uppläst undertext",LANGUAGE="sv-x-tal",DEFAULT=YES,AUTOSELECT=YES,URI="tal/index.m3u8"\n' +
        '#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aac",NAME="Original",LANGUAGE="sv",DEFAULT=NO,AUTOSELECT=YES,URI="sv/index.m3u8"\n' +
        '#EXT-X-STREAM-INF:BANDWIDTH=4100000,RESOLUTION=1280x720,CODECS="avc1.640020,mp4a.40.2",AUDIO="aac"\nv720/index.m3u8\n' +
        '#EXT-X-STREAM-INF:BANDWIDTH=6100000,RESOLUTION=1920x1080,CODECS="avc1.64002A,mp4a.40.2",AUDIO="aac"\nv1080/index.m3u8\n',
    );
    const pick = directVariants(master);
    assert.ok(pick.variants, 'spilles direkte');
    const out = directMasterPlaylist(master, 'https://svt.eksempel.se/l3/svt1/master.m3u8', pick.variants!, (u) => `/s?u=${encodeURIComponent(u)}`);
    const lines = out.split('\n');
    const sv = lines.find((l) => l.includes('NAME="Original"'))!;
    const tal = lines.find((l) => l.includes('NAME="Uppläst undertext"'))!;
    assert.match(sv, /DEFAULT=YES/);
    assert.match(tal, /DEFAULT=NO/);
    assert.match(tal, /AUTOSELECT=NO/);
    assert.match(sv, /URI="\/s\?u=https%3A%2F%2Fsvt\.eksempel\.se%2Fl3%2Fsvt1%2Fsv%2Findex\.m3u8"/);
    assert.equal(directVerdict(out.replace(/\/s\?u=[^"\n]+/g, 'x.m3u8'), false).ok, true);
  });

  test('lyden i varianten foretrekkes fortsatt når den finnes', () => {
    const master = parseMasterPlaylist(
      '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="a",NAME="Norsk",LANGUAGE="no",URI="no.m3u8"\n' +
        '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2",AUDIO="a"\nsep.m3u8\n' +
        '#EXT-X-STREAM-INF:BANDWIDTH=2000000,RESOLUTION=1280x720,CODECS="avc1.64001f,mp4a.40.2"\nmux.m3u8\n',
    );
    assert.deepEqual(directVariants(master).variants!.map((v) => v.uri), ['mux.m3u8']);
  });

  test('medielisten: live-kanten som start, init-segmentet via Skjold', () => {
    const lines = ['#EXTM3U', '#EXT-X-TARGETDURATION:4', '#EXT-X-MEDIA-SEQUENCE:7', '#EXT-X-START:TIME-OFFSET=0', '#EXT-X-MAP:URI="init.mp4"'];
    for (let i = 0; i < 40; i++) lines.push('#EXTINF:4,', `s${i}.m4s`);
    const out = rewriteMediaPlaylist(lines.join('\n'), 'https://cdn.eksempel.no/v/index.m3u8', {
      keep: 15,
      startAtEdge: true,
      segmentUrl: (u) => `SEG:${u}`,
      mapUrl: (u) => `SEG:${u}`,
    });
    assert.match(out, /#EXT-X-START:TIME-OFFSET=-12,PRECISE=NO/);
    assert.doesNotMatch(out, /TIME-OFFSET=0/);
    assert.match(out, /#EXT-X-MAP:URI="SEG:https:\/\/cdn\.eksempel\.no\/v\/init\.mp4"/);
    assert.equal(out.split('\n').filter((l) => l.startsWith('SEG:')).length, 15);
    assert.match(out, /#EXT-X-MEDIA-SEQUENCE:32\n/);
  });

  test('samme variant etter utløpt token; trygge segmentnavn og riktig Content-Type', () => {
    const m = parseMasterPlaylist(MASTER.replace(/index\.m3u8/g, 'index.m3u8?token=ny'));
    assert.equal(sameVariant('https://gammel.eksempel.no/x/v1080/index.m3u8?token=gammel')(m), 'v1080/index.m3u8?token=ny');
    assert.equal(segmentName('https://cdn.eksempel.no/a/seg123.ts?token=x'), 'seg123.ts');
    assert.equal(segmentName('https://cdn.eksempel.no/a/b%20c/../'), 'seg.ts');
    assert.equal(segmentType(null, 'https://x/a.ts'), 'video/mp2t');
    assert.equal(segmentType('application/octet-stream', 'https://x/a.m4s'), 'video/iso.segment');
    assert.equal(segmentType('video/MP2T; charset=x', 'https://x/a'), 'video/mp2t');
  });

  test('signaturen gjelder én bruker, én kanal, én adresse og en kort tid', () => {
    const now = Date.parse('2026-12-02T12:00:00Z');
    const active = () => true;
    const q = (u: string) => Object.fromEntries(new URL(u, 'http://s').searchParams);
    const m = q(playMasterUrl('nrk2', 'u1', '720p-3', now));
    assert.deepEqual(verifyPlay('m', 'nrk2', m, now, active), { userId: 'u1', exp: now / 1000 + 8 * 3600, data: '720p-3' });
    assert.equal(verifyPlay('m', 'nrk1', m, now, active), null, 'annen kanal');
    assert.equal(verifyPlay('m', 'nrk2', { ...m, a: 'u2' }, now, active), null, 'annen bruker');
    assert.equal(verifyPlay('m', 'nrk2', { ...m, q: 'original' }, now, active), null, 'annen kvalitet');
    assert.equal(verifyPlay('m', 'nrk2', m, now + 9 * 3600_000, active), null, 'utløpt');
    assert.equal(verifyPlay('m', 'nrk2', m, now, () => false), null, 'brukeren er slettet eller deaktivert');
    const auth = { userId: 'u1', exp: now / 1000 + 8 * 3600 };
    const s = q(playSegmentUrl('nrk2', auth, 'https://cdn.eksempel.no/s1.ts', now));
    assert.ok(verifyPlay('s', 'nrk2', s, now, active));
    assert.ok(Number(s.x) - now / 1000 <= 1200, 'segmentadressen lever 10–20 min');
    assert.equal(verifyPlay('s', 'nrk2', { ...s, u: 'http://169.254.169.254/' }, now, active), null, 'kan ikke peke et annet sted');
    assert.equal(verifyPlay('k', 'nrk2', s, now, active), null, 'en segmentsignatur er ingen nøkkelsignatur');
    const k = q(playKeyUrl('nrk2', auth, 'https://cdn.eksempel.no/k.key', now));
    assert.equal(k.x, q(playKeyUrl('nrk2', auth, 'https://cdn.eksempel.no/k.key', now + 60_000)).x, 'nøkkeladressen er lik i flere minutter');
    assert.ok(verifyPlay('v', 'nrk2', q(playMediaUrl('nrk2', auth, 'https://cdn.eksempel.no/v.m3u8')), now, active));
  });
});

describe('Jellyfin-veien (rene funksjoner)', () => {
  const base = 'http://127.0.0.1:7979';
  const cmd =
    '/usr/lib/jellyfin-ffmpeg/ffmpeg -analyzeduration 3000000 -i "http://127.0.0.1:7979/api/livetv/feed/ch/nrk2.m3u8?k=HEMMELIG" -map 0:0 -codec:v:0 h264_vaapi -f hls "/cache/transcodes/abc.m3u8"';

  test('kommandoen maskeres, og inndata-adressen leses ut', () => {
    assert.doesNotMatch(jfdiag.maskCommand(cmd), /HEMMELIG/);
    assert.match(jfdiag.maskCommand(cmd), /feed\/ch\/nrk2\.m3u8\?…/);
    assert.deepEqual(jfdiag.inputsOf(cmd), ['http://127.0.0.1:7979/api/livetv/feed/ch/nrk2.m3u8?k=HEMMELIG']);
  });

  test('hvor ffmpeg leser kanalen fra', () => {
    assert.equal(jfdiag.classifyInput('http://127.0.0.1:7979/api/livetv/feed/ch/nrk2.m3u8?k=x', 'nrk2', base), 'skjold');
    assert.equal(jfdiag.classifyInput('http://192.168.1.20:7979/api/livetv/feed/ch/nrk2.m3u8?k=x', 'nrk2', base), 'annen-skjold');
    assert.equal(jfdiag.classifyInput('https://nrk-live-no.akamaized.net/nrk2/muxed.m3u8', 'nrk2', base), 'kilden');
  });

  const ffmpeg = (o: Partial<import('../src/livetv/jfdiag.js').LiveFfmpegLog>) => ({
    name: 'FFmpeg.Transcode-x.log', at: null, command: null, input: null, inputKind: 'skjold' as const, kind: 'stopped' as const, reason: null, errorLines: [], ...o,
  });
  const hits = { feed: '2026-12-02T12:00:00Z', media: '2026-12-02T12:00:01Z', key: '2026-12-02T12:00:02Z' };
  const okTuner = { ok: true, expected: 'x', actual: 'x', detail: 'Tuneren i Jellyfin peker til Skjold' };

  test('gammel adresse: «Oppdater kanaler i Jellyfin»', () => {
    const stale = jfdiag.jellyfinVerdict({ tuner: okTuner, ffmpeg: ffmpeg({ inputKind: 'kilden', input: 'https://nrk.eksempel.no/…' }), hits }, true, base);
    assert.equal(stale.needsRefresh, true);
    assert.match(stale.verdict, /gammel adresse.*Oppdater kanaler i Jellyfin/);
    const tuner = jfdiag.jellyfinVerdict({ tuner: { ...okTuner, ok: false, detail: 'Tuneren i Jellyfin har en gammel nøkkel' }, ffmpeg: null, hits }, true, base);
    assert.equal(tuner.needsRefresh, true);
  });

  test('maskinvarefeil, kildefeil, ingen kontakt og alt i orden', () => {
    assert.match(jfdiag.jellyfinVerdict({ tuner: okTuner, ffmpeg: ffmpeg({ kind: 'hardware', reason: 'Failed to initialise VAAPI' }), hits }, true, base).verdict, /maskinvarekodingen: Failed to initialise VAAPI/);
    assert.match(jfdiag.jellyfinVerdict({ tuner: okTuner, ffmpeg: ffmpeg({ kind: 'source', reason: 'HTTP error 403' }), hits }, true, base).verdict, /fikk ikke lest strømmen: HTTP error 403/);
    assert.match(jfdiag.jellyfinVerdict({ tuner: okTuner, ffmpeg: ffmpeg({}), hits: { feed: null, media: null, key: null } }, true, base).verdict, /ikke hentet kanalen fra Skjold.*127\.0\.0\.1:7979/);
    assert.match(jfdiag.jellyfinVerdict({ tuner: okTuner, ffmpeg: ffmpeg({}), hits }, true, base).verdict, /bruker Skjold-adressen/);
    assert.match(jfdiag.jellyfinVerdict({ tuner: okTuner, ffmpeg: null, hits }, true, base).verdict, /Fant ingen ffmpeg-logg/);
  });

  test('Jellyfin henter fra Skjold: tidspunktene huskes', () => {
    jfdiag.noteJellyfinHit('nrk3', 'feed', Date.parse('2026-12-02T10:00:00Z'));
    assert.deepEqual(jfdiag.jellyfinHits('nrk3'), { feed: '2026-12-02T10:00:00.000Z', media: null, key: null });
  });
});

// ---------------------------------------------------------------- rutene, mot en falsk kringkaster

/** Minste MPEG-TS med PAT og PMT (H.264 = 0x1b, AAC = 0x0f), fylt til `size` byte. */
function tsWith(streamTypes: number[], size = 188 * 40): Buffer {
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
  const fill = Buffer.alloc(size - head.length);
  for (let i = 0; i < fill.length; i += 188) fill[i] = 0x47;
  return Buffer.concat([head, fill]);
}
const encrypt = (b: Buffer, iv: Buffer) => {
  const c = crypto.createCipheriv('aes-128-cbc', KEY, iv);
  return Buffer.concat([c.update(b), c.final()]);
};

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

describe('direkte avspilling via Skjold (ruter)', () => {
  let app: FastifyInstance;
  let base = '';
  let cdn: http.Server;
  let cdnBase = '';
  let other: http.Server;
  let otherBase = '';
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-direct-cdn-'));
  const segments = new Map<string, Buffer>();
  const cdnLog: { path: string; ua?: string; range?: string }[] = [];
  let otherHits = 0;
  let row: import('../src/livetv/store.js').ChannelRow;

  before(async () => {
    // Kryptert HLS laget med ffmpeg (nøkkelen ligger relativt med token, IV = sekvensnummeret), ellers syntetisk
    let mediaText: string;
    if (hasFfmpeg) {
      fs.writeFileSync(path.join(dir, 'k.key'), KEY);
      fs.writeFileSync(path.join(dir, 'keyinfo'), `../keys/k.key?token=hemmelig\n${path.join(dir, 'k.key')}\n`);
      const r = spawnSync('ffmpeg', [
        '-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=25', '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', '24',
        '-c:v', 'libx264', '-g', '25', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-f', 'hls', '-hls_time', '1', '-hls_list_size', '0',
        '-hls_playlist_type', 'event', '-hls_key_info_file', path.join(dir, 'keyinfo'), '-hls_segment_filename', path.join(dir, 's%03d.ts'),
        path.join(dir, 'index.m3u8'),
      ]);
      assert.equal(r.status, 0, String(r.stderr));
      mediaText = fs.readFileSync(path.join(dir, 'index.m3u8'), 'utf8').replace('#EXT-X-ENDLIST\n', '');
      for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.ts'))) segments.set(f, fs.readFileSync(path.join(dir, f)));
    } else {
      const lines = ['#EXTM3U', '#EXT-X-VERSION:3', '#EXT-X-TARGETDURATION:1', '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:EVENT', '#EXT-X-KEY:METHOD=AES-128,URI="../keys/k.key?token=hemmelig"'];
      for (let i = 0; i < 24; i++) {
        const name = `s${String(i).padStart(3, '0')}.ts`;
        segments.set(name, encrypt(tsWith([0x1b, 0x0f]), ivFor({ iv: null }, i)));
        lines.push('#EXTINF:1.000,', name);
      }
      mediaText = `${lines.join('\n')}\n`;
    }
    cdn = http.createServer((rq, rs) => {
      const u = new URL(rq.url!, 'http://x');
      cdnLog.push({ path: u.pathname, ua: rq.headers['user-agent'], range: rq.headers.range });
      if (u.pathname === '/tv/master.m3u8') return rs.end(MASTER.replace('v360/index.m3u8', 'v360/index.m3u8?token=t'));
      if (/^\/tv\/(v360|v720|v1080)\/index\.m3u8$/.test(u.pathname)) {
        rs.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        return rs.end(mediaText);
      }
      if (u.pathname === '/tv/keys/k.key') return u.searchParams.get('token') === 'hemmelig' ? rs.end(KEY) : rs.writeHead(403).end();
      const seg = segments.get(path.basename(u.pathname));
      if (seg && /^\/tv\/v\d+\//.test(u.pathname)) {
        const m = /^bytes=(\d+)-(\d+)$/.exec(rq.headers.range ?? '');
        if (m) {
          const [a, b] = [Number(m[1]), Number(m[2])];
          rs.writeHead(206, { 'Content-Type': 'video/MP2T', 'Content-Range': `bytes ${a}-${b}/${seg.length}`, 'Content-Length': b - a + 1, 'Accept-Ranges': 'bytes' });
          return rs.end(seg.subarray(a, b + 1));
        }
        rs.writeHead(200, { 'Content-Type': 'video/MP2T', 'Content-Length': seg.length });
        return rs.end(seg);
      }
      rs.writeHead(404).end();
    });
    await new Promise<void>((r) => cdn.listen(0, '127.0.0.1', r));
    cdnBase = `http://127.0.0.1:${(cdn.address() as AddressInfo).port}`;
    other = http.createServer((_rq, rs) => {
      otherHits++;
      rs.end('hemmelig intern tjeneste');
    });
    await new Promise<void>((r) => other.listen(0, 'localhost', r));
    otherBase = `http://localhost:${(other.address() as AddressInfo).port}`;

    const { run } = await import('../src/db.js');
    await import('../src/avatars.js'); // kolonnen users.active
    const store = await import('../src/livetv/store.js');
    run("INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at) VALUES ('u1', 'ola', 'x', 0, '{}', '2026-01-01')");
    run("INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at, active) VALUES ('u2', 'kari', 'x', 0, '{}', '2026-01-01', 0)");
    run("INSERT INTO livetv_sources (id, kind, name, m3u_url, user_agent, enabled, created_at) VALUES ('egen', 'm3u', 'TV-boksen', 'http://x/k.m3u', 'TVBoks/1.0', 1, '2026-01-01')");
    run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, stream_url, enabled) VALUES ('c_tv', 'egen', NULL, 'tv', 'Kanal 1', 1, '${cdnBase}/tv/master.m3u8', 1)`);
    row = store.channelById('c_tv')!;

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
  });

  after(async () => {
    await app.close();
    cdn.close();
    other.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const start = async (quality = 'original') => {
    const r = await direct.directPlayFor(row, 'u1', quality);
    assert.ok(r.ok, JSON.stringify(r));
    return r.play;
  };
  const lines = (t: string) => t.split('\n').filter((l) => l && !l.startsWith('#'));

  test('kanalen kan spilles direkte: adressen er signert, offentlig og relativ', async () => {
    const { LIVETV_PUBLIC } = await import('../src/routes/livetv.js');
    const play = await start();
    assert.match(play.url, /^\/api\/livetv\/play\/c_tv\/master\.m3u8\?a=u1&q=original&x=\d+&s=/);
    assert.ok(LIVETV_PUBLIC.test(play.url));
    assert.equal(play.variants, 3);
    assert.equal(play.resolution, '1280x720');
    assert.equal(play.encryption, 'AES-128');
    assert.ok(play.codecs.includes('mp4a.40.2'));
  });

  test('hovedlisten, medielisten (live-kanten), nøkkelen og segmentet går gjennom Skjold', async () => {
    const play = await start();
    const mr = await fetch(base + play.url);
    assert.equal(mr.status, 200);
    assert.equal(mr.headers.get('content-type'), 'application/vnd.apple.mpegurl');
    assert.equal(mr.headers.get('access-control-allow-origin'), '*');
    assert.equal(mr.headers.get('cache-control'), 'no-store');
    const master = await mr.text();
    assert.doesNotMatch(master, /hevc|SUBTITLES|a\/index/, 'bare H.264 + AAC med bilde');
    const medias = lines(master);
    assert.equal(medias.length, 3);
    assert.ok(medias.every((u) => u.startsWith('/api/livetv/play/c_tv/media.m3u8?')), master);

    const media = await (await fetch(base + medias[0]!)).text();
    const segs = lines(media);
    assert.equal(segs.length, 15, 'de siste 15 segmentene');
    assert.ok(segs.every((u) => u.startsWith('/api/livetv/play/c_tv/seg/s0')), media);
    assert.match(media, /#EXT-X-START:TIME-OFFSET=-\d+,PRECISE=NO/);
    assert.doesNotMatch(media, /PLAYLIST-TYPE:EVENT/);
    assert.match(media, /#EXT-X-MEDIA-SEQUENCE:9\n/);
    const keyUrl = /URI="([^"]+)"/.exec(media)![1]!;
    assert.ok(keyUrl.startsWith('/api/livetv/play/c_tv/key?'));

    const kr = await fetch(base + keyUrl);
    assert.equal(kr.status, 200);
    const key = Buffer.from(await kr.arrayBuffer());
    assert.deepEqual(key, KEY);

    cdnLog.length = 0;
    const sr = await fetch(base + segs[0]!);
    assert.equal(sr.status, 200);
    assert.equal(sr.headers.get('content-type'), 'video/mp2t');
    assert.equal(sr.headers.get('access-control-allow-origin'), '*');
    assert.match(sr.headers.get('cache-control') ?? '', /max-age/);
    const body = Buffer.from(await sr.arrayBuffer());
    const name = path.basename(new URL(segs[0]!, 'http://x').pathname);
    assert.deepEqual(body, segments.get(name), 'segmentet kommer urørt fra kilden');
    assert.equal(sr.headers.get('content-length'), String(body.length));
    assert.equal(cdnLog.at(-1)!.ua, 'TVBoks/1.0', 'kildens brukeragent brukes');
    // Dekryptert: bilde og lyd
    const info = inspectSegment(decryptAes128(body, key, ivFor({ iv: null }, 9)));
    assert.equal(info.video, 'h264');
    assert.ok(info.audio.includes('aac'));
  });

  test('Range sendes videre (EXT-X-BYTERANGE)', async () => {
    const play = await start();
    const media = await (await fetch(base + lines(await (await fetch(base + play.url)).text())[0]!)).text();
    const r = await fetch(base + lines(media)[0]!, { headers: { Range: 'bytes=0-187' } });
    assert.equal(r.status, 206);
    assert.match(r.headers.get('content-range') ?? '', /^bytes 0-187\//);
    assert.equal(Buffer.from(await r.arrayBuffer()).length, 188);
  });

  test('ingen åpen proxy: andre verter, endrede adresser, andre brukere og kanaler nektes', async () => {
    const play = await start();
    const media = await (await fetch(base + lines(await (await fetch(base + play.url)).text())[0]!)).text();
    const seg = new URL(lines(media)[0]!, base);
    const auth = { userId: 'u1', exp: Math.floor(Date.now() / 1000) + 3600 };
    // Riktig signert, men en vert som ikke er i strømmen
    otherHits = 0;
    assert.equal((await fetch(base + playSegmentUrl('c_tv', auth, `${otherBase}/admin`))).status, 404);
    assert.equal((await fetch(base + playKeyUrl('c_tv', auth, `${otherBase}/k.key`))).status, 404);
    assert.equal((await fetch(base + playMediaUrl('c_tv', auth, `${otherBase}/v.m3u8`))).status, 404);
    assert.equal(otherHits, 0, 'Skjold kontaktet aldri den andre verten');
    const tamper = (k: string, v: string) => {
      const x = new URL(seg);
      x.searchParams.set(k, v);
      return x.toString();
    };
    assert.equal((await fetch(tamper('u', `${cdnBase}/tv/keys/k.key?token=hemmelig`))).status, 404, 'endret adresse');
    assert.equal((await fetch(tamper('a', 'u2'))).status, 404, 'annen bruker');
    assert.equal((await fetch(tamper('x', '1000'))).status, 404, 'utløpt');
    assert.equal((await fetch(seg.toString().replace('/c_tv/', '/nrk1/'))).status, 404, 'annen kanal');
    // Deaktivert bruker: også gyldige adresser nektes
    const off = { userId: 'u2', exp: auth.exp };
    assert.equal((await fetch(base + playSegmentUrl('c_tv', off, `${cdnBase}/tv/v720/s000.ts`))).status, 404);
    // Avslått kanal
    const { run } = await import('../src/db.js');
    run("UPDATE livetv_channels SET enabled = 0 WHERE id = 'c_tv'");
    assert.equal((await fetch(seg)).status, 404);
    run("UPDATE livetv_channels SET enabled = 1 WHERE id = 'c_tv'");
    assert.equal((await fetch(seg)).status, 200);
  });

  test('kvaliteten brukeren har valgt: bare variantene som passer', async () => {
    const play = await start('720p-1.5');
    assert.equal(play.variants, 1);
    assert.equal(play.resolution, '640x360');
    const master = await (await fetch(base + play.url)).text();
    assert.equal(lines(master).length, 1);
  });

  test('ffmpeg spiller strømmen via Skjold (bilde og lyd)', { skip: !hasFfmpeg && 'ffmpeg mangler' }, async () => {
    const play = await start();
    const r = await new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
      const p = spawn('ffprobe', ['-v', 'error', '-rw_timeout', '5000000', '-show_entries', 'stream=codec_type,codec_name', '-of', 'json', base + play.url]);
      let stdout = '';
      let stderr = '';
      p.stdout.on('data', (c) => (stdout += c));
      p.stderr.on('data', (c) => (stderr += c));
      const t = setTimeout(() => p.kill('SIGKILL'), 30_000);
      p.on('close', (status) => (clearTimeout(t), resolve({ status, stdout, stderr })));
    });
    assert.equal(r.status, 0, r.stderr);
    const streams = ((JSON.parse(r.stdout).streams ?? []) as any[]).map((s) => `${s.codec_type}:${s.codec_name}`);
    assert.ok(streams.includes('video:h264'), r.stdout);
    assert.ok(streams.includes('audio:aac'), r.stdout);
  });
});
