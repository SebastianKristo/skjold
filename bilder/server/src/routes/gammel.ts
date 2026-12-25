import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { HttpError, requireAdmin } from '../http.js';

/**
 * «Tidligere Skjold Bilder» (gammel.ts), bare for administratorer:
 *   GET    /api/admin/gammel            {rot, finnes, mapper: [{sti, navn}], status}
 *   POST   /api/admin/gammel/les        {mappe, stoppet?, bare_filer?}   se hva mappen inneholder (endrer ingenting)
 *   POST   /api/admin/gammel/importer   {brukere: [{fra, til: <bruker-id> | null}]}
 *   DELETE /api/admin/gammel            slipp mappen (det som er importert, beholdes)
 */
export function gammelRoutes(f: FastifyInstance, app: App) {
  const { gammel } = app;
  f.get('/api/admin/gammel', async (req) => {
    requireAdmin(req);
    return { ...(await gammel.mapper()), status: gammel.status };
  });
  f.post('/api/admin/gammel/les', async (req, reply) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { mappe?: unknown; stoppet?: unknown; bare_filer?: unknown };
    if (typeof b.mappe !== 'string' || !b.mappe.startsWith('/')) throw new HttpError(400, 'Velg en mappe');
    await gammel.les(b.mappe, { stoppet: b.stoppet === true, bareFiler: b.bare_filer === true });
    reply.code(202);
    return { status: gammel.status };
  });
  f.post('/api/admin/gammel/importer', async (req, reply) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { brukere?: unknown };
    await gammel.importer(Array.isArray(b.brukere) ? b.brukere : []);
    reply.code(202);
    return { status: gammel.status };
  });
  f.delete('/api/admin/gammel', async (req) => {
    requireAdmin(req);
    await gammel.avbryt();
    return { ok: true };
  });
}
