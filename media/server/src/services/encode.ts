import type { FastifyInstance } from 'fastify';
import { spawn } from 'node:child_process';
import { timingSafeEqual } from 'node:crypto';
import { openTicket } from './streamTicket.js';

export interface Slice {
  n: number;
  height: number;
  kbps: number;
  audio: number;
  audioKbps: number;
}
export function validSlice(p: Slice) {
  return (
    p &&
    [p.n, p.height, p.kbps, p.audio, p.audioKbps].every(Number.isSafeInteger) &&
    p.n >= 0 &&
    p.n < 86400 &&
    p.height >= 90 &&
    p.height <= 2160 &&
    p.audio >= 0 &&
    p.audio < 128 &&
    p.kbps >= 64 &&
    p.kbps <= 30000 &&
    p.audioKbps >= 32 &&
    p.audioKbps <= 320
  );
}
export function encode(file: string, p: Slice, signal: AbortSignal): Promise<Buffer> {
  if (!validSlice(p)) throw Error('Ugyldig segment');
  const args = [
    '-nostdin',
    '-v',
    'error',
    '-protocol_whitelist',
    'file',
    '-ss',
    String(6 * p.n),
    '-i',
    file,
    '-t',
    '6',
    '-map',
    '0:V:0',
    '-map',
    '0:a:' + p.audio + '?',
    '-sn',
    '-dn',
    '-map_metadata',
    '-1',
    '-vf',
    `scale=-2:trunc(min(ih\\,${p.height})/2)*2`,
    '-pix_fmt',
    'yuv420p',
    '-c:v',
    'libx264',
    '-threads',
    '3',
    '-preset',
    'veryfast',
    '-bf',
    '0',
    '-b:v',
    p.kbps + 'k',
    '-maxrate',
    p.kbps + 'k',
    '-bufsize',
    2 * p.kbps + 'k',
    '-c:a',
    'aac',
    '-ac',
    '2',
    '-ar',
    '48000',
    '-b:a',
    p.audioKbps + 'k',
    // AAC primes every fresh encoder with one leading packet. Drop it so the
    // next segment never starts before the last audio timestamp of its predecessor.
    '-bsf:a',
    'noise=drop=eq(n\\,0)',
    '-output_ts_offset',
    String(6 * p.n + 1),
    // Each independent encoder restarts MPEG-TS continuity counters.
    '-mpegts_flags',
    '+initial_discontinuity',
    '-muxdelay',
    '0',
    '-f',
    'mpegts',
    'pipe:1',
  ];
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.SKJOLD_TRANSCODE_FFMPEG || process.env.SKJOLD_FFMPEG || 'ffmpeg', args, {
      signal,
      timeout: 30000,
      killSignal: 'SIGKILL',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    child.stdout.on('data', (b: Buffer) => {
      size += b.length;
      if (size > 32000000) child.kill('SIGKILL');
      else chunks.push(b);
    });
    child.once('error', reject);
    child.once('close', (c) =>
      c === 0 && size > 0 ? resolve(Buffer.concat(chunks)) : reject(Error('Kunne ikke omkode segmentet'))
    );
  });
}
export function jobKey() {
  const k = process.env.SKJOLD_TRANSCODE_KEY ?? '';
  return /^[a-f0-9]{64}$/i.test(k) && k.toLowerCase() !== process.env.SKJOLD_STREAM_KEY?.toLowerCase() ? k : '';
}
export function installEncoder(app: FastifyInstance) {
  let busy = 0;
  const cap = Number(process.env.SKJOLD_NODE_JOBS ?? 2);
  app.get('/capacity', async(req,reply)=>{
    const key=jobKey(), auth=Buffer.from(req.headers.authorization??''), expected=Buffer.from('Bearer '+key);
    if(!key||auth.length!==expected.length||!timingSafeEqual(auth,expected))return reply.code(403).send();
    return reply.header('Cache-Control','no-store').send({busy,capacity:Number.isInteger(cap)&&cap>0?cap:0});
  });
  app.post<{ Body: { ticket: string; part: Slice } }>('/transcode', { bodyLimit: 16384 }, async (req, reply) => {
    const key = jobKey(),
      auth = Buffer.from(req.headers.authorization ?? ''),
      expected = Buffer.from('Bearer ' + key);
    if (!key || auth.length !== expected.length || !timingSafeEqual(auth, expected)) return reply.code(403).send();
    if (!Number.isInteger(cap) || cap < 1 || busy >= cap) return reply.code(503).send();
    if (!validSlice(req.body?.part)) return reply.code(400).send();
    let info;
    try {
      info = openTicket(req.body.ticket);
      if (info.type !== 'job') throw Error();
    } catch {
      return reply.code(404).send();
    }
    const abort = new AbortController();
    reply.raw.once('close', () => abort.abort());
    busy++;
    try {
      return reply
        .type('video/mp2t')
        .header('Cache-Control', 'no-store')
        .send(await encode(info.file, req.body.part, abort.signal));
    } catch {
      return reply.code(502).send();
    } finally {
      busy--;
    }
  });
}
