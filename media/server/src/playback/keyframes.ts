import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { all, get, run } from '../db.js';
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

// Bare tidspunktene beholdes i minnet. Lange filmer må ikke treffe en grense for hele pakkeutskriften.
async function readPlan(file: string, duration: number) {
  const proc = spawn(config.ffprobe, [
    '-v', 'error', '-select_streams', 'V:0', '-show_entries', 'packet=pts_time,flags',
    '-of', 'csv=p=0', file,
  ], { stdio: ['ignore','pipe','pipe'], timeout: 30 * 60_000, killSignal: 'SIGKILL' });
  let failed = false;
  proc.stderr.on('data', () => { failed = true; });
  const closed = new Promise<boolean>(resolve => {
    proc.once('error', () => resolve(false));
    proc.once('close', code => resolve(code === 0));
  });
  const times: number[] = [];
  let end = 0;
  for await (const line of createInterface({input: proc.stdout, crlfDelay: Infinity})) {
    const comma = line.indexOf(',');
    if (comma < 1) continue;
    const pts = Number(line.slice(0, comma));
    if (!Number.isFinite(pts)) continue;
    end = Math.max(end, pts);
    if (line[comma + 1] === 'K') times.push(pts);
    if (times.length > 250_000) { proc.kill('SIGKILL'); return; }
  }
  if (!(await closed) || failed || !times.length || end - times[0]! < duration - 3) return;
  return planSegments(times, duration);
}

type Source = { id: string; path: string; duration: number };
const pending = new Map<string, Promise<SegmentPlan | undefined>>();
const waiting = new Map<string, Source>();
let scanning = false;

async function indexed(file: string, duration: number, id?: string) {
  const { size, mtimeMs } = await stat(file);
  const signature = JSON.stringify([file, size, mtimeMs, duration]);
  if (id) {
    const row = get<{plan:string}>('SELECT plan FROM hls_index WHERE source_id=? AND signature=?', id, signature);
    if (row) return JSON.parse(row.plan) as SegmentPlan;
    waiting.delete(id);
  }
  const current = pending.get(signature);
  if (current) return current;
  const job = readPlan(file, duration).then(async plan => {
    if (plan && id) {
      const after = await stat(file);
      if (after.size !== size || after.mtimeMs !== mtimeMs) return;
      run('INSERT OR REPLACE INTO hls_index(source_id,signature,plan) SELECT id,?,? FROM media_sources WHERE id=? AND path=?',
        signature, JSON.stringify(plan), id, file);
    }
    return plan;
  }).finally(() => pending.delete(signature));
  pending.set(signature, job);
  return job;
}

// Avspilling går foran køen. En treg lesing får fullføre og kan brukes ved neste avspilling.
export async function keyframePlan(file: string, duration: number, id?: string) {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([indexed(file, duration, id), new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), 4000);
    })]);
  } catch { return undefined; }
  finally { clearTimeout(timer); }
}

export function queueKeyframes(libraryId: string) {
  for (const row of all<Source>(`SELECT m.id,m.path,m.duration FROM media_sources m
    JOIN items i ON i.id=m.item_id LEFT JOIN hls_index k ON k.source_id=m.id
    WHERE i.library_id=? AND m.duration>0 AND m.video IS NOT NULL AND k.source_id IS NULL`, libraryId)) waiting.set(row.id, row);
  if (scanning) return;
  scanning = true;
  void (async () => {
    try {
      for (const row of waiting.values()) {
        waiting.delete(row.id);
        await indexed(row.path,row.duration,row.id).catch(() => undefined);
      }
    } finally { scanning = false; }
  })();
}
