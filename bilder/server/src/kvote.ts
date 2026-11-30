import { one, type Sql } from './db.js';

/**
 * Lagringsgrense (kvote) per bruker. `users.quota_bytes` er grensen i byte, NULL betyr ingen grense.
 * Grensen settes av admin her, eller av eieren i Skjold Cloud (synkes i cloud.ts).
 *
 * Forbruket er summen av filene brukeren eier, unntatt bilder fra eksterne bibliotek (de ligger i mapper
 * admin har lagt til, og tar ikke plass i Skjold Bilder).
 */

/** Grensen som tall, eller null. Postgres gir bigint som tekst. */
export function quotaNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Gyldig grense fra en klient eller fra Skjold Cloud: tall > 0 eller null. Annet gir undefined (ugyldig). */
export function parseQuota(v: unknown): number | null | undefined {
  if (v === null) return null;
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return Math.floor(v);
  return undefined;
}

/** Hvor mye brukeren bruker, i byte. */
export async function usedBytes(sql: Sql, userId: string): Promise<number> {
  const r = await one<{ n: string }>(sql, `SELECT COALESCE(sum(file_size), 0)::text AS n FROM assets WHERE owner_id = $1 AND source <> 'library'`, [userId]);
  return Number(r?.n ?? 0);
}

/** Forbruk og grense for en bruker. */
export async function storageOf(sql: Sql, userId: string): Promise<{ used_bytes: number; quota_bytes: number | null }> {
  const u = await one<{ quota_bytes: unknown }>(sql, 'SELECT quota_bytes FROM users WHERE id = $1', [userId]);
  return { used_bytes: await usedBytes(sql, userId), quota_bytes: quotaNumber(u?.quota_bytes) };
}

/** Byte som lesbar tekst på norsk, f.eks. «1,5 GB». */
export function formatBytes(n: number): string {
  const units = ['byte', 'kB', 'MB', 'GB', 'TB'];
  let i = 0;
  let v = n;
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000;
    i++;
  }
  const s = i === 0 ? String(Math.round(v)) : v.toLocaleString('nb-NO', { maximumFractionDigits: v < 10 ? 1 : 0 });
  return `${s} ${units[i]}`;
}

export function quotaMessage(used: number, quota: number): string {
  return `Lagringsgrensen din er nådd (${formatBytes(used)} av ${formatBytes(quota)}).`;
}
