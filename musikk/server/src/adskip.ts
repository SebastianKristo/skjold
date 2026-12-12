import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { AdSegment, Db } from './db.js';

/**
 * Hopp over reklame i podkaster: finn lydbiter som går igjen i flere episoder av samme podkast.
 *
 * Reklame som settes inn i episodene (og faste jingler) er som regel nøyaktig samme lyd hver gang. Hver episode
 * får et lydfingeravtrykk (32-bits hash per 46 ms, etter Haitsma & Kalker: fortegnet til energiforskjeller mellom
 * 33 frekvensbånd, 300–2000 Hz). To episoder sammenlignes ved å finne forskyvninger der mange hasher er like, og
 * så sjekke sekund for sekund hvor bitene faktisk stemmer. Biter på 6 s–5 min som finnes i en annen episode,
 * markeres. Programlederlest reklame er forskjellig hver gang og fanges ikke her (marker den selv i appen).
 */

export const SAMPLE_RATE = 5512;
const FRAME = 2048;
const HOP = 256;
/** Rammer per sekund. */
export const FPS = SAMPLE_RATE / HOP;
const BANDS = 33;

// ---------- FFT og hasher ----------
const fftTables = (() => {
  const n = FRAME;
  const rev = new Uint32Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = -Math.sin((2 * Math.PI * i) / n); }
  const win = new Float64Array(n);
  for (let i = 0; i < n; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  // Båndgrenser (logaritmisk 300–2000 Hz) som FFT-indekser.
  const edges: number[] = [];
  for (let b = 0; b <= BANDS; b++) edges.push(Math.round((300 * Math.pow(2000 / 300, b / BANDS) * n) / SAMPLE_RATE));
  return { rev, cos, sin, win, edges };
})();

function fft(re: Float64Array, im: Float64Array) {
  const n = FRAME, { rev, cos, sin } = fftTables;
  for (let i = 0; i < n; i++) {
    const j = rev[i]!;
    if (j > i) { const t = re[i]!; re[i] = re[j]!; re[j] = t; const u = im[i]!; im[i] = im[j]!; im[j] = u; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = n / size;
    for (let start = 0; start < n; start += size) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * step]!, s = sin[k * step]!;
        const a = start + k, b = a + half;
        const tr = re[b]! * c - im[b]! * s, ti = re[b]! * s + im[b]! * c;
        re[b] = re[a]! - tr; im[b] = im[a]! - ti;
        re[a] += tr; im[a] += ti;
      }
    }
  }
}

/** Fingeravtrykk av lyd (mono, SAMPLE_RATE). Gir plass til serveren innimellom, så den svarer mens det regnes. */
export async function fingerprint(pcm: Float32Array): Promise<Uint32Array> {
  const frames = Math.max(0, Math.floor((pcm.length - FRAME) / HOP));
  const out = new Uint32Array(frames);
  const re = new Float64Array(FRAME), im = new Float64Array(FRAME);
  const { win, edges } = fftTables;
  let prev = new Float64Array(BANDS), cur = new Float64Array(BANDS);
  for (let f = 0; f <= frames; f++) {
    const off = f * HOP;
    for (let i = 0; i < FRAME; i++) { re[i] = (pcm[off + i] ?? 0) * win[i]!; im[i] = 0; }
    fft(re, im);
    for (let b = 0; b < BANDS; b++) {
      let e = 0;
      for (let k = edges[b]!; k < edges[b + 1]!; k++) e += re[k]! * re[k]! + im[k]! * im[k]!;
      cur[b] = e;
    }
    if (f > 0) {
      let h = 0;
      for (let b = 0; b < 32; b++) {
        const d = cur[b]! - cur[b + 1]! - (prev[b]! - prev[b + 1]!);
        if (d > 0) h |= 1 << b;
      }
      out[f - 1] = h >>> 0;
    }
    const t = prev; prev = cur; cur = t;
    if (f % 4000 === 3999) await new Promise((r) => setImmediate(r));
  }
  return out;
}

const popcount = (x: number) => {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

export interface Repeat { a: [number, number]; b: [number, number] }

/**
 * Biter som finnes i begge episodene, i sekunder. Kandidater er forskyvninger med mange like hasher; for hver
 * sjekkes bitfeilraten sekund for sekund (Haitsma & Kalker: under ~0,35 = samme lyd).
 */
export function findRepeats(a: Uint32Array, b: Uint32Array, opts: { minSec?: number; maxSec?: number } = {}): Repeat[] {
  const minF = Math.round((opts.minSec ?? 6) * FPS), maxF = Math.round((opts.maxSec ?? 300) * FPS);
  // Indeks over A. Hele hasher er sjelden helt like (et par bits feil er vanlig etter ny koding), så vi slår
  // opp på tre 16-bits utsnitt i stedet: minst ett av dem er ofte likt når lyden er den samme.
  const keys = (h: number) => [(h & 0xffff) * 4, ((h >>> 8) & 0xffff) * 4 + 1, ((h >>> 16) & 0xffff) * 4 + 2];
  const CAP = 40;
  const idx = new Map<number, number[]>();
  for (let i = 0; i < a.length; i++) {
    const h = a[i]!;
    if (h === 0 || h === 0xffffffff) continue;
    for (const k of keys(h)) {
      const l = idx.get(k);
      if (l) { if (l.length <= CAP) l.push(i); } else idx.set(k, [i]);
    }
  }
  const votes = new Map<number, number>();
  for (let j = 0; j < b.length; j++) {
    const h = b[j]!;
    if (h === 0 || h === 0xffffffff) continue;
    for (const k of keys(h)) {
      const l = idx.get(k);
      if (!l || l.length > CAP) continue;
      for (const i of l) { const o = i - j; votes.set(o, (votes.get(o) ?? 0) + 1); }
    }
  }
  // De beste forskyvningene (slå sammen naboer ±2 rammer).
  const cands = [...votes].filter(([, n]) => n >= 25).sort((x, y) => y[1] - x[1]);
  const offsets: number[] = [];
  for (const [o] of cands) {
    if (offsets.some((x) => Math.abs(x - o) <= 2)) continue;
    offsets.push(o);
    if (offsets.length >= 40) break;
  }

  const W = Math.round(FPS); // ett sekund
  const found: Repeat[] = [];
  for (const o of offsets) {
    const j0 = Math.max(0, -o), j1 = Math.min(b.length, a.length - o);
    if (j1 - j0 < minF) continue;
    // Bitfeil per ramme, glattet over ett sekund.
    const err = new Float32Array(j1 - j0);
    for (let j = j0; j < j1; j++) err[j - j0] = popcount((a[j + o]! ^ b[j]!) >>> 0);
    let sum = 0;
    const ok = new Uint8Array(err.length);
    for (let k = 0; k < err.length; k++) {
      sum += err[k]!;
      if (k >= W) sum -= err[k - W]!;
      if (k >= W - 1 && sum / (32 * W) < 0.3) for (let m = k - W + 1; m <= k; m++) ok[m] = 1;
    }
    // Sammenhengende biter (tåler hull på opptil 1,5 s).
    const gap = Math.round(1.5 * FPS);
    let start = -1, last = -1;
    const flush = () => {
      if (start >= 0 && last - start + 1 >= minF && last - start + 1 <= maxF) {
        const bs = (start + j0) / FPS, be = (last + j0 + 1) / FPS;
        found.push({ b: [bs, be], a: [bs + o / FPS, be + o / FPS] });
      }
    };
    for (let k = 0; k < ok.length; k++) {
      if (!ok[k]) continue;
      if (start < 0 || k - last > gap) { flush(); start = k; }
      last = k;
    }
    flush();
  }
  return found;
}

/** Slå sammen overlappende eller nesten sammenhengende biter. */
export function mergeIntervals(list: [number, number][], gapSec = 2): [number, number][] {
  const s = [...list].sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of s) {
    const l = out[out.length - 1];
    if (l && a <= l[1] + gapSec) l[1] = Math.max(l[1], b);
    else out.push([a, b]);
  }
  return out;
}

export function classify(startSec: number, endSec: number, durationSec?: number): AdSegment['kind'] {
  if (startSec < 15) return 'intro';
  if (durationSec && endSec > durationSec - 30) return 'outro';
  return 'reklame';
}

// ---------- dekoding ----------
/** Hent og dekod lyd med ffmpeg (mono, SAMPLE_RATE, maks 3 timer). */
export function decode(url: string, ffmpeg = process.env.KLANG_FFMPEG || 'ffmpeg'): Promise<Float32Array> {
  return new Promise((resolve, reject) => {
    const web = /^https?:/i.test(url) ? ['-user_agent', 'Skjold Musikk/1.0 (podcast)', '-reconnect', '1', '-reconnect_streamed', '1'] : [];
    const p = spawn(ffmpeg, ['-nostdin', '-loglevel', 'error', ...web, '-i', url, '-t', '10800', '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-f', 'f32le', '-'], { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    const timer = setTimeout(() => p.kill('SIGKILL'), 15 * 60_000);
    p.stdout.on('data', (c: Buffer) => chunks.push(c));
    p.stderr.on('data', (c: Buffer) => { err = (err + c.toString()).slice(-500); });
    p.on('error', (e) => { clearTimeout(timer); reject(e); });
    p.on('close', (code) => {
      clearTimeout(timer);
      const buf = Buffer.concat(chunks);
      chunks.length = 0;
      if (code !== 0 && buf.length < SAMPLE_RATE * 4 * 10) return reject(new Error(`ffmpeg: ${err.trim() || `avsluttet med ${code}`}`));
      const n = Math.floor(buf.length / 4);
      // Store buffere ligger fra starten av sitt eget minne; ellers kopieres de (sjelden).
      resolve(buf.byteOffset % 4 === 0 ? new Float32Array(buf.buffer, buf.byteOffset, n) : new Float32Array(new Uint8Array(buf.subarray(0, n * 4)).buffer));
    });
  });
}

/** Største lydfil reklamesøket laster ned (3 timer i høy kvalitet er godt under). */
export const MAKS_LYD_BYTES = 600 * 1024 * 1024;

/**
 * Last ned lyden med en trygg fetch (nettvern.ts) til en midlertidig fil, og dekod fila. Da slår ffmpeg aldri opp
 * navn eller følger omdirigeringer selv: adressen er sjekket ved tilkoblingen, også etter hver omdirigering.
 */
export async function decodeViaFil(url: string, hent: typeof fetch, o: { maksBytes?: number; ffmpeg?: string } = {}): Promise<Float32Array> {
  const maks = o.maksBytes ?? MAKS_LYD_BYTES;
  const dir = mkdtempSync(join(tmpdir(), 'skjold-reklame-'));
  try {
    const fil = join(dir, 'lyd');
    const res = await hent(url, { headers: { 'User-Agent': 'Skjold Musikk/1.0 (podcast)' }, signal: AbortSignal.timeout(15 * 60_000) });
    if (!res.ok || !res.body) throw new Error(`Utgiveren svarte ${res.status}`);
    let n = 0;
    const grense = new Transform({
      transform(c: Buffer, _enc, cb) {
        n += c.length;
        cb(n > maks ? new Error('Lydfilen er for stor') : null, c);
      },
    });
    await pipeline(Readable.fromWeb(res.body as import('node:stream/web').ReadableStream), grense, createWriteStream(fil));
    return await decode(fil, o.ffmpeg);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// ---------- jobbkø ----------
export interface FeedEpisode { guid: string; audioUrl: string; publishedAt?: string; durationSec?: number }
export interface AdFinderDeps {
  /** Episodene i en podkast (nyeste først er fint, sorteres uansett). */
  episodes: (feedUrl: string) => Promise<FeedEpisode[]>;
  /** Gjør appens lydadresse (f.eks. /api/podme/stream/123) om til en adresse ffmpeg kan hente. */
  resolveAudio: (audioUrl: string) => Promise<string>;
  decode?: (url: string) => Promise<Float32Array>;
  log?: (msg: string) => void;
}

export type AdStatus = 'ferdig' | 'analyserer' | 'i kø' | 'feilet' | 'ikke analysert';

export class AdFinder {
  private dir: string;
  private queue: { feedUrl: string; guid: string }[] = [];
  private running: string | null = null;
  private failed = new Map<string, number>();

  constructor(private db: Db, dataDir: string, private deps: AdFinderDeps) {
    // Tester bruker «:memory:» som datamappe – da legges avtrykkene i en midlertidig mappe.
    this.dir = dataDir === ':memory:' ? mkdtempSync(join(tmpdir(), 'skjold-podfp-')) : join(dataDir, 'podfp');
    mkdirSync(this.dir, { recursive: true });
  }

  status(guid: string): AdStatus {
    if (this.running === guid) return 'analyserer';
    if (this.queue.some((q) => q.guid === guid)) return 'i kø';
    if (this.db.adAnalysis(guid)) return 'ferdig';
    if ((this.failed.get(guid) ?? 0) > Date.now() - 30 * 60_000) return 'feilet';
    return 'ikke analysert';
  }

  /** Sett episoden i kø hvis den ikke er analysert (eller ble analysert mot for få andre episoder for over et døgn siden). */
  request(feedUrl: string, guid: string): AdStatus {
    const st = this.status(guid);
    const done = this.db.adAnalysis(guid);
    const stale = done && done.compared < 2 && Date.now() - Date.parse(done.analyzedAt) > 24 * 3600_000;
    if ((st === 'ikke analysert' || stale) && this.queue.length < 30) {
      this.queue.push({ feedUrl, guid });
      void this.pump();
      return 'i kø';
    }
    return st;
  }

  private async pump() {
    if (this.running) return;
    const job = this.queue.shift();
    if (!job) return;
    this.running = job.guid;
    try {
      await this.analyze(job.feedUrl, job.guid);
    } catch (e) {
      this.failed.set(job.guid, Date.now());
      this.deps.log?.(`reklamesøk feilet for ${job.guid}: ${(e as Error).message}`);
    } finally {
      this.running = null;
      void this.pump();
    }
  }

  private fpFile(guid: string) { return join(this.dir, `${createHash('sha1').update(guid).digest('hex')}.fp`); }

  private async fp(ep: FeedEpisode): Promise<Uint32Array> {
    const f = this.fpFile(ep.guid);
    if (existsSync(f)) {
      const b = readFileSync(f);
      return new Uint32Array(b.buffer, b.byteOffset, Math.floor(b.length / 4)).slice();
    }
    const url = await this.deps.resolveAudio(ep.audioUrl);
    const pcm = await (this.deps.decode ?? decode)(url);
    const h = await fingerprint(pcm);
    writeFileSync(f, Buffer.from(h.buffer, h.byteOffset, h.byteLength));
    this.prune();
    return h;
  }

  /** Behold de 300 siste avtrykkene (~1 MB per time lyd). */
  private prune() {
    const files = readdirSync(this.dir).filter((x) => x.endsWith('.fp')).map((x) => ({ x, t: statSync(join(this.dir, x)).mtimeMs }));
    if (files.length <= 300) return;
    files.sort((p, q) => q.t - p.t).slice(300).forEach((f) => rmSync(join(this.dir, f.x), { force: true }));
  }

  async analyze(feedUrl: string, guid: string): Promise<AdSegment[]> {
    const eps = (await this.deps.episodes(feedUrl)).filter((e) => e.audioUrl);
    eps.sort((x, y) => Date.parse(y.publishedAt ?? '') - Date.parse(x.publishedAt ?? ''));
    const i = eps.findIndex((e) => e.guid === guid);
    if (i < 0) throw new Error('fant ikke episoden i podkasten');
    const target = eps[i]!;
    // Sammenlign med de nærmeste episodene i tid (reklamen byttes ut etter hvert).
    const others: FeedEpisode[] = [];
    for (let d = 1; others.length < 3 && (i - d >= 0 || i + d < eps.length); d++) {
      if (i + d < eps.length) others.push(eps[i + d]!);
      if (others.length < 3 && i - d >= 0) others.push(eps[i - d]!);
    }
    const t0 = Date.now();
    const a = await this.fp(target);
    const found: [number, number][] = [];
    let compared = 0;
    for (const o of others) {
      try {
        const b = await this.fp(o);
        compared++;
        for (const r of findRepeats(b, a)) found.push(r.b);
        await new Promise((r) => setImmediate(r));
      } catch (e) {
        this.deps.log?.(`reklamesøk: hoppet over én episode (${(e as Error).message})`);
      }
    }
    const dur = target.durationSec ?? a.length / FPS;
    const list = mergeIntervals(found).map(([s, e]) => ({ startSec: Math.max(0, s - 0.3), endSec: Math.min(dur, e + 0.3), kind: classify(s, e, dur) }));
    this.db.setAutoAdSegments(guid, feedUrl, list, compared);
    this.deps.log?.(`reklamesøk: ${list.length} biter i ${guid} (sammenlignet med ${compared}, ${Math.round((Date.now() - t0) / 1000)} s)`);
    return this.db.adSegments(guid);
  }
}
