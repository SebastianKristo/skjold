import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { LIST_COLUMNS, VISIBLE_ANYWHERE, serializeAsset } from '../assets.js';
import { HttpError, isUuid, needUuid, requireUser, sendFile, uuidList } from '../http.js';
import { mergePeople, refreshCover } from '../faces.js';
import { LOCAL } from './assets.js';
import { LINKED_USER, syncPersonShare } from '../personSkjold.js';

export const PEOPLE_LIST = `p.id, p.folder_id, p.name, p.birth_date, p.is_hidden, p.cover_face_id, p.created_at, p.updated_at,
  (SELECT (count(*) FILTER (WHERE f.video_ms IS NULL) + count(DISTINCT f.asset_id) FILTER (WHERE f.video_ms IS NOT NULL))::int FROM faces f JOIN assets a ON a.id = f.asset_id WHERE f.person_id = p.id AND NOT a.is_trashed) AS face_count,
  (SELECT count(DISTINCT f.asset_id)::int FROM faces f JOIN assets a ON a.id = f.asset_id WHERE f.person_id = p.id AND NOT a.is_trashed) AS asset_count,
  (SELECT f.asset_id FROM faces f WHERE f.id = p.cover_face_id) AS cover_asset_id,
  p.skjold_sub, p.skjold_name, p.skjold_email, p.skjold_picture, p.use_avatar, p.share_photos,
  (p.skjold_sub IS NOT NULL OR p.user_id IS NOT NULL) AS skjold_linked,
  ${LINKED_USER()} AS linked_user_id,
  COALESCE(${LINKED_USER()} = p.owner_id, false) AS is_me`;

/** Søk i personer: navnet, og navnet og e-posten til Skjold-kontoen. `$n` er mønsteret (`%tekst%`). */
export const PERSON_MATCH = (pe: string, like: string) =>
  `(${pe}.name ILIKE ${like} OR ${pe}.skjold_name ILIKE ${like} OR ${pe}.skjold_email ILIKE ${like})`;

/** En Skjold-konto som kan kobles til en person (GET /api/people/:id/kandidater). */
export interface Kandidat {
  sub: string | null;
  user_id: string | null;
  name: string;
  email: string;
  picture: string | null;
  has_user: boolean;
  source: 'cloud' | 'server';
  is_me: boolean;
  /** Personen kontoen allerede er koblet til i dette biblioteket. */
  person: { id: string; name: string | null } | null;
}

const likeOf = (t: string) => `%${t.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function peopleRoutes(f: FastifyInstance, app: App) {
  const { sql, storage } = app.ctx;

  /** Personen, hvis den er brukerens. En person i en låst mappe krever opplåsingsnøkkelen (folders.ts). */
  async function person(req: FastifyRequest, userId: string, id: string) {
    if (!isUuid(id)) throw new HttpError(404, 'Finner ikke personen');
    const p = await one(sql, `SELECT ${PEOPLE_LIST} FROM people p WHERE p.id = $1 AND p.owner_id = $2`, [id, userId]);
    if (!p) throw new HttpError(404, 'Finner ikke personen');
    await app.laas.krev(req, p.folder_id);
    return p;
  }

  f.get('/api/people', async (req) => {
    const u = requireUser(req);
    const q = req.query as { with_hidden?: string; min_faces?: string; q?: string };
    const text = (q.q ?? '').trim();
    const vals: unknown[] = [u.id, Math.max(1, Number(q.min_faces ?? 1) || 1)];
    if (text) vals.push(likeOf(text));
    const rows = await sql.query(
      `SELECT * FROM (SELECT ${PEOPLE_LIST} FROM people p WHERE p.owner_id = $1 AND p.folder_id IS NULL ${q.with_hidden === 'true' ? '' : 'AND NOT p.is_hidden'}
                      ${text ? `AND ${PERSON_MATCH('p', '$3')}` : ''}) x
        WHERE face_count >= $2
        ORDER BY is_me DESC, (name IS NULL OR name = ''), face_count DESC, name`,
      vals,
    );
    return rows;
  });

  f.get('/api/people/:id', async (req) => person(req, requireUser(req).id, (req.params as { id: string }).id));

  f.patch('/api/people/:id', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(req, u.id, id);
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
    // Navnet på det automatiske albumet følger personen.
    if (b.name !== undefined) await syncPersonShare(sql, id);
    return person(req, u.id, id);
  });

  f.post('/api/people/:id/merge', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(req, u.id, id);
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    await moveLinkOnMerge(u.id, id, ids);
    await mergePeople(sql, u.id, id, ids);
    await syncPersonShare(sql, id);
    return person(req, u.id, id);
  });

  f.get('/api/people/:id/assets', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(req, u.id, id);
    const rows = await sql.query(
      // En person i en avlukket mappe viser bildene i mappa; en vanlig person bare bildene i biblioteket.
      `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $2 AND ${VISIBLE_ANYWHERE}
          AND a.folder_id IS NOT DISTINCT FROM (SELECT folder_id FROM people WHERE id = $1)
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
    const p = await person(req, u.id, id);
    if (!p.cover_face_id) await refreshCover(sql, id);
    const face = await one<{ id: string; asset_id: string; x1: number; y1: number; x2: number; y2: number; path: string | null }>(
      sql,
      `SELECT f.id, f.asset_id, f.x1, f.y1, f.x2, f.y2, af.path FROM people p JOIN faces f ON f.id = p.cover_face_id
         LEFT JOIN asset_files af ON af.asset_id = f.asset_id AND af.kind = 'preview' WHERE p.id = $1`,
      [id],
    );
    // Eieren kan velge profilbildet fra Skjold-kontoen som omslag.
    if (p.use_avatar && typeof p.skjold_picture === 'string' && /^https?:\/\//i.test(p.skjold_picture)) {
      return reply.header('cache-control', 'private, max-age=300').redirect(p.skjold_picture, 302);
    }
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

  // ---------- Skjold-kontoer ----------

  /**
   * Kontoene som kan kobles til personen: medlemmene av serveren i Skjold Cloud (når serveren er koblet) og brukerne
   * her. Bare eieren av biblioteket ser lista (personene er alltid eierens), og e-posten vises bare her.
   */
  async function kandidater(userId: string): Promise<{ cloud: boolean; cloud_error: string | null; candidates: Kandidat[] }> {
    let members: Awaited<ReturnType<typeof app.cloud.members>> = [];
    let cloud = false;
    let cloudError: string | null = null;
    try {
      members = await app.cloud.members();
      cloud = true;
    } catch (e) {
      const msg = (e as Error).message;
      if (!/ikke koblet/i.test(msg)) cloudError = msg;
    }
    const users = await sql.query<{ id: string; name: string; email: string; avatar_url: string | null; skjold_sub: string | null }>(
      'SELECT id, name, email, avatar_url, skjold_sub FROM users WHERE NOT is_disabled ORDER BY name, email',
    );
    const linked = await sql.query<{ id: string; name: string | null; skjold_sub: string | null; uid: string | null }>(
      `SELECT p.id, p.name, p.skjold_sub, ${LINKED_USER()} AS uid FROM people p
        WHERE p.owner_id = $1 AND (p.skjold_sub IS NOT NULL OR p.user_id IS NOT NULL)`,
      [userId],
    );
    const personFor = (sub: string | null, uid: string | null) => {
      const p = linked.find((x) => (sub && x.skjold_sub === sub) || (uid && x.uid === uid));
      return p ? { id: p.id, name: p.name } : null;
    };
    const out: Kandidat[] = [];
    const usedUsers = new Set<string>();
    for (const m of members) {
      const user = users.find((x) => x.skjold_sub === m.sub) ?? (m.email ? users.find((x) => !x.skjold_sub && x.email.toLowerCase() === m.email!.toLowerCase()) : undefined);
      if (user) usedUsers.add(user.id);
      out.push({
        sub: m.sub,
        user_id: user?.id ?? null,
        name: m.name || user?.name || '',
        email: m.email || user?.email || '',
        picture: m.picture ?? user?.avatar_url ?? null,
        has_user: Boolean(user),
        source: 'cloud',
        is_me: user?.id === userId,
        person: personFor(m.sub, user?.id ?? null),
      });
    }
    for (const x of users) {
      if (usedUsers.has(x.id)) continue;
      out.push({
        sub: x.skjold_sub,
        user_id: x.id,
        name: x.name,
        email: x.email,
        picture: x.avatar_url,
        has_user: true,
        source: 'server',
        is_me: x.id === userId,
        person: personFor(x.skjold_sub, x.id),
      });
    }
    out.sort((a, b) => Number(b.is_me) - Number(a.is_me) || (a.name || a.email).localeCompare(b.name || b.email, 'nb'));
    return { cloud, cloud_error: cloudError, candidates: out };
  }

  f.get('/api/people/:id/kandidater', async (req) => {
    const u = requireUser(req);
    await person(req, u.id, (req.params as { id: string }).id);
    const r = await kandidater(u.id);
    const text = String((req.query as { q?: string }).q ?? '').trim().toLowerCase();
    if (text) r.candidates = r.candidates.filter((c) => c.name.toLowerCase().includes(text) || c.email.toLowerCase().includes(text));
    return r;
  });

  /**
   * Koble personen til en Skjold-konto ({sub} fra Skjold Cloud, eller {user_id} for en bruker her), og/eller endre valgene:
   * `share_photos` (del bildene av personen med personen) og `use_avatar` (Skjold-profilbildet som omslag).
   * Bytter personen konto, slås delingen av: den må være et aktivt valg for hver konto.
   */
  f.put('/api/people/:id/skjold', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const p = await person(req, u.id, id);
    const b = (req.body ?? {}) as { sub?: string; user_id?: string; share_photos?: boolean; use_avatar?: boolean };
    if (p.folder_id && b.share_photos) throw new HttpError(400, 'Bildene i en avlukket mappe kan ikke deles');
    if (b.sub !== undefined || b.user_id !== undefined) {
      const { candidates } = await kandidater(u.id);
      const c = b.sub
        ? candidates.find((x) => x.sub === String(b.sub))
        : candidates.find((x) => x.user_id === String(b.user_id ?? ''));
      if (!c) throw new HttpError(400, 'Fant ingen Skjold-konto med den ID-en');
      if (c.person && c.person.id !== id) {
        throw new HttpError(409, `${c.name || c.email} er allerede koblet til ${c.person.name || 'en annen person'}`);
      }
      const same = (c.sub && c.sub === p.skjold_sub) || (c.user_id && c.user_id === p.linked_user_id);
      try {
        await sql.query(
          `UPDATE people SET skjold_sub = $2, user_id = $3, skjold_name = NULLIF($4, ''), skjold_email = NULLIF($5, ''), skjold_picture = $6,
                  name = COALESCE(NULLIF(name, ''), NULLIF($4, '')),
                  share_photos = CASE WHEN $7 THEN share_photos ELSE false END, updated_at = now()
            WHERE id = $1`,
          [id, c.sub, c.user_id, c.name, c.email, c.picture, Boolean(same)],
        );
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new HttpError(409, `${c.name || c.email} er allerede koblet til en annen person`);
        throw e;
      }
    }
    const now = await person(req, u.id, id);
    if (typeof b.use_avatar === 'boolean') {
      if (b.use_avatar && !now.skjold_picture) throw new HttpError(400, 'Kontoen har ikke noe profilbilde');
      await sql.query('UPDATE people SET use_avatar = $2, updated_at = now() WHERE id = $1', [id, b.use_avatar]);
    }
    if (typeof b.share_photos === 'boolean') {
      if (b.share_photos) {
        if (!now.skjold_linked) throw new HttpError(400, 'Koble personen til en Skjold-konto først');
        if (now.is_me) throw new HttpError(400, 'Dette er deg. Bildene er allerede dine.');
        if (!now.linked_user_id) throw new HttpError(400, `${now.skjold_name || 'Personen'} har ingen bruker på denne serveren ennå`);
      }
      await sql.query('UPDATE people SET share_photos = $2, updated_at = now() WHERE id = $1', [id, b.share_photos]);
    }
    await syncPersonShare(sql, id);
    return person(req, u.id, id);
  });

  /** Fjern koblingen. Det automatiske albumet slettes (bildene beholdes). */
  f.delete('/api/people/:id/skjold', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    await person(req, u.id, id);
    await sql.query(
      `UPDATE people SET skjold_sub = NULL, user_id = NULL, skjold_name = NULL, skjold_email = NULL, skjold_picture = NULL,
              use_avatar = false, share_photos = false, updated_at = now() WHERE id = $1`,
      [id],
    );
    await syncPersonShare(sql, id);
    return person(req, u.id, id);
  });

  /** Ved sammenslåing: har målet ingen konto, overtar det koblingen fra den første av de andre som har en. */
  async function moveLinkOnMerge(ownerId: string, target: string, ids: string[]) {
    const t = await one<{ linked: boolean }>(sql, 'SELECT (skjold_sub IS NOT NULL OR user_id IS NOT NULL) AS linked FROM people WHERE id = $1', [target]);
    if (!t || t.linked) return;
    const from = await one<Record<string, any>>(
      sql,
      `SELECT id, skjold_sub, user_id, skjold_name, skjold_email, skjold_picture, use_avatar, share_photos FROM people
        WHERE owner_id = $1 AND id = ANY($2::uuid[]) AND id <> $3 AND (skjold_sub IS NOT NULL OR user_id IS NOT NULL) LIMIT 1`,
      [ownerId, ids, target],
    );
    if (!from) return;
    await sql.tx(async (q) => {
      await q.query('UPDATE people SET skjold_sub = NULL, user_id = NULL, share_photos = false WHERE id = $1', [from.id]);
      await q.query(
        `UPDATE people SET skjold_sub = $2, user_id = $3, skjold_name = $4, skjold_email = $5, skjold_picture = $6, use_avatar = $7,
                share_photos = $8, name = COALESCE(NULLIF(name, ''), $4) WHERE id = $1`,
        [target, from.skjold_sub, from.user_id, from.skjold_name, from.skjold_email, from.skjold_picture, from.use_avatar, from.share_photos],
      );
    });
  }

  /** Flytt et ansikt til en annen person, til en ny person ({person_id: 'new'}), eller fjern det fra personen (null). */
  f.patch('/api/faces/:id', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id, 'ansikt');
    const face = await one<{ id: string; person_id: string | null; folder_id: string | null }>(
      sql,
      'SELECT f.id, f.person_id, a.folder_id FROM faces f JOIN assets a ON a.id = f.asset_id WHERE f.id = $1 AND f.owner_id = $2',
      [id, u.id],
    );
    if (!face) throw new HttpError(404, 'Finner ikke ansiktet');
    await app.laas.krev(req, face.folder_id);
    const b = (req.body ?? {}) as { person_id?: string | null; name?: string };
    let target: string | null = null;
    if (b.person_id === 'new') {
      // Den nye personen hører til samme sted som bildet (biblioteket eller den avlukkede mappa).
      const [p] = await sql.query<{ id: string }>('INSERT INTO people (owner_id, name, folder_id) VALUES ($1, $2, $3) RETURNING id', [u.id, b.name?.trim() || null, face.folder_id]);
      target = p.id;
    } else if (b.person_id) {
      const tp = await person(req, u.id, b.person_id);
      if ((tp.folder_id ?? null) !== (face.folder_id ?? null)) throw new HttpError(400, 'Personen hører til et annet sted enn bildet (biblioteket eller en avlukket mappe)');
      target = b.person_id;
    }
    await sql.query(`UPDATE faces SET person_id = $2, source = CASE WHEN source = 'ml' THEN 'user' ELSE source END WHERE id = $1`, [id, target]);
    if (target) {
      await refreshCover(sql, target);
      await syncPersonShare(sql, target);
    }
    if (face.person_id) {
      await refreshCover(sql, face.person_id);
      await syncPersonShare(sql, face.person_id);
      // En automatisk person uten navn og uten ansikter igjen fjernes.
      await sql.query(`DELETE FROM people p WHERE p.id = $1 AND (p.name IS NULL OR p.name = '') AND NOT EXISTS (SELECT 1 FROM faces WHERE person_id = p.id)`, [face.person_id]);
    }
    return { id, person_id: target };
  });
}
