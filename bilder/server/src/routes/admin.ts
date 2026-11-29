import { existsSync, statSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { HttpError, needUuid, requireAdmin } from '../http.js';
import { JOB_TYPES, removeDerived, type JobType } from '../jobs.js';
import { scanLibrary } from '../library.js';
import { ImmichClient, ImmichError, type ImportOptions } from '../immich.js';
import { getSetting, setSetting } from '../context.js';
import { parsePathMap, type PathMap } from '../config.js';

export function adminRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;

  // ---------- eksterne biblioteker ----------
  f.get('/api/admin/libraries', async (req) => {
    requireAdmin(req);
    return sql.query(
      `SELECT l.*, u.email AS owner_email, (SELECT count(*)::int FROM assets a WHERE a.library_id = l.id) AS asset_count,
              (SELECT count(*)::int FROM assets a WHERE a.library_id = l.id AND a.is_offline) AS offline_count
         FROM libraries l JOIN users u ON u.id = l.owner_id ORDER BY l.created_at`,
    );
  });

  f.post('/api/admin/libraries', async (req) => {
    const me = requireAdmin(req);
    const b = (req.body ?? {}) as { path?: string; name?: string; exclude?: unknown; scan_cron?: string | null; owner_id?: string };
    const path = String(b.path ?? '').trim();
    if (!path || !isAbsolute(path)) throw new HttpError(400, 'Stien må være en full sti, f.eks. /bilder');
    if (!existsSync(path) || !statSync(path).isDirectory()) throw new HttpError(400, `Finner ikke mappen ${path} på serveren`);
    if (resolve(path).startsWith(ctx.storage.root)) throw new HttpError(400, 'Biblioteket kan ikke ligge inne i UPLOAD_DIR');
    const exclude = Array.isArray(b.exclude) ? b.exclude.map(String).filter(Boolean) : ['@eaDir', '#recycle', '.*'];
    if (b.scan_cron && b.scan_cron.trim().split(/\s+/).length !== 5) throw new HttpError(400, 'scan_cron må ha fem felt, f.eks. «0 3 * * *»');
    const owner = b.owner_id ? needUuid(b.owner_id) : me.id;
    const [l] = await sql.query(
      'INSERT INTO libraries (owner_id, name, path, exclude, scan_cron) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [owner, b.name?.trim() || path, resolve(path), exclude, b.scan_cron?.trim() || null],
    );
    await ctx.jobs.enqueue('library-scan', null, { library_id: l.id }, 5);
    return l;
  });

  f.delete('/api/admin/libraries/:id', async (req) => {
    requireAdmin(req);
    const id = needUuid((req.params as { id: string }).id);
    // Assets fra biblioteket slettes fra databasen (cascade). Filene på disken røres ikke.
    const ids = await sql.query<{ id: string }>('SELECT id FROM assets WHERE library_id = $1', [id]);
    for (const r of ids) await removeDerived(ctx, r.id);
    await sql.query('DELETE FROM libraries WHERE id = $1', [id]);
    return { ok: true, removed: ids.length };
  });

  f.post('/api/admin/libraries/:id/scan', async (req) => {
    requireAdmin(req);
    const id = needUuid((req.params as { id: string }).id);
    if (!(await one(sql, 'SELECT 1 FROM libraries WHERE id = $1', [id]))) throw new HttpError(404, 'Finner ikke biblioteket');
    if ((req.query as { wait?: string }).wait === 'true') return scanLibrary(ctx, id);
    await ctx.jobs.enqueue('library-scan', null, { library_id: id }, 5);
    return { queued: true };
  });

  // ---------- jobber ----------
  f.get('/api/admin/jobs', async (req) => {
    requireAdmin(req);
    const [queues, failed, ml] = await Promise.all([
      ctx.jobs.stats(),
      sql.query(`SELECT id::text, type, asset_id, error, attempts, updated_at FROM jobs WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 50`),
      ctx.ml.health(),
    ]);
    return { queues, failed, ml };
  });

  f.post('/api/admin/jobs/:type', async (req) => {
    requireAdmin(req);
    const type = (req.params as { type: string }).type as JobType;
    if (!JOB_TYPES.includes(type)) throw new HttpError(404, `Ukjent jobbtype. Gyldige: ${JOB_TYPES.join(', ')}`);
    const run = ((req.body ?? {}) as { run?: string }).run === 'all' ? 'all' : 'missing';
    return { queued: await ctx.jobs.runType(type, run) };
  });

  // ---------- Immich ----------
  f.get('/api/admin/immich', async (req) => {
    requireAdmin(req);
    const s = await getSetting<{ url: string; api_key: string }>(sql, 'immich');
    return { configured: Boolean(s), url: s?.url ?? null, path_map: ctx.config.immichPathMap };
  });

  /** Test og lagre adressen og API-nøkkelen. */
  f.post('/api/admin/immich', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { url?: string; api_key?: string };
    const url = String(b.url ?? '').trim();
    const key = String(b.api_key ?? '').trim();
    if (!/^https?:\/\//.test(url) || !key) throw new HttpError(400, 'Skriv adressen til Immich (http:// eller https://) og en API-nøkkel');
    const im = new ImmichClient(url, key, ctx.fetch);
    try {
      const info = await im.test();
      await setSetting(sql, 'immich', { url: im.base, api_key: key });
      return { ok: true, version: info.version, user: info.user, assets: await im.count() };
    } catch (e) {
      if (e instanceof ImmichError) throw new HttpError(400, e.message);
      throw new HttpError(502, `Fikk ikke kontakt med Immich: ${e instanceof Error ? e.message : String(e)}`);
    }
  });

  f.post('/api/admin/immich/import', async (req, reply) => {
    const me = requireAdmin(req);
    const b = (req.body ?? {}) as Partial<Omit<ImportOptions, 'path_map'>> & { path_map?: PathMap[] | string };
    const mode = b.mode === 'copy' ? 'copy' : 'link';
    const pathMap = typeof b.path_map === 'string' ? parsePathMap(b.path_map) : Array.isArray(b.path_map) ? b.path_map.filter((m) => m?.from && m?.to) : ctx.config.immichPathMap;
    await app.immich.client().catch((e) => {
      throw new HttpError(400, e.message);
    });
    const opts: ImportOptions = {
      owner_id: b.owner_id ? needUuid(b.owner_id) : me.id,
      mode,
      albums: b.albums !== false,
      people: b.people !== false,
      favorites: b.favorites !== false,
      tags: b.tags !== false,
      archived: b.archived !== false,
      path_map: pathMap,
      copy_missing: Boolean(b.copy_missing),
    };
    if (!app.immich.start(opts)) throw new HttpError(409, 'En import pågår allerede');
    reply.code(202);
    return app.immich.progress;
  });

  f.get('/api/admin/immich/import', async (req) => {
    requireAdmin(req);
    return app.immich.progress;
  });
}
