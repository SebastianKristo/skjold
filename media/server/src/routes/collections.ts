// Samlinger (docs/API.md «Samlinger»): personlige (Skjold) og serverens (Jellyfin). Samme rutene i begge motorene.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import {
  addItems, createCollection, deleteCollection, getCollection, listCollections, removeItems, reorderItems, updateCollection,
} from '../collections.js';

type Ids = { itemIds?: unknown };
const viewer = (req: FastifyRequest) => ({ id: req.user.id, isAdmin: !!req.user.isAdmin });

export default async function collectionRoutes(app: FastifyInstance) {
  app.get<{ Querystring: { itemId?: string } }>('/api/collections', async (req) => listCollections(viewer(req), req.query.itemId || undefined));
  app.post<{ Body: { name?: string; description?: string | null; kind?: string; itemIds?: string[] } }>('/api/collections', async (req, reply) => {
    reply.code(201);
    return createCollection(viewer(req), req.body ?? {});
  });
  app.get<{ Params: { id: string } }>('/api/collections/:id', async (req) => getCollection(viewer(req), req.params.id));
  app.patch<{ Params: { id: string }; Body: { name?: string; description?: string | null } }>('/api/collections/:id', async (req) =>
    updateCollection(viewer(req), req.params.id, req.body ?? {}),
  );
  app.delete<{ Params: { id: string } }>('/api/collections/:id', async (req) => deleteCollection(viewer(req), req.params.id));

  app.post<{ Params: { id: string }; Body: Ids }>('/api/collections/:id/items', async (req) => addItems(viewer(req), req.params.id, req.body?.itemIds));
  // DELETE med body { itemIds } eller ?ids=a,b (noen klienter sender ikke body med DELETE)
  app.delete<{ Params: { id: string }; Body: Ids; Querystring: { ids?: string } }>('/api/collections/:id/items', async (req) =>
    removeItems(viewer(req), req.params.id, req.body?.itemIds ?? req.query.ids),
  );
  app.put<{ Params: { id: string }; Body: Ids }>('/api/collections/:id/items', async (req) => reorderItems(viewer(req), req.params.id, req.body?.itemIds));
}
