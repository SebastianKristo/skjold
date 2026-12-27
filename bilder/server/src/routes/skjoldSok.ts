import { glimtSok } from './glimtSok.js';
import { innhold } from '../innhold.js';
import { analyseRuter } from './analyse.js';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { VISIBLE } from '../assets.js';
import { HttpError, requireUser } from '../http.js';
import { antall, bilderTekst, datotekst, linje, periode, type Treff } from '../skjoldSok.js';
import { LOCAL } from './assets.js';

/**
 * Søk i hele Skjold: `GET /api/skjold/search?q=&limit=` svarer `{"items":[{"title","sub","why","url"}]}`.
 * Skjold OS spør som den innloggede brukeren, med samme kontroll som resten av /api/ (requireUser).
 *
 * Trinn 1 søker bare i det Bilder alt har lagret: filnavn, beskrivelse, stikkord, tekst som alt er lest ut av bilder,
 * dato, sted, personnavn og albumnavn. Ingen ny analyse og ingen kall til ML-tjenesten.
 * Et søk gir bare det brukeren selv kan åpne: egne bilder i biblioteket (ikke papirkurv, arkiv eller avlukkede
 * mapper), egne personer, og album brukeren eier eller er medlem av.
 * `url` er en sti i web-appen. Søkeordet logges ikke.
 */
export function skjoldSokRoutes(f: FastifyInstance, app: App) {
  analyseRuter(f, app.ctx);
  glimtSok(f, app.ctx);
  const { sql } = app.ctx;

  f.get('/api/skjold/search', async (req) => {
    const u = requireUser(req);
    const query = req.query as Record<string, string | undefined>;
    const q = String(query.q ?? '').trim();
    const limit = antall(query.limit);

    if (q.length > 200) throw new HttpError(400, 'Søket er for langt');
    if (query.mode === 'innhold') return innhold(app.ctx, u.id, query, q, limit);
    if (!q) return { items: [] };
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const tid = periode(q);
    const eget = `a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived`;

    const [personer, album, steder, bilder] = await Promise.all([
      sql.query<{ id: string; navn: string; antall: number }>(
        `SELECT * FROM (SELECT p.id, COALESCE(NULLIF(p.name, ''), p.skjold_name) AS navn,
                  (SELECT count(DISTINCT a.id)::int FROM faces fa JOIN assets a ON a.id = fa.asset_id WHERE fa.person_id = p.id AND ${eget}) AS antall
             FROM people p WHERE p.owner_id = $1 AND NOT p.is_hidden AND p.folder_id IS NULL
              AND (p.name ILIKE $2 OR p.skjold_name ILIKE $2)) x
          WHERE antall > 0 ORDER BY antall DESC, navn LIMIT 2`,
        [u.id, like],
      ),
      sql.query<{ id: string; name: string; antall: number }>(
        `SELECT al.id, al.name,
                (SELECT count(*)::int FROM album_assets aa JOIN assets a ON a.id = aa.asset_id WHERE aa.album_id = al.id AND NOT a.is_trashed) AS antall
           FROM albums al LEFT JOIN album_members m ON m.album_id = al.id AND m.user_id = $1
          WHERE (al.owner_id = $1 OR m.user_id IS NOT NULL) AND al.name ILIKE $2
          ORDER BY al.updated_at DESC LIMIT 2`,
        [u.id, like],
      ),
      sql.query<{ city: string; country: string | null; antall: number }>(
        `SELECT a.city, min(a.country) AS country, count(*)::int AS antall FROM assets a
          WHERE ${eget} AND a.city ILIKE $2 GROUP BY a.city ORDER BY antall DESC, a.city LIMIT 2`,
        [u.id, like],
      ),
      sql.query<{ id: string; original_name: string; city: string | null; lokal: unknown; navn: boolean; tekst: boolean }>(
        `SELECT * FROM (
           SELECT a.id, a.original_name, a.city, ${LOCAL} AS lokal,
                  COALESCE(a.original_name ILIKE $2, false)
                    OR EXISTS (SELECT 1 FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE at.asset_id = a.id AND t.name ILIKE $2) AS navn,
                  COALESCE(a.description ILIKE $2, false)
                    OR EXISTS (SELECT 1 FROM asset_ocr o WHERE o.asset_id = a.id AND replace(o.tekst, chr(10), ' ') ILIKE $2) AS tekst,
                  ${tid ? `${LOCAL} >= $4::date AND ${LOCAL} < $5::date` : 'false'} AS dato
             FROM assets a WHERE ${eget}) x
          WHERE navn OR tekst OR dato
          ORDER BY navn DESC, tekst DESC, lokal DESC, id LIMIT $3`,
        tid ? [u.id, like, limit, tid.fra, tid.til] : [u.id, like, limit],
      ),
    ]);

    const items: Treff[] = [
      ...personer.map((p) => ({ title: p.navn, sub: linje('Person', bilderTekst(p.antall)), why: 'person', url: `/personer/${p.id}` })),
      ...album.map((a) => ({ title: a.name, sub: linje('Album', bilderTekst(a.antall)), why: 'navn', url: `/album/${a.id}` })),
      ...steder.map((s) => ({ title: s.city, sub: linje(s.country, bilderTekst(s.antall)), why: 'sted', url: `/sted/${encodeURIComponent(s.city)}` })),
      ...bilder.map((b) => ({
        title: b.original_name,
        sub: linje(datotekst(b.lokal), b.city),
        why: b.navn ? 'navn' : b.tekst ? 'tekst' : 'dato',
        url: `/bilde/${b.id}`,
      })),
    ];
    return { items: items.slice(0, limit) };
  });
}
