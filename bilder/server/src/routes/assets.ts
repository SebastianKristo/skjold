import { valg } from '../analyse.js';
import { DELT } from './samtaler.js';
import { createWriteStream } from 'node:fs';
import { mkdir, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { one } from '../db.js';
import { IN_LIBRARY, LIST_COLUMNS, NOT_LIVE_PART, VISIBLE, canView, sha1File, insertAsset, processNew, serializeAsset, withLiveParts } from '../assets.js';
import { HttpError, isUuid, needUuid, requireUser, sendFile, uuidList } from '../http.js';
import { mediaType, mimeFor } from '../media/images.js';
import { readMetadata } from '../media/exif.js';
import { randomKey } from '../auth.js';
import { removeDerived } from '../jobs.js';
import { tilBuffer } from '../slettevern.js';
import { quotaMessage, storageOf } from '../kvote.js';
import { ryddStabler, stablerFor } from '../stabler.js';
import { finnesFraFor, lesEtterspurt, type Rad } from '../backupFinnes.js';
import { datoUttrykk, erSideSortering, filterWhere, lesSortering, rekkefolge, SIDE_STR } from '../bibliotekFilter.js';
import type { Ctx } from '../context.js';

/** I en video finnes samme person i mange scener. Vis hver person én gang, og ukjente bare fra selve forhåndsvisningen. */
function ettPerPerson<T extends { person_id?: string | null; video_ms?: number | null }>(ansikter: T[]): T[] {
  const sett = new Set(ansikter.filter((a) => a.video_ms == null).map((a) => a.person_id));
  return ansikter.filter((a) => a.video_ms == null || (a.person_id && !sett.has(a.person_id) && sett.add(a.person_id)));
}

/** Lokal tid for tidslinjen. Uten metadata ennå brukes opplastingstiden. */
export const LOCAL = `COALESCE(a.local_taken_at, a.created_at AT TIME ZONE 'UTC')`;

/**
 * Sletter assets for godt: rader, miniatyrer, og originalen hvis den er vår (aldri filer i eksterne biblioteker).
 * Videodelen av et levende bilde slettes sammen med bildet.
 */
export async function purgeAssets(ctx: Ctx, ids: string[], o: { buffer?: boolean } = {}) {
  const stabler = await stablerFor(ctx.sql, ids);
  for (const id of await withLiveParts(ctx.sql, ids)) {
    const a = await one<{ original_path: string; source: string; library_id: string | null }>(ctx.sql, 'SELECT original_path, source, library_id FROM assets WHERE id = $1', [id]);
    if (!a) continue;
    const egen = !a.library_id && ctx.storage.owns(a.original_path);
    if (egen && o.buffer && ctx.config.slettetDager > 0) {
      const sikret = await tilBuffer(ctx, id).catch(() => false);
      if (!sikret) throw new HttpError(503, 'Kunne ikke sikre originalen. Slettingen er stoppet.');
    }
    await removeDerived(ctx, id);
    const slettet = await ctx.sql.query('DELETE FROM assets WHERE id = $1 AND original_path = $2 RETURNING id', [id, a.original_path]);
    if (slettet.length && egen) await rm(a.original_path, { force: true });
  }
  // Stablene bildene var med i: nytt forsidebilde, og en tom stabel fjernes.
  await ryddStabler(ctx.sql, [], stabler);
}

/**
 * Stabler i tidslinjen (`stacks=true`): bare forsidebildet vises, med `stack_count` (synlige bilder i stabelen).
 * En stabel uten forsidebilde viser alle bildene.
 */
const BARE_FORSIDE = `(a.stack_id IS NULL OR NOT EXISTS (SELECT 1 FROM stacks st WHERE st.id = a.stack_id AND st.cover_asset_id IS NOT NULL AND st.cover_asset_id <> a.id))`;
const STABEL_ANTALL = `CASE WHEN a.stack_id IS NULL THEN NULL ELSE (SELECT count(*)::int FROM assets m WHERE m.stack_id = a.stack_id
  AND NOT m.is_trashed AND NOT m.is_archived AND NOT m.is_offline) END AS stack_count`;

const I_TIDSLINJEN = `(a.owner_id=$1 OR a.id IN (
  SELECT l.asset_id FROM lagrede_bilder l JOIN assets a ON a.id=l.asset_id
  JOIN meldinger m ON m.til=l.bruker AND m.bilder @> ARRAY[l.asset_id]
  WHERE l.bruker=$1 AND ${DELT} AND (m.album_id IS NOT NULL OR m.fra=a.owner_id)))`;

export function assetRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql, storage } = ctx;

  // ---------- tidslinjen ----------
  // Filtre (`filter=screenshot`, også de gamle `type`, `live` og `favorites`) og sortering (`sort=oldest`) står i
  // bibliotekFilter.ts. Sortert på størrelse eller navn deles tidslinjen i sider («side-1», «side-2» …) i stedet for måneder.
  // Tidssonen fra appen brukes i SQL. Godta bare navn databasen kjenner, og husk svaret.
  const kjenteSoner = new Map<string, boolean>();
  async function tidssone(tz: string | undefined): Promise<string | null> {
    if (!tz || !/^[A-Za-z][A-Za-z0-9_+\-/]{0,63}$/.test(tz)) return null;
    let ok = kjenteSoner.get(tz);
    if (ok === undefined) {
      try { await sql.query(`SELECT now() AT TIME ZONE $1`, [tz]); ok = true; } catch { ok = false; }
      if (kjenteSoner.size < 600) kjenteSoner.set(tz, ok);
    }
    return ok ? tz : null;
  }

  f.get('/api/timeline/buckets', async (req) => {
    const u = requireUser(req);
    const q = req.query as Record<string, string | undefined>;
    const sort = lesSortering(q);
    const where = [I_TIDSLINJEN, VISIBLE, 'NOT a.is_archived', ...filterWhere(q)];
    if (q.stacks === 'true') where.push(BARE_FORSIDE);
    if (erSideSortering(sort)) {
      const r = await one<{ n: number }>(sql, `SELECT count(*)::int AS n FROM assets a WHERE ${where.join(' AND ')}`, [u.id]);
      const n = r?.n ?? 0;
      return Array.from({ length: Math.ceil(n / SIDE_STR) }, (_, i) => ({ bucket: `side-${i + 1}`, count: Math.min(SIDE_STR, n - i * SIDE_STR) }));
    }
    const fmt = q.size === 'day' ? 'YYYY-MM-DD' : 'YYYY-MM';
    // Et lite utvalg fordelt over hele måneden. Bruk nøyaktig samme tilgang,
    // filter og rekkefølge som /bucket, også når stabler er slått sammen.
    if (q.previews === 'true' && fmt === 'YYYY-MM') {
      // «days»: antall bilder per dag i måneden, i samme rekkefølge som /bucket gir dem. Appen bruker det til å gi
      // en måned som ikke er hentet, nøyaktig samme høyde og ruter som når bildene kommer. Dagen regnes slik appen
      // gjør det: tidspunktet bildet ble tatt, i tidssonen til enheten (`tz`). Uten gyldig `tz` utelates feltet.
      const tz = await tidssone(q.tz);
      if (tz) {
        const maned = `to_char(${datoUttrykk(sort, LOCAL)}, 'YYYY-MM')`;
        return sql.query(
          `WITH bilder AS (
             SELECT ${maned} AS bucket, a.id, a.thumbhash,
                    to_char(COALESCE(a.taken_at, a.created_at) AT TIME ZONE $2, 'YYYY-MM-DD') AS dag,
                    row_number() OVER w AS nr, count(*) OVER w AS antall
             FROM assets a WHERE ${where.join(' AND ')}
             WINDOW w AS (PARTITION BY ${maned} ORDER BY ${rekkefolge(sort, LOCAL)} ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
           ), skifter AS (
             SELECT bucket, nr, CASE WHEN dag IS DISTINCT FROM lag(dag) OVER (PARTITION BY bucket ORDER BY nr) THEN 1 ELSE 0 END AS ny FROM bilder
           ), lop AS (
             SELECT bucket, sum(ny) OVER (PARTITION BY bucket ORDER BY nr) AS nummer FROM skifter
           ), dager AS (
             SELECT bucket, json_agg(n ORDER BY nummer) AS days FROM (SELECT bucket, nummer, count(*)::int AS n FROM lop GROUP BY bucket, nummer) x GROUP BY bucket
           )
           SELECT b.bucket, max(b.antall)::int AS count,
                  json_agg(json_build_object('id', b.id, 'thumbhash', b.thumbhash) ORDER BY b.nr) AS previews,
                  (SELECT d.days FROM dager d WHERE d.bucket = b.bucket) AS days
           FROM bilder b
           WHERE b.antall <= 36 OR ((b.nr - 1) * 35) % greatest(1, b.antall - 1) < 35
           GROUP BY b.bucket ORDER BY b.bucket ${sort === 'oldest' ? 'ASC' : 'DESC'}`,
          [u.id, tz],
        );
      }
      return sql.query(
        `WITH bilder AS (
           SELECT to_char(${datoUttrykk(sort, LOCAL)}, 'YYYY-MM') AS bucket,
                  a.id, a.thumbhash, row_number() OVER w AS nr, count(*) OVER w AS antall
           FROM assets a WHERE ${where.join(' AND ')}
           WINDOW w AS (PARTITION BY to_char(${datoUttrykk(sort, LOCAL)}, 'YYYY-MM')
                        ORDER BY ${rekkefolge(sort, LOCAL)} ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING)
         )
         SELECT bucket, max(antall)::int AS count,
                json_agg(json_build_object('id', id, 'thumbhash', thumbhash) ORDER BY nr) AS previews
         FROM bilder
         WHERE antall <= 36 OR ((nr - 1) * 35) % greatest(1, antall - 1) < 35
         GROUP BY bucket ORDER BY bucket ${sort === 'oldest' ? 'ASC' : 'DESC'}`,
        [u.id],
      );
    }
    return sql.query(
      `SELECT to_char(${datoUttrykk(sort, LOCAL)}, '${fmt}') AS bucket, count(*)::int AS count FROM assets a WHERE ${where.join(' AND ')}
        GROUP BY 1 ORDER BY 1 ${sort === 'oldest' ? 'ASC' : 'DESC'}`,
      [u.id],
    );
  });

  f.get('/api/timeline/bucket', async (req) => {
    const u = requireUser(req);
    const q = req.query as Record<string, string | undefined>;
    const sort = lesSortering(q);
    const b = String(q.bucket ?? '');
    const where = [I_TIDSLINJEN, VISIBLE, 'NOT a.is_archived', ...filterWhere(q)];
    const stabler = q.stacks === 'true';
    if (stabler) where.push(BARE_FORSIDE);
    const kolonner = `${LIST_COLUMNS}${stabler ? `, ${STABEL_ANTALL}` : ''}`;
    const side = /^side-(\d{1,6})$/.exec(b);
    if (side) {
      if (!erSideSortering(sort)) throw new HttpError(400, 'Sider brukes bare sortert på størrelse eller navn');
      const fra = (Number(side[1]) - 1) * SIDE_STR;
      const rows = await sql.query(`SELECT ${kolonner} FROM assets a WHERE ${where.join(' AND ')} ORDER BY ${rekkefolge(sort, LOCAL)} LIMIT ${SIDE_STR} OFFSET ${Math.max(0, fra)}`, [u.id]);
      return rows.map(serializeAsset);
    }
    const fmt = /^\d{4}-\d{2}-\d{2}$/.test(b) ? 'YYYY-MM-DD' : /^\d{4}-\d{2}$/.test(b) ? 'YYYY-MM' : null;
    if (!fmt) throw new HttpError(400, 'bucket må være på formen 2026-11 eller 2026-11-29');
    where.push(`to_char(${datoUttrykk(sort, LOCAL)}, '${fmt}') = $2`);
    const rows = await sql.query(`SELECT ${kolonner} FROM assets a WHERE ${where.join(' AND ')} ORDER BY ${rekkefolge(sort, LOCAL)}`, [u.id, b]);
    return rows.map(serializeAsset);
  });

  // ---------- én asset ----------
  async function viewable(req: FastifyRequest, id: string) {
    const u = requireUser(req);
    if (!isUuid(id) || !(await canView(sql, u.id, id))) throw new HttpError(404, 'Finner ikke bildet');
    // Bilder i en låst mappe krever opplåsingsnøkkelen (folders.ts).
    await app.laas.krevAssets(req, [id]);
    return u;
  }
  async function owned(req: FastifyRequest, userId: string, id: string) {
    const a = await one<Record<string, any>>(sql, 'SELECT * FROM assets WHERE id = $1 AND owner_id = $2', [id, userId]);
    if (!a) throw new HttpError(404, 'Finner ikke bildet');
    await app.laas.krev(req, a.folder_id);
    return a;
  }

  f.get('/api/assets/:id/ocr', async (req) => {
    const id = needUuid((req.params as {id:string}).id);
    await viewable(req,id);
    const resultat = await one(sql,'SELECT tekst, ord FROM asset_ocr WHERE asset_id=$1',[id]);
    if (resultat) return resultat;
    const eier=await one(sql,'SELECT owner_id FROM assets WHERE id=$1',[id]);
    const v=await valg(app.ctx,eier!.owner_id);
    if (!v.tekst || v.pause) throw new HttpError(503,'Tekstgjenkjenning er ikke aktiv på serveren');
    const jobb = await one(sql, `SELECT status FROM jobs WHERE type='ocr' AND asset_id=$1 ORDER BY id DESC LIMIT 1`,[id]);
    if (jobb?.status === 'failed') throw new HttpError(503,'Kunne ikke lese teksten i bildet');
    if (jobb?.status === 'pending') await sql.query(`UPDATE jobs SET priority=5 WHERE type='ocr' AND asset_id=$1 AND status='pending'`,[id]);
    if (!jobb && await one(sql, "SELECT id FROM assets WHERE id=$1 AND type='image'",[id])) await app.ctx.jobs.enqueue('ocr',id,undefined,5);
    return { venter:true };
  });

  f.get('/api/assets/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    const u = await viewable(req, id);
    const a = (await one<Record<string, any>>(sql, 'SELECT * FROM assets WHERE id = $1', [id]))!;
    const [faces, objects, tags, albums, files, folder] = await Promise.all([
      sql.query(
        `SELECT f.id, f.x1, f.y1, f.x2, f.y2, f.score, f.source, f.person_id, f.video_ms, p.name AS person_name, p.is_hidden AS person_hidden
           FROM faces f LEFT JOIN people p ON p.id = f.person_id WHERE f.asset_id = $1 ORDER BY f.x1`,
        [id],
      ),
      sql.query('SELECT id, label, label_en, score, x1, y1, x2, y2 FROM objects WHERE asset_id = $1 ORDER BY score DESC', [id]),
      sql.query('SELECT t.id, t.name, at.source FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE at.asset_id = $1 ORDER BY t.name', [id]),
      sql.query(
        `SELECT al.id, CASE WHEN al.person_id IS NOT NULL AND al.owner_id <> $2 THEN 'Bilder av deg' ELSE al.name END AS name
           FROM album_assets aa JOIN albums al ON al.id = aa.album_id
          LEFT JOIN album_members m ON m.album_id = al.id AND m.user_id = $2
          WHERE aa.asset_id = $1 AND (al.owner_id = $2 OR m.user_id IS NOT NULL) ORDER BY al.name`,
        [id, u.id],
      ),
      sql.query<{ kind: string }>('SELECT kind FROM asset_files WHERE asset_id = $1', [id]),
      // Den avlukkede mappa bildet ligger i (bare eieren ser bilder i en mappe).
      a.folder_id ? one<{ id: string; name: string; require_unlock: boolean }>(sql, 'SELECT id, name, require_unlock FROM folders WHERE id = $1', [a.folder_id]) : null,
    ]);
    const out = serializeAsset(a);
    // Stabelen bildet er med i (bare eieren ser stabler).
    const stabel = a.stack_id && a.owner_id === u.id
      ? await one<{ id: string; cover_asset_id: string | null; source: string; count: number }>(
          sql,
          `SELECT s.id, s.cover_asset_id, s.source, (SELECT count(*)::int FROM assets m WHERE m.stack_id = s.id AND NOT m.is_trashed AND NOT m.is_offline) AS count
             FROM stacks s WHERE s.id = $1`,
          [a.stack_id],
        )
      : null;
    // Levende bilde: om videoen er klar til å spilles, og hvor lang den er.
    const live = a.type === 'image' && a.live_photo_video_id
      ? await one<{ duration_ms: number | null; ready: boolean }>(
          sql,
          `SELECT v.duration_ms, EXISTS (SELECT 1 FROM asset_files f WHERE f.asset_id = v.id AND f.kind = 'video_web') AS ready FROM assets v WHERE v.id = $1`,
          [a.live_photo_video_id],
        )
      : null;
    return {
      ...out,
      live_video: live ? { id: a.live_photo_video_id, duration_ms: live.duration_ms, ready: live.ready } : null,
      exif: {
        camera_make: a.camera_make, camera_model: a.camera_model, lens: a.lens, iso: a.iso, aperture: a.aperture, shutter: a.shutter,
        focal_length: a.focal_length, orientation: a.orientation, width: a.width, height: a.height, file_size: Number(a.file_size),
        lat: a.lat, lon: a.lon, city: a.city, country: a.country, timezone: a.timezone, taken_at: a.taken_at, description: a.description,
      },
      faces: ettPerPerson(faces).map((x) => ({ id: x.id, box: [x.x1, x.y1, x.x2, x.y2], score: x.score, source: x.source, person: x.person_id ? { id: x.person_id, name: x.person_name, is_hidden: x.person_hidden } : null })),
      objects: objects.map((o) => ({ id: o.id, label: o.label, label_en: o.label_en, score: o.score, box: [o.x1, o.y1, o.x2, o.y2] })),
      tags,
      albums,
      files: files.map((x) => x.kind),
      folder: folder ?? null,
      stack: stabel ?? null,
      is_owner: a.owner_id === u.id,
    };
  });

  const fileOf = async (id: string, kind: string) => (await one<{ path: string }>(sql, 'SELECT path FROM asset_files WHERE asset_id = $1 AND kind = $2', [id, kind]))?.path;

  f.get('/api/assets/:id/thumb', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await viewable(req, id);
    const p = await fileOf(id, 'thumb');
    if (!p) throw new HttpError(404, 'Miniatyren er ikke laget ennå');
    return sendFile(req, reply, p, 'image/webp', { cache: 'private, max-age=31536000, immutable' });
  });

  f.get('/api/assets/:id/preview', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await viewable(req, id);
    const p = (await fileOf(id, 'preview')) ?? (await fileOf(id, 'thumb'));
    if (!p) throw new HttpError(404, 'Forhåndsvisningen er ikke laget ennå');
    return sendFile(req, reply, p, 'image/webp', { cache: 'private, max-age=31536000, immutable' });
  });

  f.get('/api/assets/:id/original', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await viewable(req, id);
    const a = (await one<{ original_path: string; original_name: string; mime_type: string | null }>(sql, 'SELECT original_path, original_name, mime_type FROM assets WHERE id = $1', [id]))!;
    const dl = (req.query as { download?: string }).download === 'true';
    return sendFile(req, reply, a.original_path, a.mime_type ?? mimeFor(a.original_name), { download: dl ? a.original_name : undefined });
  });

  f.get('/api/assets/:id/video', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    await viewable(req, id);
    const a = (await one<{ type: string; original_path: string; live_photo_video_id: string | null }>(sql, 'SELECT type, original_path, live_photo_video_id FROM assets WHERE id = $1', [id]))!;
    // For et Live Photo gir /video den korte videoen.
    const vid = a.type === 'image' && a.live_photo_video_id ? a.live_photo_video_id : id;
    if (a.type !== 'video' && !a.live_photo_video_id) throw new HttpError(404, 'Dette er ikke en video');
    const p = await fileOf(vid, 'video_web');
    if (!p) throw new HttpError(404, 'Videoen er ikke klar ennå');
    return sendFile(req, reply, p, 'video/mp4');
  });

  f.patch('/api/assets/:id', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id);
    await owned(req, u.id, id);
    const b = (req.body ?? {}) as { is_favorite?: boolean; is_archived?: boolean; description?: string | null; taken_at?: string; lat?: number | null; lon?: number | null };
    const sets: string[] = [];
    const vals: unknown[] = [id];
    const set = (col: string, v: unknown) => {
      vals.push(v);
      sets.push(`${col} = $${vals.length}`);
    };
    if (typeof b.is_favorite === 'boolean') set('is_favorite', b.is_favorite);
    if (typeof b.is_archived === 'boolean') {
      set('is_archived', b.is_archived);
      // Videodelen av et levende bilde følger bildet.
      await sql.query('UPDATE assets SET is_archived = $2 WHERE id = (SELECT live_photo_video_id FROM assets WHERE id = $1)', [id, b.is_archived]);
    }
    const arkiv = typeof b.is_archived === 'boolean';
    if (b.description === null || typeof b.description === 'string') set('description', b.description ? b.description.slice(0, 5000) : null);
    if (typeof b.taken_at === 'string') {
      const d = new Date(b.taken_at);
      if (!Number.isFinite(d.getTime())) throw new HttpError(400, 'Ugyldig dato');
      set('taken_at', d);
      // Klokkeslettet slik brukeren skrev det, er den lokale tiden.
      const m = b.taken_at.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)/);
      set('local_taken_at', m ? `${m[1]} ${m[2].length === 5 ? `${m[2]}:00` : m[2]}` : d.toISOString().slice(0, 19).replace('T', ' '));
    }
    if (b.lat !== undefined || b.lon !== undefined) {
      if (b.lat === null || b.lon === null) {
        set('lat', null);
        set('lon', null);
        set('city', null);
        set('country', null);
      } else {
        const lat = Number(b.lat);
        const lon = Number(b.lon);
        if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new HttpError(400, 'Ugyldig posisjon');
        const place = ctx.geocoder.lookup(lat, lon);
        set('lat', lat);
        set('lon', lon);
        set('city', place.city);
        set('country', place.country);
      }
    }
    // Endret dato, sted eller beskrivelse teller som «redigert» (favoritt og arkiv gjør ikke det).
    const edited = sets.some((x) => !x.startsWith('is_'));
    if (sets.length) await sql.query(`UPDATE assets SET ${sets.join(', ')}, updated_at = now()${edited ? ', edited_at = now()' : ''} WHERE id = $1`, vals);
    if (arkiv) await ryddStabler(sql, [id]);
    const a = await one(sql, `SELECT ${LIST_COLUMNS}, a.description FROM assets a WHERE a.id = $1`, [id]);
    return serializeAsset(a!);
  });

  /** Flere på en gang: {ids, is_favorite?, is_archived?}. */
  f.patch('/api/assets', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { ids?: unknown; is_favorite?: boolean; is_archived?: boolean };
    const ids = await withLiveParts(sql, uuidList(b.ids));
    await app.laas.krevAssets(req, ids);
    if (typeof b.is_favorite === 'boolean') await sql.query('UPDATE assets SET is_favorite = $3, updated_at = now() WHERE id = ANY($1::uuid[]) AND owner_id = $2', [ids, u.id, b.is_favorite]);
    if (typeof b.is_archived === 'boolean') {
      await sql.query('UPDATE assets SET is_archived = $3, updated_at = now() WHERE id = ANY($1::uuid[]) AND owner_id = $2', [ids, u.id, b.is_archived]);
      await ryddStabler(sql, ids);
    }
    return { ok: true };
  });

  // Til papirkurven: videodelen av et levende bilde følger med.
  const trash = async (userId: string, ids: string[]) => {
    const all = await withLiveParts(sql, ids);
    const n = await sql.query(`UPDATE assets SET is_trashed = true, trashed_at = now(), updated_at = now() WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND NOT is_trashed RETURNING id`, [all, userId]);
    await ryddStabler(sql, all);
    app.vakt.tell(userId, n.length, 'lagt i papirkurven');
  };

  f.delete('/api/assets/:id', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id);
    await owned(req, u.id, id);
    await trash(u.id, [id]);
    return { ok: true };
  });

  /** Flere på en gang: {ids, force?}. force sletter for godt. */
  f.delete('/api/assets', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { ids?: unknown; force?: boolean };
    const ids = uuidList(b.ids);
    await app.laas.krevAssets(req, ids);
    if (b.force) {
      const mine = await sql.query<{ id: string }>('SELECT id FROM assets WHERE id = ANY($1::uuid[]) AND owner_id = $2', [ids, u.id]);
      await purgeAssets(ctx, mine.map((r) => r.id), { buffer: true });
      app.vakt.tell(u.id, mine.length, 'slettet for godt');
    } else await trash(u.id, ids);
    return { ok: true };
  });

  // ---------- opplasting ----------
  f.post('/api/assets', async (req) => {
    const u = requireUser(req);
    return mottaOpplasting(app, req, u.id);
  });

  /** Backup fra telefonen: hvilke av disse sjekksummene (sha1, hex eller base64) har serveren fra før? */
  f.post('/api/assets/check', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { checksums?: unknown; verify?: boolean };
    if (!Array.isArray(b.checksums)) throw new HttpError(400, 'checksums må være en liste');
    const norm = (c: string) => (/^[0-9a-f]{40}$/i.test(c) ? c.toLowerCase() : Buffer.from(c, 'base64').length === 20 ? Buffer.from(c, 'base64').toString('hex') : c);
    const given = b.checksums.filter((c): c is string => typeof c === 'string').slice(0, 5000);
    const hex = given.map(norm);
    if (b.verify === true) {
      if (hex.length > 50) throw new HttpError(400, 'Kontroller høyst 50 filer om gangen');
      const treff = await sql.query<{ checksum: string; original_path: string; is_trashed: boolean; is_offline: boolean }>(
        'SELECT checksum, original_path, is_trashed, is_offline FROM assets WHERE owner_id = $1 AND checksum = ANY($2::text[])',
        [u.id, hex],
      );
      const verified: string[] = [];
      const blocked: string[] = [];
      for (const rad of treff) {
        // Ikke hent tilbake slettede bilder automatisk. En manglende fil må heller ikke gi kvittering.
        const ok = !rad.is_trashed && !rad.is_offline && await sha1File(rad.original_path).catch(() => null) === rad.checksum;
        (ok ? verified : blocked).push(rad.checksum);
      }
      return { verified, blocked };
    }
    const rows = await sql.query<{ id: string; checksum: string; is_trashed: boolean }>(
      'SELECT id, checksum, is_trashed FROM assets WHERE owner_id = $1 AND checksum = ANY($2::text[])',
      [u.id, hex],
    );
    const byHex = new Map(rows.map((r) => [r.checksum, r]));
    const existing = given.flatMap((c, i) => {
      const r = byHex.get(hex[i]);
      return r ? [{ checksum: c, id: r.id, is_trashed: r.is_trashed }] : [];
    });
    return { existing, missing: given.filter((_, i) => !byHex.has(hex[i])) };
  });

  /**
   * Backup fra telefonen: hvilke av disse bildene (id på telefonen, filnavn, tidspunkt) har serveren fra før?
   * Raskt, for telefonen slipper å lese filene. Se backupFinnes.ts.
   */
  f.post('/api/assets/exist', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { assets?: unknown };
    if (!Array.isArray(b.assets)) throw new HttpError(400, 'assets må være en liste');
    const etterspurt = lesEtterspurt(b.assets);
    if (!etterspurt.length) return { existing: [] };
    const rader = await sql.query<Rad>(
      `SELECT device_asset_id, original_name, taken_at FROM assets
        WHERE owner_id = $1 AND (device_asset_id = ANY($2::text[]) OR lower(original_name) = ANY($3::text[]))`,
      [u.id, etterspurt.map((e) => e.id), [...new Set(etterspurt.flatMap((e) => (e.name ? [e.name.toLowerCase()] : [])))]],
    );
    return { existing: finnesFraFor(etterspurt, rader) };
  });

  // ---------- papirkurv, arkiv, favoritter ----------
  f.get('/api/trash', async (req) => {
    const u = requireUser(req);
    const rows = await sql.query(`SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $1 AND a.is_trashed AND ${IN_LIBRARY} AND ${NOT_LIVE_PART} ORDER BY a.trashed_at DESC`, [u.id]);
    return rows.map(serializeAsset);
  });

  f.post('/api/trash/restore', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as { ids?: unknown };
    if (b.ids !== undefined) {
      const ids = await withLiveParts(sql, uuidList(b.ids));
      await sql.query('UPDATE assets SET is_trashed = false, trashed_at = NULL, updated_at = now() WHERE id = ANY($1::uuid[]) AND owner_id = $2', [ids, u.id]);
      await ryddStabler(sql, ids);
    } else {
      const ids = (await sql.query<{ id: string }>('UPDATE assets SET is_trashed = false, trashed_at = NULL, updated_at = now() WHERE owner_id = $1 AND is_trashed RETURNING id', [u.id])).map((r) => r.id);
      await ryddStabler(sql, ids);
    }
    return { ok: true };
  });

  f.post('/api/trash/empty', async (req) => {
    const u = requireUser(req);
    // Bilder fra en avlukket mappe vises ikke i den vanlige papirkurven, og tømmes ikke herfra (de slettes etter 30 dager).
    const rows = await sql.query<{ id: string }>(`SELECT a.id FROM assets a WHERE a.owner_id = $1 AND a.is_trashed AND ${IN_LIBRARY}`, [u.id]);
    await purgeAssets(ctx, rows.map((r) => r.id), { buffer: true });
    app.vakt.tell(u.id, rows.length, 'slettet for godt');
    return { deleted: rows.length };
  });

  f.get('/api/archive', async (req) => {
    const u = requireUser(req);
    const rows = await sql.query(`SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $1 AND ${VISIBLE} AND a.is_archived ORDER BY ${LOCAL} DESC`, [u.id]);
    return rows.map(serializeAsset);
  });

  f.get('/api/favorites', async (req) => {
    const u = requireUser(req);
    const rows = await sql.query(`SELECT ${LIST_COLUMNS} FROM assets a WHERE a.owner_id = $1 AND ${VISIBLE} AND a.is_favorite ORDER BY ${LOCAL} DESC`, [u.id]);
    return rows.map(serializeAsset);
  });

  // ---------- stikkord ----------
  f.get('/api/tags', async (req) => {
    const u = requireUser(req);
    return sql.query(
      // Bare bilder i biblioteket teller. Stikkord som bare finnes på bilder i en avlukket mappe, vises ikke.
      `SELECT t.id, t.name, count(a.id)::int AS count FROM tags t LEFT JOIN asset_tags at ON at.tag_id = t.id
         LEFT JOIN assets a ON a.id = at.asset_id AND ${IN_LIBRARY}
        WHERE t.owner_id = $1 GROUP BY t.id HAVING count(a.id) > 0 OR count(at.asset_id) = 0 ORDER BY t.name`,
      [u.id],
    );
  });

  f.put('/api/assets/:id/tags', async (req) => {
    const u = requireUser(req);
    const id = needUuid((req.params as { id: string }).id);
    await owned(req, u.id, id);
    const b = (req.body ?? {}) as { names?: unknown };
    if (!Array.isArray(b.names)) throw new HttpError(400, 'names må være en liste');
    await sql.tx(async (q) => {
      await q.query(`DELETE FROM asset_tags WHERE asset_id = $1 AND source = 'user'`, [id]);
      for (const n of b.names as unknown[]) {
        const name = String(n ?? '').trim().slice(0, 100);
        if (!name) continue;
        const [t] = await q.query<{ id: string }>(
          `INSERT INTO tags (owner_id, name) VALUES ($1, $2) ON CONFLICT (owner_id, lower(name)) DO UPDATE SET name = tags.name RETURNING id`,
          [u.id, name],
        );
        await q.query(`INSERT INTO asset_tags (asset_id, tag_id, source) VALUES ($1, $2, 'user') ON CONFLICT DO NOTHING`, [id, t.id]);
      }
      await q.query('UPDATE assets SET edited_at = now() WHERE id = $1', [id]);
    });
    return sql.query('SELECT t.id, t.name, at.source FROM asset_tags at JOIN tags t ON t.id = at.tag_id WHERE at.asset_id = $1 ORDER BY t.name', [id]);
  });
}

/**
 * Mottar én fil (multipart) og lagrer den som et bilde hos `ownerId`. Brukes av opplastingen og av gjester som legger
 * til bilder i et delt album (gjest.ts). Gir `{id, duplicate}`.
 */
export async function mottaOpplasting(app: App, req: FastifyRequest, ownerId: string): Promise<{ id: string; duplicate: boolean }> {
  const { ctx } = app;
  const { sql, storage } = ctx;
  if (!req.isMultipart()) throw new HttpError(400, 'Send filen som multipart/form-data');
  await mkdir(storage.tmpDir, { recursive: true });
  const fields: Record<string, string> = {};
  let tmp: string | null = null;
  let name = '';
  let checksum = '';
  let size = 0;
  // Lagringsgrense: slutt å skrive til disken når grensen nås (svarer 507), i stedet for å fylle disken først.
  // Resten av filen leses og sjekksummen regnes ut, så en fil serveren har fra før fortsatt godtas.
  const { used_bytes: used, quota_bytes: quota } = await storageOf(sql, ownerId);
  const max = quota == null ? Infinity : Math.max(0, quota - used);
  let over = false;
  try {
    for await (const part of req.parts()) {
      if (part.type === 'file') {
        if (tmp) {
          part.file.resume();
          continue;
        }
        name = part.filename || 'fil';
        tmp = join(storage.tmpDir, `opp-${randomKey(10)}`);
        const h = createHash('sha1');
        const hasher = new Transform({
          transform(chunk, _enc, cb) {
            h.update(chunk);
            size += chunk.length;
            if (size > max) over = true;
            if (over) return cb();
            cb(null, chunk);
          },
        });
        await pipeline(part.file, hasher, createWriteStream(tmp));
        if (part.file.truncated) throw new HttpError(413, 'Filen er for stor');
        checksum = h.digest('hex');
      } else {
        fields[part.fieldname] = String(part.value ?? '');
      }
    }
    if (!tmp) throw new HttpError(400, 'Fant ingen fil i forespørselen');
    // Appen sender det ekte filnavnet i et eget felt; filen selv kan hete noe annet (en kopi i mellomlageret).
    if (!mediaType(name) && fields.filename && mediaType(fields.filename)) name = fields.filename;
    const type = mediaType(name);
    if (!type) throw new HttpError(415, 'Filtypen støttes ikke');
    if (fields.checksum && /^[a-f0-9]{40}$/i.test(fields.checksum) && fields.checksum.toLowerCase() !== checksum) {
      throw new HttpError(422, 'Sjekksummen stemmer ikke. Prøv opplastingen på nytt.');
    }
    const dup = await one<{ id: string }>(sql, 'SELECT id FROM assets WHERE owner_id = $1 AND checksum = $2', [ownerId, checksum]);
    if (dup) return { id: dup.id, duplicate: true };
    if (over) throw new HttpError(507, quotaMessage(used, quota!), { used_bytes: used, quota_bytes: quota });
    // Mappen bestemmes av når bildet ble tatt: fra appen, ellers fra EXIF, ellers nå.
    let when = fields.taken_at ? new Date(fields.taken_at) : null;
    if (!when || !Number.isFinite(when.getTime())) {
      const m = await readMetadata(tmp).catch(() => null);
      when = m?.taken_at ?? new Date();
    }
    const dest = await storage.lagreOriginal(tmp, ownerId, when, name);
    const st = await stat(dest);
    const r = await insertAsset(sql, {
      owner_id: ownerId, type, original_path: dest, original_name: name, checksum, file_size: st.size, file_mtime: st.mtime,
      source: 'upload', device_asset_id: fields.device_asset_id || null, device_id: fields.device_id || null,
      taken_at: fields.taken_at && Number.isFinite(Date.parse(fields.taken_at)) ? new Date(fields.taken_at) : null,
    });
    if (r.duplicate) {
      await rm(dest, { force: true });
      return { id: r.id, duplicate: true };
    }
    await processNew(ctx, r.id);
    return { id: r.id, duplicate: false };
  } finally {
    if (tmp) await rm(tmp, { force: true });
  }
}
