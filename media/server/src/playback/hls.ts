import {closeDistributed} from '../services/distributed.js';
import { SEGMENT_LENGTH, type SegmentPlan } from './keyframes.js';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { config, paths } from '../config.js';
import { newId, sleep } from '../util/misc.js';
import { audioEncoderArgs, videoEncoderArgs, markGpuToneMapFailed, type EncodePlan, type ToneMapPath } from './profiles.js';
import { transcodeFfmpeg } from '../admin/capabilities.js';
import type { VideoInfo } from '../library/probe.js';
import { getSettings } from '../settings.js';
import { recordAlert } from '../admin/alerts.js';

/** ffmpeg logs of HLS sessions (Avspilling › Historikk «FFmpeg-logg»). */
export const FFMPEG_LOG_DIR = path.join(config.dataDir, 'logs', 'ffmpeg');
fs.mkdirSync(FFMPEG_LOG_DIR, { recursive: true });
const SESSION_DIR = /^[0-9a-f]{32}$/;
/** Current transcoder temp dir (Avspilling › Innstillinger), falling back to the data dir. */
export const transcodeDir = () => getSettings().transcodeTempDir || paths.transcode;

export { SEGMENT_LENGTH };

export interface HlsSession {
  id: string;
  userId: string;
  itemId: string;
  sourceId: string;
  sourcePath: string;
  duration: number;
  segments?: SegmentPlan;
  // Når indeksen mangler, publiserer FFmpeg bare ferdige segmenter.
  eventStarts?: number[];
  plan: EncodePlan;
  video: VideoInfo | null;
  audioCodec: string | null; // codec of the selected source audio track
  dir: string;
  proc: ChildProcess | null;
  procStartSegment: number;
  lastRequested: number;
  lastAccess: number;
  paused: boolean;
  createdAt: number;
  deviceName: string;
  position: number;
  logPath: string | null;
  throttledMs: number;
  pausedAt: number;
  /** Delete after this long without requests (default 30 min). Cast queue items get hours – the TV fetches them later. */
  idleTtlMs?: number;
}

const sessions = new Map<string, HlsSession>();

export function getSession(id: string) {
  const s = sessions.get(id);
  if (s) s.lastAccess = Date.now();
  return s;
}

export function listSessions() {
  return [...sessions.values()];
}

/** Transcodes that are running (or were active the last minute) – for «Maks samtidige transkodinger». */
export function activeTranscodes() {
  const t = Date.now();
  return [...sessions.values()].filter((s) => s.plan.method === 'transcode' && t - s.lastAccess < 60_000).length;
}

export function createSession(opts: Omit<HlsSession, 'id' | 'dir' | 'proc' | 'procStartSegment' | 'lastRequested' | 'lastAccess' | 'paused' | 'createdAt' | 'position' | 'logPath' | 'throttledMs' | 'pausedAt'>): HlsSession {
  const id = newId();
  const dir = path.join(transcodeDir(), id);
  fs.mkdirSync(dir, { recursive: true });
  const s: HlsSession = {
    ...opts,
    id,
    dir,
    eventStarts: opts.plan.videoCopy && !opts.segments ? [0] : undefined,
    proc: null,
    procStartSegment: -1,
    lastRequested: 0,
    lastAccess: Date.now(),
    paused: false,
    createdAt: Date.now(),
    position: 0,
    logPath: path.join(FFMPEG_LOG_DIR, `${id}.log`),
    throttledMs: 0,
    pausedAt: 0,
  };
  sessions.set(id, s);
  return s;
}

export function segmentCount(s: HlsSession) {
  if (s.eventStarts) return s.eventStarts.length - 1;
  return s.segments?.starts.length ?? Math.max(1, Math.ceil(s.duration / SEGMENT_LENGTH));
}

export function segmentStart(s: HlsSession, n: number) {
  if (s.eventStarts) return s.eventStarts[n] ?? s.eventStarts.at(-1)!;
  if (n === segmentCount(s)) return s.duration;
  return s.segments?.starts[n] ?? n * SEGMENT_LENGTH;
}

function segmentDuration(s: HlsSession, n: number) {
  return segmentStart(s, n + 1) - segmentStart(s, n);
}

function codecsString(s: HlsSession) {
  const v = s.plan.videoCopy ? s.video : null;
  let vc = 'avc1.640029';
  if (v?.codec === 'hevc') vc = v.bitDepth > 8 ? 'hvc1.2.4.L150.B0' : 'hvc1.1.6.L150.90';
  else if (v?.codec === 'av1') vc = 'av01.0.08M.08';
  else if (v?.codec === 'h264') vc = 'avc1.640029';
  const ac = !s.plan.audioCopy ? 'mp4a.40.2' : ({ aac: 'mp4a.40.2', ac3: 'ac-3', eac3: 'ec-3', mp3: 'mp4a.40.34' } as Record<string, string>)[s.audioCodec ?? 'aac'] ?? 'mp4a.40.2';
  return `${vc},${ac}`;
}

export function masterPlaylist(s: HlsSession) {
  const kbps = s.plan.videoBitrate ?? Math.max(2000, Math.round((s.video?.bitrate ?? 8_000_000) / 1000));
  const bandwidth = (kbps + s.plan.audioBitrate) * 1000;
  const h = s.plan.targetHeight ?? s.video?.height ?? 720;
  const w = s.video ? Math.round((s.video.width / Math.max(1, s.video.height)) * h / 2) * 2 : Math.round((h * 16) / 9);
  return [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    `#EXT-X-STREAM-INF:BANDWIDTH=${bandwidth},AVERAGE-BANDWIDTH=${Math.round(bandwidth * 0.8)},RESOLUTION=${w}x${h},CODECS="${codecsString(s)}"`,
    'index.m3u8',
    '',
  ].join('\n');
}

export function mediaPlaylist(s: HlsSession) {
  const n = segmentCount(s);
  const ext = s.plan.segmentType === 'fmp4' ? 'm4s' : 'ts';
  let target = 1;
  for (let i = 0; i < n; i++) target = Math.max(target, Math.ceil(segmentDuration(s, i)));
  const lines = ['#EXTM3U', '#EXT-X-VERSION:7', `#EXT-X-TARGETDURATION:${target}`, '#EXT-X-MEDIA-SEQUENCE:0', '#EXT-X-PLAYLIST-TYPE:VOD', '#EXT-X-INDEPENDENT-SEGMENTS'];
  if (s.plan.segmentType === 'fmp4') lines.push('#EXT-X-MAP:URI="init.mp4"');
  for (let i = 0; i < n; i++) {
    const d = segmentDuration(s, i);
    lines.push(`#EXTINF:${Math.max(0.000001, d).toFixed(6)},`, `seg-${i}.${ext}`);
  }
  lines.push('#EXT-X-ENDLIST', '');
  return lines.join('\n');
}

// En langsom disk eller en fil uten lesbar indeks skal aldri gi en oppdiktet VOD-liste.
// FFmpeg bytter listen atomisk. Spilleren kan spole i den delen som er ferdig.
export async function sessionPlaylist(s: HlsSession): Promise<string | null> {
  if (!s.eventStarts) return mediaPlaylist(s);
  const file = path.join(s.dir, 'ffmpeg.m3u8');
  if (!s.proc && !fs.existsSync(file)) startProc(s, 0);
  const deadline = Date.now() + 30_000;
  do {
    if (fs.existsSync(file)) {
      const list = await fs.promises.readFile(file, 'utf8');
      const starts = [0];
      for (const match of list.matchAll(/^#EXTINF:([\d.]+)/gm)) starts.push(starts.at(-1)! + Number(match[1]));
      if (starts.length > 1) {
        s.eventStarts = starts;
        throttle(s);
        if (s.proc?.exitCode && !list.includes('#EXT-X-ENDLIST')) return null;
        // En voksende fil er fortsatt en film. Start ved begynnelsen, ikke i siste segment.
        return list.replace('#EXT-X-PLAYLIST-TYPE:EVENT', '#EXT-X-PLAYLIST-TYPE:EVENT\n#EXT-X-START:TIME-OFFSET=0');
      }
    }
    if (!s.proc || s.proc.exitCode !== null) return null;
    await sleep(100);
  } while (Date.now() < deadline);
  return null;
}

function buildArgs(s: HlsSession, startSegment: number): { args: string[]; toneMap: ToneMapPath } {
  const start = segmentStart(s, startSegment);
  const p = s.plan;
  const args: string[] = ['-hide_banner', '-v', 'error', '-nostdin', '-y'];
  const venc = p.videoCopy ? null : videoEncoderArgs(p, { forceKeyframesAt: start, segmentLength: SEGMENT_LENGTH });
  if (venc) args.push(...venc.pre);
  if (start > 0) args.push('-ss', start.toFixed(6));
  args.push('-i', s.sourcePath);
  args.push('-map_metadata', '-1', '-map_chapters', '-1', '-sn', '-dn');
  if (p.videoCopy) {
    args.push('-map', '0:V:0', '-c:v', 'copy');
    if (s.video?.codec === 'hevc') args.push('-tag:v', 'hvc1');
    if (s.video?.codec === 'h264' && p.segmentType === 'ts') args.push('-bsf:v', 'h264_mp4toannexb');
  } else if (venc) {
    if (p.burnSubStream !== null) {
      const chain = venc.filters.length ? `,${venc.filters.join(',')}` : '';
      args.push('-filter_complex', `[0:V:0][0:${p.burnSubStream}]overlay=eof_action=pass${chain}[v]`, '-map', '[v]');
    } else {
      args.push('-map', '0:V:0');
      if (venc.filters.length) args.push('-vf', venc.filters.join(','));
    }
    args.push(...venc.enc);
  }
  args.push('-map', `0:a:${p.audioIndex}?`, ...audioEncoderArgs(p));
  const ext = p.segmentType === 'fmp4' ? 'm4s' : 'ts';
  args.push(
    '-copyts', '-avoid_negative_ts', 'disabled', '-start_at_zero',
    '-max_muxing_queue_size', '2048',
    '-f', 'hls',
    '-hls_time', String(s.segments?.hlsTime ?? SEGMENT_LENGTH),
    '-hls_list_size', '0',
    '-hls_playlist_type', s.eventStarts ? 'event' : 'vod',
    '-hls_flags', 'temp_file+independent_segments',
    '-start_number', String(startSegment),
    '-hls_segment_type', p.segmentType === 'fmp4' ? 'fmp4' : 'mpegts',
    '-hls_segment_filename', path.join(s.dir, `seg-%d.${ext}`),
  );
  if (p.segmentType === 'fmp4') args.push('-hls_fmp4_init_filename', 'init.mp4');
  args.push(path.join(s.dir, 'ffmpeg.m3u8'));
  return { args, toneMap: venc?.toneMap ?? null };
}

function stopProc(s: HlsSession) {
  if (s.proc && s.proc.exitCode === null) {
    if (s.paused) s.proc.kill('SIGCONT');
    s.proc.kill('SIGKILL');
  }
  s.proc = null;
  setPaused(s, false);
}

function setPaused(s: HlsSession, paused: boolean) {
  if (paused === s.paused) return;
  if (paused) s.pausedAt = Date.now();
  else if (s.pausedAt) s.throttledMs += Date.now() - s.pausedAt;
  s.paused = paused;
}

function appendLog(s: HlsSession, text: string) {
  if (!s.logPath) return;
  try {
    fs.appendFileSync(s.logPath, text);
  } catch {
    /* log dir not writable */
  }
}

function startProc(s: HlsSession, startSegment: number) {
  stopProc(s);
  const { args, toneMap } = buildArgs(s, startSegment);
  const bin = transcodeFfmpeg();
  appendLog(s, `\n# ${new Date().toISOString()} start segment ${startSegment}\n$ ${bin} ${args.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}\n`);
  const proc = spawn(bin, args, { stdio: ['ignore', 'ignore', 'pipe'] });
  // Tonemapping på grafikkortet feilet (driver, OpenCL eller kodek grafikkortet ikke dekoder): bytt til prosessoren.
  // Merkes på «exit» så omstarten i ensureSegment allerede bruker prosessoren.
  if (toneMap === 'gpu') {
    proc.on('exit', (code, signal) => {
      if (code && signal !== 'SIGKILL') {
        markGpuToneMapFailed();
        recordAlert('warning', 'ffmpeg', 'HDR-tonemapping på grafikkortet feilet. Bruker prosessoren til serveren starter på nytt.', { sessionId: s.id, itemId: s.itemId });
      }
    });
  }
  let err = '';
  proc.stderr!.on('data', (d) => {
    if (err.length < 8000) err += d.toString();
    appendLog(s, d.toString());
  });
  proc.on('error', (e) => recordAlert('error', 'ffmpeg', `ffmpeg kunne ikke starte: ${e.message}`));
  proc.on('close', (code, signal) => {
    appendLog(s, `# avsluttet: ${signal ?? code}\n`);
    if (code && code !== 0 && signal !== 'SIGKILL') {
      console.warn(`[hls ${s.id}] ffmpeg avsluttet med ${code}: ${err.slice(0, 600)}`);
      recordAlert('error', 'ffmpeg', `Transkoding feilet (kode ${code}): ${err.trim().split('\n').pop()?.slice(0, 200) ?? ''}`, { sessionId: s.id, itemId: s.itemId });
    }
  });
  s.proc = proc;
  s.procStartSegment = startSegment;
}

const segPath = (s: HlsSession, n: number) => path.join(s.dir, `seg-${n}.${s.plan.segmentType === 'fmp4' ? 'm4s' : 'ts'}`);

function highestReady(s: HlsSession, from: number): number {
  let n = from;
  while (fs.existsSync(segPath(s, n))) n++;
  return n - 1;
}

/** Waits until a segment is ready, (re)starting the encoder at that segment if needed. */
export async function ensureSegment(s: HlsSession, n: number, timeoutMs = 45_000): Promise<string | null> {
  if (n < 0 || n >= segmentCount(s)) return null;
  s.lastRequested = n;
  s.lastAccess = Date.now();
  const file = segPath(s, n);
  if (fs.existsSync(file)) {
    throttle(s);
    return file;
  }
  if (s.eventStarts) return null; // Bare ferdige filer er med i listen.
  const running = s.proc && s.proc.exitCode === null;
  const produced = running ? highestReady(s, Math.max(s.procStartSegment, 0)) : -1;
  // Restart if the encoder is not running, or the requested segment is behind it, or far ahead of it.
  if (!running || n < s.procStartSegment || n > Math.max(produced, s.procStartSegment) + 4) {
    startProc(s, n);
  } else if (s.paused) {
    s.proc!.kill('SIGCONT');
    setPaused(s, false);
  }
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return file;
    if (n === segmentCount(s) - 1 && s.proc && s.proc.exitCode !== null) {
      // encoder finished – the last segment may be slightly shorter / named differently
      return fs.existsSync(file) ? file : null;
    }
    if (!s.proc || (s.proc.exitCode !== null && !fs.existsSync(file))) {
      // crashed; one restart attempt
      await sleep(200);
      if (fs.existsSync(file)) return file;
      if (!s.proc || s.proc.exitCode !== null) startProc(s, n);
    }
    await sleep(100);
  }
  return fs.existsSync(file) ? file : null;
}

export async function ensureInit(s: HlsSession): Promise<string | null> {
  const file = path.join(s.dir, 'init.mp4');
  if (fs.existsSync(file)) return file;
  if (!s.proc || s.proc.exitCode !== null) startProc(s, s.eventStarts ? 0 : s.lastRequested || 0);
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (fs.existsSync(file)) return file;
    await sleep(100);
  }
  return null;
}

/**
 * Throttling (Avspilling › Innstillinger «Strupebuffer»): pause the encoder with SIGSTOP when it is more than
 * `throttleBufferSec` ahead of the client's last requested segment, resume (SIGCONT) when the client is within half of
 * that again or requests a segment that isn't ready (ensureSegment). Seeking restarts the encoder as before.
 */
export function throttleDecision(aheadSeconds: number, paused: boolean, bufferSec: number): 'pause' | 'resume' | 'keep' {
  if (bufferSec <= 0) return paused ? 'resume' : 'keep';
  if (!paused && aheadSeconds > bufferSec) return 'pause';
  if (paused && aheadSeconds < bufferSec / 2) return 'resume';
  return 'keep';
}

export function throttle(s: HlsSession) {
  if (!s.proc || s.proc.exitCode !== null) return;
  // Behold posisjonen i en voksende liste ved lang pause uten å fylle disken.
  if (s.eventStarts && Date.now() - s.lastAccess > 60_000) {
    if (!s.paused) {
      s.proc.kill('SIGSTOP');
      setPaused(s, true);
    }
    return;
  }
  const produced = s.eventStarts ? segmentCount(s) - 1 : highestReady(s, Math.max(s.lastRequested, s.procStartSegment));
  const ahead = segmentStart(s, produced + 1) - segmentStart(s, s.lastRequested + 1);
  const d = throttleDecision(ahead, s.paused, getSettings().throttleBufferSec ?? 60);
  if (d === 'pause') {
    s.proc.kill('SIGSTOP');
    setPaused(s, true);
  } else if (d === 'resume') {
    s.proc.kill('SIGCONT');
    setPaused(s, false);
  }
}

export function destroySession(id: string) {
  closeDistributed(id);
  const s = sessions.get(id);
  if (!s) return;
  stopProc(s);
  sessions.delete(id);
  fs.rm(s.dir, { recursive: true, force: true }, () => {});
}

/** Remove session dirs (32 hex chars) that don't belong to a live session – never anything else in the temp dir. */
export function pruneTranscodeDirs(): number {
  let n = 0;
  for (const root of new Set([transcodeDir(), paths.transcode])) {
    let entries: string[] = [];
    try {
      entries = fs.readdirSync(root);
    } catch {
      continue;
    }
    for (const d of entries) {
      if (!SESSION_DIR.test(d) || sessions.has(d)) continue;
      fs.rmSync(path.join(root, d), { recursive: true, force: true });
      n++;
    }
  }
  return n;
}

/** Reap idle sessions: stop encoders after 60 s without requests, delete after 30 min. Throttle check every 2 s. */
export function startReaper() {
  // Clean stale transcode dirs from previous runs
  pruneTranscodeDirs();
  let tick = 0;
  setInterval(() => {
    const t = Date.now();
    tick++;
    for (const s of sessions.values()) {
      throttle(s);
      if (tick % 5) continue;
      if (s.proc && !s.eventStarts && t - s.lastAccess > 60_000) stopProc(s);
      if (t - s.lastAccess > (s.idleTtlMs ?? 30 * 60_000)) destroySession(s.id);
    }
  }, 2_000).unref();
}
