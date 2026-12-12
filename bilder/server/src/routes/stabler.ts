import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { LIST_COLUMNS, serializeAsset, withLiveParts } from '../assets.js';
import { HttpError, needUuid, requireUser, uuidList } from '../http.js';
import { lagStabel, losOpp, ryddStabler, settForside, taUt } from '../stabler.js';
import { LOCAL } from './assets.js';

/**
 * Stabler (se stabler.ts og bilder/docs/KONTRAKT.md, «Stabler»). Bare eieren ser og endrer stablene sine.
 * Ingenting her endrer eller sletter bilder, bortsett fra «Behold bare dette», som legger de andre i papirkurven.
 */
export function stackRoutes(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;

  /** Stabelen, hvis den er brukerens. En stabel i en låst mappe krever opplåsingsnøkkelen (folders.ts). */
  async function egen(req: FastifyRequest, userId: string, raw: unknown) {
    const id = needUuid(raw);
    const s = await one<{ id: string; cover_asset_id: string | null; source: string; cover_chosen: boolean }>(
      sql,
      'SELECT id, cover_asset_id, source, cover_chosen FROM stacks WHERE id = $1 AND owner_id = $2',
      [id, userId],
    );
    if (!s) throw new HttpError(404, 'Finner ikke stabelen');
    const ids = await sql.query<{ id: string }>('SELECT id FROM assets WHERE stack_id = $1', [s.id]);
    await app.laas.krevAssets(req, ids.map((r) => r.id));
    return s;
  }

  async function visning(req: FastifyRequest, userId: string, raw: unknown) {
    const s = await egen(req, userId, raw);
    const assets = await sql.query(
      `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.stack_id = $1 AND NOT a.is_trashed AND NOT a.is_offline ORDER BY ${LOCAL}, a.id`,
      [s.id],
    );
    return { ...s, count: assets.length, assets: assets.map(serializeAsset) };
  }

  f.get('/api/stacks/:id', async (req) => {
    const u = requireUser(req);
    return visning(req, u.id, (req.params as { id: string }).id);
  });

  /** «Slå sammen»: {ids, cover_asset_id?}. Bilder som er med i en stabel, tar hele stabelen med. */
  f.post('/api/stacks', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { ids?: unknown; cover_asset_id?: unknown };
    const ids = uuidList(b.ids);
    if (ids.length < 2) throw new HttpError(400, 'Velg minst to bilder');
    await app.laas.krevAssets(req, ids);
    const id = await lagStabel(sql, u.id, ids, typeof b.cover_asset_id === 'string' ? b.cover_asset_id : null);
    if (!id) throw new HttpError(400, 'Velg minst to bilder (ikke videoer)');
    return visning(req, u.id, id);
  });

  /** «Velg som forsidebilde»: {cover_asset_id}. */
  f.patch('/api/stacks/:id', async (req) => {
    const u = requireUser(req);
    const s = await egen(req, u.id, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as { cover_asset_id?: unknown };
    const cover = needUuid(b.cover_asset_id, 'cover_asset_id');
    if (!(await settForside(sql, s.id, cover))) throw new HttpError(400, 'Bildet er ikke med i stabelen');
    return visning(req, u.id, s.id);
  });

  /** «Løs opp stabel». */
  f.delete('/api/stacks/:id', async (req) => {
    const u = requireUser(req);
    const s = await egen(req, u.id, (req.params as { id: string }).id);
    await losOpp(sql, s.id);
    return { ok: true };
  });

  /** «Ta ut av stabel»: {ids}. Med bare ett bilde igjen løses stabelen opp. */
  f.delete('/api/stacks/:id/assets', async (req) => {
    const u = requireUser(req);
    const s = await egen(req, u.id, (req.params as { id: string }).id);
    const ids = uuidList(((req.body ?? {}) as { ids?: unknown }).ids);
    if (!ids.length) throw new HttpError(400, 'ids mangler');
    await taUt(sql, s.id, ids);
    const finnes = await one(sql, 'SELECT 1 FROM stacks WHERE id = $1', [s.id]);
    return finnes ? visning(req, u.id, s.id) : { ok: true, dissolved: true };
  });

  /** «Behold bare dette»: {asset_id}. De andre bildene i stabelen legges i papirkurven (kan gjenopprettes i 30 dager). */
  f.post('/api/stacks/:id/keep', async (req) => {
    const u = requireUser(req);
    const s = await egen(req, u.id, (req.params as { id: string }).id);
    const keep = needUuid(((req.body ?? {}) as { asset_id?: unknown }).asset_id, 'asset_id');
    const andre = await sql.query<{ id: string }>('SELECT id FROM assets WHERE stack_id = $1 AND id <> $2 AND NOT is_trashed', [s.id, keep]);
    if (!(await one(sql, 'SELECT 1 FROM assets WHERE id = $1 AND stack_id = $2', [keep, s.id]))) throw new HttpError(400, 'Bildet er ikke med i stabelen');
    const alle = await withLiveParts(sql, andre.map((r) => r.id));
    await sql.query(`UPDATE assets SET is_trashed = true, trashed_at = now(), updated_at = now() WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND NOT is_trashed`, [alle, u.id]);
    await settForside(sql, s.id, keep);
    await ryddStabler(sql, [], [s.id]);
    return { ok: true, trashed: andre.length };
  });
}
