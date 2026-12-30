import { existsSync, statSync } from 'node:fs';
import { rm, stat, statfs } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { VERSION, type App } from '../app.js';
import { one } from '../db.js';
import { insertAsset, processNew } from '../assets.js';
import { bufferFil, bufferListe, fraBuffer, type MassevaktHendelse } from '../slettevern.js';
import { HttpError, needUuid, requireAdmin, sendFile } from '../http.js';
import { mimeFor } from '../media/images.js';
import { JOB_TYPES, removeDerived, type JobType } from '../jobs.js';
import { scanLibrary } from '../library.js';
import { ImmichClient, ImmichError, type ImmichSettings, type ImmichUser, type ImportDest, type ImportOptions } from '../immich.js';
import { folderByName } from '../folders.js';
import { OfflineRescan, learnedMaps } from '../relocate.js';
import { saveImportDefaults } from '../immich-links.js';
import { validEmail } from '../auth.js';
import { getSetting, setSetting } from '../context.js';
import { parsePathMap, type PathMap } from '../config.js';

export function adminRoutes(f: FastifyInstance, app: App) {
  const { ctx } = app;
  const { sql } = ctx;

  // ---------- sikkerhetsbufferen (bilder slettet for godt, se slettevern.ts) ----------
  f.get('/api/admin/slettet', async (req) => {
    requireAdmin(req);
    const navn = new Map((await sql.query<{ id: string; name: string; email: string }>('SELECT id, name, email FROM users')).map((u) => [u.id, u.name || u.email]));
    const dager = ctx.config.slettetDager;
    // Siste gangene massevakten slo til (nyeste først), så administratoren ser hva som skjedde.
    const masse = (await getSetting<MassevaktHendelse[]>(sql, 'massevakt')) ?? [];
    return {
      dager,
      entries: (await bufferListe(ctx)).map(({ fil: _f, checksum: _c, ...b }) => ({ ...b, owner_name: navn.get(b.owner_id) ?? null, slettes_at: b.purged_at + dager * 86400_000 })),
      massevakt: masse.map((h) => ({ at: h.at, antall: h.antall, hva: h.hva, owner_id: h.owner_id, owner_name: navn.get(h.owner_id) ?? null })),
    };
  });

  /** Originalen i bufferen, til forhåndsvisning (bare bilder og video vises; resten lastes ned). */
  f.get('/api/admin/slettet/:id/fil', async (req, reply) => {
    requireAdmin(req);
    const { sti, b } = await bufferFil(ctx, (req.params as { id: string }).id);
    return sendFile(req, reply, sti, mimeFor(b.original_name), { cache: 'private, no-store' });
  });

  f.post('/api/admin/slettet/:id/gjenopprett', async (req) => {
    const admin = requireAdmin(req);
    const id = await fraBuffer(ctx, (req.params as { id: string }).id, async (b, sti) => {
      const st = await stat(sti);
      const r = await insertAsset(sql, {
        owner_id: b.owner_id, type: b.type, original_path: sti, original_name: b.original_name, checksum: b.checksum, file_size: st.size,
        file_mtime: st.mtime, source: 'upload', taken_at: b.taken_at ? new Date(b.taken_at) : null,
      });
      if (r.duplicate) {
        await rm(sti, { force: true });
        throw new HttpError(409, 'Filen finnes allerede i biblioteket. Kopien i sikkerhetsbufferen er beholdt.');
      }
      await processNew(ctx, r.id);
      return r.id;
    });
    ctx.log.warn(`Sikkerhetsbufferen: ${admin.email ?? admin.id} la et slettet bilde tilbake i biblioteket (${id})`);
    return { id };
  });

  // ---------- eksterne biblioteker ----------
  f.get('/api/admin/libraries', async (req) => {
    requireAdmin(req);
    return sql.query(
      `SELECT l.*, u.email AS owner_email, (SELECT count(*)::int FROM assets a WHERE a.library_id = l.id) AS asset_count,
              (SELECT count(*)::int FROM assets a WHERE a.library_id = l.id AND a.is_offline) AS offline_count
         FROM libraries l JOIN users u ON u.id = l.owner_id ORDER BY l.created_at`,
    );
  });

  f.post('/api/admin/libraries', async (req) => {
    const me = requireAdmin(req);
    const b = (req.body ?? {}) as { path?: string; name?: string; exclude?: unknown; scan_cron?: string | null; owner_id?: string };
    const path = String(b.path ?? '').trim();
    if (!path || !isAbsolute(path)) throw new HttpError(400, 'Stien må være en full sti, f.eks. /bilder');
    if (!existsSync(path) || !statSync(path).isDirectory()) throw new HttpError(400, `Finner ikke mappen ${path} på serveren`);
    if (resolve(path).startsWith(ctx.storage.root)) throw new HttpError(400, 'Biblioteket kan ikke ligge inne i UPLOAD_DIR');
    const exclude = Array.isArray(b.exclude) ? b.exclude.map(String).filter(Boolean) : ['@eaDir', '#recycle', '.*'];
    if (b.scan_cron && b.scan_cron.trim().split(/\s+/).length !== 5) throw new HttpError(400, 'scan_cron må ha fem felt, f.eks. «0 3 * * *»');
    const owner = b.owner_id ? needUuid(b.owner_id) : me.id;
    const [l] = await sql.query(
      'INSERT INTO libraries (owner_id, name, path, exclude, scan_cron) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [owner, b.name?.trim() || path, resolve(path), exclude, b.scan_cron?.trim() || null],
    );
    await ctx.jobs.enqueue('library-scan', null, { library_id: l.id }, 5);
    return l;
  });

  f.delete('/api/admin/libraries/:id', async (req) => {
    requireAdmin(req);
    const id = needUuid((req.params as { id: string }).id);
    // Assets fra biblioteket slettes fra databasen (cascade). Filene på disken røres ikke.
    const ids = await sql.query<{ id: string }>('SELECT id FROM assets WHERE library_id = $1', [id]);
    for (const r of ids) await removeDerived(ctx, r.id);
    await sql.query('DELETE FROM libraries WHERE id = $1', [id]);
    return { ok: true, removed: ids.length };
  });

  f.post('/api/admin/libraries/:id/scan', async (req) => {
    requireAdmin(req);
    const id = needUuid((req.params as { id: string }).id);
    if (!(await one(sql, 'SELECT 1 FROM libraries WHERE id = $1', [id]))) throw new HttpError(404, 'Finner ikke biblioteket');
    if ((req.query as { wait?: string }).wait === 'true') return scanLibrary(ctx, id);
    await ctx.jobs.enqueue('library-scan', null, { library_id: id }, 5);
    return { queued: true };
  });

  // ---------- jobber ----------
  f.get('/api/admin/jobs', async (req) => {
    requireAdmin(req);
    const [queues, failed, ml, progress] = await Promise.all([
      ctx.jobs.stats(),
      sql.query(`SELECT id::text, type, asset_id, error, attempts, updated_at FROM jobs WHERE status = 'failed' ORDER BY updated_at DESC LIMIT 50`),
      ctx.ml.health(),
      ctx.jobs.progress(),
    ]);
    // progress: {type: {done, total}} for jobbtypene som merkes per bilde (fremdriften i Administrasjon).
    return { queues, failed, ml, progress };
  });

  // ---------- oversikt ----------
  /**
   * Alt Administrasjon viser øverst, i ett kall: serveren (versjon, disk), bilder og videoer, brukere, biblioteker,
   * jobber (i kø, i gang, feilet), maskinlæringen og Skjold Cloud. Feiler en del, blir den null (resten vises).
   */
  f.get('/api/admin/oversikt', async (req) => {
    requireAdmin(req);
    const safe = <T>(p: Promise<T>) => p.catch(() => null);
    const [assets, users, libraries, people, queues, progress, ml, cloud, disk] = await Promise.all([
      safe(one<{ images: number; videos: number; trashed: number; offline: number; library: number; bytes: string }>(
        sql,
        `SELECT count(*) FILTER (WHERE a.type = 'image' AND NOT a.is_trashed)::int AS images,
                count(*) FILTER (WHERE a.type = 'video' AND NOT a.is_trashed
                                 AND NOT EXISTS (SELECT 1 FROM assets lp WHERE lp.live_photo_video_id = a.id))::int AS videos,
                count(*) FILTER (WHERE a.is_trashed)::int AS trashed,
                count(*) FILTER (WHERE a.is_offline)::int AS offline,
                count(*) FILTER (WHERE a.library_id IS NOT NULL)::int AS library,
                COALESCE(sum(a.file_size) FILTER (WHERE a.source <> 'library'), 0)::text AS bytes
           FROM assets a`,
      )),
      safe(one<{ total: number; admins: number; disabled: number }>(
        sql,
        `SELECT count(*)::int AS total, count(*) FILTER (WHERE role = 'admin')::int AS admins, count(*) FILTER (WHERE is_disabled)::int AS disabled FROM users`,
      )),
      safe(one<{ n: number }>(sql, 'SELECT count(*)::int AS n FROM libraries')),
      safe(one<{ people: number; named: number; faces: number }>(
        sql,
        `SELECT (SELECT count(*)::int FROM people WHERE NOT is_hidden) AS people,
                (SELECT count(*)::int FROM people WHERE NOT is_hidden AND COALESCE(name, '') <> '') AS named,
                (SELECT count(*)::int FROM faces) AS faces`,
      )),
      safe(ctx.jobs.stats()),
      safe(ctx.jobs.progress()),
      safe(ctx.ml.health()),
      safe(app.cloud.status()),
      safe(statfs(ctx.config.uploadDir)),
    ]);
    const sum = (k: 'pending' | 'running' | 'failed') => Object.values(queues ?? {}).reduce((n, q) => n + (q[k] ?? 0), 0);
    return {
      version: VERSION,
      uptime_s: Math.round(process.uptime()),
      disk: disk ? { total_bytes: disk.blocks * disk.bsize, free_bytes: disk.bavail * disk.bsize } : null,
      assets: assets ? { images: assets.images, videos: assets.videos, trashed: assets.trashed, offline: assets.offline, library: assets.library, bytes: Number(assets.bytes) } : null,
      users: users ?? null,
      libraries: libraries?.n ?? 0,
      people: people ?? null,
      jobs: queues ? { pending: sum('pending'), running: sum('running'), failed: sum('failed') } : null,
      progress: progress ?? {},
      // configured: ML_URL er satt. ok: tjenesten svarte på /health.
      ml: { configured: Boolean(ctx.config.mlUrl), ok: Boolean(ml?.ok), models: ml?.models ?? null },
      cloud: cloud
        ? { paired: cloud.paired, account: cloud.account?.email ?? null, remote_url: cloud.remote_url, tunnel: cloud.tunnel ?? null, last_sync_at: cloud.last_sync_at ?? null }
        : null,
    };
  });

  f.post('/api/admin/jobs/:type', async (req) => {
    requireAdmin(req);
    const type = (req.params as { type: string }).type as JobType;
    if (!JOB_TYPES.includes(type)) throw new HttpError(404, `Ukjent jobbtype. Gyldige: ${JOB_TYPES.join(', ')}`);
    const run = ((req.body ?? {}) as { run?: string }).run === 'all' ? 'all' : 'missing';
    return { queued: await ctx.jobs.runType(type, run) };
  });

  // ---------- Immich ----------
  f.get('/api/admin/immich', async (req) => {
    requireAdmin(req);
    const s = await app.immich.settings();
    return {
      configured: Boolean((s.url && s.api_key) || s.db_url),
      url: s.url ?? null,
      api: Boolean(s.url && s.api_key),
      db: Boolean(s.db_url),
      source: s.db_url ? 'db' : s.url ? 'api' : null,
      path_map: ctx.config.immichPathMap,
      learned_paths: await learnedMaps(sql),
      roots: ctx.config.immichRoots.map((path) => ({ path, exists: existsSync(path) })),
    };
  });

  /**
   * Test og lagre tilkoblingen: adressen og API-nøkkelen ({url, api_key}), og/eller Immich sin database ({db_url},
   * bare lesing). Med databasen kan alle brukerne importeres uten nøkler.
   */
  f.post('/api/admin/immich', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { url?: string; api_key?: string; db_url?: string | null };
    const current = (await getSetting<ImmichSettings>(sql, 'immich')) ?? {};
    const next: ImmichSettings = { ...current };
    const out: Record<string, unknown> = { ok: true };
    if (b.db_url !== undefined) {
      if (b.db_url === null || b.db_url === '') delete next.db_url;
      else {
        const dbUrl = String(b.db_url).trim();
        if (!/^postgres(ql)?:\/\//.test(dbUrl)) throw new HttpError(400, 'Databaseadressen må være på formen postgres://bruker:passord@vert:5432/immich');
        let db;
        try {
          db = await app.immich.openDb(dbUrl);
          const { DbSource } = await import('../immich-db.js');
          const src = new DbSource(db, { api: null, resolve: async (x) => x });
          out.users = (await src.users()).length;
          next.db_url = dbUrl;
        } catch (e) {
          throw new HttpError(400, `Fikk ikke lest Immich sin database: ${e instanceof Error ? e.message : String(e)}`);
        } finally {
          await db?.close().catch(() => {});
        }
      }
    }
    if (b.url !== undefined || b.api_key !== undefined) {
      const url = String(b.url ?? '').trim();
      const key = String(b.api_key ?? '').trim();
      if (!/^https?:\/\//.test(url) || !key) throw new HttpError(400, 'Skriv adressen til Immich (http:// eller https://) og en API-nøkkel');
      const im = new ImmichClient(url, key, ctx.fetch);
      try {
        const info = await im.test();
        next.url = im.base;
        next.api_key = key;
        Object.assign(out, { version: info.version, user: info.user, assets: await im.count() });
        if (out.users === undefined) out.users = await im.adminUsers().then((l) => l.length, () => null);
      } catch (e) {
        if (e instanceof ImmichError) throw new HttpError(400, e.message);
        throw new HttpError(424, `Fikk ikke kontakt med Immich: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    await setSetting(sql, 'immich', next);
    out.source = next.db_url || ctx.config.immichDbUrl ? 'db' : 'api';
    return out;
  });

  /** Lagre en Immich-bruker vi har sett, så koblingen kan huskes. */
  const rememberImmichUser = (u: ImmichUser) =>
    sql.query(
      `INSERT INTO immich_users (immich_id, email, name) VALUES ($1, $2, $3)
       ON CONFLICT (immich_id) DO UPDATE SET email = EXCLUDED.email, name = EXCLUDED.name`,
      [u.id, u.email ?? '', u.name ?? ''],
    );

  /**
   * Koblingstabellen: alle Immich-brukerne, hvem de er koblet til i Bilder (eller forslag: samme e-post, også
   * medlemmer i Skjold Cloud som ikke finnes her ennå), og hvor mange bilder de har.
   */
  f.get('/api/admin/immich/users', async (req) => {
    requireAdmin(req);
    let src;
    try {
      src = await app.immich.source();
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : String(e));
    }
    try {
      const immichUsers = await src.users().catch((e) => {
        throw new HttpError(424, `Fikk ikke hentet brukerne fra Immich: ${e instanceof Error ? e.message : String(e)}`);
      });
      for (const u of immichUsers) await rememberImmichUser(u);
      const links = new Map(
        (await sql.query<{ immich_id: string; user_id: string | null; skip: boolean; api_key: string | null; last_import_at: Date | null }>(
          'SELECT immich_id, user_id, skip, api_key, last_import_at FROM immich_users',
        )).map((r) => [r.immich_id, r]),
      );
      const bilder = await sql.query<{ id: string; email: string; name: string; avatar_url: string | null; skjold: boolean; is_disabled: boolean }>(
        `SELECT id, email, name, avatar_url, (skjold_sub IS NOT NULL) AS skjold, is_disabled FROM users ORDER BY name, email`,
      );
      const members = await app.cloud.members().catch(() => []);
      const subs = new Set((await sql.query<{ sub: string }>('SELECT skjold_sub AS sub FROM users WHERE skjold_sub IS NOT NULL')).map((r) => r.sub));
      const cloudNew = members.filter((m) => !subs.has(m.sub) && !bilder.some((u) => m.email && u.email.toLowerCase() === m.email.toLowerCase()));
      const rows = [];
      for (const u of immichUsers) {
        const link = links.get(u.id);
        const us = await src.forUser(u.id).catch(() => null);
        const email = (u.email ?? '').toLowerCase();
        const sameEmail = bilder.find((b) => email && b.email.toLowerCase() === email);
        const cloud = !sameEmail ? cloudNew.find((m) => email && m.email?.toLowerCase() === email) : undefined;
        rows.push({
          immich_id: u.id,
          email: u.email,
          name: u.name,
          is_admin: Boolean(u.is_admin),
          avatar_url: u.has_avatar ? `/api/admin/immich/users/${encodeURIComponent(u.id)}/avatar` : null,
          asset_count: us ? await us.count().catch(() => null) : null,
          /** Kan innholdet leses (database, eller API med nøkkel for brukeren)? */
          readable: Boolean(us),
          has_key: Boolean(link?.api_key),
          user_id: link?.user_id ?? null,
          skip: Boolean(link?.skip),
          last_import_at: link?.last_import_at ?? null,
          suggestion: sameEmail
            ? { user_id: sameEmail.id, reason: 'email' }
            : cloud
              ? { create: { skjold_sub: cloud.sub, email: cloud.email ?? null, name: cloud.name ?? '' }, reason: 'cloud' }
              : null,
        });
      }
      return {
        source: src.kind,
        users: rows,
        bilder_users: bilder.filter((u) => !u.is_disabled).map(({ is_disabled, ...u }) => u),
        cloud_members: cloudNew.map((m) => ({ sub: m.sub, email: m.email ?? null, name: m.name ?? '', picture: m.picture ?? null })),
      };
    } finally {
      await src.close?.();
    }
  });

  /** Profilbildet til en Immich-bruker (til tabellen). */
  f.get('/api/admin/immich/users/:id/avatar', async (req, reply) => {
    requireAdmin(req);
    const src = await app.immich.source().catch(() => null);
    if (!src) throw new HttpError(404, 'Immich er ikke satt opp');
    try {
      const img = await src.avatar((req.params as { id: string }).id);
      if (!img) throw new HttpError(404, 'Ingen profilbilde');
      return reply.header('content-type', img.type).header('cache-control', 'private, max-age=3600').send(img.body);
    } finally {
      await src.close?.();
    }
  });

  /**
   * Lagre koblingene: {links: [{immich_id, user_id? , skip?, create?: {skjold_sub} | {email, name}, api_key?}]}.
   * `create` lager Bilder-brukeren (et medlem fra Skjold Cloud logger inn med «Logg inn med Skjold»).
   */
  f.put('/api/admin/immich/users', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { links?: Array<{ immich_id?: string; user_id?: string | null; skip?: boolean; create?: { skjold_sub?: string; email?: string; name?: string }; api_key?: string | null }> };
    if (!Array.isArray(b.links)) throw new HttpError(400, 'links må være en liste');
    const members = b.links.some((l) => l.create?.skjold_sub) ? await app.cloud.members().catch(() => []) : [];
    const created: string[] = [];
    for (const l of b.links) {
      const immichId = String(l.immich_id ?? '').trim();
      if (!immichId) throw new HttpError(400, 'immich_id mangler');
      let userId: string | null = l.user_id === undefined ? null : l.user_id;
      if (userId !== null && !(await one(sql, 'SELECT 1 FROM users WHERE id = $1', [needUuid(userId, 'bruker')]))) throw new HttpError(400, 'Fant ikke Bilder-brukeren');
      if (l.create) {
        const m = l.create.skjold_sub ? members.find((x) => x.sub === l.create!.skjold_sub) : undefined;
        if (l.create.skjold_sub && !m) throw new HttpError(400, 'Fant ikke medlemmet i Skjold Cloud');
        const email = String(m?.email ?? l.create.email ?? '').trim();
        if (!validEmail(email) && !m) throw new HttpError(400, 'Skriv en gyldig e-postadresse for den nye brukeren');
        const existing = await one<{ id: string }>(
          sql,
          'SELECT id FROM users WHERE ($1::text IS NOT NULL AND skjold_sub = $1) OR ($2 <> \'\' AND lower(email) = lower($2)) LIMIT 1',
          [m?.sub ?? null, email],
        );
        if (existing) userId = existing.id;
        else {
          const [u] = await sql.query<{ id: string }>(
            `INSERT INTO users (email, name, avatar_url, role, skjold_sub) VALUES ($1, $2, $3, 'user', $4) RETURNING id`,
            [email || `${m!.sub}@skjold`, (m?.name ?? l.create.name ?? '').trim(), m?.picture ?? null, m?.sub ?? null],
          );
          userId = u.id;
          created.push(u.id);
        }
      }
      const key = l.api_key === undefined ? undefined : l.api_key ? String(l.api_key).trim() : null;
      await sql.query(
        `INSERT INTO immich_users (immich_id, user_id, skip, api_key, updated_at) VALUES ($1, $2, $3, $4, now())
         ON CONFLICT (immich_id) DO UPDATE SET user_id = EXCLUDED.user_id, skip = EXCLUDED.skip,
           api_key = CASE WHEN $5 THEN EXCLUDED.api_key ELSE immich_users.api_key END, updated_at = now()`,
        [immichId, l.skip ? null : userId, Boolean(l.skip), key ?? null, key !== undefined],
      );
    }
    return { ok: true, created };
  });

  f.post('/api/admin/immich/import', async (req, reply) => {
    const me = requireAdmin(req);
    const b = (req.body ?? {}) as Partial<Omit<ImportOptions, 'path_map' | 'users'>> & { path_map?: PathMap[] | string; users?: string[] | 'all'; all?: boolean };
    const mode = b.mode === 'copy' ? 'copy' : 'link';
    const pathMap = typeof b.path_map === 'string' ? parsePathMap(b.path_map) : Array.isArray(b.path_map) ? b.path_map.filter((m) => m?.from && m?.to) : [...ctx.config.immichPathMap];
    await app.immich.source().then((s) => s.close?.(), (e) => {
      throw new HttpError(400, e.message);
    });
    // Alle brukerne (eller de valgte) etter koblingstabellen.
    let users: ImportOptions['users'];
    if (b.all || b.users === 'all' || Array.isArray(b.users)) {
      const rows = await sql.query<{ immich_id: string; user_id: string }>(
        `SELECT iu.immich_id, iu.user_id FROM immich_users iu JOIN users u ON u.id = iu.user_id
          WHERE NOT iu.skip AND iu.user_id IS NOT NULL ORDER BY iu.name, iu.email`,
      );
      users = Array.isArray(b.users) ? rows.filter((r) => (b.users as string[]).includes(r.immich_id)) : rows;
      if (!users.length) throw new HttpError(400, 'Koble minst én Immich-bruker til en bruker i Bilder først');
    }
    const opts: ImportOptions = {
      owner_id: b.owner_id ? needUuid(b.owner_id) : me.id,
      users,
      mode,
      albums: b.albums !== false,
      people: b.people !== false,
      favorites: b.favorites !== false,
      tags: b.tags !== false,
      archived: b.archived !== false,
      thumbs: b.thumbs !== false,
      path_map: pathMap,
      copy_missing: Boolean(b.copy_missing),
    };
    if (!app.immich.start(opts)) throw new HttpError(409, 'En import pågår allerede');
    await saveImportDefaults(ctx, opts);
    reply.code(202);
    return app.immich.progress;
  });

  f.get('/api/admin/immich/import', async (req) => {
    requireAdmin(req);
    return app.immich.progress;
  });

  // ---------- import til et album eller en avlukket mappe ----------
  /**
   * «Importer fra en Immich-bruker til en annen bruker»: kilden er en Immich-bruker, eieren en Bilder-bruker, og målet
   * biblioteket, et album eller en avlukket mappe hos eieren. Valget lagres (`immich_imports`), så importen kan kjøres
   * igjen: nye bilder fra Immich havner da samme sted. Fremdriften er den samme som for Immich-importen.
   */
  interface RuleRow {
    id: string;
    immich_id: string;
    user_id: string;
    kind: 'library' | 'album' | 'folder';
    album_id: string | null;
    folder_id: string | null;
    on_duplicate: 'move' | 'skip';
    options: Partial<ImportOptions>;
    last_run_at: Date | null;
    created_at: Date;
  }

  const RULES = `SELECT r.*, iu.name AS immich_name, iu.email AS immich_email, u.name AS user_name, u.email AS user_email,
      COALESCE(fo.name, al.name) AS dest_name, fo.require_unlock
    FROM immich_imports r JOIN users u ON u.id = r.user_id LEFT JOIN immich_users iu ON iu.immich_id = r.immich_id
    LEFT JOIN folders fo ON fo.id = r.folder_id LEFT JOIN albums al ON al.id = r.album_id`;

  const ruleOptions = (r: RuleRow): ImportOptions => {
    const o = r.options ?? {};
    const dest: ImportDest = { kind: r.kind, album_id: r.album_id, folder_id: r.folder_id, on_duplicate: r.on_duplicate };
    return {
      users: [{ immich_id: r.immich_id, user_id: r.user_id, dest, rule_id: r.id }],
      mode: o.mode === 'copy' ? 'copy' : 'link',
      albums: false,
      people: o.people !== false,
      favorites: o.favorites !== false,
      tags: o.tags !== false,
      archived: o.archived !== false,
      thumbs: o.thumbs !== false,
      path_map: [...ctx.config.immichPathMap],
      copy_missing: Boolean(o.copy_missing),
    };
  };

  const runRule = async (id: string) => {
    const r = await one<RuleRow & { dest_name: string | null }>(sql, `${RULES} WHERE r.id = $1`, [id]);
    if (!r) throw new HttpError(404, 'Finner ikke importen');
    if (r.kind === 'folder' && !r.folder_id) throw new HttpError(409, 'Mappa finnes ikke lenger. Lag importen på nytt.');
    if (r.kind === 'album' && !r.album_id) throw new HttpError(409, 'Albumet finnes ikke lenger. Lag importen på nytt.');
    await app.immich.source().then((src) => src.close?.(), (e) => {
      throw new HttpError(400, e.message);
    });
    const opts = ruleOptions(r);
    opts.users![0].dest!.name = r.dest_name ?? undefined;
    return app.immich.startOrQueue(opts);
  };

  /** Albumene og de avlukkede mappene til en bruker (å velge mellom som mål). */
  f.get('/api/admin/users/:id/destinations', async (req) => {
    requireAdmin(req);
    const id = needUuid((req.params as { id: string }).id, 'bruker');
    const [albums, folders] = await Promise.all([
      sql.query('SELECT id, name FROM albums WHERE owner_id = $1 AND person_id IS NULL ORDER BY lower(name)', [id]),
      sql.query('SELECT id, name, require_unlock FROM folders WHERE owner_id = $1 ORDER BY lower(name)', [id]),
    ]);
    return { albums, folders };
  });

  f.get('/api/admin/immich/imports', async (req) => {
    requireAdmin(req);
    return sql.query(`${RULES} ORDER BY r.created_at`);
  });

  /**
   * Ny import: {immich_id, user_id, dest: {kind: 'library'|'album'|'folder', album_id? | album_name?, folder_id? |
   * folder_name?, require_unlock?}, on_duplicate?: 'move'|'skip', mode?, people?, favorites?, tags?, archived?, thumbs?,
   * copy_missing?, run? (standard true)}. Et nytt album eller en ny mappe lages hos brukeren.
   */
  f.post('/api/admin/immich/imports', async (req, reply) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as Partial<ImportOptions> & {
      immich_id?: string; user_id?: string; on_duplicate?: string; run?: boolean;
      dest?: { kind?: string; album_id?: string; album_name?: string; folder_id?: string; folder_name?: string; require_unlock?: boolean };
    };
    const immichId = String(b.immich_id ?? '').trim();
    if (!immichId) throw new HttpError(400, 'Velg Immich-brukeren bildene skal hentes fra');
    const userId = needUuid(b.user_id, 'bruker');
    if (!(await one(sql, 'SELECT 1 FROM users WHERE id = $1 AND NOT is_disabled', [userId]))) throw new HttpError(400, 'Fant ikke Bilder-brukeren');
    const kind = b.dest?.kind === 'album' || b.dest?.kind === 'folder' ? b.dest.kind : 'library';
    let albumId: string | null = null;
    let folderId: string | null = null;
    if (kind === 'album') {
      if (b.dest?.album_id) {
        if (!(await one(sql, 'SELECT 1 FROM albums WHERE id = $1 AND owner_id = $2 AND person_id IS NULL', [needUuid(b.dest.album_id, 'album'), userId]))) {
          throw new HttpError(400, 'Albumet hører ikke til brukeren');
        }
        albumId = b.dest.album_id;
      } else {
        const name = String(b.dest?.album_name ?? '').trim();
        if (!name) throw new HttpError(400, 'Gi albumet et navn');
        const [al] = await sql.query<{ id: string }>(`INSERT INTO albums (owner_id, name, description) VALUES ($1, $2, 'Importert fra Immich') RETURNING id`, [userId, name.slice(0, 200)]);
        albumId = al.id;
      }
    } else if (kind === 'folder') {
      if (b.dest?.folder_id) {
        if (!(await one(sql, 'SELECT 1 FROM folders WHERE id = $1 AND owner_id = $2', [needUuid(b.dest.folder_id, 'mappe'), userId]))) {
          throw new HttpError(400, 'Mappa hører ikke til brukeren');
        }
        folderId = b.dest.folder_id;
      } else {
        const name = String(b.dest?.folder_name ?? '').trim();
        if (!name) throw new HttpError(400, 'Gi mappa et navn, f.eks. «Tronds bilder»');
        folderId = (await folderByName(sql, userId, name, Boolean(b.dest?.require_unlock))).id;
      }
    }
    const options = {
      mode: b.mode === 'copy' ? 'copy' : 'link', people: b.people !== false, favorites: b.favorites !== false, tags: b.tags !== false,
      archived: b.archived !== false, thumbs: b.thumbs !== false, copy_missing: Boolean(b.copy_missing),
    };
    const [rule] = await sql.query<{ id: string }>(
      `INSERT INTO immich_imports (immich_id, user_id, kind, album_id, folder_id, on_duplicate, options) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb) RETURNING id`,
      [immichId, userId, kind, albumId, folderId, b.on_duplicate === 'move' ? 'move' : 'skip', JSON.stringify(options)],
    );
    const state = b.run === false ? null : await runRule(rule.id);
    reply.code(b.run === false ? 200 : 202);
    return { ...(await one(sql, `${RULES} WHERE r.id = $1`, [rule.id])), state };
  });

  /** Kjør importen igjen: nye bilder fra Immich havner samme sted. */
  f.post('/api/admin/immich/imports/:id/run', async (req, reply) => {
    requireAdmin(req);
    const state = await runRule(needUuid((req.params as { id: string }).id));
    reply.code(202);
    return { state, progress: app.immich.progress };
  });

  /** Glem importen (bildene, albumet og mappa beholdes). */
  f.delete('/api/admin/immich/imports/:id', async (req) => {
    requireAdmin(req);
    await sql.query('DELETE FROM immich_imports WHERE id = $1', [needUuid((req.params as { id: string }).id)]);
    return { ok: true };
  });

  // ---------- filer som ikke finnes ----------
  const rescan = new OfflineRescan(ctx);

  /** Hvor mange filer som er borte, med eksempler og grunnen, så admin kan rette monteringen. */
  f.get('/api/admin/offline', async (req) => {
    requireAdmin(req);
    const [count] = await sql.query<{ n: number; immich: number }>(
      `SELECT count(*)::int AS n, count(*) FILTER (WHERE source = 'immich')::int AS immich FROM assets WHERE is_offline AND NOT is_trashed`,
    );
    const examples = await sql.query(
      `SELECT a.id, a.original_name, a.original_path, a.immich_path, a.source, a.offline_reason AS reason, u.email AS owner_email
         FROM assets a JOIN users u ON u.id = a.owner_id WHERE a.is_offline AND NOT a.is_trashed ORDER BY a.updated_at DESC LIMIT 5`,
    );
    return {
      count: count.n,
      immich: count.immich,
      examples,
      roots: ctx.config.immichRoots.map((path) => ({ path, exists: existsSync(path) })),
      learned_paths: await learnedMaps(sql),
      rescan: rescan.status,
    };
  });

  /** «Søk etter filene igjen»: oversettelsen kjøres på nytt for alle offline-assets, og de som finnes, legges i kø. */
  f.post('/api/admin/offline/rescan', async (req, reply) => {
    requireAdmin(req);
    const run = rescan.start();
    if ((req.query as { wait?: string }).wait === 'true') return run;
    reply.code(202);
    return rescan.status;
  });
}
