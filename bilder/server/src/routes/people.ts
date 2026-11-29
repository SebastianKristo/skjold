import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { LIST_COLUMNS, VISIBLE, serializeAsset } from '../assets.js';
import { HttpError, isUuid, needUuid, requireUser, sendFile, uuidList } from '../http.js';
import { mergePeople, refreshCover } from '../faces.js';
import { LOCAL } from './assets.js';

export const PEOPLE_LIST = `p.id, p.name, p.birth_date, p.is_hidden, p.cover_face_id, p.created_at, p.updated_at,
  (SELECT count(*)::int FROM faces f JOIN assets a ON a.id = f.asset_id WHERE f.person_id = p.id AND NOT a.is_trashed) AS face_count,
  (SELECT count(DISTINCT f.asset_id)::int FROM faces f JOIN assets a ON a.id = f.asset_id WHERE f.person_id = p.id AND NOT a.is_trashed) AS asset_count,
  (SELECT f.asset_id FROM faces f WHERE f.id = p.cover_face_id) AS cover_asset_id`;

export function peopleRoutes(f: FastifyInstance, app: App) {
  const { sql, storage } = app.ctx;

  async function person(userId: string, id: string) {
    if (!isUuid(id)) throw new HttpError(404, 'Finner ikke personen');
    const p = await one(sql, `SELECT ${PEOPLE_LIST} FROM people p WHERE p.id = $1 AND p.owner_id = $2`, [id, userId]);
    if (!p) throw new HttpError(404, 'Finner ikke personen');
    return p;
  }

  f.get('/api/people', async (req) => {
    const u = requireUser(req);
    const q = req.query as { with_hidden?: string; min_faces?: string };
    const rows = await sql.query(
      `SELECT * FROM (SELECT ${PEOPLE_LIST} FROM people p WHERE p.owner_id = $1 ${q.with_hidden === 'true' ? '' : 'AND NOT p.is_hidden'}) x
        WHERE face_count >= $2
        ORDER BY (name IS NULL OR name = ''), face_count DESC, name`,
      [u.id, Math.max(1, Number(q.min_faces ?? 1) || 1)],
    );
    return rows;
  });

  f.get('/api/people/:id', async (req) => person(requireUser(req).id, (req.params as { id: string }).id));

  f.patch('/api/people/:id', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(u.id, id);
    const b = (req.body ?? {}) as { name?: string | null; birth_date?: string | null; is_hidden?: boolean; cover_face_id?: string };
    if (b.name !== undefined) await sql.query('UPDATE people SET name = $2 WHERE id = $1', [id, b.name ? String(b.name).trim().slice(0, 100) || null : null]);
    if (b.birth_date !== undefined) {
      if (b.birth_date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(b.birth_date)) throw new HttpError(400, 'Fødselsdato må være på formen 1990-05-17');
      await sql.query('UPDATE people SET birth_date = $2 WHERE id = $1', [id, b.birth_date]);
    }
    if (typeof b.is_hidden === 'boolean') await sql.query('UPDATE people SET is_hidden = $2 WHERE id = $1', [id, b.is_hidden]);
    if (b.cover_face_id !== undefined) {
      const ok = await one(sql, 'SELECT 1 FROM faces WHERE id = $1 AND person_id = $2', [needUuid(b.cover_face_id), id]);
      if (!ok) throw new HttpError(400, 'Omslaget må være et av ansiktene til personen');
      await sql.query('UPDATE people SET cover_face_id = $2 WHERE id = $1', [id, b.cover_face_id]);
    }
    await sql.query('UPDATE people SET updated_at = now() WHERE id = $1', [id]);
    return person(u.id, id);
  });

  f.post('/api/people/:id/merge', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(u.id, id);
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    await mergePeople(sql, u.id, id, ids);
    return person(u.id, id);
  });

  f.get('/api/people/:id/assets', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(u.id, id);
    const rows = await sql.query(
      `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $2 AND ${VISIBLE}
          AND EXISTS (SELECT 1 FROM faces f WHERE f.asset_id = a.id AND f.person_id = $1)
        ORDER BY ${LOCAL} DESC`,
      [id, u.id],
    );
    return rows.map(serializeAsset);
  });

  /** Utsnitt av ansiktet fra forhåndsvisningen, 250 × 250 webp. Lagres så det bare lages én gang. */
  f.get('/api/people/:id/thumb', async (req, reply) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const p = await person(u.id, id);
    if (!p.cover_face_id) await refreshCover(sql, id);
    const face = await one<{ id: string; asset_id: string; x1: number; y1: number; x2: number; y2: number; path: string | null }>(
      sql,
      `SELECT f.id, f.asset_id, f.x1, f.y1, f.x2, f.y2, af.path FROM people p JOIN faces f ON f.id = p.cover_face_id
         LEFT JOIN asset_files af ON af.asset_id = f.asset_id AND af.kind = 'preview' WHERE p.id = $1`,
      [id],
    );
    if (!face?.path || !existsSync(face.path)) throw new HttpError(404, 'Personen har ikke noe bilde ennå');
    const out = join(storage.root, 'thumbs', 'people', id.slice(0, 2), `${id}-${face.id}.webp`);
    if (!existsSync(out)) {
      await mkdir(dirname(out), { recursive: true });
      const meta = await sharp(face.path).metadata();
      const W = meta.width ?? 1;
      const H = meta.height ?? 1;
      // Litt luft rundt ansiktet, og kvadratisk.
      const cx = ((face.x1 + face.x2) / 2) * W;
      const cy = ((face.y1 + face.y2) / 2) * H;
      const side = Math.max((face.x2 - face.x1) * W, (face.y2 - face.y1) * H) * 1.5;
      const left = Math.max(0, Math.round(cx - side / 2));
      const top = Math.max(0, Math.round(cy - side / 2));
      const width = Math.max(1, Math.min(W - left, Math.round(side)));
      const height = Math.max(1, Math.min(H - top, Math.round(side)));
      await sharp(face.path).extract({ left, top, width, height }).resize(250, 250, { fit: 'cover' }).webp({ quality: 80 }).toFile(out);
    }
    return sendFile(req, reply, out, 'image/webp', { cache: 'private, max-age=3600' });
  });

  /** Flytt et ansikt til en annen person, til en ny person ({person_id: 'new'}), eller fjern det fra personen (null). */
  f.patch('/api/faces/:id', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id, 'ansikt');
    const face = await one<{ id: string; person_id: string | null }>(sql, 'SELECT id, person_id FROM faces WHERE id = $1 AND owner_id = $2', [id, u.id]);
    if (!face) throw new HttpError(404, 'Finner ikke ansiktet');
    const b = (req.body ?? {}) as { person_id?: string | null; name?: string };
    let target: string | null = null;
    if (b.person_id === 'new') {
      const [p] = await sql.query<{ id: string }>('INSERT INTO people (owner_id, name) VALUES ($1, $2) RETURNING id', [u.id, b.name?.trim() || null]);
      target = p.id;
    } else if (b.person_id) {
      await person(u.id, b.person_id);
      target = b.person_id;
    }
    await sql.query(`UPDATE faces SET person_id = $2, source = CASE WHEN source = 'ml' THEN 'user' ELSE source END WHERE id = $1`, [id, target]);
    if (target) await refreshCover(sql, target);
    if (face.person_id) {
      await refreshCover(sql, face.person_id);
      // En automatisk person uten navn og uten ansikter igjen fjernes.
      await sql.query(`DELETE FROM people p WHERE p.id = $1 AND (p.name IS NULL OR p.name = '') AND NOT EXISTS (SELECT 1 FROM faces WHERE person_id = p.id)`, [face.person_id]);
    }
    return { id, person_id: target };
  });
}
