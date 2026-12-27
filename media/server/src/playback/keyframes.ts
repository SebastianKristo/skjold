import { execFile } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { config } from '../config.js';

export const SEGMENT_LENGTH = 6;

export interface SegmentPlan {
  starts: number[];
  hlsTime: number;
}

// FFmpeg teller måltidene fra første pakke etter hver spoling. Når alle sekssekundersgrenser
// treffer nøkkelbilder, kan den samme inndelingen brukes etter omstart. Ellers lar vi HLS-
// multiplekseren klippe ved hvert nøkkelbilde, også når avstanden varierer gjennom filmen.
export function planSegments(times: number[], duration: number): SegmentPlan | undefined {
  const first = times[0];
  if (first === undefined || !Number.isFinite(duration) || duration <= 0) return;
  const starts: number[] = [];
  const grid: number[] = [];
  for (const time of times) {
    const t = Math.round((time - first) * 1e6) / 1e6;
    if (!Number.isFinite(t) || t < 0 || (starts.length && t <= starts[starts.length - 1]!)) return;
    if (t >= duration) break;
    starts.push(t);
    if (t === grid.length * SEGMENT_LENGTH) grid.push(t);
  }
  if (grid.length === Math.ceil(duration / SEGMENT_LENGTH)) return { starts: grid, hlsTime: SEGMENT_LENGTH };
  return { starts, hlsTime: 0.001 };
}

const run = promisify(execFile);
async function readPlan(file: string, duration: number) {
  // Les pakkeflagg uten å dekode videoen. Begrens både ventetid og minne på store filer.
  const { stdout, stderr } = await run(config.ffprobe, [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags',
    '-of', 'csv=p=0', file,
  ], { timeout: 4000, maxBuffer: 16 * 1024 * 1024 });
  if (stderr.trim()) return;
  const times: number[] = [];
  for (const match of stdout.matchAll(/^(-?\d+(?:\.\d+)?),K/gm)) times.push(Number(match[1]));
  return planSegments(times, duration);
}

// Samme fil kan åpnes flere ganger ved bytte av lydspor. Del også pågående lesing.
const cache = new Map<string, Promise<SegmentPlan | undefined>>();
export async function keyframePlan(file: string, duration: number) {
  try {
    const { size, mtimeMs } = await stat(file);
    const key = JSON.stringify([file, size, mtimeMs, duration]);
    const existing = cache.get(key);
    if (existing) return await existing;
    if (cache.size >= 32) cache.delete(cache.keys().next().value!);
    const pending = readPlan(file, duration).catch(() => undefined);
    cache.set(key, pending);
    const plan = await pending;
    if (!plan) cache.delete(key);
    return plan;
  } catch {
    return undefined;
  }
}
