import { valg } from '../analyse.js';
import { motivsok } from '../motivsok.js';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { LIST_COLUMNS, VISIBLE, serializeAsset } from '../assets.js';
import { filterWhere } from '../bibliotekFilter.js';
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
    const [people, places, things, motifs, tags, cameras] = await Promise.all([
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
      // Foreslå bare kombinasjoner som går igjen i brukerens eget bibliotek.
      sql.query(
        `SELECT o.color || ' ' || o.label AS label, count(DISTINCT o.asset_id)::int AS count,
                (array_agg(o.asset_id ORDER BY o.score DESC))[1] AS cover
           FROM objects o JOIN assets a ON a.id=o.asset_id WHERE ${base} AND o.score >= 0.6
             AND o.color IS NOT NULL AND o.label_en IN ('car','truck','bus','bicycle','motorcycle','boat','dog','cat','horse','bird')
           GROUP BY o.color, o.label HAVING count(DISTINCT o.asset_id)>=3 ORDER BY count DESC, label LIMIT 12`,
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
    return { people, places, things, motifs, tags, cameras };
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
    // Type og filtre: `type=image|video|live|screenshot`, `favorite=true`, eller `filter=screenshot,raw …` (bibliotekFilter.ts).
    // «Levende bilder»: bilder med en kort video (Apple Live Photos, Google og Samsung Motion Photos).
    where.push(...filterWhere(q));
    // Kamera: modellen («iPhone 16 Pro»), eller merke og modell («Apple iPhone 16 Pro»).
    if (q.camera) where.push(`(a.camera_model ILIKE ${p(q.camera)} OR concat_ws(' ', a.camera_make, a.camera_model) ILIKE ${p(q.camera)})`);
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
    if (text.length > 1024) throw new HttpError(400, 'Søket er for langt');
    const names = text ? await sql.query<{id:string; name:string|null; skjold_name:string|null}>(
      `SELECT id, name, skjold_name FROM people WHERE owner_id=$1 AND NOT is_hidden AND folder_id IS NULL
       AND (name IS NOT NULL OR skjold_name IS NOT NULL)`, [u.id]) : [];
    const plan = motivsok(text, names);
    for (const group of plan.grupper) {
      where.push(`EXISTS (SELECT 1 FROM faces f WHERE f.asset_id=a.id AND f.person_id=ANY(${p(group)}::uuid[]))`);
    }
    const aktiv=await valg(app.ctx,u.id);
    let tid='NULL::integer';
    if(text){
      const treff=p('%'+text.replace(/[\\%_]/g,c=>'\\'+c)+'%');
      tid=`CASE WHEN a.type='video' THEN (SELECT min(video_ms) FROM (
        SELECT video_ms FROM video_tekst WHERE asset_id=a.id AND tekst ILIKE ${treff}
          AND ((kilde='tale' AND ${aktiv.tale}) OR (kilde='tekst' AND ${aktiv.tekst}))
        UNION ALL SELECT video_ms FROM objects WHERE asset_id=a.id AND label ILIKE ${treff} AND ${aktiv.motiv}
        UNION ALL SELECT video_ms FROM clip_motiv WHERE asset_id=a.id AND label ILIKE ${treff} AND ${aktiv.motiv}
        UNION ALL SELECT fa.video_ms FROM faces fa JOIN people pe ON pe.id=fa.person_id WHERE fa.asset_id=a.id
          AND pe.owner_id=$1 AND NOT pe.is_hidden AND pe.folder_id IS NULL AND ${aktiv.ansikter} AND ${PERSON_MATCH('pe',treff)}
      ) tider) END`;
    }
    let textMatch = plan.bareNavn ? 'true' : 'false';
    if (text && !plan.bareNavn) {
      const like = p(`%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      textMatch = `COALESCE(a.original_name ILIKE ${like} OR a.city ILIKE ${like} OR a.country ILIKE ${like} OR a.description ILIKE ${like}
        OR EXISTS (SELECT 1 FROM clip_motiv cm WHERE cm.asset_id=a.id AND cm.label ILIKE ${like} AND ${aktiv.motiv})
        OR EXISTS (SELECT 1 FROM asset_ocr ocr WHERE ocr.asset_id=a.id AND ${aktiv.egneValg.tekst} AND replace(ocr.tekst, chr(10), ' ') ILIKE ${like})
        OR EXISTS (SELECT 1 FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE at.asset_id = a.id AND t.name ILIKE ${like})
        OR EXISTS (SELECT 1 FROM objects o WHERE o.asset_id = a.id AND ${aktiv.egneValg.motiv} AND o.score >= 0.4 AND (o.label ILIKE ${like} OR o.label_en ILIKE ${like}))
        OR EXISTS (SELECT 1 FROM faces f JOIN people pe ON pe.id = f.person_id WHERE f.asset_id = a.id AND pe.owner_id=$1 AND NOT pe.is_hidden AND pe.folder_id IS NULL AND ${PERSON_MATCH('pe', like)}), false)`;
    }
    let vec: number[] | null = null;
    const ml = app.ctx.ml;
    if (plan.visual && ml.enabled && aktiv.motiv) {
      try {
        vec = normalize(await ml.clipText(plan.visual));
      } catch (e) {
        app.ctx.log.warn('Smart søk uten CLIP');
      }
    }
    // En farge må høre til samme objekt. CLIP vurderer fortsatt hele scenen.
    const colorMatch = plan.par.map(([color, word]) => {
      const label = p(word);
      return `EXISTS (SELECT 1 FROM objects o WHERE o.asset_id=a.id AND ${aktiv.egneValg.motiv} AND o.score>=0.4
        AND o.color=${p(color)} AND (o.label=${label} OR o.label_en=${label}))`;
    }).join(' AND ') || 'false';
    const simpleColor = plan.par.length === 1 && plan.terms.length === 2;
    let objectMatch = 'false';
    if (!simpleColor && plan.terms.length && (vec || plan.terms.length === 1)) {
      const terms = p(plan.terms);
      objectMatch = `EXISTS (SELECT 1 FROM objects o WHERE o.asset_id=a.id AND ${aktiv.egneValg.motiv} AND o.score>=0.4
        AND (o.label=ANY(${terms}::text[]) OR o.label_en=ANY(${terms}::text[])))`;
    }
    const v = vec ? p(toVector(vec)) : null;
    const distance = v ? `ce.embedding <=> ${v}::vector` : 'NULL::float';
    const join = v ? `LEFT JOIN clip_embeddings ce ON ce.asset_id=a.id AND vector_dims(ce.embedding)=vector_dims(${v}::vector)` : '';
    // Ikke fyll opp resten av siden med vilkårlige bilder. Gi sikre objekter en liten bonus.
    const fallback = simpleColor ? 'color_match' : plan.terms.length === 1 ? 'object_match' : 'false';
    // Ved flere motiv må scenen også passe. En svart bil alene holder ikke for «svart bil på stranda».
    const bonus = simpleColor ? '0'
      : 'CASE WHEN color_match THEN 0.04 WHEN object_match THEN 0.025 ELSE 0 END';
    const sqlText = `SELECT * FROM (
      SELECT ${LIST_COLUMNS}, ${tid} AS treff_ms, ${textMatch} AS text_match, ${distance} AS distance,
        ${colorMatch} AS color_match, ${objectMatch} AS object_match, ${LOCAL} AS search_time
      FROM assets a ${join} WHERE ${where.join(' AND ')}
    ) hits WHERE ${text ? `treff_ms IS NOT NULL OR text_match OR ${fallback} OR distance < 0.83` : 'true'}
    ORDER BY text_match DESC, ${simpleColor ? 'color_match DESC,' : ''}
      distance - ${bonus} ASC NULLS LAST, search_time DESC, id`;
    const rows = await sql.query(`${sqlText} LIMIT ${limit} OFFSET ${(page - 1) * limit}`, vals);
    return rows.map(({ search_time, color_match, object_match, ...asset }) => serializeAsset(asset));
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
    return sql.query(`SELECT a.id, a.lat, a.lon, a.type, a.duration_ms, a.is_favorite, to_char(${LOCAL}, 'YYYY-MM-DD"T"HH24:MI:SS') AS taken_at FROM assets a WHERE ${where.join(' AND ')} ORDER BY ${LOCAL} DESC LIMIT 100000`, vals);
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
