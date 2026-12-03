// Komprimering av opptak (docs/DIREKTE-TV.md § Opptak › Komprimering): målbitraten (40 min «Liten» under 600 MB),
// valget av kodek og maskinvare med programvare som reserve, ffmpeg-argumentene og fremdriften, at originalen beholdes
// når noe feiler, køen (én om gangen, etter reklamedeteksjonen), anslagene for plass og API-feltene – med falsk ffmpeg
// og ffprobe (og med ekte ffmpeg på et kort klipp når den finnes).
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
process.env.TZ = 'Europe/Oslo';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-komp-'));
const FOLDER = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-komp-opptak-'));
process.env.SKJOLD_RECORDINGS_DIR = FOLDER;
process.env.SKJOLD_COMSKIP = path.join(FOLDER, 'finnes-ikke-comskip');

const K = await import('../src/livetv/compress.js');
const D = await import('../src/livetv/dvr.js');
const { run } = await import('../src/db.js');
const { ensurePresetSource } = await import('../src/livetv/store.js');
const { updateSettings } = await import('../src/settings.js');

const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

// ---------------------------------------------------------------- falsk ffmpeg og ffprobe

interface Step {
  /** Feiler med denne koden (0 = ok) */
  code?: number;
  /** Bytes i utfilen */
  bytes?: number;
  /** Varigheten ffprobe gir for utfilen */
  outDuration?: number;
  ms?: number;
  stderr?: string;
}
const calls: string[][] = [];
let steps: Step[] = [];
/** Varighet, høyde og spor ffprobe gir for originalene */
const originals = new Map<string, { duration: number; height: number; subtitles?: number[] }>();
const outputs = new Map<string, number>();
let running = 0;
let maxRunning = 0;

function fakeSpawn(_cmd: string, args: string[]) {
  calls.push(args);
  const step = steps.shift() ?? {};
  const out = args[args.length - 1]!;
  const child: any = new EventEmitter();
  child.stdout = new EventEmitter();
  child.stderr = new EventEmitter();
  child.pid = undefined;
  running++;
  maxRunning = Math.max(maxRunning, running);
  let done = false;
  const finish = (code: number) => {
    if (done) return;
    done = true;
    running--;
    child.emit('close', code);
  };
  child.kill = () => {
    clearTimeout(t1);
    clearTimeout(t2);
    setImmediate(() => finish(255));
    return true;
  };
  const input = args[args.indexOf('-i') + 1]!;
  const dur = originals.get(input)?.duration ?? 60;
  // Fremdrift halvveis, så ferdig
  const t1 = setTimeout(() => child.stdout.emit('data', Buffer.from(`frame=10\nout_time_us=${Math.round((dur / 2) * 1e6)}\nprogress=continue\n`)), Math.round((step.ms ?? 30) / 2));
  const t2 = setTimeout(() => {
    if (step.code) {
      child.stderr.emit('data', Buffer.from(step.stderr ?? '[h264_vaapi @ 0x1] Failed to initialise VAAPI connection: -1 (unknown libva error).\n'));
      return finish(step.code);
    }
    fs.writeFileSync(out, Buffer.alloc(step.bytes ?? 1000, 3));
    outputs.set(out, step.outDuration ?? dur);
    child.stdout.emit('data', Buffer.from(`out_time_us=${Math.round((step.outDuration ?? dur) * 1e6)}\nprogress=end\n`));
    finish(0);
  }, step.ms ?? 30);
  return child;
}

async function fakeProbe(file: string) {
  const o = originals.get(file);
  if (o) return { duration: o.duration, height: o.height, videoCodec: 'h264', audioStreams: 1, subtitles: o.subtitles ?? [] };
  const d = outputs.get(file);
  if (d != null && fs.existsSync(file)) return { duration: d, height: 720, videoCodec: 'hevc', audioStreams: 1, subtitles: [] };
  return null;
}

const until = async (fn: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('tidsavbrudd');
    await new Promise((r) => setTimeout(r, 15));
  }
};

/** En «original» i opptaksmappen */
function original(name: string, bytes: number, duration: number, height = 1080) {
  const dir = path.join(FOLDER, 'Prøve');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${name}.ts`);
  fs.writeFileSync(file, Buffer.alloc(bytes, 1));
  originals.set(file, { duration, height });
  return file;
}

// ---------------------------------------------------------------- rene deler

describe('compression: plan, codec and arguments', () => {
  test('«Liten»: 40 min 1080p or 720p stays under 600 MB; the video gets what is left after AAC 128k and the TS overhead', () => {
    const bph = K.targetBytesPerHour('small', null)!;
    assert.equal(bph, 840e6);
    for (const height of [1080, 720]) {
      for (const codec of ['hevc', 'h264'] as const) {
        const p = K.compressPlan({ bytesPerHour: bph, durationSec: 40 * 60, height, codec, audioStreams: 1 });
        assert.ok(p.targetBytes < 600e6, `${height}p ${codec}: ${p.targetBytes}`);
        assert.equal(p.targetBytes, 560e6);
        assert.equal(p.audioBps, 128_000);
        // 840 MB/t = 1,867 Mbit/s; 5 % til MPEG-TS og 128 kbit/s lyd → ≈ 1,645 Mbit/s video
        assert.ok(Math.abs(p.videoBps - 1_645_333) < 2, String(p.videoBps));
        assert.equal(p.maxrateBps, Math.round(p.videoBps * 1.5));
      }
    }
    // HEVC beholder 1080p; H.264 skaleres ned til 720p (for lite bitrate for 1080p)
    assert.equal(K.compressPlan({ bytesPerHour: bph, durationSec: 2400, height: 1080, codec: 'hevc', audioStreams: 1 }).scaleHeight, null);
    assert.equal(K.compressPlan({ bytesPerHour: bph, durationSec: 2400, height: 1080, codec: 'h264', audioStreams: 1 }).scaleHeight, 720);
    assert.equal(K.compressPlan({ bytesPerHour: bph, durationSec: 2400, height: 720, codec: 'h264', audioStreams: 1 }).scaleHeight, null, 'aldri opp, og 720p klarer seg');
    // «Middels» (1,5 GB/t) beholder 1080p også med H.264
    const mid = K.compressPlan({ bytesPerHour: K.targetBytesPerHour('medium', null)!, durationSec: 3600, height: 1080, codec: 'h264', audioStreams: 1 });
    assert.equal(mid.scaleHeight, null);
    assert.equal(mid.targetBytes, 1.5e9);
    // Veldig lite: 540p
    assert.equal(K.compressPlan({ bytesPerHour: 300e6, durationSec: 3600, height: 1080, codec: 'h264', audioStreams: 1 }).scaleHeight, 540);
    // To lydspor: begge trekkes fra
    assert.equal(K.compressPlan({ bytesPerHour: bph, durationSec: 60, height: 720, codec: 'h264', audioStreams: 2 }).audioBps, 256_000);
    // Egendefinert: MB per time, innenfor grensene; av = ingenting
    assert.equal(K.targetBytesPerHour('custom', 900), 900e6);
    assert.equal(K.targetBytesPerHour('custom', 50), 200e6);
    assert.equal(K.targetBytesPerHour('off', 900), null);
    assert.equal(K.compressedBytesPerHour(1_575_000_000, 840e6), 840e6);
    assert.equal(K.compressedBytesPerHour(360e6, 840e6), 360e6, 'aldri mer enn originalen');
  });

  test('codec: HEVC in hardware when it can, then H.264 in hardware, software as the reserve; without hardware libx264 (H.265 → libx265)', () => {
    const all = null;
    const e = (o: Partial<Parameters<typeof K.encoderAttempts>[0]>) =>
      K.encoderAttempts({ codec: 'auto', hwAccel: 'none', hwEncoding: true, hwUsable: true, encoders: all, ...o }).map((a) => a.encoder);
    assert.deepEqual(e({ hwAccel: 'vaapi' }), ['hevc_vaapi', 'h264_vaapi', 'libx264']);
    assert.deepEqual(e({ hwAccel: 'qsv', codec: 'hevc' }), ['hevc_qsv', 'libx265']);
    assert.deepEqual(e({ hwAccel: 'nvenc', codec: 'h264' }), ['h264_nvenc', 'libx264']);
    assert.deepEqual(e({ hwAccel: 'nvenc', encoders: new Set(['h264_nvenc', 'libx264', 'libx265']) }), ['h264_nvenc', 'libx264'], 'GPU-en har ikke HEVC');
    assert.deepEqual(e({}), ['libx264']);
    assert.deepEqual(e({ codec: 'hevc' }), ['libx265']);
    assert.deepEqual(e({ codec: 'hevc', encoders: new Set(['libx264']) }), ['libx264'], 'uten libx265: H.264');
    assert.deepEqual(e({ hwAccel: 'vaapi', hwUsable: false }), ['libx264'], 'maskinvaren kan ikke brukes (mangler /dev/dri, eller feilet)');
    assert.deepEqual(e({ hwAccel: 'vaapi', hwEncoding: false }), ['libx264'], 'maskinvarekoding av');
  });

  test('ffmpeg arguments: VAAPI uploads to the GPU, software uses a preset; bitrate cap, AAC stereo, TS subtitles copied, progress to stdout', () => {
    const plan = K.compressPlan({ bytesPerHour: 840e6, durationSec: 2400, height: 1080, codec: 'h264', audioStreams: 1 });
    const hw = K.compressArgs({ input: '/a.ts', output: '/b', plan, attempt: { codec: 'h264', encoder: 'h264_vaapi', hw: 'vaapi' }, vaapiDevice: '/dev/dri/renderD129', subtitles: [3] }).join(' ');
    assert.match(hw, /-vaapi_device \/dev\/dri\/renderD129 -i \/a\.ts/);
    assert.match(hw, /-vf scale=-2:720,format=nv12,hwupload -c:v h264_vaapi -rc_mode VBR -b:v 1645k -maxrate 2468k -bufsize 3291k/);
    assert.match(hw, /-map 0:v:0 -map 0:a\? -map 0:3 /);
    assert.match(hw, /-c:a aac -b:a 128k -ac 2 -c:s copy/);
    assert.match(hw, /-f mpegts -progress pipe:1 -nostats \/b$/);
    const sw = K.compressArgs({ input: '/a.ts', output: '/b', plan: { ...plan, codec: 'hevc', scaleHeight: null }, attempt: { codec: 'hevc', encoder: 'libx265', hw: null }, threads: 4 }).join(' ');
    assert.match(sw, /-vf format=yuv420p -c:v libx265 -preset fast -x265-params log-level=error -threads 4 -b:v/);
    assert.ok(!sw.includes('-c:s'), 'ingen undertekster å kopiere');
    const nv = K.compressArgs({ input: '/a.ts', output: '/b', plan, attempt: { codec: 'hevc', encoder: 'hevc_nvenc', hw: 'nvenc' } }).join(' ');
    assert.match(nv, /-c:v hevc_nvenc -preset p5 -rc vbr/);
  });

  test('progress: out_time_us / out_time_ms (both µs) / out_time', () => {
    assert.equal(K.parseProgress('frame=1\nout_time_us=12500000\nprogress=continue\n'), 12.5);
    assert.equal(K.parseProgress('out_time_ms=3000000\nout_time_us=4000000\n'), 4);
    assert.equal(K.parseProgress('out_time=01:02:03.500000\n'), 3723.5);
    assert.equal(K.parseProgress('progress=end\n'), null);
  });
});

describe('compression: one file', () => {
  before(() => K.setCompressDeps({ spawn: fakeSpawn as any, probe: fakeProbe }));
  after(() => K.setCompressDeps(null));

  test('hardware fails → software; the original is replaced only after ffprobe says the length is right', async () => {
    const file = original('hw', 2_000_000, 2400);
    steps = [{ code: 1 }, { bytes: 500_000 }];
    const seen: number[] = [];
    const before = calls.length;
    const r = await K.compressFile({
      file, bytesPerHour: 840e6, windowSec: 2400, onProgress: (f) => seen.push(f),
      attempts: [{ codec: 'hevc', encoder: 'hevc_vaapi', hw: 'vaapi' }, { codec: 'h264', encoder: 'libx264', hw: null }],
    });
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.encoder, 'libx264');
    assert.equal(r.size, 500_000);
    assert.equal(r.originalSize, 2_000_000);
    assert.match(r.hwFailed ?? '', /hevc_vaapi.*VAAPI/);
    assert.equal(calls.length - before, 2);
    assert.match(calls[before]!.join(' '), /hevc_vaapi/);
    assert.equal(fs.statSync(file).size, 500_000, 'originalen er byttet ut på samme sti');
    assert.ok(!fs.existsSync(K.tempPathFor(file)), 'den midlertidige filen er borte');
    assert.ok(path.basename(K.tempPathFor(file)).startsWith('.'), 'skjult for Jellyfin mens den skrives');
    assert.ok(seen.some((f) => f > 0.4 && f < 0.6), `fremdrift: ${seen}`);
  });

  test('failures keep the original: ffmpeg error, a file that is too short, and one that is not smaller', async () => {
    const file = original('feil', 1_000_000, 600);
    steps = [{ code: 1, stderr: 'Error while decoding stream #0:0: Invalid data found\n' }];
    let r = await K.compressFile({ file, bytesPerHour: 840e6, windowSec: 600, attempts: [{ codec: 'h264', encoder: 'libx264', hw: null }] });
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : '', /libx264.*Invalid data/);
    assert.equal(fs.statSync(file).size, 1_000_000);
    assert.ok(!fs.existsSync(K.tempPathFor(file)));
    // Halv fil (varighet 300 av 600 s)
    steps = [{ bytes: 100_000, outDuration: 300 }];
    r = await K.compressFile({ file, bytesPerHour: 840e6, windowSec: 600, attempts: [{ codec: 'h264', encoder: 'libx264', hw: null }] });
    assert.equal(r.ok, false);
    assert.match(!r.ok ? r.error : '', /ikke gyldig/);
    assert.equal(fs.statSync(file).size, 1_000_000);
    // Ikke mindre: hopp over
    steps = [{ bytes: 1_200_000 }];
    r = await K.compressFile({ file, bytesPerHour: 840e6, windowSec: 600, attempts: [{ codec: 'h264', encoder: 'libx264', hw: null }] });
    assert.equal(!r.ok && r.skipped, true);
    assert.equal(fs.statSync(file).size, 1_000_000);
    assert.ok(!fs.existsSync(K.tempPathFor(file)));
  });

  test('real ffmpeg: a 20 s 720p clip at «Liten» lands near 840 MB per hour (skipped without ffmpeg)', async (t) => {
    if (spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0) return t.skip('ffmpeg/ffprobe mangler');
    K.setCompressDeps(null);
    try {
      const file = path.join(FOLDER, 'ekte.ts');
      const mk = spawnSync('ffmpeg', [
        '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=25:d=20', '-f', 'lavfi', '-i', 'sine=frequency=440:d=20',
        '-vf', 'noise=alls=10:allf=t', '-c:v', 'libx264', '-preset', 'ultrafast', '-b:v', '5M', '-c:a', 'aac', '-b:a', '192k', '-f', 'mpegts', file,
      ]);
      if (mk.status !== 0) return t.skip(`kunne ikke lage klippet: ${mk.stderr}`);
      const r = await K.compressFile({ file, bytesPerHour: 840e6, windowSec: 20, attempts: [{ codec: 'h264', encoder: 'libx264', hw: null }] });
      assert.equal(r.ok, true, JSON.stringify(r));
      if (!r.ok) return;
      const perHour = (r.size / 20) * 3600;
      assert.ok(perHour < 900e6 && perHour > 600e6, `${Math.round(perHour / 1e6)} MB per time`);
      const probe = await K.probeMedia(file);
      assert.ok(probe && Math.abs(probe.duration! - 20) < 1 && probe.height === 720, JSON.stringify(probe));
    } finally {
      K.setCompressDeps({ spawn: fakeSpawn as any, probe: fakeProbe });
    }
  });
});

// ---------------------------------------------------------------- køen og API-et

let app: FastifyInstance;
let admin = '';
let viewer = '';
let viewerId = '';
const req = async (method: string, url: string, body?: unknown, tok: string | null = admin) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: tok ? { authorization: `Bearer ${tok}` } : {} });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    /* tekst */
  }
  return { status: res.statusCode, body: parsed, raw: res.body };
};

describe('compression: queue and API', () => {
  const replaced: string[] = [];
  before(async () => {
    K.setCompressDeps({ spawn: fakeSpawn as any, probe: fakeProbe });
    const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
    const { HttpError } = await import('../src/util/misc.js');
    admin = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
    viewerId = createUser('seer', 'passord', false);
    viewer = issueToken(viewerId, 'Chrome', 'web');
    ensurePresetSource();
    run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, enabled) VALUES ('nrk1', 'presets', 'nrk1', 'skjold.nrk1', 'NRK1', 1, 1)`);
    const Fastify = (await import('fastify')).default;
    const { default: recordingRoutes } = await import('../src/routes/recordings.js');
    app = Fastify();
    app.decorateRequest('user', null as any);
    app.addHook('onRequest', async (r) => {
      const u = userFromToken(tokenFromRequest(r));
      if (u) r.user = u;
      else throw new HttpError(401, 'Ikke innlogget');
    });
    app.setErrorHandler((err: any, _r, reply) => {
      reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
    });
    await app.register(recordingRoutes);
    await app.ready();
    D.setDvrHooks({ replaced: async (f) => void replaced.push(f), probe: async () => ({ resolution: '1920x1080', bandwidth: 5_000_000 }) });
  });
  after(async () => {
    K.setCompressDeps(null);
    await app.close();
  });

  /** Et ferdig opptak med fil (40 min) */
  const doneRec = (name: string, bytes: number, extra: Record<string, unknown> = {}) => {
    const start = Date.now() - 3 * 3600_000;
    const rec = D.insertRecording({
      kind: 'manual', channel: { id: 'nrk1', name: 'NRK1' } as any, title: name, start: iso(start), end: iso(start + 40 * MIN), prePad: 0, postPad: 0, createdBy: viewerId,
      ...(extra as any),
    });
    const file = original(name, bytes, 2400);
    run(`UPDATE dvr_recordings SET status = 'done', file = ?, size = ?, commercial_status = 'done', finished_at = ? WHERE id = ?`, file, bytes, iso(Date.now()), rec.id);
    return { id: rec.id, file };
  };

  test('settings: «Komprimer opptak» with codec; the disk estimate counts the compressed size', async () => {
    const before = await req('GET', '/api/admin/livetv/dvr');
    assert.equal(before.status, 200, before.raw);
    assert.equal(before.body.compress, 'off');
    assert.equal(before.body.compressCodec, 'auto');
    const hoursOff = before.body.status.estimate.hours;
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { compress: 'tiny' })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { compressCodec: 'av1' })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { compressMbPerHour: 50 })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { compress: 'small' }, viewer)).status, 403);
    const on = await req('PATCH', '/api/admin/livetv/dvr', { compress: 'small', compressCodec: 'auto', quality: 'best' });
    assert.equal(on.status, 200, on.raw);
    assert.equal(on.body.compress, 'small');
    const est = on.body.status.estimate;
    assert.equal(est.compress, 'small');
    assert.equal(est.bytesPerHour, 840e6);
    assert.equal(est.uncompressedBytesPerHour, 2_700_000_000, 'Beste (6 Mbit/s) uten komprimering');
    if (hoursOff != null) assert.ok(est.hours > hoursOff, `${est.hours} > ${hoursOff} timer`);
    const c = on.body.status.compression;
    assert.deepEqual([c.mode, c.label, c.mbPerHour, c.codec, c.encoder, c.hardware], ['small', 'Liten', 840, 'auto', 'libx264', null]);
    // Egendefinert
    const cu = await req('PATCH', '/api/admin/livetv/dvr', { compress: 'custom', compressMbPerHour: 1200 });
    assert.equal(cu.body.status.estimate.bytesPerHour, 1.2e9);
    await req('PATCH', '/api/admin/livetv/dvr', { compress: 'small' });
  });

  test('per recording and per rule: override, «≈ size», qualities list the options', async () => {
    const start = Date.now() + 3600_000;
    const r = await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(start), end: iso(start + 40 * MIN), title: 'Kveld', compress: 'medium' }, viewer);
    assert.equal(r.status, 200, r.raw);
    const v = r.body.recording;
    assert.deepEqual([v.compress, v.compressLabel, v.compressOverride, v.compressMbPerHour], ['medium', 'Middels', 'medium', 1500]);
    assert.equal(v.estimatedBytesPerHour, 1.5e9);
    assert.equal(v.compression.targetBytes, 1e9);
    assert.equal(v.compression.status, null);
    assert.equal((await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(start), end: iso(start + MIN), compress: 'mini' }, viewer)).status, 400);
    // Standarden (Liten): 40 min ≈ 560 MB
    const d = await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(start), end: iso(start + 40 * MIN), title: 'Standard' }, viewer);
    assert.equal(d.body.recording.compress, 'small');
    assert.equal(d.body.recording.compressOverride, null);
    assert.equal(d.body.recording.estimatedBytes, 560e6);
    // Av for ett opptak: bare varianten (Beste)
    const p = await req('PATCH', `/api/livetv/recordings/${d.body.recording.id}`, { compress: 'off' }, viewer);
    assert.equal(p.status, 200, p.raw);
    const off = p.body.recordings.find((x: any) => x.id === d.body.recording.id);
    assert.equal(off.compress, 'off');
    assert.equal(off.compression.targetBytes, null);
    // Egendefinert per opptak
    const c = await req('PATCH', `/api/livetv/recordings/${d.body.recording.id}`, { compress: 'custom', compressMbPerHour: 600 }, viewer);
    assert.equal(c.body.recordings.find((x: any) => x.id === d.body.recording.id).estimatedBytes, 400e6);
    // Regel (gjentatt): komprimeringen går videre til gangene, og endres med regelen
    const rp = await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(start), end: iso(start + 30 * MIN), title: 'Morgen', repeat: 'daily', compress: 'custom', compressMbPerHour: 1000 }, viewer);
    assert.equal(rp.status, 200, rp.raw);
    assert.deepEqual([rp.body.rule.compress, rp.body.rule.compressMbPerHour], ['custom', 1000]);
    assert.ok(rp.body.overview.recordings.filter((x: any) => x.ruleId === rp.body.rule.id).every((x: any) => x.compress === 'custom' && x.compressMbPerHour === 1000));
    const pr = await req('PATCH', `/api/livetv/recordings/rules/${rp.body.rule.id}`, { compress: 'off' }, viewer);
    assert.equal(pr.status, 200, pr.raw);
    assert.ok(pr.body.recordings.filter((x: any) => x.ruleId === rp.body.rule.id && x.status === 'scheduled').every((x: any) => x.compress === 'off'));
    await req('DELETE', `/api/livetv/recordings/rules/${rp.body.rule.id}`, undefined, viewer);
    for (const id of [r.body.recording.id, d.body.recording.id]) await req('POST', `/api/livetv/recordings/${id}/cancel`, undefined, viewer);
    // Kvalitetene: valgene for komprimering
    const q = await req('GET', '/api/livetv/recordings/qualities?channelId=nrk1', undefined, viewer);
    assert.equal(q.status, 200, q.raw);
    assert.equal(q.body.compress.default, 'small');
    assert.deepEqual(q.body.compress.options.map((o: any) => [o.id, o.mbPerHour]), [['off', null], ['small', 840], ['medium', 1500], ['custom', 1200]]);
  });

  test('queue: one at a time, after commercial detection; «Komprimerer … %», size before → after; Jellyfin rereads the same path', async () => {
    const a = doneRec('A', 3_000_000);
    const b = doneRec('B', 2_000_000);
    // B leter fortsatt etter reklame: venter
    run(`UPDATE dvr_recordings SET commercial_status = 'running' WHERE id = ?`, b.id);
    steps = [{ bytes: 700_000, ms: 300 }, { bytes: 400_000, ms: 50 }];
    maxRunning = 0;
    const r1 = await req('POST', `/api/livetv/recordings/${a.id}/compress`, {}, viewer);
    assert.equal(r1.status, 200, r1.raw);
    assert.equal((await req('POST', `/api/livetv/recordings/${a.id}/compress`, {}, viewer)).status, 409, 'allerede i køen');
    assert.equal((await req('POST', `/api/livetv/recordings/${b.id}/compress`, { compress: 'off' }, viewer)).status, 400);
    const r2 = await req('POST', `/api/livetv/recordings/${b.id}/compress`, { compress: 'medium' }, viewer);
    assert.equal(r2.status, 200, r2.raw);
    // Fremdrift mens A går
    await until(() => (D.recordingById(a.id)!.compress_progress ?? 0) > 0.4);
    const mid = (await req('GET', '/api/livetv/recordings', undefined, viewer)).body;
    const va = mid.recordings.find((x: any) => x.id === a.id);
    assert.equal(va.compression.status, 'running');
    assert.ok(va.compression.progress > 0.4 && va.compression.progress < 1);
    assert.equal(mid.status.compression.running.id, a.id);
    assert.equal(mid.recordings.find((x: any) => x.id === b.id).compression.status, 'pending');
    await until(() => D.recordingById(a.id)!.compress_status === 'done');
    // B venter på reklamedeteksjonen
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(D.recordingById(b.id)!.compress_status, 'pending');
    run(`UPDATE dvr_recordings SET commercial_status = 'done' WHERE id = ?`, b.id);
    await D.tick({ guide: async () => null });
    await until(() => D.recordingById(b.id)!.compress_status === 'done');
    assert.equal(maxRunning, 1, 'én om gangen');
    const view = (await req('GET', '/api/livetv/recordings', undefined, viewer)).body.recordings.find((x: any) => x.id === a.id);
    assert.deepEqual([view.compression.originalSize, view.compression.size, view.size, view.compression.encoder, view.compression.codec], [3_000_000, 700_000, 700_000, 'libx264', 'h264']);
    assert.equal(view.fileName, 'A.ts', 'samme sti');
    assert.ok(replaced.includes(a.file) && replaced.includes(b.file));
    assert.equal(D.recordingById(b.id)!.compress, 'medium');
    // H.264 «Liten» skalerer 1080p ned
    assert.ok(calls[calls.length - 2]!.join(' ').includes('scale=-2:720'));
    assert.ok(!calls[calls.length - 1]!.join(' ').includes('scale='), '«Middels» beholder 1080p');
  });

  test('a finished recording is compressed automatically when the default is on; failure keeps the original with a Norwegian error', async () => {
    const c = doneRec('C', 1_500_000);
    run(`UPDATE dvr_recordings SET commercial_status = 'running' WHERE id = ?`, c.id);
    steps = [{ code: 1, stderr: 'Conversion failed!\n' }];
    // Reklamedeteksjonen blir ferdig → komprimeringen starter (standarden «Liten»)
    D.setDvrHooks({ detect: async () => ({ tool: 'ffmpeg', breaks: [] }) });
    D.queueCommercials(c.id);
    await until(() => D.recordingById(c.id)!.compress_status === 'failed');
    const r = D.recordingById(c.id)!;
    assert.match(r.compress_error ?? '', /^Komprimeringen feilet – originalen er beholdt\. ffmpeg \(libx264\) feilet: Conversion failed!/);
    assert.equal(fs.statSync(c.file).size, 1_500_000);
    assert.equal(r.size, 1_500_000);
    const { listAlerts } = await import('../src/admin/alerts.js');
    assert.ok(listAlerts({ source: 'dvr' }).some((x) => x.message.includes('«C»')));
    // «Komprimer nå» igjen etter feilen
    steps = [{ bytes: 300_000 }];
    assert.equal((await req('POST', `/api/livetv/recordings/${c.id}/compress`, {}, viewer)).status, 200);
    await until(() => D.recordingById(c.id)!.compress_status === 'done');
  });

  test('hardware (NVENC) fails → software, and software is used for a while; stop keeps the original', async () => {
    updateSettings({ hwAccel: 'nvenc', hwEncoding: true });
    D.resetDvrForTests();
    assert.deepEqual(D.compressAttempts('auto').map((a) => a.encoder), ['hevc_nvenc', 'h264_nvenc', 'libx264']);
    assert.equal((await req('GET', '/api/admin/livetv/dvr')).body.status.compression.encoder, 'hevc_nvenc');
    const e = doneRec('E', 2_000_000);
    steps = [{ code: 1, stderr: '[hevc_nvenc @ 0x1] OpenEncodeSessionEx failed: unsupported device (2): (no details)\n' }, { code: 1, stderr: '[h264_nvenc @ 0x1] No capable devices found\n' }, { bytes: 600_000 }];
    const before = calls.length;
    await req('POST', `/api/livetv/recordings/${e.id}/compress`, {}, viewer);
    await until(() => D.recordingById(e.id)!.compress_status === 'done');
    assert.deepEqual(calls.slice(before).map((a) => a[a.indexOf('-c:v') + 1]), ['hevc_nvenc', 'h264_nvenc', 'libx264']);
    assert.equal(D.recordingById(e.id)!.compress_encoder, 'libx264');
    const st = (await req('GET', '/api/admin/livetv/dvr')).body.status.compression;
    assert.equal(st.encoder, 'libx264', 'maskinvaren hoppes over en stund');
    assert.match(st.hardwareProblem, /nvenc/);
    // Endret maskinvareinnstilling: maskinvaren prøves igjen
    updateSettings({ vaapiDevice: '/dev/dri/renderD129' });
    assert.equal(D.compressAttempts('auto')[0]!.encoder, 'hevc_nvenc');
    updateSettings({ hwAccel: 'none' });

    // Stopp midt i: originalen beholdes, ingen midlertidig fil
    const f = doneRec('F', 2_000_000);
    steps = [{ bytes: 500_000, ms: 2000 }];
    await req('POST', `/api/livetv/recordings/${f.id}/compress`, { compress: 'custom', compressMbPerHour: 500 }, viewer);
    await until(() => D.recordingById(f.id)!.compress_status === 'running');
    assert.equal(D.recordingById(f.id)!.compress_mb, 500);
    const s = await req('DELETE', `/api/livetv/recordings/${f.id}/compress`, undefined, viewer);
    assert.equal(s.status, 200, s.raw);
    await until(() => !D.isCompressing(f.id));
    assert.equal(D.recordingById(f.id)!.compress_status, null);
    assert.equal(fs.statSync(f.file).size, 2_000_000);
    assert.ok(!fs.existsSync(K.tempPathFor(f.file)));
    // Slett mens den står i kø / går: filen og den midlertidige filen er borte
    steps = [{ bytes: 500_000, ms: 2000 }];
    await req('POST', `/api/livetv/recordings/${f.id}/compress`, {}, viewer);
    await until(() => D.recordingById(f.id)!.compress_status === 'running');
    assert.equal((await req('DELETE', `/api/livetv/recordings/${f.id}`, undefined, viewer)).status, 200);
    await until(() => !D.isCompressing(f.id));
    assert.ok(!fs.existsSync(f.file) && !fs.existsSync(K.tempPathFor(f.file)));
  });
});
