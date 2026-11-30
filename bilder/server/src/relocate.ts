import { existsSync } from 'node:fs';
import type { PathMap } from './config.js';
import type { Ctx } from './context.js';
import { getSetting, setSetting } from './context.js';
import type { Sql } from './db.js';
import { findLocal } from './immich.js';

/**
 * Finn originalfiler igjen når de er borte fra stien vi har lagret (Immich-mappa er montert et annet sted, eller
 * malen er hentet på nytt). Stioversettelser som har virket, huskes i innstillingen `immich_paths`, så neste fil går
 * rett på.
 */
const KEY = 'immich_paths';

export async function learnedMaps(sql: Sql): Promise<PathMap[]> {
  return (await getSetting<PathMap[]>(sql, KEY)) ?? [];
}

export async function rememberMap(sql: Sql, m: PathMap) {
  const list = await learnedMaps(sql);
  if (list.some((x) => x.from === m.from && x.to === m.to)) return;
  await setSetting(sql, KEY, [m, ...list].slice(0, 20));
}

interface Row {
  id: string;
  original_path: string;
  immich_path: string | null;
  source: string;
}

/**
 * Prøv å finne originalen igjen (bare Immich-filer: eksterne biblioteker og opplastinger flyttes ikke av seg selv).
 * Treff: `original_path` oppdateres og asset-en er ikke lenger offline. Gir den nye stien, eller null.
 */
export async function relocate(ctx: Ctx, a: Row): Promise<string | null> {
  if (a.source !== 'immich') return null;
  const { sql, config } = ctx;
  const maps = [...(await learnedMaps(sql)), ...config.immichPathMap];
  for (const p of [...new Set([a.immich_path, a.original_path].filter((x): x is string => Boolean(x)))]) {
    const r = findLocal(p, maps, config.immichRoots);
    if (!existsSync(r.path)) continue;
    if (r.learned) await rememberMap(sql, r.learned);
    await sql.query('UPDATE assets SET original_path = $2, is_offline = false, offline_reason = NULL, updated_at = now() WHERE id = $1', [a.id, r.path]);
    return r.path;
  }
  return null;
}

export async function markOffline(ctx: Ctx, a: Row) {
  const reason = a.source === 'immich'
    ? `Finner ikke filen ${a.original_path}${a.immich_path && a.immich_path !== a.original_path ? ` (i Immich: ${a.immich_path})` : ''}. Sjekk monteringen av Immich-mappa.`
    : `Finner ikke filen ${a.original_path}`;
  await ctx.sql.query('UPDATE assets SET is_offline = true, offline_reason = $2, updated_at = now() WHERE id = $1', [a.id, reason]);
}

export interface RescanState {
  state: 'idle' | 'running' | 'done';
  checked: number;
  found: number;
  missing: number;
  total: number;
}

/** «Søk etter filene igjen»: alle offline-assets fra Immich prøves på nytt, og de som finnes, legges i kø. */
export class OfflineRescan {
  status: RescanState = { state: 'idle', checked: 0, found: 0, missing: 0, total: 0 };
  private running: Promise<RescanState> | null = null;
  constructor(private ctx: Ctx) {}

  start(): Promise<RescanState> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(): Promise<RescanState> {
    const { sql } = this.ctx;
    const rows = await sql.query<Row & { library_id: string | null }>(
      `SELECT id, original_path, immich_path, source, library_id FROM assets WHERE is_offline AND NOT is_trashed ORDER BY id`,
    );
    const st: RescanState = { state: 'running', checked: 0, found: 0, missing: 0, total: rows.length };
    this.status = st;
    for (const a of rows) {
      // Filen kan være tilbake på samme sti (monteringen er rettet).
      const there = existsSync(a.original_path);
      if (there) await sql.query('UPDATE assets SET is_offline = false, offline_reason = NULL WHERE id = $1', [a.id]);
      const found = there || Boolean(await relocate(this.ctx, a));
      if (found) {
        st.found++;
        await this.ctx.jobs.enqueue('metadata', a.id, undefined, 1);
      } else st.missing++;
      st.checked++;
    }
    st.state = 'done';
    return st;
  }
}
