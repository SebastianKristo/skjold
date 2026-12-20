import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { VISIBLE } from '../assets.js';
import { HttpError, needUuid, requireUser, uuidList } from '../http.js';

// Samme tilgang i samtalen og tidslinjen. En fjernet albumtilgang skal gjelde straks.
export const DELT = `(m.album_id IS NULL OR (
  EXISTS (SELECT 1 FROM album_members am WHERE am.album_id=m.album_id AND am.user_id=m.til)
  AND EXISTS (SELECT 1 FROM album_assets aa WHERE aa.album_id=m.album_id AND aa.asset_id=a.id)))`;

export function samtaler(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;
  const person = async (id: string, meg: string) => {
    needUuid(id);
    const p = await one(sql, 'SELECT id,name FROM users WHERE id=$1 AND id<>$2 AND NOT is_disabled', [id, meg]);
    if (!p) throw new HttpError(404, 'Fant ikke personen');
    return p;
  };
  const bilder = `SELECT a.id FROM assets a WHERE a.id=ANY(m.bilder) AND ${VISIBLE} AND ${DELT} ORDER BY a.id`;
  f.get('/api/samtaler', async (req) => {
    const u = requireUser(req);
    return sql.query(
      `WITH siste AS (
      SELECT DISTINCT ON (p.id) p.id,p.name,m.id AS nr,m.tid,m.tekst,m.fra=$1 AS egen,m.album_id,
        bool_or(m.til=$1 AND NOT m.lest) OVER (PARTITION BY p.id) AS ulest
      FROM meldinger m JOIN users p ON p.id=CASE WHEN m.fra=$1 THEN m.til ELSE m.fra END
      WHERE (m.til=$1 OR m.fra=$1) AND NOT p.is_disabled ORDER BY p.id,m.id DESC)
      SELECT s.*,ARRAY(${bilder} LIMIT 4) AS bilder FROM siste s JOIN meldinger m ON m.id=s.nr ORDER BY s.nr DESC`,
      [u.id],
    );
  });
  f.get('/api/samtaler/:id', async (req) => {
    const u = requireUser(req);
    const p = await person((req.params as { id: string }).id, u.id);
    const før = (req.query as { before?: string }).before;
    if (før && !/^\d{1,18}$/.test(før)) throw new HttpError(400, 'Ugyldig side');
    const meldinger = await sql.query(
      `SELECT m.id::text,m.tid,m.tekst,m.fra=$1 AS egen,m.album_id,
      ARRAY(${bilder}) AS bilder, ARRAY(SELECT l.asset_id FROM lagrede_bilder l WHERE l.bruker=$1 AND l.asset_id IN (${bilder})) AS lagret
      FROM meldinger m WHERE ((m.til=$1 AND m.fra=$2) OR (m.fra=$1 AND m.til=$2))
      AND ($3::bigint IS NULL OR m.id<$3) ORDER BY m.id DESC LIMIT 50`,
      [u.id, p.id, før || null],
    );
    return { navn: p.name, meldinger };
  });
  f.post('/api/samtaler/:id/lest', async (req) => {
    const u = requireUser(req);
    const nr = String((req.body as { nr?: string })?.nr);
    if (!/^\d{1,18}$/.test(nr)) throw new HttpError(400, 'Ugyldig melding');
    await sql.query('UPDATE meldinger SET lest=true WHERE til=$1 AND fra=$2 AND id<=$3 AND NOT lest', [
      u.id,
      needUuid((req.params as { id: string }).id),
      nr,
    ]);
    return { ok: true };
  });
  f.post('/api/samtaler/:id', async (req) => {
    const u = requireUser(req);
    const p = await person((req.params as { id: string }).id, u.id);
    const b = req.body as { tekst?: string; bilder?: string[] };
    const tekst = typeof b?.tekst === 'string' ? b.tekst.trim() : '';
    const ids = [...new Set(uuidList(b?.bilder ?? []))];
    if ((!tekst && !ids.length) || tekst.length > 2000 || ids.length > 100)
      throw new HttpError(400, 'Send tekst eller opptil 100 bilder');
    const r = await sql.query(
      `INSERT INTO meldinger (fra,til,tekst,bilder)
      SELECT $1,$2,$3,$4::uuid[] WHERE cardinality($4::uuid[])=(SELECT count(*) FROM assets a
      WHERE a.id=ANY($4::uuid[]) AND a.owner_id=$1 AND ${VISIBLE}) RETURNING id`,
      [u.id, p.id, tekst, ids],
    );
    if (!r.length) throw new HttpError(403, 'Velg bare egne bilder fra biblioteket');
    return { ok: true };
  });
  f.post('/api/meldinger/:nr/lagre', async (req) => {
    const u = requireUser(req);
    const nr = (req.params as { nr: string }).nr;
    if (!/^\d{1,18}$/.test(nr)) throw new HttpError(400, 'Ugyldig melding');
    const r = await sql.query(
      `INSERT INTO lagrede_bilder (bruker,asset_id)
      SELECT $1,a.id FROM meldinger m JOIN assets a ON a.id=ANY(m.bilder)
      WHERE m.id=$2 AND m.til=$1 AND a.owner_id<>$1 AND ${VISIBLE} AND ${DELT}
      ON CONFLICT DO NOTHING RETURNING asset_id`,
      [u.id, nr],
    );
    return { antall: r.length };
  });
  f.delete('/api/meldinger/:nr', async (req) => {
    const u = requireUser(req);
    const nr = (req.params as { nr: string }).nr;
    if (!/^\d{1,18}$/.test(nr)) throw new HttpError(400, 'Ugyldig melding');
    await sql.query('DELETE FROM meldinger WHERE id=$1 AND fra=$2 AND album_id IS NULL', [nr, u.id]);
    return { ok: true };
  });
}
