/**
 * Komprimering av opptak (docs/DIREKTE-TV.md § Opptak › Komprimering). Etter at opptaket er skjøtt og reklamepausene er
 * funnet, kan Skjold kode det om til en mindre fil: HEVC (H.265) når maskinvaren kan det, ellers H.264, med en
 * målbitrate regnet fra ønsket størrelse per time. Lyden blir AAC 128 kbit/s stereo, og oppløsningen beholdes (skaleres
 * ned når bitraten blir for lav for 1080p). Filen beholder `.ts` (MPEG-TS), så stien, Jellyfin-elementet og
 * reklamesegmentene er de samme etterpå.
 *
 * Her ligger de rene delene (mål, plan, valg av koder, ffmpeg-argumenter, fremdrift) og selve kjøringen av én fil.
 * Køen (én om gangen) og databasen ligger i dvr.ts.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config } from '../config.js';
import { run as exec } from '../library/probe.js';

// ---------------------------------------------------------------- valgene

export type CompressMode = 'off' | 'small' | 'medium' | 'custom';
export const COMPRESS_MODES: readonly CompressMode[] = ['off', 'small', 'medium', 'custom'];
export const isCompressMode = (v: unknown): v is CompressMode => typeof v === 'string' && (COMPRESS_MODES as readonly string[]).includes(v);
export const COMPRESS_LABEL: Record<CompressMode, string> = { off: 'Av', small: 'Liten', medium: 'Middels', custom: 'Egendefinert' };

export type CompressCodec = 'auto' | 'hevc' | 'h264';
export const COMPRESS_CODECS: readonly CompressCodec[] = ['auto', 'hevc', 'h264'];
export const isCompressCodec = (v: unknown): v is CompressCodec => typeof v === 'string' && (COMPRESS_CODECS as readonly string[]).includes(v);
export const CODEC_LABEL: Record<CompressCodec | 'hevc' | 'h264', string> = { auto: 'Automatisk', hevc: 'H.265', h264: 'H.264' };

/**
 * Målet per time (MB = 1 000 000 byte, som diskene). «Liten» = 840 MB per time ≈ 560 MB for 40 min (under 600 MB),
 * ≈ 1,87 Mbit/s totalt. «Middels» = 1,5 GB per time ≈ 3,3 Mbit/s.
 */
export const COMPRESS_MB_PER_HOUR = { small: 840, medium: 1500 } as const;
export const CUSTOM_MB_MIN = 200;
export const CUSTOM_MB_MAX = 6000;
export const DEFAULT_CUSTOM_MB = 900;

/** Bytes per time for valget (null = av). */
export function targetBytesPerHour(mode: CompressMode, customMb: number | null | undefined): number | null {
  if (mode === 'small') return COMPRESS_MB_PER_HOUR.small * 1e6;
  if (mode === 'medium') return COMPRESS_MB_PER_HOUR.medium * 1e6;
  if (mode === 'custom') return Math.min(CUSTOM_MB_MAX, Math.max(CUSTOM_MB_MIN, Math.round(customMb || DEFAULT_CUSTOM_MB))) * 1e6;
  return null;
}

/** Anslaget med komprimering: aldri større enn originalen (blir filen ikke mindre, beholdes originalen). */
export const compressedBytesPerHour = (original: number, target: number | null) => (target ? Math.min(original, target) : original);

// ---------------------------------------------------------------- planen (ren – testet)

/** Lyden: AAC 128 kbit/s stereo per lydspor */
export const AUDIO_BPS = 128_000;
/** MPEG-TS bruker noe til pakkehoder, PCR og tabeller; videoen får resten etter dette påslaget */
export const MUX_OVERHEAD = 0.05;
/** Laveste videobitrate for å beholde 1080p og 720p (under: skaler ned ett trinn). HEVC klarer seg med mindre. */
export const MIN_VIDEO_BPS: Record<'hevc' | 'h264', { 1080: number; 720: number }> = {
  h264: { 1080: 2_000_000, 720: 900_000 },
  hevc: { 1080: 1_200_000, 720: 550_000 },
};
/** Videoen får aldri mindre enn dette (kortere enn noe som er verdt å se på) */
const MIN_VIDEO_FLOOR = 250_000;

export interface CompressPlan {
  codec: 'hevc' | 'h264';
  /** Målbitraten for videoen (bit/s) */
  videoBps: number;
  /** Høyeste bitrate og bufferstørrelse (bit) – holder toppene nede så snittet treffer */
  maxrateBps: number;
  bufsizeBits: number;
  /** Lyden totalt (bit/s) */
  audioBps: number;
  /** Ny høyde når videoen skaleres ned (null = beholdes) */
  scaleHeight: number | null;
  /** Høyden filen får (null = ukjent) */
  outHeight: number | null;
  /** Ventet størrelse (byte) for varigheten */
  targetBytes: number;
}

/**
 * Ren: målbitrate fra ønsket størrelse per time og varighet. Lyden (128 kbit/s per spor) og påslaget for MPEG-TS
 * trekkes fra; videoen får resten. Blir det for lite for oppløsningen, skaleres den ned (1080p → 720p → 540p).
 */
export function compressPlan(o: { bytesPerHour: number; durationSec: number; height: number | null; codec: 'hevc' | 'h264'; audioStreams: number }): CompressPlan {
  const totalBps = (o.bytesPerHour * 8) / 3600;
  const audioBps = AUDIO_BPS * Math.max(0, o.audioStreams);
  const videoBps = Math.max(MIN_VIDEO_FLOOR, Math.round(totalBps * (1 - MUX_OVERHEAD) - audioBps));
  const min = MIN_VIDEO_BPS[o.codec];
  const h = o.height && o.height > 0 ? o.height : null;
  let out = h;
  if (out && out > 720 && videoBps < min[1080]) out = 720;
  if (out && out > 540 && videoBps < min[720]) out = 540;
  return {
    codec: o.codec,
    videoBps,
    maxrateBps: Math.round(videoBps * 1.5),
    bufsizeBits: Math.round(videoBps * 2),
    audioBps,
    scaleHeight: out && h && out < h ? out : null,
    outHeight: out,
    targetBytes: Math.round((o.bytesPerHour * Math.max(0, o.durationSec)) / 3600),
  };
}

// ---------------------------------------------------------------- koderen (ren – testet)

export type HwKind = 'vaapi' | 'qsv' | 'nvenc' | 'videotoolbox';
export interface EncoderAttempt {
  codec: 'hevc' | 'h264';
  /** ffmpeg-koderen («hevc_vaapi», «libx264» …) */
  encoder: string;
  /** Maskinvaren (null = programvare) */
  hw: HwKind | null;
}

/**
 * Ren: koderne som prøves, i rekkefølge. Med maskinvare (VAAPI/QSV/NVENC/VideoToolbox satt opp under Transkoding og
 * maskinvarekoding på): HEVC først (Automatisk og H.265), så H.264 i maskinvaren (Automatisk og H.264), og til slutt
 * programvare som reserve. Uten maskinvare: Automatisk og H.264 → libx264 (raskt nok på alle maskiner), H.265 → libx265.
 * `encoders` er koderne ffmpeg har (null = ukjent; da prøves de).
 */
export function encoderAttempts(o: { codec: CompressCodec; hwAccel: string; hwEncoding: boolean; hwUsable: boolean; encoders: Set<string> | null }): EncoderAttempt[] {
  const has = (e: string) => !o.encoders || o.encoders.has(e);
  const hw = o.hwUsable && o.hwEncoding && ['vaapi', 'qsv', 'nvenc', 'videotoolbox'].includes(o.hwAccel) ? (o.hwAccel as HwKind) : null;
  const out: EncoderAttempt[] = [];
  if (hw) {
    if (o.codec !== 'h264' && has(`hevc_${hw}`)) out.push({ codec: 'hevc', encoder: `hevc_${hw}`, hw });
    if (o.codec !== 'hevc' && has(`h264_${hw}`)) out.push({ codec: 'h264', encoder: `h264_${hw}`, hw });
  }
  if (o.codec === 'hevc' && has('libx265')) out.push({ codec: 'hevc', encoder: 'libx265', hw: null });
  else out.push({ codec: 'h264', encoder: 'libx264', hw: null });
  return out;
}

/** Programvarekodernes preset: balanserer fart og kvalitet (bitraten bestemmer størrelsen uansett). */
export const SOFTWARE_PRESET = 'fast';

/** Undertekster som kan ligge i MPEG-TS og kopieres (DVB-undertekster og teletekst). Andre droppes stille. */
export const TS_SUBTITLE_CODECS = new Set(['dvb_subtitle', 'dvb_teletext']);

/**
 * Ren: ffmpeg-argumentene for én komprimering. Bilde (første videospor), alle lydspor (AAC 128 kbit/s stereo) og
 * undertekstene som kan ligge i MPEG-TS (`subtitles` = strømindekser). Fremdriften skrives til stdout (`-progress`).
 */
export function compressArgs(o: { input: string; output: string; plan: CompressPlan; attempt: EncoderAttempt; vaapiDevice?: string; subtitles?: number[]; threads?: number }): string[] {
  const { plan, attempt } = o;
  const k = (bps: number) => `${Math.max(1, Math.round(bps / 1000))}k`;
  const pre: string[] = [];
  const filters: string[] = [];
  const enc: string[] = ['-c:v', attempt.encoder];
  if (plan.scaleHeight) filters.push(`scale=-2:${plan.scaleHeight}`);
  switch (attempt.hw) {
    case 'vaapi':
      pre.push('-vaapi_device', o.vaapiDevice || '/dev/dri/renderD128');
      filters.push('format=nv12', 'hwupload');
      enc.push('-rc_mode', 'VBR');
      break;
    case 'qsv':
      filters.push('format=nv12');
      enc.push('-preset', 'medium');
      break;
    case 'nvenc':
      filters.push('format=yuv420p');
      enc.push('-preset', 'p5', '-rc', 'vbr');
      break;
    case 'videotoolbox':
      filters.push('format=yuv420p');
      break;
    default:
      filters.push('format=yuv420p');
      enc.push('-preset', SOFTWARE_PRESET);
      if (attempt.encoder === 'libx264') enc.push('-profile:v', 'high');
      if (attempt.encoder === 'libx265') enc.push('-x265-params', 'log-level=error');
      if (o.threads && o.threads > 0) enc.push('-threads', String(o.threads));
  }
  enc.push('-b:v', k(plan.videoBps), '-maxrate', k(plan.maxrateBps), '-bufsize', k(plan.bufsizeBits), '-g', '250');
  const subs = o.subtitles ?? [];
  return [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y',
    ...pre,
    '-i', o.input,
    '-map', '0:v:0', '-map', '0:a?', ...subs.flatMap((i) => ['-map', `0:${i}`]),
    '-vf', filters.join(','),
    ...enc,
    '-c:a', 'aac', '-b:a', '128k', '-ac', '2',
    ...(subs.length ? ['-c:s', 'copy'] : []),
    '-max_muxing_queue_size', '1024',
    '-f', 'mpegts',
    '-progress', 'pipe:1', '-nostats',
    o.output,
  ];
}

/** Ren: sekundene ffmpeg er kommet til, fra `-progress` («out_time_us=…», «out_time_ms=…» (også µs) eller «out_time=…»). */
export function parseProgress(text: string): number | null {
  let last: number | null = null;
  for (const line of text.split(/\r?\n/)) {
    const us = /^out_time_(?:us|ms)=(\d+)/.exec(line);
    if (us) {
      last = Number(us[1]) / 1e6;
      continue;
    }
    const t = /^out_time=(\d+):(\d\d):(\d\d(?:\.\d+)?)/.exec(line);
    if (t) last = Number(t[1]) * 3600 + Number(t[2]) * 60 + Number(t[3]);
  }
  return last;
}

// ---------------------------------------------------------------- kjøring

export interface MediaInfo {
  duration: number | null;
  height: number | null;
  videoCodec: string | null;
  audioStreams: number;
  /** Strømindeksene til undertekster som kan kopieres til MPEG-TS */
  subtitles: number[];
}

/** ffprobe: varighet, oppløsning, lydspor og undertekster. */
export async function probeMedia(file: string): Promise<MediaInfo | null> {
  const r = await exec(config.ffprobe, ['-v', 'error', '-show_entries', 'format=duration:stream=index,codec_type,codec_name,height', '-of', 'json', file], { timeoutMs: 120_000 });
  if (r.code !== 0) return null;
  try {
    const j = JSON.parse(r.stdout.toString()) as { format?: { duration?: string }; streams?: { index: number; codec_type?: string; codec_name?: string; height?: number }[] };
    const streams = j.streams ?? [];
    const v = streams.find((s) => s.codec_type === 'video');
    const d = Number(j.format?.duration);
    return {
      duration: Number.isFinite(d) && d > 0 ? d : null,
      height: v?.height ?? null,
      videoCodec: v?.codec_name ?? null,
      audioStreams: streams.filter((s) => s.codec_type === 'audio').length,
      subtitles: streams.filter((s) => s.codec_type === 'subtitle' && TS_SUBTITLE_CODECS.has(s.codec_name ?? '')).map((s) => s.index),
    };
  } catch {
    return null;
  }
}

export type CompressSpawner = (cmd: string, args: string[]) => ChildProcess;
const defaultSpawner: CompressSpawner = (cmd, args) => spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });

export interface CompressDeps {
  spawn: CompressSpawner;
  probe: (file: string) => Promise<MediaInfo | null>;
}
const defaultDeps: CompressDeps = { spawn: defaultSpawner, probe: probeMedia };
let deps: CompressDeps = defaultDeps;
/** Bare for tester: falsk ffmpeg/ffprobe (null = de ekte). */
export function setCompressDeps(d: Partial<CompressDeps> | null) {
  deps = d ? { ...deps, ...d } : defaultDeps;
}

export interface CompressJob {
  file: string;
  bytesPerHour: number;
  attempts: EncoderAttempt[];
  /** Varigheten opptaket skulle ha (vinduet med buffer) – brukes når ffprobe ikke gir en troverdig varighet */
  windowSec: number;
  vaapiDevice?: string;
  threads?: number;
  onProgress?: (fraction: number) => void;
  /** Settes for å stoppe komprimeringen (originalen beholdes) */
  signal?: AbortSignal;
}

export type CompressResult =
  | { ok: true; size: number; originalSize: number; encoder: string; codec: 'hevc' | 'h264'; hw: HwKind | null; height: number | null; hwFailed: string | null }
  | { ok: false; skipped: boolean; cancelled: boolean; error: string; hwFailed: string | null };

/** Den midlertidige filen ved siden av opptaket (skjult, så Jellyfin ikke ser den). */
export const tempPathFor = (file: string) => path.join(path.dirname(file), `.${path.basename(file)}.komprimerer`);

const lastLines = (s: string, n = 2) => s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(-n).join(' ');

/**
 * Komprimerer én fil: prøver koderne i rekkefølge (maskinvare → programvare), skriver til en midlertidig fil, sjekker
 * den med ffprobe (varighet ≈ originalen) og bytter ut originalen først når alt er i orden. Feiler den, ligger
 * originalen urørt.
 */
export async function compressFile(job: CompressJob): Promise<CompressResult> {
  const tmp = tempPathFor(job.file);
  const originalSize = fs.statSync(job.file).size;
  const info = await deps.probe(job.file).catch(() => null);
  // Varigheten: ffprobe, men bare når den stemmer med vinduet (skjøtte deler kan gi rare tidsstempler)
  const probed = info?.duration ?? null;
  const duration = probed && (!job.windowSec || (probed > job.windowSec * 0.3 && probed < job.windowSec * 1.5)) ? probed : job.windowSec || probed || 0;
  let hwFailed: string | null = null;
  let lastError = 'ukjent feil';
  for (const attempt of job.attempts) {
    if (job.signal?.aborted) break;
    const plan = compressPlan({ bytesPerHour: job.bytesPerHour, durationSec: duration, height: info?.height ?? null, codec: attempt.codec, audioStreams: info?.audioStreams ?? 1 });
    const args = compressArgs({ input: job.file, output: tmp, plan, attempt, vaapiDevice: job.vaapiDevice, subtitles: info?.subtitles ?? [], threads: job.threads });
    const r = await runFfmpeg(args, duration, job.onProgress, job.signal);
    if (job.signal?.aborted) {
      fs.rmSync(tmp, { force: true });
      return { ok: false, skipped: false, cancelled: true, error: 'Komprimeringen ble stoppet', hwFailed };
    }
    if (r.code !== 0) {
      fs.rmSync(tmp, { force: true });
      lastError = `ffmpeg (${attempt.encoder}) feilet: ${lastLines(r.stderr) || `kode ${r.code}`}`;
      if (attempt.hw) hwFailed = lastError;
      continue;
    }
    // Er filen hel? ffprobe: et videospor og varighet ≈ originalen (det ffmpeg selv kom til, og ffprobe på originalen)
    const out = await deps.probe(tmp).catch(() => null);
    const tol = (d: number) => Math.max(10, d * 0.02);
    const want = r.outTime ?? duration;
    if (!out?.duration || !out.height || (want && Math.abs(out.duration - want) > tol(want)) || (probed && duration === probed && Math.abs(out.duration - probed) > tol(probed))) {
      fs.rmSync(tmp, { force: true });
      lastError = `Den komprimerte filen er ikke gyldig (varighet ${out?.duration ? Math.round(out.duration) : '?'} s, ventet ${Math.round(want || probed || 0)} s)`;
      if (attempt.hw) {
        hwFailed = lastError;
        continue;
      }
      break;
    }
    const size = fs.statSync(tmp).size;
    if (size >= originalSize) {
      fs.rmSync(tmp, { force: true });
      return { ok: false, skipped: true, cancelled: false, error: 'Opptaket er allerede så lite – originalen er beholdt', hwFailed };
    }
    // Opptaket kan være slettet mens det ble komprimert
    if (!fs.existsSync(job.file)) {
      fs.rmSync(tmp, { force: true });
      return { ok: false, skipped: false, cancelled: true, error: 'Opptaket er slettet', hwFailed };
    }
    fs.renameSync(tmp, job.file);
    return { ok: true, size, originalSize, encoder: attempt.encoder, codec: attempt.codec, hw: attempt.hw, height: out.height ?? plan.outHeight, hwFailed };
  }
  fs.rmSync(tmp, { force: true });
  return { ok: false, skipped: false, cancelled: !!job.signal?.aborted, error: job.signal?.aborted ? 'Komprimeringen ble stoppet' : lastError, hwFailed };
}

function runFfmpeg(args: string[], duration: number, onProgress?: (f: number) => void, signal?: AbortSignal): Promise<{ code: number | null; stderr: string; outTime: number | null }> {
  return new Promise((resolve) => {
    let child: ChildProcess;
    try {
      child = deps.spawn(config.ffmpeg, args);
    } catch (e: any) {
      resolve({ code: -1, stderr: String(e?.message ?? e), outTime: null });
      return;
    }
    // Lav prioritet: opptak og avspilling går foran
    try {
      if (child.pid) os.setPriority(child.pid, 19);
    } catch {
      /* ikke lov – går med vanlig prioritet */
    }
    let stderr = '';
    let buf = '';
    let outTime: number | null = null;
    child.stdout?.on('data', (d: Buffer) => {
      const lines = (buf + d.toString()).split('\n');
      buf = lines.pop() ?? '';
      const t = parseProgress(lines.join('\n'));
      if (t != null) {
        outTime = t;
        if (duration > 0) onProgress?.(Math.min(0.99, t / duration));
      }
    });
    child.stderr?.on('data', (d: Buffer) => {
      stderr = (stderr + d.toString()).slice(-4000);
    });
    const abort = () => child.kill('SIGKILL');
    signal?.addEventListener('abort', abort, { once: true });
    child.on('error', (e) => {
      stderr += `\n${e.message}`;
    });
    child.on('close', (code) => {
      signal?.removeEventListener('abort', abort);
      const t = parseProgress(buf);
      if (t != null) outTime = t;
      resolve({ code, stderr, outTime });
    });
  });
}
