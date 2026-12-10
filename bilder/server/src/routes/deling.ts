import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one, type Sql } from '../db.js';
import { HttpError, isUuid, needUuid, requireUser } from '../http.js';
import { angreRegel, kjorRegel, type Regel } from '../deling.js';

/**
 * Regler for ansiktsbasert automatisk deling (se deling.ts):
 * GET/POST /api/delingsregler, PATCH/DELETE /api/delingsregler/:id, POST /api/delingsregler/:id/kjor og /angre.
 */
export function delingRoutes(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;

  async function egen(userId: string, id: string): Promise<Regel> {
    const r = await one<Regel>(sql, 'SELECT * FROM delingsregler WHERE id = $1 AND owner_id = $2', [needUuid(id, 'regel'), userId]);
    if (!r) throw new HttpError(404, 'Finner ikke regelen');
    return r;
  }

  /** Regelen slik appen viser den: personene, albumet, mottakerne og hvor mange bilder som er delt. */
  async function vis(r: Regel) {
    const personer = await sql.query<{ id: string; name: string | null }>(
      'SELECT id, name FROM people WHERE id = ANY($1::uuid[]) ORDER BY array_position($1::uuid[], id)',
      [r.person_ids],
    );
    const album = r.album_id ? await one<{ id: string; name: string }>(sql, 'SELECT id, name FROM albums WHERE id = $1', [r.album_id]) : null;
    const mottakere = r.album_id
      ? await sql.query('SELECT u.id AS user_id, u.name, u.email, m.role FROM album_members m JOIN users u ON u.id = m.user_id WHERE m.album_id = $1 ORDER BY u.name', [r.album_id])
      : [];
    const delt = r.album_id
      ? (await one<{ n: number }>(
        sql,
        `SELECT count(*)::int AS n FROM delingsregel_bilder d JOIN album_assets aa ON aa.asset_id = d.asset_id AND aa.album_id = $2 AND aa.added_at <= d.delt_at
          JOIN assets a ON a.id = d.asset_id WHERE d.regel_id = $1 AND NOT a.is_trashed`,
        [r.id, r.album_id],
      ))!.n
      : 0;
    const navn = r.name || `Bilder av ${personer.map((p) => p.name?.trim() || 'uten navn').join(r.krav === 'alle' ? ' og ' : ', ')}`;
    return {
      id: r.id,
      name: navn,
      person_ids: r.person_ids,
      personer,
      krav: r.krav,
      album,
      mottakere,
      ta_med_eldre: r.ta_med_eldre,
      pauset: r.pauset,
      delt,
      sist_kjort: r.sist_kjort,
      created_at: r.created_at,
    };
  }

  async function personer(userId: string, v: unknown): Promise<string[]> {
    if (!Array.isArray(v) || !v.length || !v.every(isUuid)) throw new HttpError(400, 'Velg minst én person');
    const ids = [...new Set(v as string[])];
    const rows = await sql.query<{ id: string }>('SELECT id FROM people WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND folder_id IS NULL', [ids, userId]);
    if (rows.length !== ids.length) throw new HttpError(404, 'Finner ikke personen');
    return ids;
  }

  /** Mottakerne legges til som lesere av albumet (de som er der fra før, beholdes). */
  async function leggTilMottakere(q: Sql, ownerId: string, albumId: string, v: unknown) {
    if (v === undefined) return;
    if (!Array.isArray(v)) throw new HttpError(400, 'mottakere må være en liste');
    for (const m of v as unknown[]) {
      const s = typeof m === 'string' ? m : (m as { user_id?: string; email?: string })?.user_id ?? (m as { email?: string })?.email ?? '';
      const u = isUuid(s)
        ? await one<{ id: string }>(q, 'SELECT id FROM users WHERE id = $1 AND NOT is_disabled', [s])
        : await one<{ id: string }>(q, 'SELECT id FROM users WHERE lower(email) = lower($1) AND NOT is_disabled', [String(s)]);
      if (!u) throw new HttpError(400, `Fant ingen bruker ${String(s)}`.trim());
      if (u.id === ownerId) continue;
      await q.query(`INSERT INTO album_members (album_id, user_id, role) VALUES ($1, $2, 'viewer') ON CONFLICT DO NOTHING`, [albumId, u.id]);
    }
  }

  f.get('/api/delingsregler', async (req) => {
    const u = requireUser(req);
    const rows = await sql.query<Regel>('SELECT * FROM delingsregler WHERE owner_id = $1 ORDER BY created_at', [u.id]);
    return Promise.all(rows.map(vis));
  });

  /**
   * Ny regel: {person_ids, krav?: 'noen'|'alle', album_id? | album_navn?, mottakere?: [user_id | e-post], ta_med_eldre?, name?}.
   * Uten album_id lages et nytt album (album_navn, ellers «Bilder av …»). Regelen kjøres med en gang.
   */
  f.post('/api/delingsregler', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const ids = await personer(u.id, b.person_ids);
    const krav = b.krav === 'alle' ? 'alle' : 'noen';
    const regel = await sql.tx(async (q) => {
      let albumId: string;
      let laget = false;
      if (b.album_id !== undefined && b.album_id !== null) {
        const al = await one<{ id: string; person_id: string | null }>(q, 'SELECT id, person_id FROM albums WHERE id = $1 AND owner_id = $2', [needUuid(b.album_id, 'album'), u.id]);
        if (!al) throw new HttpError(404, 'Finner ikke albumet');
        if (al.person_id) throw new HttpError(400, 'Albumet følger en person automatisk. Velg et annet album.');
        albumId = al.id;
      } else {
        const navn = await one<{ n: string }>(q, `SELECT string_agg(COALESCE(NULLIF(trim(name), ''), 'uten navn'), ' og ' ORDER BY array_position($1::uuid[], id)) AS n FROM people WHERE id = ANY($1::uuid[])`, [ids]);
        const name = String(b.album_navn ?? '').trim().slice(0, 200) || `Bilder av ${navn?.n ?? 'personene'}`;
        const [al] = await q.query<{ id: string }>(`INSERT INTO albums (owner_id, name, description) VALUES ($1, $2, 'Deles automatisk med en regel') RETURNING id`, [u.id, name]);
        albumId = al.id;
        laget = true;
      }
      await leggTilMottakere(q, u.id, albumId, b.mottakere);
      const [r] = await q.query<Regel>(
        `INSERT INTO delingsregler (owner_id, name, person_ids, krav, album_id, laget_album, ta_med_eldre)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [u.id, String(b.name ?? '').trim().slice(0, 200), ids, krav, albumId, laget, b.ta_med_eldre !== false],
      );
      return r;
    });
    const lagtTil = await kjorRegel(sql, regel.id);
    return { ...(await vis((await one<Regel>(sql, 'SELECT * FROM delingsregler WHERE id = $1', [regel.id]))!)), lagt_til: lagtTil };
  });

  /** Endre: {pauset?, name?, person_ids?, krav?, mottakere?}. Settes regelen i gang igjen, kjøres den med en gang. */
  f.patch('/api/delingsregler/:id', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const ids = b.person_ids === undefined ? r.person_ids : await personer(u.id, b.person_ids);
    const krav = b.krav === 'alle' || b.krav === 'noen' ? b.krav : r.krav;
    const pauset = typeof b.pauset === 'boolean' ? b.pauset : r.pauset;
    const name = typeof b.name === 'string' ? b.name.trim().slice(0, 200) : r.name;
    await sql.query('UPDATE delingsregler SET person_ids = $2, krav = $3, pauset = $4, name = $5, updated_at = now() WHERE id = $1', [r.id, ids, krav, pauset, name]);
    if (r.album_id && b.mottakere !== undefined) await sql.tx((q) => leggTilMottakere(q, u.id, r.album_id!, b.mottakere));
    const lagtTil = pauset ? 0 : await kjorRegel(sql, r.id);
    return { ...(await vis((await one<Regel>(sql, 'SELECT * FROM delingsregler WHERE id = $1', [r.id]))!)), lagt_til: lagtTil };
  });

  f.post('/api/delingsregler/:id/kjor', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    if (r.pauset) throw new HttpError(400, 'Regelen er på pause');
    if (!r.album_id) throw new HttpError(400, 'Albumet til regelen er slettet');
    return { lagt_til: await kjorRegel(sql, r.id) };
  });

  /** Angre: ta ut bildene regelen har delt, og sett den på pause. */
  f.post('/api/delingsregler/:id/angre', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    return { fjernet: await angreRegel(sql, r.id) };
  });

  /**
   * Slett regelen. Med ?angre=true tas bildene den delte ut først, og et album regelen laget selv slettes hvis det
   * da er tomt. Uten blir albumet og bildene liggende som de er.
   */
  f.delete('/api/delingsregler/:id', async (req) => {
    const u = requireUser(req);
    const r = await egen(u.id, (req.params as { id: string }).id);
    let fjernet = 0;
    if ((req.query as { angre?: string }).angre === 'true') {
      fjernet = await angreRegel(sql, r.id);
      if (r.album_id && r.laget_album) {
        await sql.query('DELETE FROM albums WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM album_assets WHERE album_id = $1)', [r.album_id]);
      }
    }
    await sql.query('DELETE FROM delingsregler WHERE id = $1', [r.id]);
    return { ok: true, fjernet };
  });
}
