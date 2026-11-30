import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { LIST_COLUMNS, NOT_LIVE_PART, VISIBLE_ANYWHERE, serializeAsset } from '../assets.js';
import { hashPassword, Innloggingssperre, sperretMelding, verifyPassword } from '../auth.js';
import { HttpError, isUuid, requireUser, uuidList } from '../http.js';
import { deleteFolder, moveAssets, ownFolder, type FolderRow } from '../folders.js';
import { PEOPLE_LIST } from './people.js';
import { LOCAL } from './assets.js';

/**
 * Avlukkede mapper (se folders.ts). Egen adresse (`/api/private-folders`), så de ikke blandes med `/api/folders`,
 * som er mappene bildene ligger i på disken.
 */
export function folderRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;
  const sperre = new Innloggingssperre({ hva: 'avlukket mappe', logg: (m) => ctx.log.warn(m) });

  async function folder(userId: string, id: string): Promise<FolderRow> {
    const fo = isUuid(id) ? await ownFolder(sql, userId, id) : undefined;
    if (!fo) throw new HttpError(404, 'Finner ikke mappa');
    return fo;
  }

  const SUMMARY = `fo.id, fo.name, fo.require_unlock, (fo.pin_hash IS NOT NULL) AS has_pin, fo.created_at, fo.updated_at,
    (SELECT count(*)::int FROM assets a WHERE a.folder_id = fo.id AND ${VISIBLE_ANYWHERE}) AS asset_count,
    -- Omslaget vises ikke for låste mapper (da skal ingenting av innholdet synes før mappa er åpnet).
    CASE WHEN fo.require_unlock THEN NULL ELSE
      (SELECT a.id FROM assets a WHERE a.folder_id = fo.id AND ${VISIBLE_ANYWHERE} ORDER BY ${LOCAL} DESC LIMIT 1) END AS cover_asset_id`;

  const summary = async (id: string) => (await sql.query(`SELECT ${SUMMARY} FROM folders fo WHERE fo.id = $1`, [id]))[0];

  /** Mappene til brukeren (Bibliotek → Mapper). */
  f.get('/api/private-folders', async (req) => {
    const u = requireUser(req);
    return sql.query(`SELECT ${SUMMARY} FROM folders fo WHERE fo.owner_id = $1 ORDER BY lower(fo.name)`, [u.id]);
  });

  const pinProblem = (pin: unknown) => (typeof pin === 'string' && /^\d{4,8}$/.test(pin) ? null : 'PIN-koden må være 4 til 8 sifre');

  /** Ny mappe: {name, require_unlock?, pin?, asset_ids?} (asset_ids flyttes inn med en gang). */
  f.post('/api/private-folders', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { name?: string; require_unlock?: boolean; pin?: string; asset_ids?: unknown };
    const name = String(b.name ?? '').trim();
    if (!name) throw new HttpError(400, 'Mappa må ha et navn');
    if (b.pin !== undefined && pinProblem(b.pin)) throw new HttpError(400, pinProblem(b.pin)!);
    const [row] = await sql.query<FolderRow>(
      'INSERT INTO folders (owner_id, name, require_unlock, pin_hash) VALUES ($1, $2, $3, $4) RETURNING *',
      [u.id, name.slice(0, 200), Boolean(b.require_unlock), b.pin ? await hashPassword(b.pin) : null],
    );
    if (b.asset_ids !== undefined) await moveAssets(ctx, u.id, uuidList(b.asset_ids), row.id);
    return summary(row.id);
  });

  /**
   * Innholdet: `{...mappa, assets, people}`. `?trashed=true` gir bildene fra mappa som ligger i papirkurven (de vises
   * ikke i den vanlige papirkurven).
   */
  f.get('/api/private-folders/:id', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const trashed = (req.query as { trashed?: string }).trashed === 'true';
    const [assets, people] = await Promise.all([
      sql.query(
        trashed
          ? `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.folder_id = $1 AND a.is_trashed AND ${NOT_LIVE_PART} ORDER BY a.trashed_at DESC`
          : `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.folder_id = $1 AND ${VISIBLE_ANYWHERE} ORDER BY ${LOCAL} DESC`,
        [fo.id],
      ),
      sql.query(
        `SELECT * FROM (SELECT ${PEOPLE_LIST} FROM people p WHERE p.folder_id = $1 AND NOT p.is_hidden) x WHERE face_count > 0
          ORDER BY (name IS NULL OR name = ''), face_count DESC`,
        [fo.id],
      ),
    ]);
    return { ...(await summary(fo.id)), cover_asset_id: assets[0]?.id ?? null, assets: assets.map(serializeAsset), people };
  });

  /** Endre: {name?, require_unlock?, pin?: '1234' | null}. */
  f.patch('/api/private-folders/:id', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { name?: string; require_unlock?: boolean; pin?: string | null };
    if (typeof b.name === 'string') {
      if (!b.name.trim()) throw new HttpError(400, 'Mappa må ha et navn');
      await sql.query('UPDATE folders SET name = $2 WHERE id = $1', [fo.id, b.name.trim().slice(0, 200)]);
    }
    if (typeof b.require_unlock === 'boolean') await sql.query('UPDATE folders SET require_unlock = $2 WHERE id = $1', [fo.id, b.require_unlock]);
    if (b.pin === null) await sql.query('UPDATE folders SET pin_hash = NULL WHERE id = $1', [fo.id]);
    else if (b.pin !== undefined) {
      if (pinProblem(b.pin)) throw new HttpError(400, pinProblem(b.pin)!);
      await sql.query('UPDATE folders SET pin_hash = $2 WHERE id = $1', [fo.id, await hashPassword(b.pin)]);
    }
    await sql.query('UPDATE folders SET updated_at = now() WHERE id = $1', [fo.id]);
    return summary(fo.id);
  });

  /** Slett mappa: {assets: 'library' (standard) | 'trash'}. */
  f.delete('/api/private-folders/:id', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { assets?: string };
    await deleteFolder(ctx, fo, b.assets === 'trash' ? 'trash' : 'library');
    return { ok: true };
  });

  /** Flytt bilder inn i mappa: {ids}. Fra biblioteket eller fra en annen mappe. */
  f.put('/api/private-folders/:id/assets', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    return moveAssets(ctx, u.id, uuidList(((req.body ?? {}) as { ids?: unknown }).ids), fo.id);
  });

  /** Flytt bilder ut av mappa, tilbake til biblioteket: {ids}. */
  f.delete('/api/private-folders/:id/assets', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    const inFolder = await sql.query<{ id: string }>('SELECT id FROM assets WHERE id = ANY($1::uuid[]) AND folder_id = $2', [ids, fo.id]);
    return moveAssets(ctx, u.id, inFolder.map((r) => r.id), null);
  });

  /**
   * Lås opp på web (og i appen uten Face ID): {pin} for mappa, eller {password} for kontoen. Svarer {ok: true}, eller
   * 401. Gjetting sperres som ved innlogging.
   */
  f.post('/api/private-folders/:id/unlock', async (req) => {
    const u = requireUser(req);
    const fo = await folder(u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { pin?: string; password?: string };
    const key = `mappe:${fo.id}`;
    const vent = sperre.vent(req.ip, key);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { retry_after: Math.ceil(vent / 1000) });
    let ok = false;
    if (typeof b.pin === 'string' && b.pin && fo.pin_hash) ok = await verifyPassword(fo.pin_hash, b.pin);
    else if (typeof b.password === 'string' && b.password && u.password_hash) ok = await verifyPassword(u.password_hash, b.password);
    else if (!fo.pin_hash && !u.password_hash) {
      throw new HttpError(400, 'Sett en PIN-kode for mappa i appen først (kontoen din har ikke passord)', { needs_pin: true });
    }
    if (!ok) {
      sperre.feilet(req.ip, key);
      throw new HttpError(401, b.pin ? 'Feil PIN-kode' : 'Feil passord');
    }
    sperre.lyktes(req.ip, key);
    return { ok: true };
  });
}
