import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { LIST_COLUMNS, VISIBLE, canView, serializeAsset } from '../assets.js';
import { HttpError, needUuid, requireUser } from '../http.js';
import { LOCAL } from './assets.js';

// Samlinger appen viser i Søk og Bibliotek: «Nylig lagt til / sett / redigert / delt», høydepunktene
// («Høydepunkter fra oktober», «Den gylne timen») og mappene bildene ligger i.

const MONTHS = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
const RECENT_KINDS = ['added', 'viewed', 'edited', 'shared'] as const;
type RecentKind = (typeof RECENT_KINDS)[number];

export function collectionRoutes(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;

  // ---------- nylig sett ----------
  /** Appen sier fra når et bilde åpnes. Bare eierens egne bilder får tidspunktet. */
  f.post('/api/assets/:id/viewed', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id);
    if (!(await canView(sql, u.id, id))) throw new HttpError(404, 'Finner ikke bildet');
    await app.laas.krevAssets(req, [id]);
    await sql.query('UPDATE assets SET viewed_at = now() WHERE id = $1 AND owner_id = $2', [id, u.id]);
    return { ok: true };
  });

  async function recent(userId: string, kind: RecentKind, limit: number) {
    const base = `a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived`;
    if (kind === 'shared') {
      const rows = await sql.query(
        `WITH s AS (
           SELECT unnest(l.asset_ids) AS asset_id, l.created_at FROM shared_links l WHERE l.owner_id = $1 AND l.asset_ids IS NOT NULL
           UNION ALL
           SELECT aa.asset_id, l.created_at FROM shared_links l JOIN album_assets aa ON aa.album_id = l.album_id WHERE l.owner_id = $1
         ), m AS (SELECT asset_id, max(created_at) AS shared_at FROM s GROUP BY asset_id)
         SELECT ${LIST_COLUMNS}, m.shared_at FROM m JOIN assets a ON a.id = m.asset_id
          WHERE ${base} ORDER BY m.shared_at DESC, ${LOCAL} DESC LIMIT ${limit}`,
        [userId],
      );
      return rows.map(serializeAsset);
    }
    const col = kind === 'added' ? 'a.created_at' : kind === 'viewed' ? 'a.viewed_at' : 'a.edited_at';
    const rows = await sql.query(
      `SELECT ${LIST_COLUMNS}, a.viewed_at, a.edited_at FROM assets a
        WHERE ${base} AND ${col} IS NOT NULL ORDER BY ${col} DESC, ${LOCAL} DESC LIMIT ${limit}`,
      [userId],
    );
    return rows.map(serializeAsset);
  }

  /**
   * `?kind=added|viewed|edited|shared` → [asset] (nyeste først). Uten `kind`: `{added, viewed, edited, shared}` med
   * noen få hver (omslagene i Søk).
   */
  f.get('/api/recent', async (req) => {
    const u = requireUser(req);
    const q = req.query as { kind?: string; limit?: string };
    if (q.kind !== undefined) {
      if (!RECENT_KINDS.includes(q.kind as RecentKind)) throw new HttpError(400, 'kind må være added, viewed, edited eller shared');
      return recent(u.id, q.kind as RecentKind, Math.min(500, Math.max(1, Number(q.limit ?? 200) || 200)));
    }
    const n = Math.min(24, Math.max(1, Number(q.limit ?? 4) || 4));
    const [added, viewed, edited, shared] = await Promise.all(RECENT_KINDS.map((k) => recent(u.id, k, n)));
    return { added, viewed, edited, shared };
  });

  // ---------- høydepunkter ----------
  /**
   * Store kort i appen: «Høydepunkter fra <forrige måned>» (favorittene først) og «Den gylne timen» (bilder tatt
   * tidlig om morgenen eller om kvelden, fra minst to år). `?date=YYYY-MM-DD` for en annen dag enn i dag.
   */
  f.get('/api/memories/highlights', async (req) => {
    const u = requireUser(req);
    const q = req.query as { date?: string };
    const today = q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : new Date().toISOString().slice(0, 10);
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    const prev = m === 1 ? { y: y - 1, m: 12 } : { y, m: m - 1 };
    const from = `${prev.y}-${String(prev.m).padStart(2, '0')}-01`;
    const to = `${y}-${String(m).padStart(2, '0')}-01`;
    const base = `a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived AND a.type = 'image'`;
    const [month, golden] = await Promise.all([
      sql.query(
        `SELECT ${LIST_COLUMNS} FROM assets a WHERE ${base} AND ${LOCAL} >= $2::timestamp AND ${LOCAL} < $3::timestamp
          ORDER BY a.is_favorite DESC, ${LOCAL} DESC LIMIT 30`,
        [u.id, from, to],
      ),
      sql.query(
        `SELECT ${LIST_COLUMNS} FROM assets a WHERE ${base} AND a.local_taken_at IS NOT NULL
            AND extract(hour from a.local_taken_at) IN (6, 7, 18, 19, 20) AND a.local_taken_at < $2::date + 1
          ORDER BY a.is_favorite DESC, a.local_taken_at DESC LIMIT 30`,
        [u.id, today],
      ),
    ]);
    const out: { title: string; subtitle: string | null; kind: string; assets: Record<string, any>[] }[] = [];
    if (month.length >= 4) {
      out.push({ title: `Høydepunkter fra ${MONTHS[prev.m - 1]}`, subtitle: prev.y === y ? null : String(prev.y), kind: 'month', assets: month.map(serializeAsset) });
    }
    const years = new Set(golden.map((r) => String(r.local_taken_at).slice(0, 4)));
    if (golden.length >= 4 && years.size >= 2) {
      out.push({ title: 'Den gylne timen', subtitle: 'Gjennom årene', kind: 'golden', assets: golden.map(serializeAsset) });
    }
    return out;
  });

  // ---------- mapper ----------
  /**
   * Mappene bildene ligger i (stien på serveren). `?path=/bilder/2024` → `{path, parent, root, folders: [{name, path,
   * count, cover}], assets}`. Uten `path` begynner vi der mappene deler seg (felles start hoppes over).
   */
  f.get('/api/folders', async (req) => {
    const u = requireUser(req);
    const q = req.query as { path?: string };
    const asked = typeof q.path === 'string' && q.path !== '' ? q.path.replace(/\/+$/, '') : null;
    if (asked !== null && (!asked.startsWith('/') || asked.includes('/../') || asked.endsWith('/..'))) throw new HttpError(400, 'Ugyldig sti');
    const base = `a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived AND left(a.original_path, length($2)) = $2`;
    const rest = 'substr(a.original_path, length($2) + 1)';

    const list = async (path: string) => {
      const prefix = `${path}/`;
      const [folders, assets] = await Promise.all([
        sql.query<{ name: string; count: number; cover: string }>(
          `SELECT split_part(${rest}, '/', 1) AS name, count(*)::int AS count, (array_agg(a.id ORDER BY ${LOCAL} DESC))[1] AS cover
             FROM assets a WHERE ${base} AND strpos(${rest}, '/') > 0 GROUP BY 1 ORDER BY lower(split_part(${rest}, '/', 1))`,
          [u.id, prefix],
        ),
        sql.query(`SELECT ${LIST_COLUMNS} FROM assets a WHERE ${base} AND strpos(${rest}, '/') = 0 ORDER BY ${LOCAL} DESC LIMIT 2000`, [u.id, prefix]),
      ]);
      return { folders: folders.map((x) => ({ ...x, path: `${prefix}${x.name}` })), assets: assets.map(serializeAsset) };
    };

    // Felles start («/bilder/familie») er ikke interessant: gå ned så lenge det bare er én mappe og ingen bilder.
    let root = '';
    let r = await list(root);
    for (let i = 0; i < 40 && r.folders.length === 1 && !r.assets.length; i++) {
      root = r.folders[0].path;
      r = await list(root);
    }
    // Stier over roten (den felles starten) gir roten.
    if (asked === null || asked === root || `${root}/`.startsWith(`${asked}/`)) return { path: root, parent: null, root, ...r };
    if (!asked.startsWith(`${root}/`)) throw new HttpError(404, 'Finner ikke mappen');
    const parent = asked.slice(0, asked.lastIndexOf('/'));
    return { path: asked, parent: parent.length < root.length ? root : parent, root, ...(await list(asked)) };
  });
}
