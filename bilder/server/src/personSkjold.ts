import type { Sql } from './db.js';
import { one } from './db.js';

/**
 * Personer koblet til Skjold-kontoer.
 *
 * En person (ansiktsklynge) kan kobles til en Skjold-konto: et medlem fra Skjold Cloud (sub) eller en bruker på
 * denne serveren. Kontoen hører til høyst én person per bibliotek (eier). Det gir tre ting:
 *
 * - «Deg»: er kontoen eieren selv, er personen eieren (`is_me`).
 * - Deling: med `share_photos` (et aktivt valg, av som standard) lages et automatisk album «Bilder av <navn>» som
 *   deles med brukeren. Albumet holdes likt med personens bilder (`syncPersonShare`). Mottakeren ser det som
 *   «Bilder av deg».
 * - Søk: personens navn, og navnet og e-posten til kontoen, finner personen.
 */

/** Brukeren personen er koblet til: lagret user_id, ellers brukeren med samme Skjold-sub. */
export const LINKED_USER = (p = 'p') =>
  `COALESCE(${p}.user_id, (SELECT lu.id FROM users lu WHERE lu.skjold_sub = ${p}.skjold_sub AND NOT lu.is_disabled))`;

/** Navnet på det automatiske albumet, slik eieren ser det. */
export const shareAlbumName = (name: string | null | undefined) => `Bilder av ${name?.trim() || 'personen'}`;

/** Navnet mottakeren ser. */
export const SHARED_WITH_ME_NAME = 'Bilder av deg';

/**
 * Hold det automatiske albumet for personen likt med innstillingen og bildene:
 * - delingen er av, kontoen er borte eller det er eieren selv → albumet slettes (bildene beholdes);
 * - ellers finnes albumet, er delt med (bare) den koblede brukeren, og har nøyaktig personens bilder
 *   (ikke i papirkurven, ikke arkivert).
 */
export async function syncPersonShare(sql: Sql, personId: string): Promise<string | null> {
  return sql.tx(async (q) => {
    const p = await one<{ id: string; owner_id: string; name: string | null; share_photos: boolean; uid: string | null; album_id: string | null }>(
      q,
      `SELECT p.id, p.owner_id, p.name, p.share_photos, ${LINKED_USER()} AS uid,
              (SELECT al.id FROM albums al WHERE al.person_id = p.id) AS album_id
         FROM people p WHERE p.id = $1`,
      [personId],
    );
    if (!p) return null;
    if (!p.share_photos || !p.uid || p.uid === p.owner_id) {
      if (p.album_id) await q.query('DELETE FROM albums WHERE id = $1', [p.album_id]);
      return null;
    }
    const name = shareAlbumName(p.name);
    let albumId = p.album_id;
    if (!albumId) {
      const [al] = await q.query<{ id: string }>(
        `INSERT INTO albums (owner_id, name, description, person_id) VALUES ($1, $2, $3, $4) RETURNING id`,
        [p.owner_id, name, 'Deles automatisk fra Personer', p.id],
      );
      albumId = al.id;
    } else {
      await q.query('UPDATE albums SET name = $2 WHERE id = $1 AND name <> $2', [albumId, name]);
    }
    await q.query('DELETE FROM album_members WHERE album_id = $1 AND user_id <> $2', [albumId, p.uid]);
    await q.query(`INSERT INTO album_members (album_id, user_id, role) VALUES ($1, $2, 'viewer') ON CONFLICT DO NOTHING`, [albumId, p.uid]);
    const added = await q.query(
      `INSERT INTO album_assets (album_id, asset_id, added_by)
       SELECT $1, a.id, a.owner_id FROM assets a
        WHERE a.owner_id = $2 AND NOT a.is_trashed AND NOT a.is_archived AND a.folder_id IS NULL
          AND EXISTS (SELECT 1 FROM faces f WHERE f.asset_id = a.id AND f.person_id = $3)
       ON CONFLICT DO NOTHING RETURNING asset_id`,
      [albumId, p.owner_id, p.id],
    );
    const removed = await q.query(
      `DELETE FROM album_assets aa WHERE aa.album_id = $1 AND NOT EXISTS (
          SELECT 1 FROM assets a JOIN faces f ON f.asset_id = a.id
           WHERE a.id = aa.asset_id AND f.person_id = $2 AND NOT a.is_trashed AND NOT a.is_archived AND a.folder_id IS NULL)
       RETURNING asset_id`,
      [albumId, p.id],
    );
    if (added.length || removed.length) await q.query('UPDATE albums SET updated_at = now() WHERE id = $1', [albumId]);
    return albumId;
  });
}

/** Synk alle delingene brukeren er med i: som eier av personen, eller som den personen er koblet til. */
export async function syncSharesFor(sql: Sql, userId: string) {
  const rows = await sql.query<{ id: string }>(
    `SELECT p.id FROM people p
      WHERE (p.share_photos OR EXISTS (SELECT 1 FROM albums al WHERE al.person_id = p.id))
        AND (p.owner_id = $1 OR ${LINKED_USER()} = $1)`,
    [userId],
  );
  for (const r of rows) await syncPersonShare(sql, r.id);
}
