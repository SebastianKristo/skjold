import type { Ctx } from './context.js';
import { one, type Sql } from './db.js';
import { NOT_LIVE_PART } from './assets.js';

/**
 * Ansiktsbasert automatisk deling: «Del alle bilder av <personer> med <brukere/delt album>».
 *
 * En regel (`delingsregler`) peker på personer hos eieren og et album. Regelmotoren legger bildene som passer i
 * albumet, og albumet deles med mottakerne på vanlig måte (`album_members`). Hvert bilde regelen har lagt inn,
 * huskes i `delingsregel_bilder`:
 * - «Angre» tar ut nøyaktig de bildene (ikke bilder som er lagt inn for hånd, heller ikke et bilde som er tatt ut og
 *   lagt inn igjen for hånd: da er `album_assets.added_at` nyere enn `delt_at`) og setter regelen på pause.
 * - Et bilde som er tatt ut av albumet for hånd, legges ikke inn igjen.
 *
 * Et bilde passer når det er eierens, ikke i papirkurven, ikke arkivert, ikke i en avlukket mappe, ikke videodelen av
 * et levende bilde, og har ansiktet til minst én av personene (`krav = 'noen'`) eller alle (`krav = 'alle'`).
 * Med `ta_med_eldre = false` tas bare bilder lagt inn etter at regelen ble laget.
 *
 * Jobben «auto-deling» kjører reglene i bakgrunnen: etter ansiktsjobbene og grupperingen av personer, og hvert
 * tiende minutt (se app.ts). Regler på pause hoppes over.
 */
export interface Regel {
  id: string;
  owner_id: string;
  name: string;
  person_ids: string[];
  krav: 'noen' | 'alle';
  album_id: string | null;
  laget_album: boolean;
  ta_med_eldre: boolean;
  pauset: boolean;
  sist_kjort: Date | null;
  created_at: Date;
  updated_at: Date;
}

/** Ren regel: passer personene i et bilde med regelen? (Speiler SQL-en i `kjorRegel`, og testes for seg.) */
export function passer(personerIBildet: Iterable<string>, regel: Pick<Regel, 'person_ids' | 'krav'>): boolean {
  const har = new Set(personerIBildet);
  if (!regel.person_ids.length) return false;
  return regel.krav === 'alle' ? regel.person_ids.every((p) => har.has(p)) : regel.person_ids.some((p) => har.has(p));
}

/** SQL for «bildet a passer regelen» med personene i $2 og kravet i $3. */
const PASSER = `(CASE WHEN $3::text = 'alle'
    THEN (SELECT count(DISTINCT f.person_id) FROM faces f WHERE f.asset_id = a.id AND f.person_id = ANY($2::uuid[])) = cardinality($2::uuid[])
    ELSE EXISTS (SELECT 1 FROM faces f WHERE f.asset_id = a.id AND f.person_id = ANY($2::uuid[])) END)`;

/** Kjør én regel. Gir antall bilder som ble lagt i albumet nå. */
export async function kjorRegel(sql: Sql, regelId: string): Promise<number> {
  return sql.tx(async (q) => {
    const r = await one<Regel>(q, 'SELECT * FROM delingsregler WHERE id = $1 FOR UPDATE', [regelId]);
    if (!r || r.pauset || !r.album_id || !r.person_ids.length) return 0;
    const nye = await q.query<{ id: string }>(
      `SELECT a.id FROM assets a
        WHERE a.owner_id = $1 AND NOT a.is_trashed AND NOT a.is_archived AND a.folder_id IS NULL AND ${NOT_LIVE_PART}
          AND ($5::boolean OR a.created_at >= $6::timestamptz)
          AND NOT EXISTS (SELECT 1 FROM delingsregel_bilder d WHERE d.regel_id = $4 AND d.asset_id = a.id)
          AND ${PASSER}`,
      [r.owner_id, r.person_ids, r.krav, r.id, r.ta_med_eldre, r.created_at],
    );
    const ids = nye.map((x) => x.id);
    let lagtTil = 0;
    if (ids.length) {
      // Bilder som allerede lå i albumet (lagt inn for hånd), huskes ikke som regelens: «Angre» skal ikke ta dem ut.
      const inn = await q.query<{ asset_id: string }>(
        `INSERT INTO album_assets (album_id, asset_id, added_by) SELECT $1, unnest($2::uuid[]), $3
         ON CONFLICT DO NOTHING RETURNING asset_id`,
        [r.album_id, ids, r.owner_id],
      );
      lagtTil = inn.length;
      if (inn.length) {
        await q.query('INSERT INTO delingsregel_bilder (regel_id, asset_id) SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING', [r.id, inn.map((x) => x.asset_id)]);
        await q.query('UPDATE albums SET updated_at = now() WHERE id = $1', [r.album_id]);
      }
    }
    await q.query('UPDATE delingsregler SET sist_kjort = now() WHERE id = $1', [r.id]);
    return lagtTil;
  });
}

/** Kjør alle aktive regler (for én eier, eller alle). Gir antall bilder lagt til totalt. */
export async function kjorRegler(sql: Sql, ownerId?: string): Promise<number> {
  const rows = await sql.query<{ id: string }>(
    `SELECT id FROM delingsregler WHERE NOT pauset AND album_id IS NOT NULL ${ownerId ? 'AND owner_id = $1' : ''} ORDER BY created_at`,
    ownerId ? [ownerId] : [],
  );
  let n = 0;
  for (const r of rows) n += await kjorRegel(sql, r.id);
  return n;
}

/** Angre: ta ut bildene regelen har lagt i albumet, glem dem, og sett regelen på pause. Gir antall tatt ut. */
export async function angreRegel(sql: Sql, regelId: string): Promise<number> {
  return sql.tx(async (q) => {
    const r = await one<Regel>(q, 'SELECT * FROM delingsregler WHERE id = $1 FOR UPDATE', [regelId]);
    if (!r) return 0;
    let ut = 0;
    if (r.album_id) {
      const rows = await q.query(
        `DELETE FROM album_assets aa USING delingsregel_bilder d
          WHERE d.regel_id = $1 AND aa.album_id = $2 AND aa.asset_id = d.asset_id AND aa.added_at <= d.delt_at RETURNING aa.asset_id`,
        [r.id, r.album_id],
      );
      ut = rows.length;
      await q.query('UPDATE albums SET cover_asset_id = NULL WHERE id = $1 AND cover_asset_id IN (SELECT asset_id FROM delingsregel_bilder WHERE regel_id = $2)', [r.album_id, r.id]);
      if (ut) await q.query('UPDATE albums SET updated_at = now() WHERE id = $1', [r.album_id]);
    }
    await q.query('DELETE FROM delingsregel_bilder WHERE regel_id = $1', [r.id]);
    await q.query('UPDATE delingsregler SET pauset = true, updated_at = now() WHERE id = $1', [r.id]);
    return ut;
  });
}

/** Har eieren regler som er i gang? (Rask sjekk før jobben legges i køen.) */
export async function harAktiveRegler(sql: Sql, ownerId?: string | null): Promise<boolean> {
  const r = await one(sql, `SELECT 1 FROM delingsregler WHERE NOT pauset AND album_id IS NOT NULL ${ownerId ? 'AND owner_id = $1' : ''} LIMIT 1`, ownerId ? [ownerId] : []);
  return Boolean(r);
}

/**
 * Legg jobben «auto-deling» i køen hvis det finnes aktive regler og ingen slik jobb venter allerede.
 * (Den vanlige «én jobb av gangen»-indeksen gjelder ikke jobber uten asset, så det sjekkes her.)
 */
export async function planleggDeling(ctx: Ctx, ownerId?: string | null): Promise<boolean> {
  if (!(await harAktiveRegler(ctx.sql, ownerId))) return false;
  const venter = await one(
    ctx.sql,
    `SELECT 1 FROM jobs WHERE type = 'auto-deling' AND status = 'pending' AND (payload->>'owner_id' IS NULL OR payload->>'owner_id' = $1) LIMIT 1`,
    [ownerId ?? ''],
  );
  if (venter) return false;
  await ctx.jobs.enqueue('auto-deling', null, ownerId ? { owner_id: ownerId } : {});
  return true;
}
