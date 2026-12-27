import type { FastifyInstance } from 'fastify';
import { type Ctx, setSetting } from '../context.js';
import { requireAdmin, requireUser, HttpError } from '../http.js';
import { analysejobber, eget, status, styr, valg } from '../analyse.js';

export function analyseRuter(f: FastifyInstance, ctx: Ctx) {
  f.get('/api/analyse', async (req) => {
    const { id } = requireUser(req);
    const v = await valg(ctx, id);
    const [jobber] = await ctx.sql.query(
      `SELECT count(*) FILTER(WHERE j.status='failed')::int feil,
      count(*) FILTER(WHERE j.status='running')::int aktive, count(*) FILTER(WHERE j.status='pending')::int venter
      FROM jobs j JOIN assets a ON a.id=j.asset_id WHERE ${eget} AND j.type=ANY($2::text[])`,
      [id, analysejobber],
    );
    return { server: v.server, valg: v.egneValg, ...(await status(ctx, id)), ...jobber };
  });
  f.post('/api/analyse', async (req) => {
    const { id } = requireUser(req);
    if (!req.body || typeof req.body !== 'object') throw new HttpError(400, 'Mangler valg');
    await styr(ctx, id, req.body);
    return { ok: true };
  });
  f.post('/api/admin/analyse', async (req) => {
    requireAdmin(req);
    const aktiv = (req.body as { aktiv?: boolean })?.aktiv;
    if (typeof aktiv !== 'boolean') throw new HttpError(400, 'Ugyldig innstilling');
    await setSetting(ctx.sql, 'analyse.server', aktiv);
    return { ok: true };
  });
  f.get('/api/assets/:id/analyse', async (req) => {
    const { id } = requireUser(req);
    const v = await valg(ctx, id);
    const asset = (req.params as { id: string }).id;
    return ctx.sql.query(
      `SELECT t.video_ms,t.tekst,t.kilde FROM video_tekst t JOIN assets a ON t.asset_id=a.id
      WHERE ${eget} AND a.id=$2 AND ((t.kilde='tale' AND $3) OR (t.kilde='tekst' AND $4)) ORDER BY t.video_ms`,
      [id, asset, v.tale, v.tekst],
    );
  });
}
