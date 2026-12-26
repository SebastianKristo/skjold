import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { ffmpegMotor, LYRION_UA, lyrionKanSpole, PCM_RATE, pcmBytes, pcmSvar, RAMME, tolkRange, WAV_HODE, wavHode, type PcmMotor } from '../src/lyrionSpoling.js';

// «Musikk cast til Lyrion funker, men ikke spoling: da starter den bare på nytt.»
// Lyrion spoler i en sang fra nettet bare når den vet lengden og bitraten. For Ogg/Opus (Yubal laster ned Opus fra
// YouTube) vet den ikke det, og `time 60` startet sangen på nytt. Nå får Lyrion slike sanger som WAV med kjent lengde,
// og stedet i fila den ber om (Range) gjøres om til et tidspunkt.

const LYRION = 'iTunes/4.7.1 (Linux; N; Debian; x86_64-linux; EN; utf8) SqueezeCenter, Squeezebox Server, Lyrion Music Server/9.0.3/1759466965';

/** Falsk PCM: hver ramme er nummeret sitt (fra sangens start), så vi ser nøyaktig hvor svaret begynner. */
function falskMotor(sek = 120, kort = 0) {
  const kall: { url: string; start: number }[] = [];
  const stoppet: number[] = [];
  const motor: PcmMotor = {
    varighet: async () => sek,
    pcm: (kilde, start) => {
      kall.push({ url: kilde.url, start });
      const første = Math.round(start * PCM_RATE);
      const siste = Math.round(sek * PCM_RATE) - kort;
      async function* lag() {
        for (let r = første; r < siste; r += 4096) {
          const n = Math.min(4096, siste - r);
          const b = Buffer.alloc(n * RAMME);
          for (let i = 0; i < n; i++) b.writeUInt32LE(r + i, i * RAMME);
          yield b;
        }
      }
      return { strøm: Readable.from(lag()), stopp: () => stoppet.push(start) };
    },
  };
  return { motor, kall, stoppet };
}

const les = async (r: Readable) => { const d: Buffer[] = []; for await (const c of r) d.push(c as Buffer); return Buffer.concat(d); };

describe('hva Lyrion kan spole i selv', () => {
  it('FLAC, MP3, M4A og WAV med lengde: ja. Ogg/Opus, WebM, AAC eller uten lengde: nei', () => {
    for (const t of ['audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/wav']) expect(lyrionKanSpole(t, true)).toBe(true);
    for (const t of ['audio/ogg', 'audio/opus', 'audio/ogg; codecs=opus', 'audio/webm', 'audio/aac', 'audio/x-aac']) expect(lyrionKanSpole(t, true)).toBe(false);
    expect(lyrionKanSpole('audio/mpeg', false)).toBe(false);
  });

  it('kjenner igjen Lyrion på hvem den sier den er', () => {
    expect(LYRION_UA.test(LYRION)).toBe(true);
    expect(LYRION_UA.test('Logitech Media Server/8.5.2')).toBe(true);
    expect(LYRION_UA.test('Mozilla/5.0 (iPhone)')).toBe(false);
  });
});

describe('WAV med kjent lengde', () => {
  it('hodet sier lengden og formatet (44,1 kHz, 16 bit, stereo)', () => {
    const h = wavHode(pcmBytes(120));
    expect(h.length).toBe(WAV_HODE);
    expect(h.toString('ascii', 0, 4)).toBe('RIFF');
    expect(h.toString('ascii', 8, 12)).toBe('WAVE');
    expect(h.readUInt16LE(22)).toBe(2);
    expect(h.readUInt32LE(24)).toBe(44_100);
    expect(h.readUInt32LE(28)).toBe(176_400);
    expect(h.readUInt16LE(34)).toBe(16);
    expect(h.readUInt32LE(40)).toBe(120 * 176_400);
  });

  it('tolker Range', () => {
    expect(tolkRange(undefined, 1000)).toBeNull();
    expect(tolkRange('bytes=0-', 1000)).toEqual({ start: 0, slutt: 999 });
    expect(tolkRange('bytes=10-19', 1000)).toEqual({ start: 10, slutt: 19 });
    expect(tolkRange('bytes=-100', 1000)).toEqual({ start: 900, slutt: 999 });
    expect(tolkRange('bytes=10-5000', 1000)).toEqual({ start: 10, slutt: 999 });
    expect(tolkRange('bytes=1000-', 1000)).toBe('utenfor');
  });

  it('hele sangen: hodet og så PCM fra start, nøyaktig så langt som Content-Length', async () => {
    const { motor, kall } = falskMotor(2);
    const s = pcmSvar(motor, { url: 'http://kilde/1' }, 2);
    expect(s.status).toBe(200);
    expect(s.headers['content-type']).toBe('audio/wav');
    expect(s.headers['accept-ranges']).toBe('bytes');
    const b = await les(s.kropp!);
    expect(b.length).toBe(Number(s.headers['content-length']));
    expect(b.length).toBe(WAV_HODE + 2 * 176_400);
    expect(b.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(b.readUInt32LE(WAV_HODE)).toBe(0);
    expect(kall).toEqual([{ url: 'http://kilde/1', start: 0 }]);
  });

  it('Lyrion spoler til 60 s (Range = 44 + 60 × 176 400): ffmpeg begynner på 60 s', async () => {
    const { motor, kall, stoppet } = falskMotor(120);
    const fra = WAV_HODE + 60 * 176_400;
    const s = pcmSvar(motor, { url: 'http://kilde/1' }, 120, `bytes=${fra}-`);
    expect(s.status).toBe(206);
    expect(s.headers['content-range']).toBe(`bytes ${fra}-${WAV_HODE + 120 * 176_400 - 1}/${WAV_HODE + 120 * 176_400}`);
    const b = await les(s.kropp!);
    expect(b.length).toBe(60 * 176_400);
    expect(b.readUInt32LE(0)).toBe(60 * PCM_RATE);
    expect(kall).toEqual([{ url: 'http://kilde/1', start: 60 }]);
    expect(stoppet).toEqual([60]);
  });

  it('Range midt i en ramme og med slutt: riktige bytes, og ffmpeg stoppes når nok er sendt', async () => {
    const { motor, stoppet } = falskMotor(10);
    const s = pcmSvar(motor, { url: 'http://kilde/1' }, 10, `bytes=${WAV_HODE + 4 * 1000 + 2}-${WAV_HODE + 4 * 1010 - 1}`);
    const b = await les(s.kropp!);
    expect(b.length).toBe(4 * 10 - 2);
    expect(b.readUInt16LE(2)).toBe(1001); // første hele ramme etter de to bytene
    expect(stoppet.length).toBe(1);
  });

  it('Range inne i hodet: resten av hodet og så PCM', async () => {
    const { motor } = falskMotor(1);
    const s = pcmSvar(motor, { url: 'x' }, 1, 'bytes=40-51');
    const b = await les(s.kropp!);
    expect(b.length).toBe(12);
    expect(b.readUInt32LE(0)).toBe(176_400); // data-lengden i hodet
    expect(b.readUInt32LE(4)).toBe(0);
    expect(b.readUInt32LE(8)).toBe(1);
  });

  it('ffmpeg gir litt for lite (avrunding): fylles med stillhet, så lengden stemmer', async () => {
    const { motor } = falskMotor(2, 500);
    const s = pcmSvar(motor, { url: 'x' }, 2);
    const b = await les(s.kropp!);
    expect(b.length).toBe(WAV_HODE + 2 * 176_400);
    expect(b.readUInt32LE(b.length - 4)).toBe(0);
  });

  it('starter etter slutten: 416', () => {
    const { motor } = falskMotor(1);
    expect(pcmSvar(motor, { url: 'x' }, 1, `bytes=${WAV_HODE + 176_400}-`).status).toBe(416);
  });
});

// ---------- hele veien: Musikk-serveren, en kilde med Ogg og FLAC, og en falsk Lyrion som spoler slik den ekte gjør ----------

const SANG = Buffer.alloc(300_000, 7);
async function kilde(): Promise<{ app: FastifyInstance; url: string; ranges: string[] }> {
  const app = Fastify();
  const ranges: string[] = [];
  app.get('/rest/stream', async (req, reply) => {
    const q = req.query as Record<string, string>;
    ranges.push(`${q.id} ${req.headers.range ?? '-'}`);
    reply.header('content-type', q.id.includes('ogg') ? 'audio/ogg' : 'audio/flac').header('accept-ranges', 'bytes');
    const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
    if (m) {
      const a = Number(m[1]);
      const z = m[2] ? Number(m[2]) : SANG.length - 1;
      reply.status(206).header('content-range', `bytes ${a}-${z}/${SANG.length}`);
      return reply.send(SANG.subarray(a, z + 1));
    }
    return reply.send(SANG);
  });
  const url = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url, ranges };
}

const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });

/**
 * Falsk Lyrion med Lyrions regel for spoling (StreamingController::_JumpToTime): vet den ikke lengden og bitraten
 * etter å ha lest starten av sangen, starter `time` sangen på nytt fra begynnelsen. Ellers henter den fra stedet i fila.
 */
function falskLyrion(appen: () => FastifyInstance) {
  const hentet: { url: string; range?: string; status: number; type?: string }[] = [];
  let kø = '';
  let kjent: { wav: boolean; bytes: number } | null = null;
  const hent = async (url: string, range?: string) => {
    const u = new URL(url);
    const r = await appen().inject({ url: u.pathname + u.search, headers: { 'user-agent': LYRION, ...(range ? { range } : {}) } });
    hentet.push({ url, range, status: r.statusCode, type: String(r.headers['content-type'] ?? '') });
    return r;
  };
  const f = (async (_input: string | URL | Request, init?: RequestInit) => {
    const [, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
    if (cmd[0] === 'players') return json({ result: { players_loop: [{ playerid: '00:04:20:12:34:56', name: 'Kjøkken', modelname: 'Squeezebox Radio', connected: 1 }] } });
    if (cmd[0] === 'playlist' && cmd[1] === 'play') {
      kø = cmd[2]!;
      const r = await hent(kø);
      const type = String(r.headers['content-type'] ?? '');
      // Lyrion leser lengden av WAV- og FLAC-hodet; Ogg gir ingen lengde.
      kjent = /wav/.test(type) ? { wav: true, bytes: Number(r.headers['content-length']) } : /flac/.test(type) ? { wav: false, bytes: Number(r.headers['content-length']) } : null;
      return json({ result: {} });
    }
    if (cmd[0] === 'time') {
      const sek = Number(cmd[1]);
      if (!kjent) await hent(kø); // ukjent lengde: på nytt fra start
      else await hent(kø, `bytes=${kjent.wav ? WAV_HODE + sek * 176_400 : Math.round(kjent.bytes * sek / 120)}-`);
      return json({ result: {} });
    }
    return json({ result: {} });
  }) as typeof fetch;
  return { f, hentet };
}

const åpne: FastifyInstance[] = [];
afterEach(async () => { for (const a of åpne.splice(0)) await a.close(); });

async function oppsett() {
  const nd = await kilde();
  åpne.push(nd.app);
  const db = new Db(':memory:');
  db.upsertSource({ id: 'navidrome', kind: 'navidrome', name: 'Navidrome', url: nd.url, enabled: true, priority: 30, username: 'lytter', password: 'x' });
  const pcm = falskMotor(120);
  let app!: FastifyInstance;
  const lyrion = falskLyrion(() => app);
  ({ app } = await buildApp({
    config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: false, publicUrl: 'http://127.0.0.1:4747' },
    db,
    outputsFetch: lyrion.f,
    lyrionFinn: false,
    lyrionPcm: pcm.motor,
    lyd: { svarer: async () => true, vaktMs: 60_000 },
    cloud: { localUrls: [], schedule: () => () => undefined },
  }));
  åpne.push(app);
  await app.ready();
  const token = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang' } })).json().token as string;
  const headers = { authorization: `Bearer ${token}` };
  await app.inject({ method: 'PUT', url: '/api/outputs/settings', headers, payload: { lmsUrl: '192.168.1.20:9000', streamBase: 'http://127.0.0.1:4747' } });
  const spill = (id: string) => app.inject({ method: 'POST', url: '/api/outputs/lms:00:04:20:12:34:56/play', headers, payload: { tracks: [{ id, title: 'Sang' }], index: 0 } });
  const spol = (sek: number) => app.inject({ method: 'POST', url: '/api/outputs/lms:00:04:20:12:34:56/control', headers, payload: { action: 'seek', value: sek } });
  return { app, nd, pcm, lyrion, spill, spol, token };
}

describe('spoling på Lyrion-spillerne, hele veien', () => {
  it('Ogg/Opus: Lyrion får WAV med kjent lengde, og spoling til 60 s henter derfra (ikke på nytt fra start)', async () => {
    const s = await oppsett();
    expect((await s.spill('navidrome:s-ogg')).statusCode).toBe(200);
    const [første] = s.lyrion.hentet;
    expect(første!.url).toMatch(/\/api\/stream\/navidrome%3As-ogg\?t=[\w.%-]+&lms=1$/);
    expect(første!.type).toBe('audio/wav');
    expect((await s.spol(60)).statusCode).toBe(200);
    const spolt = s.lyrion.hentet.at(-1)!;
    expect(spolt.range).toBe(`bytes=${WAV_HODE + 60 * 176_400}-`);
    expect(spolt.status).toBe(206);
    expect(s.pcm.kall.at(-1)!.start).toBe(60);
    expect(s.pcm.kall.at(-1)!.url).toContain('/rest/stream');
  });

  it('FLAC: som før, rett fra kilden med Range (Lyrion spoler selv)', async () => {
    const s = await oppsett();
    await s.spill('navidrome:s-flac');
    expect(s.lyrion.hentet[0]!.type).toBe('audio/flac');
    await s.spol(60);
    expect(s.lyrion.hentet.at(-1)!.range).toBe('bytes=150000-');
    expect(s.lyrion.hentet.at(-1)!.status).toBe(206);
    expect(s.pcm.kall).toEqual([]);
  });

  it('appen selv (ikke Lyrion) får fortsatt Ogg-fila rett fra kilden', async () => {
    const s = await oppsett();
    const r = await s.app.inject({ url: `/api/stream/navidrome:s-ogg?t=${encodeURIComponent(s.token)}`, headers: { 'user-agent': 'Mozilla/5.0 (iPhone)' } });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toBe('audio/ogg');
    expect(r.rawPayload.length).toBe(SANG.length);
    expect(s.pcm.kall).toEqual([]);
  });

  it('eldre adresser i Lyrion-køen (uten lms=1) kjennes igjen på Lyrion', async () => {
    const s = await oppsett();
    const r = await s.app.inject({ url: `/api/stream/navidrome:s-ogg?t=${encodeURIComponent(s.token)}`, headers: { 'user-agent': LYRION, range: `bytes=${WAV_HODE + 30 * 176_400}-` } });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-type']).toBe('audio/wav');
    expect(s.pcm.kall.at(-1)!.start).toBe(30);
    // Formatet slås opp én gang (første byte), så huskes det.
    await s.app.inject({ url: `/api/stream/navidrome:s-ogg?t=${encodeURIComponent(s.token)}`, headers: { 'user-agent': LYRION } });
    expect(s.nd.ranges.filter((x) => x === 's-ogg bytes=0-0')).toHaveLength(1);
  });

  it('nedlasting (dl=1) er aldri WAV', async () => {
    const s = await oppsett();
    const r = await s.app.inject({ url: `/api/stream/navidrome:s-ogg?dl=1&t=${encodeURIComponent(s.token)}`, headers: { 'user-agent': LYRION } });
    expect(r.headers['content-type']).toBe('audio/ogg');
  });
});

const harFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;
describe.skipIf(!harFfmpeg)('ffmpeg-motoren (ekte ffmpeg)', () => {
  it('leser lengden og gir PCM fra et tidspunkt', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'spol-'));
    try {
      const fil = join(dir, 'tone.ogg');
      const lag = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=5', '-ac', '2', '-c:a', 'flac', '-f', 'ogg', fil]);
      expect(lag.status).toBe(0);
      const m = ffmpegMotor();
      const sek = await m.varighet({ url: fil });
      expect(sek).toBeGreaterThan(4.9);
      expect(sek).toBeLessThan(5.1);
      const s = pcmSvar(m, { url: fil }, sek!, `bytes=${WAV_HODE + 2 * 176_400}-`);
      const b = await les(s.kropp!);
      expect(b.length).toBe(Number(s.headers['content-length']));
      expect(b.length).toBeGreaterThan(2.9 * 176_400);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
