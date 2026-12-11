import { existsSync } from 'node:fs';
import sharp from 'sharp';
import { one, type Sql } from './db.js';
import type { Ctx } from './context.js';
import { burstFraNavn, dHash, grupper, kameraNokkel, lesVektor, skarphet, velgForside, type StabelKandidat } from './stablerLogikk.js';

/**
 * Stabler i databasen (tabellen `stacks`, `assets.stack_id`). Reglene for hva som er likt står i stablerLogikk.ts.
 *
 * Jobben «stack» kjøres for hvert nytt bilde (etter miniatyrene og CLIP) og for hele biblioteket fra Administrasjon:
 * den regner dHash og skarphet av forhåndsvisningen, ser på bildene tatt ±10 minutter rundt, og legger bildet i samme
 * stabel som de like naboene. Jobben legger bare til: den tar aldri bilder ut av en stabel, rører ikke stabler brukeren
 * har laget selv, og legger ikke inn igjen bilder brukeren har tatt ut. Ingen bilder endres eller slettes.
 */

const VINDU = '10 minutes';

/** dHash og skarphet av en bildefil (forhåndsvisningen). */
export async function analyserBilde(path: string): Promise<{ hash: string; skarphet: number }> {
  const gra = async (w: number, h: number, fit: 'fill' | 'inside') => {
    const r = await sharp(path, { failOn: 'none' }).rotate().resize(w, h, { fit }).toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
    const ch = r.info.channels;
    if (ch === 1) return { px: r.data, w: r.info.width, h: r.info.height };
    const px = new Uint8Array(r.info.width * r.info.height);
    for (let i = 0; i < px.length; i++) px[i] = r.data[i * ch];
    return { px, w: r.info.width, h: r.info.height };
  };
  const liten = await gra(9, 8, 'fill');
  const stor = await gra(512, 512, 'inside');
  return { hash: dHash(liten.px), skarphet: Math.round(skarphet(stor.px, stor.w, stor.h) * 100) / 100 };
}

interface KandidatRad {
  id: string;
  taken_at: Date | string | null;
  camera_make: string | null;
  camera_model: string | null;
  folder_id: string | null;
  burst_id: string | null;
  original_name: string | null;
  stack_hash: string | null;
  sharpness: number | null;
  width: number | null;
  height: number | null;
  is_favorite: boolean;
  clip: string | null;
}

function tilKandidat(r: KandidatRad): StabelKandidat {
  return {
    id: r.id,
    tid: r.taken_at ? new Date(r.taken_at).getTime() : NaN,
    kamera: kameraNokkel(r.camera_make, r.camera_model, r.folder_id),
    burst: r.burst_id ? `${r.folder_id ?? ''}|${r.burst_id}` : burstFraNavn(r.original_name),
    clip: lesVektor(r.clip),
    hash: r.stack_hash,
    forhold: r.width && r.height ? r.width / r.height : null,
    skarphet: r.sharpness,
    favoritt: r.is_favorite,
  };
}

const KANDIDAT_KOLONNER = `a.id, a.taken_at, a.camera_make, a.camera_model, a.folder_id, a.burst_id, a.original_name, a.stack_hash,
  a.sharpness, a.width, a.height, a.is_favorite, ce.embedding::text AS clip`;

/** Jobben «stack» for ett bilde. */
export async function stabelJobb(ctx: Ctx, assetId: string): Promise<void> {
  const { sql } = ctx;
  const a = await one<{ id: string; owner_id: string; type: string; is_trashed: boolean; taken_at: Date | null; folder_id: string | null; stack_hash: string | null }>(
    sql,
    'SELECT id, owner_id, type, is_trashed, taken_at, folder_id, stack_hash FROM assets WHERE id = $1',
    [assetId],
  );
  if (!a || a.type !== 'image' || a.is_trashed) return;
  // Hash og skarphet regnes én gang (forhåndsvisningen endres ikke).
  if (!a.stack_hash) {
    const f = await one<{ path: string }>(sql, `SELECT path FROM asset_files WHERE asset_id = $1 AND kind IN ('preview', 'thumb') ORDER BY kind = 'preview' DESC LIMIT 1`, [a.id]);
    if (!f || !existsSync(f.path)) {
      await ctx.jobs.enqueue('thumbnail', a.id, undefined, 5);
      throw new Error('Forhåndsvisningen mangler ennå');
    }
    const r = await analyserBilde(f.path);
    await sql.query('UPDATE assets SET stack_hash = $2, sharpness = $3 WHERE id = $1', [a.id, r.hash, r.skarphet]);
  }
  if (!a.taken_at) return;
  // Naboene: samme eier og mappe, tatt like før eller etter. Bilder i en stabel brukeren har laget, og bilder brukeren
  // har tatt ut av en stabel, er ikke med.
  const rader = await sql.query<KandidatRad>(
    `SELECT ${KANDIDAT_KOLONNER} FROM assets a
       LEFT JOIN stacks s ON s.id = a.stack_id
       LEFT JOIN clip_embeddings ce ON ce.asset_id = a.id
      WHERE a.owner_id = $1 AND a.type = 'image' AND NOT a.is_trashed AND a.stack_left_at IS NULL
        AND a.folder_id IS NOT DISTINCT FROM $2::uuid
        AND a.taken_at BETWEEN $3::timestamptz - interval '${VINDU}' AND $3::timestamptz + interval '${VINDU}'
        AND (s.id IS NULL OR s.source <> 'user')`,
    [a.owner_id, a.folder_id, a.taken_at],
  );
  const gruppe = grupper(rader.map(tilKandidat)).find((g) => g.includes(a.id));
  if (gruppe) await slaSammenAuto(sql, a.owner_id, gruppe);
}

/** Lås per eier, så to arbeidere ikke lager hver sin stabel av de samme bildene (PGlite har bare én forbindelse). */
async function laas(q: Sql, ownerId: string) {
  if (q.kind === 'pg') await q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`stabler:${ownerId}`]);
}

/** Legg bildene i én automatisk stabel. Finnes det stabler blant dem fra før, slås de sammen. */
export async function slaSammenAuto(sql: Sql, ownerId: string, ids: string[]): Promise<string | null> {
  return sql.tx(async (q) => {
    await laas(q, ownerId);
    const rader = await q.query<{ id: string; stack_id: string | null; source: string | null }>(
      `SELECT a.id, a.stack_id, s.source FROM assets a LEFT JOIN stacks s ON s.id = a.stack_id
        WHERE a.id = ANY($1::uuid[]) AND a.owner_id = $2 AND a.stack_left_at IS NULL`,
      [ids, ownerId],
    );
    const med = rader.filter((r) => r.source !== 'user');
    if (med.length < 2) return null;
    const fra = [...new Set(med.map((r) => r.stack_id).filter((x): x is string => Boolean(x)))];
    // Allerede samlet i én stabel: ingenting å gjøre.
    if (fra.length === 1 && med.every((r) => r.stack_id === fra[0])) return fra[0];
    const id = fra[0] ?? (await q.query<{ id: string }>(`INSERT INTO stacks (owner_id, source) VALUES ($1, 'auto') RETURNING id`, [ownerId]))[0].id;
    const andre = fra.slice(1);
    if (andre.length) {
      await q.query('UPDATE assets SET stack_id = $1 WHERE stack_id = ANY($2::uuid[])', [id, andre]);
      await q.query('DELETE FROM stacks WHERE id = ANY($1::uuid[])', [andre]);
    }
    await q.query('UPDATE assets SET stack_id = $1 WHERE id = ANY($2::uuid[])', [id, med.map((r) => r.id)]);
    await oppdaterForside(q, id);
    return id;
  });
}

/**
 * Sjekk forsidebildet i en stabel: det skal være et synlig bilde (ikke i papirkurven, ikke arkivert, ikke borte).
 * Har brukeren valgt det selv og det fortsatt er synlig, beholdes det. Ellers velges det beste (stablerLogikk).
 * En stabel uten bilder fjernes; med `opplos` fjernes også en stabel med bare ett bilde igjen.
 */
export async function oppdaterForside(q: Sql, stackId: string, opts: { opplos?: boolean } = {}) {
  const s = await one<{ cover_asset_id: string | null; cover_chosen: boolean }>(q, 'SELECT cover_asset_id, cover_chosen FROM stacks WHERE id = $1', [stackId]);
  if (!s) return;
  const rader = await q.query<KandidatRad & { synlig: boolean }>(
    `SELECT ${KANDIDAT_KOLONNER}, (NOT a.is_trashed AND NOT a.is_archived AND NOT a.is_offline) AS synlig
       FROM assets a LEFT JOIN clip_embeddings ce ON false WHERE a.stack_id = $1`,
    [stackId],
  );
  if (rader.length === 0 || (opts.opplos && rader.length < 2)) {
    await q.query('UPDATE assets SET stack_id = NULL WHERE stack_id = $1', [stackId]);
    await q.query('DELETE FROM stacks WHERE id = $1', [stackId]);
    return;
  }
  const synlige = rader.filter((r) => r.synlig);
  const beholdes = s.cover_chosen && synlige.some((r) => r.id === s.cover_asset_id);
  if (beholdes) return;
  const forside = velgForside((synlige.length ? synlige : rader).map(tilKandidat));
  if (forside !== s.cover_asset_id || s.cover_chosen) {
    await q.query('UPDATE stacks SET cover_asset_id = $2, cover_chosen = false, updated_at = now() WHERE id = $1', [stackId, forside]);
  }
}

/** Etter papirkurv, gjenoppretting, arkivering og sletting: rett opp forsidebildene i stablene bildene er med i. */
export async function ryddStabler(sql: Sql, assetIds: string[], stackIds: string[] = []) {
  const ids = new Set(stackIds);
  if (assetIds.length) {
    const r = await sql.query<{ stack_id: string }>('SELECT DISTINCT stack_id FROM assets WHERE id = ANY($1::uuid[]) AND stack_id IS NOT NULL', [assetIds]);
    for (const x of r) ids.add(x.stack_id);
  }
  for (const id of ids) await oppdaterForside(sql, id);
}

/** Stablene bildene er med i (før de slettes for godt). */
export async function stablerFor(sql: Sql, assetIds: string[]): Promise<string[]> {
  if (!assetIds.length) return [];
  const r = await sql.query<{ stack_id: string }>('SELECT DISTINCT stack_id FROM assets WHERE id = ANY($1::uuid[]) AND stack_id IS NOT NULL', [assetIds]);
  return r.map((x) => x.stack_id);
}

/**
 * «Slå sammen» for hand: bildene (og hele stablene de er med i) blir én stabel som jobben ikke rører.
 * Gir stabelens ID, eller null hvis det er færre enn to bilder.
 */
export async function lagStabel(sql: Sql, ownerId: string, ids: string[], forside?: string | null): Promise<string | null> {
  return sql.tx(async (q) => {
    await laas(q, ownerId);
    const rader = await q.query<{ id: string; stack_id: string | null }>(
      `SELECT id, stack_id FROM assets WHERE owner_id = $2 AND type = 'image' AND NOT is_trashed
          AND (id = ANY($1::uuid[]) OR stack_id IN (SELECT stack_id FROM assets WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND stack_id IS NOT NULL))`,
      [ids, ownerId],
    );
    if (rader.length < 2) return null;
    const gamle = [...new Set(rader.map((r) => r.stack_id).filter((x): x is string => Boolean(x)))];
    const [ny] = await q.query<{ id: string }>(`INSERT INTO stacks (owner_id, source) VALUES ($1, 'user') RETURNING id`, [ownerId]);
    await q.query('UPDATE assets SET stack_id = $1 WHERE id = ANY($2::uuid[])', [ny.id, rader.map((r) => r.id)]);
    if (gamle.length) await q.query('DELETE FROM stacks WHERE id = ANY($1::uuid[])', [gamle]);
    if (forside && rader.some((r) => r.id === forside)) {
      await q.query('UPDATE stacks SET cover_asset_id = $2, cover_chosen = true WHERE id = $1', [ny.id, forside]);
    } else await oppdaterForside(q, ny.id);
    return ny.id;
  });
}

/** «Ta ut av stabel»: bildene går tilbake til tidslinjen, og jobben legger dem ikke inn igjen. */
export async function taUt(sql: Sql, stackId: string, ids: string[]) {
  await sql.tx(async (q) => {
    await q.query('UPDATE assets SET stack_id = NULL, stack_left_at = now() WHERE stack_id = $1 AND id = ANY($2::uuid[])', [stackId, ids]);
    await oppdaterForside(q, stackId, { opplos: true });
  });
}

/** «Løs opp stabel»: alle bildene vises hver for seg igjen. */
export async function losOpp(sql: Sql, stackId: string) {
  await sql.tx(async (q) => {
    await q.query('UPDATE assets SET stack_id = NULL, stack_left_at = now() WHERE stack_id = $1', [stackId]);
    await q.query('DELETE FROM stacks WHERE id = $1', [stackId]);
  });
}

/** «Velg som forsidebilde». */
export async function settForside(sql: Sql, stackId: string, assetId: string): Promise<boolean> {
  const r = await sql.query(
    `UPDATE stacks SET cover_asset_id = $2, cover_chosen = true, updated_at = now()
      WHERE id = $1 AND EXISTS (SELECT 1 FROM assets WHERE id = $2 AND stack_id = $1) RETURNING id`,
    [stackId, assetId],
  );
  return r.length > 0;
}

/**
 * Stabler fra Immich-importen: bildet legges i stabelen med samme Immich-ID (hos samme eier). Er bildet tatt ut av
 * en stabel her, eller ligger det i en stabel brukeren har laget, får det være.
 */
export async function koblImmichStabel(sql: Sql, assetId: string, immichStackId: string, primaryAssetId?: string | null, immichAssetId?: string) {
  await sql.tx(async (q) => {
    const a = await one<{ owner_id: string; stack_left_at: Date | null; source: string | null }>(
      q,
      'SELECT a.owner_id, a.stack_left_at, s.source FROM assets a LEFT JOIN stacks s ON s.id = a.stack_id WHERE a.id = $1',
      [assetId],
    );
    if (!a || a.stack_left_at || a.source === 'user') return;
    await laas(q, a.owner_id);
    const [s] = await q.query<{ id: string }>(
      `INSERT INTO stacks (owner_id, source, immich_id) VALUES ($1, 'immich', $2)
       ON CONFLICT (owner_id, immich_id) WHERE immich_id IS NOT NULL DO UPDATE SET updated_at = now() RETURNING id`,
      [a.owner_id, immichStackId],
    );
    await q.query('UPDATE assets SET stack_id = $2 WHERE id = $1', [assetId, s.id]);
    if (primaryAssetId && immichAssetId && primaryAssetId === immichAssetId) {
      await q.query('UPDATE stacks SET cover_asset_id = $2, cover_chosen = true WHERE id = $1', [s.id, assetId]);
    } else await oppdaterForside(q, s.id);
  });
}
