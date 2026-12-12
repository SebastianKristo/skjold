import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { IN_LIBRARY, LIST_COLUMNS, NOT_LIVE_PART, serializeAsset } from '../assets.js';
import { HttpError, isUuid, needUuid, requireUser, uuidList } from '../http.js';
import { LOCAL } from './assets.js';
import { SHARED_WITH_ME_NAME, syncPersonShare, syncSharesFor } from '../personSkjold.js';

interface AlbumRow {
  id: string;
  owner_id: string;
  name: string;
  description: string;
  cover_asset_id: string | null;
  created_at: Date;
  updated_at: Date;
  person_id: string | null;
}

/** Det automatiske albumet «Bilder av <navn>» heter «Bilder av deg» for den det er delt med. */
function forViewer<T extends { owner_id: string; person_id?: string | null; name: string }>(al: T, userId: string): T & { person_share: boolean } {
  const personShare = Boolean(al.person_id);
  return { ...al, name: personShare && al.owner_id !== userId ? SHARED_WITH_ME_NAME : al.name, person_share: personShare };
}

export function albumRoutes(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;

  /** Albumet og rollen brukeren har i det ('owner', 'editor', 'viewer'), eller 404. */
  async function access(userId: string, id: string): Promise<{ album: AlbumRow; role: 'owner' | 'editor' | 'viewer' }> {
    if (!isUuid(id)) throw new HttpError(404, 'Finner ikke albumet');
    const r = await one<AlbumRow & { member_role: 'editor' | 'viewer' | null }>(
      sql,
      `SELECT al.*, m.role AS member_role FROM albums al LEFT JOIN album_members m ON m.album_id = al.id AND m.user_id = $2 WHERE al.id = $1`,
      [id, userId],
    );
    if (!r || (r.owner_id !== userId && !r.member_role)) throw new HttpError(404, 'Finner ikke albumet');
    const { member_role, ...album } = r;
    return { album, role: r.owner_id === userId ? 'owner' : member_role! };
  }

  const SUMMARY = `al.id, al.owner_id, al.person_id, al.name, al.description, al.is_private, al.created_at, al.updated_at,
    COALESCE((SELECT c.id FROM assets c WHERE c.id = al.cover_asset_id AND NOT c.is_trashed AND c.folder_id IS NULL), (SELECT aa.asset_id FROM album_assets aa JOIN assets a ON a.id = aa.asset_id
                                  WHERE aa.album_id = al.id AND NOT a.is_trashed AND ${IN_LIBRARY} ORDER BY ${LOCAL} DESC LIMIT 1)) AS cover_asset_id,
    (SELECT count(*)::int FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = al.id AND NOT a.is_trashed AND ${IN_LIBRARY} AND ${NOT_LIVE_PART}) AS asset_count,
    (SELECT min(${LOCAL}) FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = al.id AND NOT a.is_trashed AND ${IN_LIBRARY}) AS start_date,
    (SELECT max(${LOCAL}) FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = al.id AND NOT a.is_trashed AND ${IN_LIBRARY}) AS end_date,
    EXISTS (SELECT 1 FROM album_members m2 WHERE m2.album_id = al.id) AS shared,
    u.name AS owner_name`;

  f.get('/api/albums', async (req) => {
    const u = requireUser(req);
    // De automatiske albumene for personer holdes likt med bildene når lista hentes.
    await syncSharesFor(sql, u.id);
    const rows = await sql.query<AlbumRow>(
      `SELECT ${SUMMARY}, CASE WHEN al.owner_id = $1 THEN 'owner' ELSE m.role END AS role
         FROM albums al JOIN users u ON u.id = al.owner_id
         LEFT JOIN album_members m ON m.album_id = al.id AND m.user_id = $1
        WHERE al.owner_id = $1 OR m.user_id IS NOT NULL
        ORDER BY al.updated_at DESC`,
      [u.id],
    );
    return rows.map((r) => forViewer(r, u.id));
  });

  f.post('/api/albums', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { name?: string; description?: string; asset_ids?: unknown };
    const name = String(b.name ?? '').trim();
    if (!name) throw new HttpError(400, 'Albumet må ha et navn');
    const [al] = await sql.query<AlbumRow>('INSERT INTO albums (owner_id, name, description) VALUES ($1, $2, $3) RETURNING *', [u.id, name.slice(0, 200), String(b.description ?? '')]);
    if (b.asset_ids !== undefined) await addAssets(u.id, al.id, uuidList(b.asset_ids));
    return getAlbum(u.id, al.id);
  });

  async function addAssets(userId: string, albumId: string, ids: string[]) {
    // Bare egne bilder kan legges i et album (eller bilder som allerede er i albumet), og ikke bilder i en avlukket mappe.
    const r = await sql.query<{ asset_id: string }>(
      `INSERT INTO album_assets (album_id, asset_id, added_by)
       SELECT $1, a.id, $3 FROM assets a WHERE a.id = ANY($2::uuid[]) AND a.owner_id = $3 AND ${IN_LIBRARY}
       ON CONFLICT DO NOTHING RETURNING asset_id`,
      [albumId, ids, userId],
    );
    await sql.query('UPDATE albums SET updated_at = now() WHERE id = $1', [albumId]);
    return r.length;
  }

  async function getAlbum(userId: string, id: string) {
    const { album, role } = await access(userId, id);
    if (album.person_id) await syncPersonShare(sql, album.person_id);
    const summary = await one<AlbumRow>(sql, `SELECT ${SUMMARY} FROM albums al JOIN users u ON u.id = al.owner_id WHERE al.id = $1`, [id]);
    const assets = await sql.query(
      `SELECT ${LIST_COLUMNS} FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = $1 AND NOT a.is_trashed AND ${IN_LIBRARY} AND ${NOT_LIVE_PART} ORDER BY ${LOCAL} DESC`,
      [id],
    );
    const members = await sql.query(
      `SELECT u.id AS user_id, u.name, u.email, u.avatar_url, (u.skjold_sub IS NOT NULL) AS skjold, m.role FROM album_members m JOIN users u ON u.id = m.user_id WHERE m.album_id = $1 ORDER BY u.name`,
      [id],
    );
    return { ...forViewer(summary!, userId), role, members, assets: assets.map(serializeAsset) };
  }

  f.get('/api/albums/:id', async (req) => getAlbum(requireUser(req).id, (req.params as { id: string }).id));

  f.patch('/api/albums/:id', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { role } = await access(u.id, id);
    if (role === 'viewer') throw new HttpError(403, 'Du kan bare se dette albumet');
    const b = (req.body ?? {}) as { name?: string; description?: string; cover_asset_id?: string | null; is_private?: boolean };
    // Privat album: vises aldri på skjermspareren «På denne dagen» (skjermsparer.ts). Bare eieren bestemmer.
    if (typeof b.is_private === 'boolean') {
      if (role !== 'owner') throw new HttpError(403, 'Bare eieren kan gjøre albumet privat');
      await sql.query('UPDATE albums SET is_private = $2 WHERE id = $1', [id, b.is_private]);
    }
    if (typeof b.name === 'string' && b.name.trim()) await sql.query('UPDATE albums SET name = $2 WHERE id = $1', [id, b.name.trim().slice(0, 200)]);
    if (typeof b.description === 'string') await sql.query('UPDATE albums SET description = $2 WHERE id = $1', [id, b.description]);
    if (b.cover_asset_id === null) await sql.query('UPDATE albums SET cover_asset_id = NULL WHERE id = $1', [id]);
    else if (b.cover_asset_id !== undefined) {
      const inAlbum = await one(sql, 'SELECT 1 FROM album_assets WHERE album_id = $1 AND asset_id = $2', [id, needUuid(b.cover_asset_id)]);
      if (!inAlbum) throw new HttpError(400, 'Omslaget må være et bilde i albumet');
      await sql.query('UPDATE albums SET cover_asset_id = $2 WHERE id = $1', [id, b.cover_asset_id]);
    }
    await sql.query('UPDATE albums SET updated_at = now() WHERE id = $1', [id]);
    return getAlbum(u.id, id);
  });

  f.delete('/api/albums/:id', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { role } = await access(u.id, id);
    if (role !== 'owner') throw new HttpError(403, 'Bare eieren kan slette albumet');
    // Sletter eieren det automatiske albumet, slås delingen av personen av.
    await sql.query('UPDATE people SET share_photos = false WHERE id = (SELECT person_id FROM albums WHERE id = $1)', [id]);
    await sql.query('DELETE FROM albums WHERE id = $1', [id]);
    return { ok: true };
  });

  f.put('/api/albums/:id/assets', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { album, role } = await access(u.id, id);
    if (role === 'viewer') throw new HttpError(403, 'Du kan bare se dette albumet');
    if (album.person_id) throw new HttpError(400, 'Albumet følger personen automatisk. Endre delingen under Personer.');
    const added = await addAssets(u.id, id, uuidList(((req.body ?? {}) as { ids?: unknown }).ids));
    return { added };
  });

  f.delete('/api/albums/:id/assets', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { album, role } = await access(u.id, id);
    if (role === 'viewer') throw new HttpError(403, 'Du kan bare se dette albumet');
    if (album.person_id) throw new HttpError(400, 'Albumet følger personen automatisk. Endre delingen under Personer.');
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    // Redaktører kan bare ta ut bilder de selv la inn.
    const r = await sql.query(
      `DELETE FROM album_assets WHERE album_id = $1 AND asset_id = ANY($2::uuid[]) AND ($3 OR added_by = $4) RETURNING asset_id`,
      [id, ids, role === 'owner', u.id],
    );
    await sql.query('UPDATE albums SET cover_asset_id = NULL WHERE id = $1 AND cover_asset_id = ANY($2::uuid[])', [id, ids]);
    return { removed: r.length };
  });

  /** Erstatter medlemslisten: {members: [{user_id | email, role: 'viewer'|'editor'}]}. */
  f.put('/api/albums/:id/members', async (req) => {
    const u = requireUser(req);
    const id = (req.params as { id: string }).id;
    const { album, role } = await access(u.id, id);
    if (role !== 'owner') throw new HttpError(403, 'Bare eieren kan dele albumet');
    if (album.person_id) throw new HttpError(400, 'Albumet følger personen automatisk. Endre delingen under Personer.');
    const b = (req.body ?? {}) as { members?: Array<{ user_id?: string; email?: string; role?: string }> };
    if (!Array.isArray(b.members)) throw new HttpError(400, 'members må være en liste');
    const resolved: Array<{ id: string; role: string }> = [];
    for (const m of b.members) {
      const user = m.user_id && isUuid(m.user_id)
        ? await one<{ id: string }>(sql, 'SELECT id FROM users WHERE id = $1', [m.user_id])
        : m.email ? await one<{ id: string }>(sql, 'SELECT id FROM users WHERE lower(email) = lower($1)', [m.email]) : undefined;
      if (!user) throw new HttpError(400, `Fant ingen bruker ${m.email ?? m.user_id ?? ''}`.trim());
      if (user.id === u.id) continue;
      resolved.push({ id: user.id, role: m.role === 'editor' ? 'editor' : 'viewer' });
    }
    await sql.tx(async (q) => {
      await q.query('DELETE FROM album_members WHERE album_id = $1', [id]);
      for (const m of resolved) await q.query('INSERT INTO album_members (album_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING', [id, m.id, m.role]);
    });
    return getAlbum(u.id, id);
  });

  /** Brukerne på serveren (for å velge hvem et album deles med). */
  f.get('/api/users', async (req) => {
    requireUser(req);
    return sql.query('SELECT id, name, email, avatar_url, (skjold_sub IS NOT NULL) AS skjold FROM users WHERE NOT is_disabled ORDER BY name, email');
  });
}
