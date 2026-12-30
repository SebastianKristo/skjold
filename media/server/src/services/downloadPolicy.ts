import { Readable } from 'node:stream';
import { setTimeout as wait } from 'node:timers/promises';
import { db, get, run } from '../db.js';
import { badRequest } from '../util/misc.js';
import { options } from './options.js';

db.exec(`CREATE TABLE IF NOT EXISTS download_requests(user_id TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS download_requests_time ON download_requests(at)`);
export function downloadStats() {
  let ready = 0,
    pending = 0,
    bytes = 0;
  for (const table of ['downloads', 'jf_downloads']) {
    if (!get("SELECT name FROM sqlite_master WHERE type='table' AND name=?", table)) continue;
    const stats = get<{ ready: number; pending: number; bytes: number }>(`SELECT count(*) FILTER(WHERE status='ready') ready,
    count(*) FILTER(WHERE status IN ('queued','processing')) pending,
    coalesce(sum(size) FILTER(WHERE status='ready' AND file_key NOT LIKE 'source:%'),0) bytes FROM ${table}`)!;
    ready += stats.ready;
    pending += stats.pending;
    bytes += stats.bytes;
  }
  return { ready, pending, bytes };
}
export function checkDownload(user: string, table: 'downloads' | 'jf_downloads') {
  const cfg = options();
  if (!cfg.downloads) throw badRequest('Nedlastinger er slått av');
  if (cfg.diskGiB && downloadStats().bytes >= cfg.diskGiB * 1024 ** 3)
    throw badRequest('Plassgrensen for nedlastinger er nådd');
  if (
    cfg.concurrent &&
    get<{ n: number }>(`SELECT count(*) n FROM ${table} WHERE user_id=? AND status IN ('queued','processing')`, user)!.n >=
      cfg.concurrent
  )
    throw badRequest('For mange aktive nedlastinger');
  run('DELETE FROM download_requests WHERE at<?', Date.now() - 86400000);
  if (cfg.daily && get<{ n: number }>('SELECT count(*) n FROM download_requests WHERE user_id=?', user)!.n >= cfg.daily)
    throw badRequest('Døgnkvoten er brukt opp');
  run('INSERT INTO download_requests VALUES (?,?)', user, Date.now());
}
export function paced(input: Readable, download: boolean) {
  const mbps = download ? options().mbps : 0;
  if (!mbps) return input;
  return Readable.from(
    (async function* () {
      let next = Date.now();
      for await (const chunk of input) {
        const ms = next - Date.now();
        if (ms > 0) await wait(ms);
        next = Math.max(next, Date.now()) + (chunk.length * 8) / (mbps * 1000);
        yield chunk;
      }
    })(),
    { objectMode: false }
  );
}
