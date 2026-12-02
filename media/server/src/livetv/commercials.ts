/**
 * Reklamehopp i opptakene (docs/DIREKTE-TV.md § Opptak). Etter et opptak finner serveren reklamepausene:
 *
 *  1. **Comskip** (åpen kildekode, GPL-2.0, github.com/erikkaashoek/Comskip – ligger i Docker-bildet) med
 *     `comskip.ini` for norsk/europeisk TV (`server/comskip.ini`). Resultatet leses fra `.edl` (sekunder) eller `.txt`
 *     (bilderuter med bildefrekvensen i første linje).
 *  2. **Reserve uten comskip:** ffmpeg `blackdetect` + `silencedetect`. Der et svart bilde og stillhet faller sammen, er
 *     det et skifte. Mange skifter tett etter hverandre (reklameinnslag er 5–90 s) blir en reklamepause.
 *
 * Pausene lagres som segmenter av typen «commercial» i Skjolds segmentsystem (samme sted som intro og rulletekst), så
 * spillerne viser «Hopp over reklame» og tidslinjen viser dem i egen farge. Brukeren kan rette dem i segmentredigereren.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { run as exec } from '../library/probe.js';

export interface Break {
  start: number;
  end: number;
}

// ---------------------------------------------------------------- comskip (rene lesere – testet)

/** Ren: Comskips EDL («start slutt type», sekunder). Type 0 (klipp) og 3 (reklame) er reklame; 1 (demp) og 2 (scene) ikke. */
export function parseEdl(text: string): Break[] {
  const out: Break[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([\d.]+)\s+([\d.]+)(?:\s+(\d+))?/.exec(line);
    if (!m) continue;
    const start = Number(m[1]);
    const end = Number(m[2]);
    const type = m[3] == null ? 0 : Number(m[3]);
    if (!(end > start) || (type !== 0 && type !== 3)) continue;
    out.push({ start, end });
  }
  return tidy(out);
}

/**
 * Ren: Comskips .txt: «FILE PROCESSING COMPLETE  53999 FRAMES AT  2500» (bildefrekvens × 100), en strek, så
 * «startbilde<TAB>sluttbilde» per pause. Uten bildefrekvens brukes 25 (europeisk TV).
 */
export function parseComskipTxt(text: string, fallbackFps = 25): Break[] {
  const head = /FRAMES AT\s+(\d+)/i.exec(text);
  const fps = head ? Number(head[1]) / 100 : fallbackFps;
  const out: Break[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
    if (!m) continue;
    const start = Number(m[1]) / fps;
    const end = Number(m[2]) / fps;
    if (end > start) out.push({ start, end });
  }
  return tidy(out);
}

/** Sorterer, slår sammen overlappende/nesten sammenhengende pauser (under 2 s mellom) og dropper korte biter (< 5 s). */
export function tidy(list: Break[], minLen = 5): Break[] {
  const sorted = list.filter((b) => Number.isFinite(b.start) && Number.isFinite(b.end) && b.end > b.start).sort((a, b) => a.start - b.start);
  const out: Break[] = [];
  for (const b of sorted) {
    const last = out[out.length - 1];
    if (last && b.start - last.end < 2) last.end = Math.max(last.end, b.end);
    else out.push({ start: Math.max(0, b.start), end: b.end });
  }
  return out.filter((b) => b.end - b.start >= minLen).map((b) => ({ start: round(b.start), end: round(b.end) }));
}

const round = (n: number) => Math.round(n * 100) / 100;

// ---------------------------------------------------------------- reserve: svart bilde + stillhet (ren – testet)

export interface Span {
  start: number;
  end: number;
}

/** Ren: leser `blackdetect` og `silencedetect` fra ffmpeg-loggen. */
export function parseDetectLog(log: string): { blacks: Span[]; silences: Span[] } {
  const blacks: Span[] = [];
  const silences: Span[] = [];
  for (const m of log.matchAll(/black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)/g)) blacks.push({ start: Number(m[1]), end: Number(m[2]) });
  let open: number | null = null;
  for (const line of log.split(/\r?\n/)) {
    const s = /silence_start:\s*(-?[\d.]+)/.exec(line);
    if (s) open = Math.max(0, Number(s[1]));
    const e = /silence_end:\s*([\d.]+)/.exec(line);
    if (e && open != null) {
      silences.push({ start: open, end: Number(e[1]) });
      open = null;
    }
  }
  return { blacks, silences };
}

export interface FallbackOptions {
  /** Lengste innslag i en pause (s) – lengre mellomrom avslutter pausen */
  maxSpot?: number;
  /** Korteste innslag (s) */
  minSpot?: number;
  /** Korteste og lengste pause (s) */
  minBreak?: number;
  maxBreak?: number;
}

/**
 * Ren: skifter (svart bilde og stillhet samtidig, innen 0,5 s) → reklamepauser. En pause er minst tre skifter der hvert
 * innslag varer 5–90 s, til sammen 30 s–10 min. Programmet før og etter blir ikke merket.
 */
export function fallbackBreaks(blacks: Span[], silences: Span[], duration: number, o: FallbackOptions = {}): Break[] {
  const maxSpot = o.maxSpot ?? 90;
  const minSpot = o.minSpot ?? 5;
  const minBreak = o.minBreak ?? 30;
  const maxBreak = o.maxBreak ?? 600;
  const cuts: number[] = [];
  for (const b of blacks) {
    const hit = silences.some((s) => s.start <= b.end + 0.5 && s.end >= b.start - 0.5);
    if (hit) {
      const t = (b.start + b.end) / 2;
      if (!cuts.length || t - cuts[cuts.length - 1]! > 1) cuts.push(t);
    }
  }
  const out: Break[] = [];
  let i = 0;
  while (i < cuts.length) {
    let j = i;
    while (j + 1 < cuts.length) {
      const gap = cuts[j + 1]! - cuts[j]!;
      if (gap > maxSpot || gap < minSpot) break;
      j++;
    }
    const start = cuts[i]!;
    const end = cuts[j]!;
    if (j - i >= 2 && end - start >= minBreak && end - start <= maxBreak) out.push({ start, end: Math.min(end, duration || end) });
    i = j > i ? j + 1 : i + 1;
  }
  return tidy(out);
}

// ---------------------------------------------------------------- kjøring

/** comskip.ini ved siden av serveren (server/comskip.ini), eller SKJOLD_COMSKIP_INI. */
export function comskipIni(): string {
  if (process.env.SKJOLD_COMSKIP_INI) return process.env.SKJOLD_COMSKIP_INI;
  const here = path.dirname(fileURLToPath(import.meta.url));
  for (const p of [path.join(here, '..', '..', 'comskip.ini'), path.join(here, '..', 'comskip.ini')]) if (fs.existsSync(p)) return p;
  return path.join(here, '..', '..', 'comskip.ini');
}

export const comskipBin = () => process.env.SKJOLD_COMSKIP ?? 'comskip';

let comskipOk: boolean | null = null;
/** Finnes comskip? (sjekkes én gang) */
export async function hasComskip(): Promise<boolean> {
  if (comskipOk != null) return comskipOk;
  try {
    const r = await exec(comskipBin(), ['--help'], { timeoutMs: 10_000 });
    comskipOk = r.code !== null && /comskip/i.test(r.stderr + r.stdout.toString());
  } catch {
    comskipOk = false;
  }
  return comskipOk;
}
export function forgetComskip() {
  comskipOk = null;
}

export interface DetectResult {
  tool: 'comskip' | 'ffmpeg';
  breaks: Break[];
}

/** Comskip på opptaket (EDL/txt i en egen mappe ved siden av), ellers svart bilde + stillhet med ffmpeg. */
export async function detectCommercials(file: string, opts: { duration?: number; useComskip?: boolean } = {}): Promise<DetectResult> {
  if (opts.useComskip !== false && (await hasComskip())) {
    const out = fs.mkdtempSync(path.join(path.dirname(file), '.comskip-'));
    try {
      const r = await exec(comskipBin(), [`--ini=${comskipIni()}`, `--output=${out}`, '--quiet', file], { timeoutMs: 4 * 3600_000 });
      // 0 = fant reklame, 1 = fant ingen; alt annet er en feil
      if (r.code !== 0 && r.code !== 1) throw new Error(`comskip feilet (${r.code}): ${r.stderr.split('\n').filter(Boolean).slice(-2).join(' ')}`);
      const base = path.basename(file).replace(/\.[^.]+$/, '');
      const edl = path.join(out, `${base}.edl`);
      const txt = path.join(out, `${base}.txt`);
      const breaks = fs.existsSync(edl) ? parseEdl(fs.readFileSync(edl, 'utf8')) : fs.existsSync(txt) ? parseComskipTxt(fs.readFileSync(txt, 'utf8')) : [];
      return { tool: 'comskip', breaks };
    } finally {
      fs.rmSync(out, { recursive: true, force: true });
    }
  }
  // ffmpeg skriver mange linjer: bare linjene fra blackdetect/silencedetect tas vare på (ingen grense på lengden)
  const { code, log, tail } = await detectRun(file);
  if (code !== 0) throw new Error(`ffmpeg feilet (${code}): ${tail}`);
  const { blacks, silences } = parseDetectLog(log);
  return { tool: 'ffmpeg', breaks: fallbackBreaks(blacks, silences, opts.duration ?? 0) };
}

function detectRun(file: string): Promise<{ code: number | null; log: string; tail: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(config.ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-vf', 'blackdetect=d=0.1:pix_th=0.10', '-af', 'silencedetect=noise=-50dB:d=0.25', '-f', 'null', '-'], {
      stdio: ['ignore', 'ignore', 'pipe'],
    });
    const keep: string[] = [];
    let rest = '';
    let last = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 4 * 3600_000);
    p.stderr.on('data', (d: Buffer) => {
      const lines = (rest + d.toString()).split(/\r?\n/);
      rest = lines.pop() ?? '';
      for (const l of lines) {
        if (/black_start|silence_(start|end)/.test(l)) keep.push(l);
        else if (l.trim()) last = l.trim();
      }
    });
    p.on('error', reject);
    p.on('close', (code) => {
      clearTimeout(timer);
      if (rest) keep.push(rest);
      resolve({ code, log: keep.join('\n'), tail: last });
    });
  });
}
