/** What the local ffmpeg can do (filters / encoders / hwaccels) – read once at start, used to disable options that can't work. */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

interface Caps {
  ready: boolean;
  version: string | null;
  filters: Set<string>;
  encoders: Set<string>;
  hwaccels: Set<string>;
}

const caps: Caps = { ready: false, version: null, filters: new Set(), encoders: new Set(), hwaccels: new Set() };

function out(args: string[], bin: string = config.ffmpeg): Promise<string> {
  return new Promise((resolve) => {
    try {
      const p = spawn(bin, ['-hide_banner', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
      let s = '';
      p.stdout.on('data', (d) => (s += d));
      p.stderr.on('data', (d) => (s += d));
      p.on('error', () => resolve(''));
      p.on('close', () => resolve(s));
      setTimeout(() => p.kill('SIGKILL'), 10_000).unref();
    } catch {
      resolve('');
    }
  });
}

function parseFilters(text: string, into: Set<string>) {
  for (const l of text.split('\n')) {
    const m = l.match(/^\s*[.TSC]{3}\s+(\S+)/);
    if (m) into.add(m[1]!);
  }
}

/**
 * Egen ffmpeg for omkoding (SKJOLD_TRANSCODE_FFMPEG, i Docker-imaget Silo FFmpeg). Brukes bare når den finnes og svarer
 * på `-version`; ellers omkoder Skjold med den vanlige ffmpeg-en som før.
 */
const transcode = { ready: false, ok: false, version: null as string | null, filters: new Set<string>() };

let started: Promise<void> | null = null;
export function detectCapabilities(): Promise<void> {
  if (started) return started;
  started = (async () => {
    const [filters, encoders, hw, ver] = await Promise.all([out(['-filters']), out(['-encoders']), out(['-hwaccels']), out(['-version'])]);
    parseFilters(filters, caps.filters);
    for (const l of encoders.split('\n')) {
      const m = l.match(/^\s*V[.FSXBD]{5}\s+(\S+)/);
      if (m) caps.encoders.add(m[1]!);
    }
    for (const l of hw.split('\n').slice(1)) if (/^\w+$/.test(l.trim())) caps.hwaccels.add(l.trim());
    caps.version = ver.match(/ffmpeg version (\S+)/)?.[1] ?? null;
    caps.ready = true;
    const bin = config.transcodeFfmpeg;
    if (bin && bin !== config.ffmpeg && (!path.isAbsolute(bin) || fs.existsSync(bin))) {
      const [tf, tv] = await Promise.all([out(['-filters'], bin), out(['-version'], bin)]);
      transcode.version = tv.match(/ffmpeg version (\S+)/)?.[1] ?? null;
      transcode.ok = transcode.version !== null;
      if (transcode.ok) parseFilters(tf, transcode.filters);
    }
    transcode.ready = true;
  })();
  return started;
}

export const hasFilter = (name: string) => caps.filters.has(name);

/** ffmpeg-en Skjold omkoder med: Silo FFmpeg når den virker, ellers den vanlige. */
export const transcodeFfmpeg = (): string => (transcode.ok && config.transcodeFfmpeg ? config.transcodeFfmpeg : config.ffmpeg);
/** Filteret finnes i ffmpeg-en Skjold omkoder med. */
export const hasTranscodeFilter = (name: string) => (transcode.ok ? transcode.filters.has(name) : caps.filters.has(name));
/** Bare for tester: later som omkodings-ffmpeg-en har disse filtrene (null = ingen egen omkodings-ffmpeg). */
export function setTranscodeFiltersForTest(filters: string[] | null) {
  transcode.ok = filters !== null;
  transcode.filters = new Set(filters ?? []);
  transcode.version = filters ? 'test' : null;
}
/** Koderne ffmpeg har (null når de ikke er lest ennå) */
export const encoderSet = (): Set<string> | null => (caps.ready && caps.encoders.size ? caps.encoders : null);

export function capabilities() {
  const dri = (() => {
    try {
      return fs.readdirSync('/dev/dri').filter((d) => d.startsWith('render')).map((d) => `/dev/dri/${d}`);
    } catch {
      return [] as string[];
    }
  })();
  return {
    ready: caps.ready,
    ffmpegVersion: caps.version,
    toneMap: {
      zscale: caps.filters.has('zscale') && caps.filters.has('tonemap'),
      bt2390: caps.filters.has('tonemapx') || hasTranscodeFilter('silo_tonemap'),
      // Silo FFmpeg: tonemapping og skalering i ett steg på grafikkortet (CUDA, OpenCL) eller prosessoren
      gpu: hasTranscodeFilter('silo_tonemap_cuda') || hasTranscodeFilter('silo_tonemap_opencl'),
      cuda: hasTranscodeFilter('silo_tonemap_cuda'),
      opencl: hasTranscodeFilter('silo_tonemap_opencl'),
      cpu: hasTranscodeFilter('silo_tonemap'),
    },
    transcodeFfmpeg: transcode.ok ? { path: config.transcodeFfmpeg, version: transcode.version, silo: transcode.filters.has('silo_tonemap') } : null,
    encoders: {
      vaapi: caps.encoders.has('h264_vaapi'),
      qsv: caps.encoders.has('h264_qsv'),
      nvenc: caps.encoders.has('h264_nvenc'),
      videotoolbox: caps.encoders.has('h264_videotoolbox'),
      libx264: caps.encoders.has('libx264'),
    },
    hwaccels: [...caps.hwaccels],
    renderDevices: dri,
  };
}
