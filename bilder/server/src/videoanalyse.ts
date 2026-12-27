import { lokal } from './analyseLokal.js';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import VADBuilder, { VADMode, VADEvent } from '@ozymandiasthegreat/vad';
import { probe } from './media/images.js';

export class Vent extends Error {}
export type Segment = { ms: number; tekst: string };
const run = promisify(execFile);
const args = ['-nostdin', '-v', 'error', '-threads', '1', '-filter_threads', '1', '-protocol_whitelist', 'file,pipe'];

export function tider(ms: number) {
  if (!(ms > 0 && Number.isFinite(ms))) throw new Error('Mangler videolengde');
  const n = Math.min(12, Math.max(2, Math.ceil(ms / 5000)));
  return Array.from({ length: n }, (_, i) => Math.floor(((i + 0.5) * ms) / n));
}

export async function scener(path: string, les: (file: string, ms: number) => Promise<void>) {
  const p = await probe(path);
  const dir = await mkdtemp(join(tmpdir(), 'bilder-'));
  const file = join(dir, 'scene.webp');
  try {
    for (const ms of tider(p.videoDurationMs ?? p.duration_ms ?? 0)) {
      await run(
        'ffmpeg',
        [
          ...args,
          '-ss',
          String(ms / 1000),
          '-i',
          path,
          '-frames:v',
          '1',
          '-an',
          '-vf',
          'scale=1280:1280:force_original_aspect_ratio=decrease',
          '-threads',
          '1',
          '-y',
          file,
        ],
        { timeout: 60000 },
      );
      await les(file, ms);
      await rm(file, { force: true });
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

let bygger: ReturnType<typeof VADBuilder> | undefined;
/**
 * Den delen av lyden der noen snakker, i byte, eller null uten tale. Whisper setter starten til 0 når lyden begynner med
 * stillhet, og hører dårligere. Derfor klippes stillheten før og etter bort, og tidspunktet rettes med det som ble klippet.
 */
export async function taleVindu(pcm: Buffer): Promise<{ fra: number; til: number } | null> {
  const VAD = await (bygger ??= VADBuilder());
  const vad = new VAD(VADMode.AGGRESSIVE, 16000);
  const RUTE = 960; // 30 ms
  const LUFT = RUTE * 10; // 0,3 s, så første og siste ord ikke kappes
  let antall = 0;
  let forst = -1;
  let sist = 0;
  let paRad = 0;
  try {
    const frame = new Int16Array(480);
    for (let i = 0; i + RUTE <= pcm.length; i += RUTE) {
      frame.set(new Int16Array(pcm.buffer, pcm.byteOffset + i, 480));
      if (vad.processFrame(frame) !== VADEvent.VOICE) {
        paRad = 0;
        continue;
      }
      antall++;
      // Et enkelt smell er ikke starten på en setning.
      if (++paRad === 3 && forst < 0) forst = i - 2 * RUTE;
      sist = i + RUTE;
    }
  } finally {
    vad.destroy();
  }
  if (antall < 10) return null;
  return { fra: Math.max(0, (forst < 0 ? 0 : forst) - LUFT), til: Math.min(pcm.length, sist + LUFT) };
}

export const harTale = async (pcm: Buffer) => (await taleVindu(pcm)) !== null;

function wav(pcm: Buffer) {
  const b = Buffer.alloc(44);
  b.write('RIFF');
  b.writeUInt32LE(36 + pcm.length, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([b, pcm]);
}

export async function transkriber(pcm: Buffer, url: string) {
  const adresse = lokal(url);
  const form = new FormData();
  form.append('file', new Blob([wav(pcm)], { type: 'audio/wav' }), 'lyd.wav');
  form.append('language', 'no');
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  const r = await fetch(adresse, {
    method: 'POST',
    body: form,
    redirect: 'error',
    signal: AbortSignal.timeout(180000),
  }).catch(() => {
    throw new Vent();
  });
  // Opptatt eller på vei opp: vent. En annen feil teller som et forsøk, så én fil ikke prøves i det uendelige.
  if ([429, 502, 503, 504].includes(r.status)) throw new Vent();
  if (!r.ok) throw new Error('Taletjenesten avviste lyd');
  const reader = r.body?.getReader();
  if (!reader) throw new Error('Mangler talesvar');
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 1024 * 1024) {
      await reader.cancel();
      throw new Error('For stort talesvar');
    }
    chunks.push(value);
  }
  const data = JSON.parse(Buffer.concat(chunks).toString()) as { segments: { start: number; text: string }[] };
  if (!Array.isArray(data.segments)) throw new Error('Mangler tidskoder');
  return data.segments
    .filter((s) => Number.isFinite(s.start) && s.start >= 0 && s.start < pcm.length / 32000 && s.text?.trim())
    .map((s) => ({ ms: Math.round(s.start * 1000), tekst: s.text.trim().slice(0, 4000) }));
}

export async function tale(path: string, url: string, sjekk: () => Promise<void>) {
  const p = await probe(path);
  const resultat: Segment[] = [];
  if (!p.audioCodec) return resultat;
  if (!p.duration_ms) throw new Error('Ukjent lengde');
  for (let ms = 0; ms < p.duration_ms; ms += 30000) {
    await sjekk();
    const { stdout } = await run(
      'ffmpeg',
      [
        ...args,
        '-ss',
        String(ms / 1000),
        '-i',
        path,
        '-t',
        '30',
        '-vn',
        '-ac',
        '1',
        '-ar',
        '16000',
        '-f',
        's16le',
        'pipe:1',
      ],
      { encoding: 'buffer', timeout: 60000, maxBuffer: 1024000 },
    );
    const vindu = await taleVindu(stdout);
    if (!vindu) continue;
    await sjekk();
    const start = ms + Math.round(vindu.fra / 32);
    for (const s of await transkriber(stdout.subarray(vindu.fra, vindu.til), url)) resultat.push({ ...s, ms: s.ms + start });
  }
  return resultat;
}
