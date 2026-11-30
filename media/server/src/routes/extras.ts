// GET /api/items/:id/extras med builtin-motoren (Jellyfin-motoren: engine/jellyfin/extras.ts). Se extras.ts.
import type { FastifyInstance } from 'fastify';
import { getItem } from '../items.js';
import { builtinExtras } from '../extras.js';
import { notFound } from '../util/misc.js';

export default async function extrasRoutes(app: FastifyInstance) {
  app.get<{ Params: { id: string } }>('/api/items/:id/extras', async (req) => {
    const item = getItem(req.params.id);
    if (!item) throw notFound();
    // Sesonger og episoder har ikke egne ekstramapper i builtin-motoren
    return builtinExtras(item);
  });
}
