// Gratis filmer (docs/API.md «Gratis filmer», docs/GRATIS-FILMER.md). Alle rutene krever innlogging og at modulen
// er på og synlig for brukeren (free/index.ts). Admin-rutene krever administrator.
import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../auth.js';
import { freeDetail, freeDetailRaw, freeRows, freeSearch, requireFreeFilms, testSources } from '../free/index.js';
import { clearFreeCache } from '../free/cache.js';
import { cancelFreeDownload, listFreeDownloads, queueTargets, removeFreeDownload, resolveTargets, retryFreeDownload } from '../free/download.js';
import { listLibraryFolders } from '../free/library.js';
import { badRequest } from '../util/misc.js';

export default async function freeRoutes(app: FastifyInstance) {
  app.get('/api/free/rows', async (req, reply) => {
    requireFreeFilms(req.user);
    // Nedlastingstilstanden endrer seg: ikke la nettleseren bufre (kildene bufres på serveren)
    reply.header('Cache-Control', 'private, no-cache');
    return freeRows(req.user);
  });

  app.get<{ Querystring: { q?: string } }>('/api/free/search', async (req) => {
    requireFreeFilms(req.user);
    return freeSearch(req.query.q ?? '');
  });

  app.get<{ Params: { source: string; id: string } }>('/api/free/items/:source/:id', async (req, reply) => {
    requireFreeFilms(req.user);
    const detail = await freeDetail(req.params.source, req.params.id);
    reply.header('Cache-Control', 'private, no-cache');
    return detail;
  });

  app.post('/api/admin/free/test', async (req) => {
    requireAdmin(req);
    return { sources: await testSources() };
  });

  app.post('/api/admin/free/clear-cache', async (req) => {
    requireAdmin(req);
    clearFreeCache();
    return { ok: true };
  });

  // ───────────── last ned til biblioteket (admin)

  app.get('/api/admin/free/folders', async (req) => {
    requireAdmin(req);
    requireFreeFilms(req.user);
    return listLibraryFolders();
  });

  app.get('/api/admin/free/downloads', async (req, reply) => {
    requireAdmin(req);
    reply.header('Cache-Control', 'no-store');
    return { downloads: listFreeDownloads() };
  });

  app.post<{ Body: { source?: string; id?: string; episodes?: string[] } }>('/api/admin/free/downloads', async (req) => {
    requireAdmin(req);
    requireFreeFilms(req.user);
    const b = req.body ?? {};
    if (typeof b.source !== 'string' || typeof b.id !== 'string' || !b.id) throw badRequest('Mangler source og id');
    if (b.episodes !== undefined && (!Array.isArray(b.episodes) || b.episodes.some((x) => typeof x !== 'string') || b.episodes.length > 500)) throw badRequest('Ugyldige episoder');
    const targets = await resolveTargets(b.source, b.id, b.episodes?.length ? b.episodes : null, freeDetailRaw);
    return { downloads: await queueTargets(targets, req.user?.id ?? null) };
  });

  app.post<{ Params: { id: string } }>('/api/admin/free/downloads/:id/cancel', async (req) => {
    requireAdmin(req);
    return cancelFreeDownload(req.params.id);
  });

  app.post<{ Params: { id: string } }>('/api/admin/free/downloads/:id/retry', async (req) => {
    requireAdmin(req);
    return retryFreeDownload(req.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/admin/free/downloads/:id', async (req) => {
    requireAdmin(req);
    removeFreeDownload(req.params.id);
    return { ok: true };
  });
}
