import { opendir, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { one } from './db.js';
import type { Ctx } from './context.js';
import { insertAsset, processNew, sha1File } from './assets.js';
import { mediaType } from './media/images.js';

/**
 * Eksterne biblioteker: mapper på serveren som leses (aldri skrives til). Skanningen finner nye filer,
 * filer som er endret (størrelse eller endringstid), og filer som er borte (merkes `is_offline`).
 */
export interface LibraryRow {
  id: string;
  owner_id: string;
  path: string;
  exclude: string[];
  scan_cron: string | null;
  last_scan_at: Date | null;
}

/** Enkle mønstre: «*» er alt unntatt «/», «**» er alt. Uten «/» i mønsteret sjekkes hver del av stien. */
export function excluded(relPath: string, patterns: string[]): boolean {
  const parts = relPath.split('/');
  for (const p of patterns) {
    if (!p) continue;
    if (!p.includes('/')) {
      const re = globRe(p);
      if (parts.some((x) => re.test(x))) return true;
    } else if (globRe(p.replace(/^\/+/, '')).test(relPath)) return true;
  }
  return false;
}

function globRe(p: string): RegExp {
  let s = '';
  for (let i = 0; i < p.length; i++) {
    const c = p[i];
    if (c === '*' && p[i + 1] === '*') {
      s += '.*';
      i++;
      if (p[i + 1] === '/') i++;
    } else if (c === '*') s += '[^/]*';
    else if (c === '?') s += '[^/]';
    else s += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${s}$`, 'i');
}

async function* walk(root: string, rel = ''): AsyncGenerator<string> {
  let dir;
  try {
    dir = await opendir(join(root, rel));
  } catch {
    return;
  }
  for await (const e of dir) {
    if (e.name.startsWith('.')) continue;
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) yield* walk(root, r);
    else if (e.isFile()) yield r;
  }
}

export interface ScanResult {
  added: number;
  updated: number;
  offline: number;
  duplicates: number;
}

export async function scanLibrary(ctx: Ctx, libraryId: string): Promise<ScanResult> {
  const { sql } = ctx;
  const lib = await one<LibraryRow>(sql, 'SELECT * FROM libraries WHERE id = $1', [libraryId]);
  if (!lib) throw new Error('Biblioteket finnes ikke');
  const known = new Map<string, { id: string; file_size: string | number; file_mtime: Date | null; is_offline: boolean }>();
  for (const r of await sql.query<{ id: string; original_path: string; file_size: string; file_mtime: Date | null; is_offline: boolean }>(
    'SELECT id, original_path, file_size, file_mtime, is_offline FROM assets WHERE library_id = $1',
    [lib.id],
  )) known.set(r.original_path, r);

  const res: ScanResult = { added: 0, updated: 0, offline: 0, duplicates: 0 };
  const seen = new Set<string>();
  for await (const rel of walk(lib.path)) {
    if (excluded(rel, lib.exclude)) continue;
    const type = mediaType(rel);
    if (!type) continue;
    const full = join(lib.path, rel);
    seen.add(full);
    const st = await stat(full).catch(() => null);
    if (!st) continue;
    const k = known.get(full);
    if (k) {
      const changed = Number(k.file_size) !== st.size || (k.file_mtime && Math.abs(new Date(k.file_mtime).getTime() - st.mtime.getTime()) > 1000);
      if (changed || k.is_offline) {
        const checksum = changed ? await sha1File(full) : undefined;
        await sql.query(
          `UPDATE assets SET is_offline = false, file_size = $2, file_mtime = $3, checksum = COALESCE($4, checksum), updated_at = now() WHERE id = $1`,
          [k.id, st.size, st.mtime, checksum ?? null],
        );
        if (changed) {
          await sql.query('DELETE FROM asset_job_status WHERE asset_id = $1', [k.id]);
          await processNew(ctx, k.id);
        }
        res.updated++;
      }
      continue;
    }
    const checksum = await sha1File(full);
    const r = await insertAsset(sql, {
      owner_id: lib.owner_id, type, original_path: full, original_name: basename(full), checksum,
      file_size: st.size, file_mtime: st.mtime, source: 'library', library_id: lib.id,
    });
    if (r.duplicate) {
      res.duplicates++;
      continue;
    }
    await processNew(ctx, r.id);
    res.added++;
  }
  for (const [path, k] of known) {
    if (!seen.has(path) && !k.is_offline) {
      await sql.query('UPDATE assets SET is_offline = true, updated_at = now() WHERE id = $1', [k.id]);
      res.offline++;
    }
  }
  await sql.query('UPDATE libraries SET last_scan_at = now() WHERE id = $1', [lib.id]);
  ctx.log.info(`Skannet ${lib.path}: ${res.added} nye, ${res.updated} endret, ${res.offline} borte, ${res.duplicates} duplikater`);
  return res;
}

// ---------- enkel cron (5 felt: minutt time dag måned ukedag) ----------

function fieldMatches(field: string, value: number, min: number): boolean {
  return field.split(',').some((part) => {
    const [range, stepS] = part.split('/');
    const step = stepS ? Number(stepS) : 1;
    let lo: number, hi: number;
    if (range === '*') {
      lo = min;
      hi = 10_000;
    } else if (range.includes('-')) {
      [lo, hi] = range.split('-').map(Number);
    } else {
      lo = hi = Number(range);
      if (stepS) hi = 10_000;
    }
    return value >= lo && value <= hi && (value - lo) % step === 0;
  });
}

export function cronMatches(expr: string, d: Date): boolean {
  const f = expr.trim().split(/\s+/);
  if (f.length !== 5) return false;
  const dow = d.getDay();
  return (
    fieldMatches(f[0], d.getMinutes(), 0) &&
    fieldMatches(f[1], d.getHours(), 0) &&
    fieldMatches(f[2], d.getDate(), 1) &&
    fieldMatches(f[3], d.getMonth() + 1, 1) &&
    (fieldMatches(f[4], dow, 0) || (dow === 0 && fieldMatches(f[4], 7, 0)))
  );
}

/** Sjekker hvert minutt om et bibliotek skal skannes. */
export function startLibraryCron(ctx: Ctx): () => void {
  let last = '';
  const t = setInterval(async () => {
    const now = new Date();
    const key = now.toISOString().slice(0, 16);
    if (key === last) return;
    last = key;
    try {
      const libs = await ctx.sql.query<LibraryRow>(`SELECT * FROM libraries WHERE scan_cron IS NOT NULL AND scan_cron <> ''`);
      for (const l of libs) if (l.scan_cron && cronMatches(l.scan_cron, now)) await ctx.jobs.enqueue('library-scan', null, { library_id: l.id }, 5);
    } catch (e) {
      ctx.log.warn(`Planlagt skanning feilet: ${String(e)}`);
    }
  }, 20_000);
  t.unref?.();
  return () => clearInterval(t);
}
