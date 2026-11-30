import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { LIST_COLUMNS, VISIBLE, serializeAsset } from '../assets.js';
import { HttpError, isUuid, requireUser } from '../http.js';
import { normalize, toVector } from '../ml.js';
import { LOCAL } from './assets.js';
import { PEOPLE_LIST, PERSON_MATCH } from './people.js';

export function discoverRoutes(f: FastifyInstance, app: App) {
  const { sql } = app.ctx;

  // ---------- utforsk ----------
  f.get('/api/explore', async (req) => {
    const u = requireUser(req);
    const base = `a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived`;
    const [people, places, things, tags, cameras] = await Promise.all([
      sql.query(
        `SELECT * FROM (SELECT ${PEOPLE_LIST} FROM people p WHERE p.owner_id = $1 AND p.folder_id IS NULL AND NOT p.is_hidden) x WHERE face_count > 0
          ORDER BY (name IS NULL OR name = ''), face_count DESC LIMIT 30`,
        [u.id],
      ),
      sql.query(
        `SELECT city, country, count(*)::int AS count,
                (array_agg(a.id ORDER BY ${LOCAL} DESC))[1] AS cover
           FROM assets a WHERE ${base} AND a.city IS NOT NULL GROUP BY city, country ORDER BY count DESC LIMIT 50`,
        [u.id],
      ),
      sql.query(
        `SELECT o.label, min(o.label_en) AS label_en, count(DISTINCT o.asset_id)::int AS count,
                (array_agg(o.asset_id ORDER BY o.score DESC))[1] AS cover
           FROM objects o JOIN assets a ON a.id = o.asset_id WHERE ${base} AND o.score >= 0.5
          GROUP BY o.label ORDER BY count DESC LIMIT 50`,
        [u.id],
      ),
      sql.query(
        `SELECT t.id, t.name, count(*)::int AS count, (array_agg(a.id ORDER BY ${LOCAL} DESC))[1] AS cover
           FROM tags t JOIN asset_tags at ON at.tag_id = t.id JOIN assets a ON a.id = at.asset_id
          WHERE t.owner_id = $1 AND ${base} GROUP BY t.id ORDER BY count DESC LIMIT 50`,
        [u.id],
      ),
      // Kameraene (filteret «Kamera» i søket).
      sql.query(
        `SELECT a.camera_make AS make, a.camera_model AS model, count(*)::int AS count
           FROM assets a WHERE ${base} AND a.camera_model IS NOT NULL GROUP BY 1, 2 ORDER BY count DESC LIMIT 30`,
        [u.id],
      ),
    ]);
    return { people, places, things, tags, cameras };
  });

  // ---------- søk ----------
  /**
   * Smart søk: «q» gjøres om til en CLIP-innebygging (bilder/ml) og bildene rangeres etter likhet.
   * Treff på filnavn, stikkord, sted, ting (objekter), beskrivelse og personnavn kommer først.
   * Uten ML (eller hvis den ikke svarer) blir det bare tekstsøk. Filtre: person, place, from, to, type,
   * favorite, tag, album.
   */
  /** Søketypene, med navnene appen og Immich bruker. */
  const SEARCH_TYPES: Record<string, 'smart' | 'filename' | 'description' | 'path'> = {
    smart: 'smart', content: 'smart', clip: 'smart', innhold: 'smart',
    filename: 'filename', filnavn: 'filename',
    description: 'description', beskrivelse: 'description',
    path: 'path', folder: 'path', sti: 'path', mappe: 'path',
  };

  f.get('/api/search', async (req) => {
    const u = requireUser(req);
    const q = req.query as Record<string, string | undefined>;
    const limit = Math.min(500, Math.max(1, Number(q.limit ?? 100) || 100));
    const page = Math.max(1, Number(q.page ?? 1) || 1);
    const vals: unknown[] = [u.id];
    const p = (v: unknown) => {
      vals.push(v);
      return `$${vals.length}`;
    };
    const where = ['a.owner_id = $1', VISIBLE];
    if (q.archived !== 'true') where.push('NOT a.is_archived');
    const people = (q.person ?? '').split(',').filter(isUuid);
    // Alle personene må være med i bildet.
    for (const pid of people) where.push(`EXISTS (SELECT 1 FROM faces f WHERE f.asset_id = a.id AND f.person_id = ${p(pid)})`);
    if (q.place) where.push(`(a.city ILIKE ${p(q.place)} OR a.country ILIKE ${p(q.place)})`);
    if (q.from) {
      if (!Number.isFinite(Date.parse(q.from))) throw new HttpError(400, 'Ugyldig fra-dato');
      where.push(`${LOCAL} >= ${p(q.from)}::timestamp`);
    }
    if (q.to) {
      if (!Number.isFinite(Date.parse(q.to))) throw new HttpError(400, 'Ugyldig til-dato');
      // En dato uten klokkeslett tar med hele dagen.
      where.push(/^\d{4}-\d{2}-\d{2}$/.test(q.to) ? `${LOCAL} < ${p(q.to)}::date + 1` : `${LOCAL} <= ${p(q.to)}::timestamp`);
    }
    if (q.type === 'image' || q.type === 'video') where.push(`a.type = ${p(q.type)}`);
    // «Levende bilder»: bilder med en kort video (Apple Live Photos, Google og Samsung Motion Photos).
    if (q.type === 'live' || q.live === 'true') where.push(`a.type = 'image' AND a.live_photo_video_id IS NOT NULL`);
    // Kamera: modellen («iPhone 16 Pro»), eller merke og modell («Apple iPhone 16 Pro»).
    if (q.camera) where.push(`(a.camera_model ILIKE ${p(q.camera)} OR concat_ws(' ', a.camera_make, a.camera_model) ILIKE ${p(q.camera)})`);
    if (q.favorite === 'true') where.push('a.is_favorite');
    if (q.tag) where.push(`EXISTS (SELECT 1 FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE at.asset_id = a.id AND lower(t.name) = lower(${p(q.tag)}))`);
    if (q.album && isUuid(q.album)) where.push(`EXISTS (SELECT 1 FROM album_assets aa WHERE aa.asset_id = a.id AND aa.album_id = ${p(q.album)})`);

    const text = (q.q ?? '').trim();
    // Søketype: «smart» (innhold med CLIP, pluss treff i navn, stikkord, steder, ting og personer), eller bare
    // i filnavnet, beskrivelsen eller stien (mappen).
    const searchType = SEARCH_TYPES[String(q.search_type ?? q.mode ?? 'smart').toLowerCase()];
    if (!searchType) throw new HttpError(400, 'Ukjent søketype. Gyldige: smart, filename, description, path');
    if (text && searchType !== 'smart') {
      const like = p(`%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      const col = searchType === 'filename' ? 'a.original_name' : searchType === 'description' ? 'a.description' : 'a.original_path';
      const rows = await sql.query(
        `SELECT ${LIST_COLUMNS}, true AS text_match, NULL::float AS distance FROM assets a
          WHERE ${where.join(' AND ')} AND COALESCE(${col} ILIKE ${like}, false) ORDER BY ${LOCAL} DESC LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
        vals,
      );
      return rows.map(serializeAsset);
    }
    let textMatch = 'false';
    if (text) {
      const like = p(`%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      textMatch = `COALESCE(a.original_name ILIKE ${like} OR a.city ILIKE ${like} OR a.country ILIKE ${like} OR a.description ILIKE ${like}
        OR EXISTS (SELECT 1 FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE at.asset_id = a.id AND t.name ILIKE ${like})
        OR EXISTS (SELECT 1 FROM objects o WHERE o.asset_id = a.id AND o.score >= 0.4 AND (o.label ILIKE ${like} OR o.label_en ILIKE ${like}))
        OR EXISTS (SELECT 1 FROM faces f JOIN people pe ON pe.id = f.person_id WHERE f.asset_id = a.id AND ${PERSON_MATCH('pe', like)}), false)`;
    }
    let vec: number[] | null = null;
    const ml = app.ctx.ml;
    if (text && ml.enabled) {
      try {
        vec = normalize(await ml.clipText(text));
      } catch (e) {
        app.ctx.log.warn(`Smart søk uten CLIP: ${String(e)}`);
      }
    }
    let sqlText: string;
    if (vec) {
      const v = p(toVector(vec));
      sqlText = `SELECT ${LIST_COLUMNS}, ${textMatch} AS text_match, ce.embedding <=> ${v}::vector AS distance
          FROM assets a LEFT JOIN clip_embeddings ce ON ce.asset_id = a.id AND vector_dims(ce.embedding) = vector_dims(${v}::vector)
         WHERE ${where.join(' AND ')} AND (ce.asset_id IS NOT NULL OR ${textMatch})
         ORDER BY ${textMatch} DESC, distance ASC NULLS LAST, ${LOCAL} DESC`;
    } else {
      sqlText = `SELECT ${LIST_COLUMNS}, ${text ? 'true' : 'false'} AS text_match, NULL::float AS distance FROM assets a
         WHERE ${where.join(' AND ')} ${text ? `AND ${textMatch}` : ''} ORDER BY ${LOCAL} DESC`;
    }
    const rows = await sql.query(`${sqlText} LIMIT ${limit} OFFSET ${(page - 1) * limit}`, vals);
    return rows.map(serializeAsset);
  });

  // ---------- kart ----------
  f.get('/api/map/markers', async (req) => {
    const u = requireUser(req);
    const q = req.query as { bbox?: string; from?: string; to?: string; favorites?: string };
    const vals: unknown[] = [u.id];
    const where = ['a.owner_id = $1', VISIBLE, 'NOT a.is_archived', 'a.lat IS NOT NULL', 'a.lon IS NOT NULL'];
    if (q.bbox) {
      // bbox = vest,sør,øst,nord (lengde- og breddegrad)
      const b = q.bbox.split(',').map(Number);
      if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) throw new HttpError(400, 'bbox må være vest,sør,øst,nord');
      vals.push(b[1], b[3]);
      where.push(`a.lat BETWEEN $${vals.length - 1} AND $${vals.length}`);
      vals.push(b[0], b[2]);
      // Over datolinjen (vest > øst) blir det to biter.
      where.push(b[0] <= b[2] ? `a.lon BETWEEN $${vals.length - 1} AND $${vals.length}` : `(a.lon >= $${vals.length - 1} OR a.lon <= $${vals.length})`);
    }
    if (q.from && Number.isFinite(Date.parse(q.from))) {
      vals.push(q.from);
      where.push(`${LOCAL} >= $${vals.length}::timestamp`);
    }
    if (q.to && Number.isFinite(Date.parse(q.to))) {
      vals.push(q.to);
      where.push(/^\d{4}-\d{2}-\d{2}$/.test(q.to) ? `${LOCAL} < $${vals.length}::date + 1` : `${LOCAL} <= $${vals.length}::timestamp`);
    }
    if (q.favorites === 'true') where.push('a.is_favorite');
    return sql.query(`SELECT a.id, a.lat, a.lon FROM assets a WHERE ${where.join(' AND ')} ORDER BY ${LOCAL} DESC LIMIT 100000`, vals);
  });

  f.get('/api/places/:city/assets', async (req) => {
    const u = requireUser(req);
    const city = decodeURIComponent((req.params as { city: string }).city);
    const rows = await sql.query(
      `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived AND a.city = $2 ORDER BY ${LOCAL} DESC`,
      [u.id, city],
    );
    return rows.map(serializeAsset);
  });

  f.get('/api/things/:label/assets', async (req) => {
    const u = requireUser(req);
    const label = decodeURIComponent((req.params as { label: string }).label);
    const rows = await sql.query(
      `SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived
          AND EXISTS (SELECT 1 FROM objects o WHERE o.asset_id = a.id AND o.label = $2 AND o.score >= 0.5)
        ORDER BY ${LOCAL} DESC`,
      [u.id, label],
    );
    return rows.map(serializeAsset);
  });

  // ---------- minner ----------
  /** «For ett år siden» o.l.: bilder tatt på samme dag (±1 dag) tidligere år. ?date=2026-11-29 for en annen dag. */
  f.get('/api/memories', async (req) => {
    const u = requireUser(req);
    const q = req.query as { date?: string };
    const today = q.date && /^\d{4}-\d{2}-\d{2}$/.test(q.date) ? q.date : new Date().toISOString().slice(0, 10);
    const rows = await sql.query<Record<string, any> & { years_ago: number }>(
      `SELECT ${LIST_COLUMNS}, (extract(year from $2::date) - extract(year from ${LOCAL}))::int AS years_ago
         FROM assets a
        WHERE a.owner_id = $1 AND ${VISIBLE} AND NOT a.is_archived
          AND extract(year from ${LOCAL}) < extract(year from $2::date)
          AND abs((${LOCAL} + make_interval(years => (extract(year from $2::date) - extract(year from ${LOCAL}))::int))::date - $2::date) <= 1
        ORDER BY years_ago, a.is_favorite DESC, ${LOCAL}`,
      [u.id, today],
    );
    const groups = new Map<number, Record<string, any>[]>();
    for (const r of rows) {
      const g = groups.get(r.years_ago) ?? [];
      if (g.length < 30) g.push(r);
      groups.set(r.years_ago, g);
    }
    const word = (n: number) => (n === 1 ? 'ett år' : `${n} år`);
    return [...groups.entries()].map(([n, assets]) => ({
      title: `For ${word(n)} siden`,
      years_ago: n,
      year: Number(today.slice(0, 4)) - n,
      assets: assets.map(({ years_ago, ...a }) => serializeAsset(a)),
    }));
  });
}
