import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { basename } from 'node:path';
import { one, type Sql } from './db.js';
import type { Ctx } from './context.js';
import { mimeFor } from './media/images.js';

export function sha1File(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = createHash('sha1');
    createReadStream(path)
      .on('data', (d) => h.update(d))
      .on('error', reject)
      .on('end', () => resolve(h.digest('hex')));
  });
}

export interface NewAsset {
  owner_id: string;
  type: 'image' | 'video';
  original_path: string;
  original_name?: string;
  checksum: string;
  file_size: number;
  file_mtime?: Date | null;
  source: 'library' | 'upload' | 'immich';
  library_id?: string | null;
  taken_at?: Date | null;
  local_taken_at?: string | null;
  device_asset_id?: string | null;
  device_id?: string | null;
  immich_id?: string | null;
  /** Avlukket mappe (se folders.ts). Backup fra telefonen sender aldri denne. */
  folder_id?: string | null;
}

/** Lager asset-raden. Finnes samme fil (sjekksum) hos eieren fra før, gis den eksisterende i stedet. */
export async function insertAsset(sql: Sql, a: NewAsset): Promise<{ id: string; duplicate: boolean }> {
  const row = await one<{ id: string }>(
    sql,
    `INSERT INTO assets (owner_id, type, original_path, original_name, mime_type, checksum, file_size, file_mtime, source, library_id,
                         taken_at, local_taken_at, device_asset_id, device_id, immich_id, folder_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
     ON CONFLICT (owner_id, checksum) DO NOTHING
     RETURNING id`,
    [
      a.owner_id, a.type, a.original_path, a.original_name ?? basename(a.original_path), mimeFor(a.original_name ?? a.original_path),
      a.checksum, a.file_size, a.file_mtime ?? null, a.source, a.library_id ?? null,
      a.taken_at ?? null, a.local_taken_at ?? null, a.device_asset_id ?? null, a.device_id ?? null, a.immich_id ?? null,
      a.folder_id ?? null,
    ],
  );
  if (row) return { id: row.id, duplicate: false };
  const existing = await one<{ id: string }>(sql, 'SELECT id FROM assets WHERE owner_id = $1 AND checksum = $2', [a.owner_id, a.checksum]);
  return { id: existing!.id, duplicate: true };
}

/** Kolonnene i listene (tidslinje, album, søk). Detaljvisningen henter mer. */
export const LIST_COLUMNS = `a.id, a.owner_id, a.type, a.original_name, a.mime_type, a.width, a.height, a.duration_ms, a.taken_at,
  a.local_taken_at, a.timezone, a.lat, a.lon, a.city, a.country, a.is_favorite, a.is_archived, a.is_trashed, a.trashed_at,
  a.live_photo_video_id, a.thumbhash, a.source, a.file_size, a.created_at, a.updated_at, a.folder_id, a.stack_id`;

/** Ikke videodelen av et levende bilde (den vises sammen med bildet, aldri som egen video). */
export const NOT_LIVE_PART = `NOT EXISTS (SELECT 1 FROM assets lp WHERE lp.live_photo_video_id = a.id)`;

/**
 * I det vanlige biblioteket: ikke i en avlukket mappe. Alle lister over biblioteket (tidslinjen, søk, minner, personer,
 * steder, kart, ting, stikkord, «nylig», album, delte lenker, «Bilder av deg») skal ha dette filteret. Bruk `VISIBLE`,
 * som har det med, i stedet for å skrive det selv. Testen `avlukket-filter.test.ts` går gjennom alle listene.
 */
export const IN_LIBRARY = `a.folder_id IS NULL`;

/** Synlig, men uten mappe-filteret: bare for visningen inne i en avlukket mappe (folders.ts). */
export const VISIBLE_ANYWHERE = `NOT a.is_trashed AND NOT a.is_offline AND ${NOT_LIVE_PART}`;

/**
 * Felles filter: synlig i biblioteket (ikke i papirkurven, ikke borte fra disken, ikke videodelen av et levende bilde,
 * og ikke i en avlukket mappe).
 */
export const VISIBLE = `${VISIBLE_ANYWHERE} AND ${IN_LIBRARY}`;

/** Bildene og videodelene deres: `ids` pluss videoene som hører til levende bilder blant dem. */
export async function withLiveParts(sql: Sql, ids: string[]): Promise<string[]> {
  if (!ids.length) return ids;
  const rows = await sql.query<{ v: string }>(
    'SELECT live_photo_video_id AS v FROM assets WHERE id = ANY($1::uuid[]) AND live_photo_video_id IS NOT NULL',
    [ids],
  );
  return [...new Set([...ids, ...rows.map((r) => r.v)])];
}

export function serializeAsset(r: Record<string, any>) {
  const out: Record<string, any> = { ...r };
  // Levende bilde: bildet har en kort video (`GET /api/assets/<id>/video`).
  if ('live_photo_video_id' in r) out.live = r.type === 'image' && Boolean(r.live_photo_video_id);
  if (r.local_taken_at) out.local_taken_at = String(r.local_taken_at).replace(' ', 'T');
  if (typeof r.file_size === 'string') out.file_size = Number(r.file_size);
  delete out.original_path;
  delete out.checksum_raw;
  return out;
}

/**
 * Kan brukeren se denne assetten? Eier, eller medlem av et album den er i. Bilder i en avlukket mappe ser bare eieren,
 * også om de ligger i et album fra før. Et bilde eieren har lagt i papirkurven, ser bare eieren.
 */
export async function canView(sql: Sql, userId: string, assetId: string): Promise<boolean> {
  const r = await one<{ ok: boolean }>(
    sql,
    `SELECT EXISTS (SELECT 1 FROM assets WHERE id = $2 AND owner_id = $1)
         OR EXISTS (SELECT 1 FROM meldinger m JOIN assets a ON a.id=$2 AND a.owner_id=m.fra
                     WHERE m.til=$1 AND m.album_id IS NULL AND m.bilder @> ARRAY[$2::uuid] AND ${VISIBLE})
         OR EXISTS (SELECT 1 FROM album_assets aa JOIN albums al ON al.id = aa.album_id JOIN assets a ON a.id = aa.asset_id
                     LEFT JOIN album_members m ON m.album_id = al.id AND m.user_id = $1
                     WHERE aa.asset_id = $2 AND NOT a.is_trashed AND ${IN_LIBRARY} AND (al.owner_id = $1 OR m.user_id IS NOT NULL)) AS ok`,
    [userId, assetId],
  );
  return Boolean(r?.ok);
}

/** Legg en ny asset i køen for behandling. */
export async function processNew(ctx: Ctx, id: string) {
  await ctx.jobs.enqueue('metadata', id, undefined, 1);
}
