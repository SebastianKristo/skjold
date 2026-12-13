import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { one, type Sql } from '../db.js';
import { IN_LIBRARY, LIST_COLUMNS, NOT_LIVE_PART, serializeAsset } from '../assets.js';
import { HttpError, baseUrl, isUuid, needUuid, requireUser, sendFile, uuidList } from '../http.js';
import { hashPassword, Innloggingssperre, randomKey, safeEqual, shareAccess, sperretMelding, verifyPassword } from '../auth.js';
import { mimeFor } from '../media/images.js';
import { LOCAL } from './assets.js';

export interface LinkRow {
  id: string;
  key: string;
  owner_id: string;
  album_id: string | null;
  asset_ids: string[] | null;
  description: string;
  password_hash: string | null;
  expires_at: Date | null;
  allow_download: boolean;
  created_at: Date;
  mottaker_epost: string | null;
}

export interface NyLenke {
  album_id?: string;
  asset_ids?: unknown;
  description?: string;
  password?: string;
  expires_at?: string | null;
  allow_download?: boolean;
}

/**
 * Lager en delt lenke for et album eller noen bilder brukeren eier. Bilder i en avlukket mappe deles aldri.
 * `mottaker` er e-posten lenken ble sendt til fra «Del med en person» (brukes til forslag neste gang).
 */
export async function lagDeltLenke(sql: Sql, userId: string, b: NyLenke, mottaker: string | null = null): Promise<LinkRow> {
  let albumId: string | null = null;
  let assetIds: string[] | null = null;
  if (b.album_id) {
    const al = await one(sql, 'SELECT 1 FROM albums WHERE id = $1 AND owner_id = $2', [needUuid(b.album_id), userId]);
    if (!al) throw new HttpError(404, 'Finner ikke albumet');
    albumId = b.album_id;
  } else {
    assetIds = uuidList(b.asset_ids);
    if (!assetIds.length) throw new HttpError(400, 'Velg et album eller minst ett bilde');
    const mine = await sql.query<{ id: string; folder_id: string | null }>('SELECT id, folder_id FROM assets WHERE id = ANY($1::uuid[]) AND owner_id = $2', [assetIds, userId]);
    if (mine.length !== new Set(assetIds).size) throw new HttpError(404, 'Du kan bare dele dine egne bilder');
    if (mine.some((r) => r.folder_id)) throw new HttpError(400, 'Bilder i en avlukket mappe kan ikke deles. Flytt dem til biblioteket først.');
  }
  let expires: Date | null = null;
  if (b.expires_at) {
    expires = new Date(b.expires_at);
    if (!Number.isFinite(expires.getTime())) throw new HttpError(400, 'Ugyldig utløpsdato');
  }
  const [l] = await sql.query<LinkRow>(
    `INSERT INTO shared_links (key, owner_id, album_id, asset_ids, description, password_hash, expires_at, allow_download, mottaker_epost)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
    [randomKey(18), userId, albumId, assetIds, String(b.description ?? ''), b.password ? await hashPassword(String(b.password)) : null, expires, b.allow_download !== false, mottaker],
  );
  return l;
}

/** Lenken slik API-et viser den. */
export const lenkeVisning = (base: string, l: LinkRow) => ({
  id: l.id,
  key: l.key,
  url: `${base}/s/${l.key}`,
  album_id: l.album_id,
  asset_ids: l.asset_ids,
  description: l.description,
  has_password: Boolean(l.password_hash),
  expires_at: l.expires_at,
  allow_download: l.allow_download,
  created_at: l.created_at,
});

export function sharedRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;
  const sperre = new Innloggingssperre({ hva: 'delt lenke', logg: (m) => ctx.log.warn(m) });

  const view = (req: FastifyRequest, l: LinkRow) => lenkeVisning(baseUrl(req, app.cloud.publicUrl()), l);

  f.get('/api/shared-links', async (req) => {
    const u = requireUser(req);
    const rows = await sql.query<LinkRow>('SELECT * FROM shared_links WHERE owner_id = $1 ORDER BY created_at DESC', [u.id]);
    return rows.map((l) => view(req, l));
  });

  f.post('/api/shared-links', async (req) => {
    const u = requireUser(req);
    return view(req, await lagDeltLenke(sql, u.id, (req.body ?? {}) as NyLenke));
  });

  f.delete('/api/shared-links/:id', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id);
    await sql.query('DELETE FROM shared_links WHERE id = $1 AND owner_id = $2', [id, u.id]);
    return { ok: true };
  });

  // ---------- offentlig ----------
  async function link(key: string): Promise<LinkRow> {
    // Lenker fra en deaktivert bruker virker ikke (samme svar som en slettet lenke). De virker igjen når brukeren aktiveres.
    const l = await one<LinkRow>(sql, 'SELECT l.* FROM shared_links l JOIN users u ON u.id = l.owner_id WHERE l.key = $1 AND NOT u.is_disabled', [key]);
    if (!l) throw new HttpError(404, 'Lenken finnes ikke');
    if (l.expires_at && new Date(l.expires_at).getTime() < Date.now()) throw new HttpError(410, 'Lenken er utløpt');
    return l;
  }

  const sharedAssetIds = async (l: LinkRow): Promise<string[]> => {
    if (l.album_id) {
      const rows = await sql.query<{ asset_id: string }>(
        `SELECT aa.asset_id FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = $1 AND NOT a.is_trashed AND ${IN_LIBRARY}`,
        [l.album_id],
      );
      return rows.map((r) => r.asset_id);
    }
    // Lenker med enkeltbilder: bilder som er flyttet til en avlukket mappe eller i papirkurven etterpå, deles ikke lenger.
    if (!l.asset_ids?.length) return [];
    const rows = await sql.query<{ id: string }>(`SELECT a.id FROM assets a WHERE a.id = ANY($1::uuid[]) AND NOT a.is_trashed AND ${IN_LIBRARY}`, [l.asset_ids]);
    return rows.map((r) => r.id);
  };

  /** Passordet sendes som ?password= eller header x-share-password. Svaret har `access` til bildeadressene. */
  f.get('/api/shared/:key', async (req) => {
    const key = (req.params as { key: string }).key;
    const l = await link(key);
    const q = req.query as { password?: string; access?: string };
    const given = String(req.headers['x-share-password'] ?? q.password ?? '');
    const access = shareAccess(ctx.secret, l.key, l.password_hash);
    if (l.password_hash && !(q.access && safeEqual(q.access, access))) {
      const nøkkel = `lenke:${l.id}`;
      const vent = sperre.vent(req.ip, nøkkel);
      if (vent > 0) throw new HttpError(429, sperretMelding(vent), { password_required: true, retry_after: Math.ceil(vent / 1000) });
      const ok = given && (await verifyPassword(l.password_hash, given));
      if (!ok) {
        if (given) sperre.feilet(req.ip, nøkkel);
        throw new HttpError(401, given ? 'Feil passord' : 'Lenken er beskyttet med passord', { password_required: true });
      }
      sperre.lyktes(req.ip, nøkkel);
    }
    const ids = await sharedAssetIds(l);
    const assets = await sql.query(
      `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.id = ANY($1::uuid[]) AND NOT a.is_trashed AND ${IN_LIBRARY} AND ${NOT_LIVE_PART} ORDER BY ${LOCAL} DESC`,
      [ids],
    );
    const album = l.album_id ? await one(sql, 'SELECT id, name, description FROM albums WHERE id = $1', [l.album_id]) : null;
    const owner = await one(sql, 'SELECT name FROM users WHERE id = $1', [l.owner_id]);
    return {
      key: l.key,
      description: l.description,
      allow_download: l.allow_download,
      expires_at: l.expires_at,
      owner_name: owner?.name ?? '',
      album,
      access,
      assets: assets.map((a) => {
        const s = serializeAsset(a);
        delete s.owner_id;
        return s;
      }),
    };
  });

  f.get('/api/shared/:key/assets/:id/:kind', async (req, reply) => {
    const { key, id, kind } = req.params as { key: string; id: string; kind: string };
    const l = await link(key);
    if (l.password_hash) {
      const access = String((req.query as { access?: string }).access ?? '');
      if (!safeEqual(access, shareAccess(ctx.secret, l.key, l.password_hash))) throw new HttpError(401, 'Lenken er beskyttet med passord');
    }
    if (!isUuid(id) || !(await sharedAssetIds(l)).includes(id)) throw new HttpError(404, 'Finner ikke bildet');
    const fileOf = async (assetId: string, k: string) => (await one<{ path: string }>(sql, 'SELECT path FROM asset_files WHERE asset_id = $1 AND kind = $2', [assetId, k]))?.path;
    if (kind === 'thumb' || kind === 'preview') {
      const p = (await fileOf(id, kind)) ?? (await fileOf(id, 'thumb'));
      if (!p) throw new HttpError(404, 'Ikke klar ennå');
      return sendFile(req, reply, p, 'image/webp');
    }
    if (kind === 'video') {
      const a = await one<{ type: string; live_photo_video_id: string | null }>(sql, 'SELECT type, live_photo_video_id FROM assets WHERE id = $1', [id]);
      const p = await fileOf(a?.type === 'image' && a.live_photo_video_id ? a.live_photo_video_id : id, 'video_web');
      if (!p) throw new HttpError(404, 'Ikke klar ennå');
      return sendFile(req, reply, p, 'video/mp4');
    }
    if (kind === 'original') {
      if (!l.allow_download) throw new HttpError(403, 'Nedlasting er ikke tillatt for denne lenken');
      const a = (await one<{ original_path: string; original_name: string; mime_type: string | null }>(sql, 'SELECT original_path, original_name, mime_type FROM assets WHERE id = $1', [id]))!;
      return sendFile(req, reply, a.original_path, a.mime_type ?? mimeFor(a.original_name), { download: a.original_name });
    }
    throw new HttpError(404, 'Ukjent filtype');
  });
}
