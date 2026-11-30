import type { Ctx } from './context.js';
import { one, type Sql } from './db.js';
import { withLiveParts } from './assets.js';
import { refreshCover } from './faces.js';
import { syncPersonShare } from './personSkjold.js';

/**
 * Avlukkede mapper («Runes bilder»).
 *
 * Bildene hører til brukeren, men ligger i en egen mappe (`assets.folder_id`). De vises bare inne i mappa: ikke i
 * tidslinjen, søk, minner, personer, steder, kart, ting, stikkord, «nylig», album, delte lenker eller «Bilder av deg».
 * Filteret ligger i `VISIBLE` (assets.ts), som alle listene bruker.
 *
 * Personer: ansiktene i en mappe gjenkjennes som før, men grupperes bare med andre ansikter i den samme mappa, og
 * personene de lager hører til mappa (`people.folder_id`). Det er enklest å forstå: en person er enten i biblioteket
 * eller i én mappe, og det som er i mappa, blir der. Flyttes et bilde ut eller inn, løsnes ansiktene fra personer på
 * det andre stedet og grupperes på nytt der bildet havner.
 *
 * «Krev Face ID/PIN for å åpne» (`require_unlock`) er en lås i appen: appen spør om Face ID/Touch ID (eller koden
 * til telefonen) før mappa åpnes. På web spør den om PIN-koden til mappa, eller passordet til kontoen
 * (`POST /api/private-folders/:id/unlock`). Den som har økten, eier bildene, så serveren gir dem ut uten opplåsing;
 * låsen beskytter mot at noen andre ser dem på en ulåst telefon eller datamaskin.
 */

export interface FolderRow {
  id: string;
  owner_id: string;
  name: string;
  require_unlock: boolean;
  pin_hash: string | null;
  created_at: Date;
  updated_at: Date;
}

/** Mappa, hvis den finnes og er brukerens. */
export async function ownFolder(sql: Sql, userId: string, id: string): Promise<FolderRow | undefined> {
  return one<FolderRow>(sql, 'SELECT * FROM folders WHERE id = $1 AND owner_id = $2', [id, userId]);
}

/** Finn mappa med navnet hos brukeren, eller lag den. */
export async function folderByName(sql: Sql, ownerId: string, name: string, requireUnlock = false): Promise<FolderRow> {
  const n = name.trim().slice(0, 200);
  const found = await one<FolderRow>(sql, 'SELECT * FROM folders WHERE owner_id = $1 AND lower(name) = lower($2) ORDER BY created_at LIMIT 1', [ownerId, n]);
  if (found) return found;
  const [row] = await sql.query<FolderRow>('INSERT INTO folders (owner_id, name, require_unlock) VALUES ($1, $2, $3) RETURNING *', [ownerId, n, requireUnlock]);
  return row;
}

export interface MoveResult {
  /** Bildene (med videodelene til levende bilder) som ble flyttet. */
  moved: number;
}

/**
 * Flytt bilder inn i en mappe (`folderId`) eller ut til biblioteket (null). Bare eierens egne bilder. Videodelen av et
 * levende bilde følger bildet.
 *
 * - Ansikter: personer på stedet bildet forlater, slippes (ansiktet får ingen person), og ansiktene grupperes på nytt
 *   der bildet havner. Personer uten navn som ikke har ansikter igjen, slettes.
 * - Inn i en mappe: albumomslag som var et av bildene, nullstilles (albumet viser det ikke lenger).
 * - `manual`: brukeren flyttet selv. Ut av en mappe huskes (`left_folder_at`), så en ny import ikke flytter bildet
 *   tilbake.
 */
export async function moveAssets(ctx: Ctx, ownerId: string, ids: string[], folderId: string | null, manual = true): Promise<MoveResult> {
  const { sql } = ctx;
  if (!ids.length) return { moved: 0 };
  const all = await withLiveParts(sql, ids);
  const touched = await sql.tx(async (q) => {
    const rows = await q.query<{ id: string }>(
      `UPDATE assets SET folder_id = $3, updated_at = now(),
              left_folder_at = CASE WHEN $3::uuid IS NULL AND folder_id IS NOT NULL AND $4 THEN now() WHEN $3::uuid IS NOT NULL THEN NULL ELSE left_folder_at END
        WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND folder_id IS DISTINCT FROM $3::uuid RETURNING id`,
      [all, ownerId, folderId, manual],
    );
    const moved = rows.map((r) => r.id);
    if (!moved.length) return { moved, people: [] as string[] };
    // Ansikter som hører til en person et annet sted (biblioteket eller en annen mappe), slippes.
    const loose = await q.query<{ person_id: string }>(
      `UPDATE faces f SET person_id = NULL, source = CASE WHEN f.source = 'user' THEN 'ml' ELSE f.source END
         FROM people p
        WHERE f.person_id = p.id AND f.asset_id = ANY($1::uuid[]) AND p.folder_id IS DISTINCT FROM $2::uuid
        RETURNING p.id AS person_id`,
      [moved, folderId],
    );
    if (folderId) await q.query('UPDATE albums SET cover_asset_id = NULL WHERE cover_asset_id = ANY($1::uuid[])', [moved]);
    return { moved, people: [...new Set(loose.map((r) => r.person_id))] };
  });
  for (const pid of touched.people) {
    await sql.query(`DELETE FROM people p WHERE p.id = $1 AND (p.name IS NULL OR p.name = '') AND NOT EXISTS (SELECT 1 FROM faces WHERE person_id = p.id)`, [pid]);
    await refreshCover(sql, pid);
    await syncPersonShare(sql, pid);
  }
  // De løse ansiktene grupperes på nytt (i køen, så flyttingen går raskt).
  if (touched.people.length) await ctx.jobs.enqueue('face-cluster', null, { owner_id: ownerId });
  return { moved: touched.moved.length };
}

/**
 * Slett mappa. `assets: 'library'` flytter bildene tilbake til biblioteket (personene i mappa blir vanlige personer),
 * `'trash'` legger dem i papirkurven.
 */
export async function deleteFolder(ctx: Ctx, folder: FolderRow, assets: 'library' | 'trash') {
  const { sql } = ctx;
  await sql.tx(async (q) => {
    if (assets === 'trash') {
      await q.query(`UPDATE assets SET is_trashed = true, trashed_at = COALESCE(trashed_at, now()), updated_at = now() WHERE folder_id = $1`, [folder.id]);
    } else {
      await q.query('UPDATE people SET folder_id = NULL, updated_at = now() WHERE folder_id = $1', [folder.id]);
    }
    // I papirkurven: bildene beholder ikke mappa (de vises i den vanlige papirkurven og kan gjenopprettes til biblioteket).
    await q.query('UPDATE assets SET folder_id = NULL, updated_at = now() WHERE folder_id = $1', [folder.id]);
    await q.query('DELETE FROM folders WHERE id = $1', [folder.id]);
  });
}
