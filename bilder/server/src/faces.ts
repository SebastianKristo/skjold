import type { Sql } from './db.js';

/**
 * Klyngedanning av ansikter til personer. Inkrementell, med cosinusavstand i pgvector:
 *
 * 1. Et nytt ansikt ser etter naboer (andre ansikter hos samme eier) med avstand under `maxDistance`.
 * 2. Har en nabo allerede en person, får ansiktet personen til den nærmeste slike naboen.
 * 3. Ellers: er det minst `minFaces` ansikter i nabolaget (ansiktet selv medregnet), lages en ny person,
 *    og alle naboene uten person får den.
 * 4. Ellers venter ansiktet. Det prøves igjen når nye ansikter kommer (de tar det med i sitt nabolag),
 *    eller når jobben «faces» kjøres for manglende.
 *
 * Ansikter brukeren har flyttet selv (source = 'user') endres aldri.
 *
 * Avlukkede mapper: et ansikt ser bare etter naboer i den samme mappa (eller i biblioteket, hvis bildet ligger der),
 * og en ny person hører til den samme mappa (`people.folder_id`). Personene i en mappe blandes aldri med de vanlige.
 */
export interface ClusterOptions {
  maxDistance: number;
  minFaces: number;
}
export const DEFAULT_CLUSTER: ClusterOptions = { maxDistance: 0.5, minFaces: 3 };

export async function assignFace(sql: Sql, faceId: string, opts: ClusterOptions = DEFAULT_CLUSTER): Promise<string | null> {
  return sql.tx(async (q) => {
    const [face] = await q.query<{ id: string; asset_id:string; owner_id: string; person_id: string | null; has: boolean; folder_id: string | null }>(
      `SELECT f.id, f.asset_id, f.owner_id, f.person_id, f.embedding IS NOT NULL AS has, a.folder_id
         FROM faces f JOIN assets a ON a.id = f.asset_id WHERE f.id = $1 FOR UPDATE OF f`,
      [faceId],
    );
    if (!face || face.person_id || !face.has) return face?.person_id ?? null;
    const neighbors = await q.query<{ id: string; asset_id:string; person_id: string | null; d: number }>(
      `SELECT f.id, f.asset_id, f.person_id, f.embedding <=> me.embedding AS d
         FROM faces f JOIN assets fa ON fa.id = f.asset_id, faces me
        WHERE me.id = $1 AND f.owner_id = me.owner_id AND f.id <> me.id AND f.embedding IS NOT NULL
          AND fa.folder_id IS NOT DISTINCT FROM $3::uuid
          AND (f.embedding <=> me.embedding) < $2
        ORDER BY d
        LIMIT 100`,
      [faceId, opts.maxDistance, face.folder_id],
    );
    const withPerson = neighbors.find((n) => n.person_id);
    if (withPerson) {
      await q.query('UPDATE faces SET person_id = $2 WHERE id = $1', [faceId, withPerson.person_id]);
      return withPerson.person_id;
    }
    // Mange scener fra samme video skal ikke opprette en person alene.
    if (new Set([face.asset_id,...neighbors.map(n=>n.asset_id)]).size < opts.minFaces) return null;
    const [p] = await q.query<{ id: string }>('INSERT INTO people (owner_id, folder_id) VALUES ($1, $2) RETURNING id', [face.owner_id, face.folder_id]);
    const ids = [faceId, ...neighbors.map((n) => n.id)];
    await q.query('UPDATE faces SET person_id = $2 WHERE id = ANY($1::uuid[]) AND person_id IS NULL', [ids, p.id]);
    await refreshCover(q, p.id);
    return p.id;
  });
}

/** Velg omslag for personen: ansiktet med høyest sikkerhet og størst boks. */
export async function refreshCover(sql: Sql, personId: string, force = false) {
  await sql.query(
    `UPDATE people p SET cover_face_id = (
        SELECT f.id FROM faces f JOIN assets a ON a.id = f.asset_id
         WHERE f.person_id = p.id AND NOT a.is_trashed
         ORDER BY f.score DESC, (f.x2 - f.x1) * (f.y2 - f.y1) DESC LIMIT 1), updated_at = now()
      WHERE p.id = $1 AND ($2 OR p.cover_face_id IS NULL OR NOT EXISTS (SELECT 1 FROM faces WHERE id = p.cover_face_id AND person_id = p.id))`,
    [personId, force],
  );
}

/** Prøv alle ansikter uten person på nytt (eldste først, så klyngene vokser jevnt). */
export async function clusterPending(sql: Sql, ownerId?: string, opts: ClusterOptions = DEFAULT_CLUSTER): Promise<number> {
  const rows = await sql.query<{ id: string }>(
    `SELECT id FROM faces WHERE person_id IS NULL AND embedding IS NOT NULL AND source <> 'user' ${ownerId ? 'AND owner_id = $1' : ''} ORDER BY created_at, id`,
    ownerId ? [ownerId] : [],
  );
  let n = 0;
  for (const r of rows) if (await assignFace(sql, r.id, opts)) n++;
  return n;
}

/**
 * Start klyngene på nytt: personer uten navn som ble laget automatisk fjernes, og alle ansikter fra ML
 * grupperes igjen. Personer med navn (og ansiktene deres) beholdes.
 */
export async function reclusterAll(sql: Sql, opts: ClusterOptions = DEFAULT_CLUSTER): Promise<number> {
  await sql.query(
    `UPDATE faces SET person_id = NULL WHERE source = 'ml' AND person_id IN (SELECT id FROM people WHERE name IS NULL OR name = '')`,
  );
  await sql.query(`DELETE FROM people p WHERE (name IS NULL OR name = '') AND NOT EXISTS (SELECT 1 FROM faces f WHERE f.person_id = p.id)`);
  return clusterPending(sql, undefined, opts);
}

/**
 * Slå sammen personer: alle ansiktene flyttes til `target`, de andre slettes. Bare personer fra samme sted (biblioteket
 * eller samme avlukkede mappe) slås sammen; de andre hoppes over.
 */
export async function mergePeople(sql: Sql, ownerId: string, target: string, ids: string[]) {
  await sql.tx(async (q) => {
    const same = await q.query<{ id: string }>(
      `SELECT p.id FROM people p, people t WHERE t.id = $1 AND p.id = ANY($2::uuid[]) AND p.id <> t.id AND p.owner_id = $3
          AND p.folder_id IS NOT DISTINCT FROM t.folder_id`,
      [target, ids, ownerId],
    );
    const others = same.map((r) => r.id);
    await q.query('UPDATE faces SET person_id = $1 WHERE person_id = ANY($2::uuid[]) AND owner_id = $3', [target, others, ownerId]);
    await q.query('DELETE FROM people WHERE id = ANY($1::uuid[]) AND owner_id = $2', [others, ownerId]);
    await refreshCover(q, target);
  });
}

/** Overlapp mellom to bokser (0–1). Brukes for å finne igjen Immich-ansikter i ML-svaret. */
export function iou(a: [number, number, number, number], b: [number, number, number, number]): number {
  const x1 = Math.max(a[0], b[0]);
  const y1 = Math.max(a[1], b[1]);
  const x2 = Math.min(a[2], b[2]);
  const y2 = Math.min(a[3], b[3]);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const area = (r: number[]) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
  const u = area(a) + area(b) - inter;
  return u > 0 ? inter / u : 0;
}
