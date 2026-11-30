// Gratis filmer (docs/API.md «Gratis filmer», docs/GRATIS-FILMER.md). Alle rutene krever innlogging og at modulen
// er på og synlig for brukeren (free/index.ts). Admin-rutene krever administrator.
import type { FastifyInstance } from 'fastify';
import { requireAdmin } from '../auth.js';
import { freeDetail, freeRows, freeSearch, requireFreeFilms, testSources } from '../free/index.js';
import { clearFreeCache } from '../free/cache.js';

export default async function freeRoutes(app: FastifyInstance) {
  app.get('/api/free/rows', async (req, reply) => {
    requireFreeFilms(req.user);
    reply.header('Cache-Control', 'private, max-age=300');
    return freeRows();
  });

  app.get<{ Querystring: { q?: string } }>('/api/free/search', async (req) => {
    requireFreeFilms(req.user);
    return freeSearch(req.query.q ?? '');
  });

  app.get<{ Params: { source: string; id: string } }>('/api/free/items/:source/:id', async (req, reply) => {
    requireFreeFilms(req.user);
    const detail = await freeDetail(req.params.source, req.params.id);
    reply.header('Cache-Control', 'private, max-age=300');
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
}
