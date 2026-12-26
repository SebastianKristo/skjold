import { analysejobber, valg } from './analyse.js';
import { scener, tale, Vent, type Segment } from './videoanalyse.js';
import { gjenkjenn, ocrAktiv } from './ocr.js';
import { objektfarger } from './motivsok.js';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, extname } from 'node:path';
import { one, type Sql } from './db.js';
import { insertAsset } from './assets.js';
import { MOTION_EXT, findEmbeddedVideo } from './media/motion.js';
import type { Ctx } from './context.js';
import { readMetadata } from './media/exif.js';
import { makeThumbs, probe, transcode, videoStill } from './media/images.js';
import { assignFace, clusterPending, iou, reclusterAll, refreshCover } from './faces.js';
import { normalize, toVector } from './ml.js';
import { scanLibrary } from './library.js';
import { markOffline, relocate } from './relocate.js';
import { kjorRegler, planleggDeling } from './deling.js';
import { stabelJobb } from './stabler.js';

/**
 * Jobbkøen ligger i Postgres (tabellen `jobs`). Arbeiderne henter neste jobb med
 * `FOR UPDATE SKIP LOCKED`, så flere arbeidere (og flere serverprosesser) kan dele køen.
 *
 * Flyten for en ny asset:  metadata → thumbnail (bilde) / video (video) → faces, objects, clip.
 * Miniatyrene går foran i køen (PRI_VISNING), så bildene og videoene får forhåndsvisning først. Omkodingen av
 * videoer er en egen jobb (PRI_OMKODING) som går side om side med ML-jobbene, ikke etter hele ML-køen: før lå den
 * bakerst, og med et stort bibliotek ble HEVC-videoer fra iPhone aldri omkodet (svart video i nettleseren).
 * Har Immich-importen allerede laget miniatyrene, lages de ikke på nytt.
 * Finnes ikke originalfilen, prøves stioversettelsen på nytt (relocate.ts). Er den fortsatt borte, merkes asset-en
 * offline med en grunn, og jobben regnes ikke som feilet.
 * En jobb som feiler prøves igjen senere (1, 4, 9 … minutter), høyst MAX_ATTEMPTS ganger.
 *
 * Levende bilder: metadata-jobben kobler Apple Live Photos (bilde + MOV med samme ContentIdentifier) og henter ut
 * videoen som ligger inne i Google- og Samsung-bilder (media/motion.ts). Videoen blir en egen video-asset som er
 * skjult fra tidslinjen og koblet med `live_photo_video_id`, og går gjennom de vanlige videojobbene (omkoding).
 * Jobben «live» gjør det samme for bilder som er lagt inn før (også fra Immich). Videodelen får ikke ML-jobber.
 *
 * Stabler: jobben «stack» kjøres for hvert bilde etter miniatyrene (og etter CLIP, som ligger før i køen). Den samler
 * like bilder tatt rett etter hverandre bak ett forsidebilde (stabler.ts). Den trenger ikke ML: uten CLIP brukes dHash.
 */
export const JOB_TYPES = ['metadata', 'thumbnail', 'video', 'transcode', 'live', 'ocr', 'scener', 'tale', 'faces', 'objects', 'clip', 'face-cluster', 'library-scan', 'auto-deling', 'stack'] as const;
export type JobType = (typeof JOB_TYPES)[number];
const MAX_ATTEMPTS = 5;
const PRI_VISNING = 5;
const PRI_OMKODING = 0;

/** Kolonnen i asset_job_status som sier at jobben er gjort. */
const STATUS_COL: Partial<Record<JobType, string>> = {
  metadata: 'metadata_at',
  thumbnail: 'thumbnail_at',
  video: 'video_at',
  transcode: 'video_at',
  live: 'live_at',
  scener: 'scener_at', tale: 'tale_at',
  faces: 'faces_at',
  ocr: 'ocr_at',
  objects: 'objects_at',
  clip: 'clip_at',
  stack: 'stack_at',
};
const ML_JOBS = new Set<JobType>(['faces', 'objects', 'clip']);

/** Hvilke bilder og videoer en jobbtype gjelder (SQL med «a» som assets). Videodelen av levende bilder får ikke ML. */
function typeFilterFor(type: JobType): string {
  return type === 'scener' || type === 'tale' || type === 'video' || type === 'transcode' ? `AND a.type = 'video'`
    : type === 'live' || type === 'ocr' || type === 'stack' ? `AND a.type = 'image'`
    : ML_JOBS.has(type) ? `AND NOT EXISTS (SELECT 1 FROM assets lp WHERE lp.live_photo_video_id = a.id)`
    : '';
}

export interface JobRow {
  id: string;
  type: JobType;
  asset_id: string | null;
  payload: any;
  attempts: number;
}

interface AssetRow {
  id: string;
  owner_id: string;
  type: 'image' | 'video';
  original_path: string;
  original_name: string | null;
  orientation: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  live_photo_cid: string | null;
  immich_path: string | null;
  is_offline: boolean;
  is_archived: boolean;
  is_trashed: boolean;
  lat: number | null;
  lon: number | null;
  source: string;
}

export class JobQueue {
  private running = 0;
  private stopped = true;
  private timer: NodeJS.Timeout | null = null;
  private idleWaiters: Array<() => void> = [];
  ctx!: Ctx;
  /** Kalles når en jobb har feilet for godt (etter alle forsøkene). Brukes til varsler i Skjold Cloud. */
  onFeilet?: (type: JobType, melding: string) => void;

  constructor(private concurrency = 2) {}

  async enqueue(type: JobType, assetId: string | null, payload?: unknown, priority = 0) {
    await this.ctx.sql.query(
      `INSERT INTO jobs (type, asset_id, payload, priority) VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT (type, asset_id) WHERE status IN ('pending', 'running') DO NOTHING`,
      [type, assetId, payload === undefined ? null : JSON.stringify(payload), priority],
    );
    this.kick();
  }

  /** Legg inn jobber for mange assets på én gang. */
  async enqueueMany(type: JobType, assetIds: string[], priority = 0) {
    if (!assetIds.length) return;
    await this.ctx.sql.query(
      `INSERT INTO jobs (type, asset_id, priority) SELECT $1, unnest($2::uuid[]), $3
       ON CONFLICT (type, asset_id) WHERE status IN ('pending', 'running') DO NOTHING`,
      [type, assetIds, priority],
    );
    this.kick();
  }

  private henter = Promise.resolve();
  async claim(): Promise<JobRow | undefined> {
    const neste = this.henter.then(()=>this.hent());
    this.henter = neste.then(()=>{},()=>{});
    return neste;
  }

  private async hent() {
    return one<JobRow>(
      this.ctx.sql,
      `UPDATE jobs SET status = 'running', attempts = attempts + 1, updated_at = now()
        WHERE id = (SELECT id FROM jobs WHERE status = 'pending' AND run_after <= now()
                     AND (NOT (type=ANY($1::text[])) OR (
                       NOT EXISTS(SELECT 1 FROM jobs r WHERE r.status='running' AND r.type=ANY($1::text[]))
                       AND NOT EXISTS(SELECT 1 FROM assets a JOIN settings v ON v.key='analyse.'||a.owner_id::text
                         WHERE a.id=jobs.asset_id AND v.value->>'pause'='true')))
                     ORDER BY priority DESC, id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id::text, type, asset_id, payload, attempts`,[analysejobber],
    );
  }

  async runJob(job: JobRow) {
    try {
      await this.handle(job);
      await this.ctx.sql.query('DELETE FROM jobs WHERE id = $1', [job.id]);
    } catch (e) {
      if(e instanceof Vent || (analysejobber.includes(job.type) && e instanceof TypeError && e.message==='fetch failed')){
        await this.ctx.sql.query(`UPDATE jobs SET status='pending',attempts=attempts-1,run_after=now()+interval '2 minutes',error='Venter på lokal analyse' WHERE id=$1`,[job.id]);
        return;
      }
      const msg = analysejobber.includes(job.type) ? 'Lokal analyse feilet' : e instanceof Error ? e.message : String(e);
      const failed = job.attempts >= MAX_ATTEMPTS;
      await this.ctx.sql.query(
        `UPDATE jobs SET status = $2, error = $3, updated_at = now(), run_after = now() + ($4 || ' minutes')::interval WHERE id = $1`,
        [job.id, failed ? 'failed' : 'pending', msg.slice(0, 2000), String(job.attempts * job.attempts)],
      );
      this.ctx.log.warn(`Jobben ${job.type} for ${job.asset_id ?? '–'} feilet (forsøk ${job.attempts}): ${msg}`);
      if (failed) this.onFeilet?.(job.type, msg);
    }
  }

  /** Kjør alle jobber som er klare nå, til køen er tom. Brukes i tester og ved manuell kjøring. */
  async drain(max = 10_000): Promise<number> {
    let n = 0;
    for (; n < max; n++) {
      const job = await this.claim();
      if (!job) break;
      await this.runJob(job);
    }
    return n;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    // Jobber som sto som «running» da serveren stoppet, kjøres på nytt.
    // Miniatyrer som allerede står i kø, flyttes fram (køer fra før miniatyrene fikk forrang).
    void this.ctx.sql
      .query(`UPDATE jobs SET status = 'pending' WHERE status = 'running'`)
      .then(() => this.ctx.sql.query(`UPDATE jobs SET priority = ${PRI_VISNING} WHERE type IN ('thumbnail', 'video') AND status = 'pending' AND priority < ${PRI_VISNING}`))
      .then(() => this.kick(), () => this.kick());
    this.timer = setInterval(() => this.kick(), 5000);
    this.timer.unref?.();
  }

  async stop() {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    if (this.running > 0) await new Promise<void>((r) => this.idleWaiters.push(r));
  }

  private kick() {
    if (this.stopped) return;
    while (this.running < this.concurrency) {
      this.running++;
      void this.loop().finally(() => {
        this.running--;
        if (this.running === 0) this.idleWaiters.splice(0).forEach((r) => r());
      });
    }
  }

  private async loop() {
    while (!this.stopped) {
      const job = await this.claim().catch(() => undefined);
      if (!job) return;
      await this.runJob(job);
    }
  }

  /** Status per jobbtype: hvor mange som venter, kjører og har feilet. */
  async stats() {
    const rows = await this.ctx.sql.query<{ type: string; status: string; n: number }>(
      `SELECT type, status, count(*)::int AS n FROM jobs GROUP BY type, status`,
    );
    const out: Record<string, { pending: number; running: number; failed: number }> = {};
    for (const t of JOB_TYPES) out[t] = { pending: 0, running: 0, failed: 0 };
    for (const r of rows) {
      const s = (out[r.type] ??= { pending: 0, running: 0, failed: 0 });
      if (r.status in s) s[r.status as 'pending'] = r.n;
    }
    return out;
  }

  /**
   * Hvor langt hver jobbtype er kommet: `done` av `total` bilder og videoer (ikke i papirkurven) som jobben gjelder.
   * Bare jobbtypene som merkes per bilde (ikke personer og skanning). Brukes av Administrasjon.
   */
  async progress(): Promise<Record<string, { done: number; total: number }>> {
    const types = Object.keys(STATUS_COL) as JobType[];
    const cols = types.map((t, i) => {
      const f = typeFilterFor(t).replace(/^AND /, '') || 'true';
      return `count(*) FILTER (WHERE ${f})::int AS t${i}, count(*) FILTER (WHERE ${f} AND s.${STATUS_COL[t]} IS NOT NULL)::int AS d${i}`;
    });
    const [r] = await this.ctx.sql.query<Record<string, number>>(
      `SELECT ${cols.join(', ')} FROM assets a LEFT JOIN asset_job_status s ON s.asset_id = a.id WHERE NOT a.is_trashed`,
    );
    const out: Record<string, { done: number; total: number }> = {};
    types.forEach((t, i) => { out[t] = { done: Number(r?.[`d${i}`] ?? 0), total: Number(r?.[`t${i}`] ?? 0) }; });
    // Omkoding og videobilder deler video_at. Omkodingen er ferdig når videoen har en nettversjon (asset_files 'video_web').
    if (out.transcode) {
      const [v] = await this.ctx.sql.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM assets a WHERE NOT a.is_trashed AND a.type = 'video'
           AND EXISTS (SELECT 1 FROM asset_files f WHERE f.asset_id = a.id AND f.kind = 'video_web')`,
      );
      out.transcode.done = Number(v?.n ?? 0);
    }
    return out;
  }

  /** «Kjør manglende» eller «kjør alle» for en jobbtype. Gir antall jobber lagt i køen. */
  async runType(type: JobType, mode: 'missing' | 'all'): Promise<number> {
    const { sql } = this.ctx;
    if (type === 'face-cluster') {
      await this.enqueue('face-cluster', null, { mode });
      return 1;
    }
    if (type === 'auto-deling') {
      await this.enqueue('auto-deling', null, {});
      return 1;
    }
    if (type === 'library-scan') {
      const libs = await sql.query<{ id: string }>('SELECT id FROM libraries');
      for (const l of libs) await this.enqueue('library-scan', null, { library_id: l.id }, 5);
      return libs.length;
    }
    // Feilede jobber av denne typen slettes og legges i kø på nytt, både med «Mangler» og «Alle».
    const failed = await sql.query<{ asset_id: string | null }>(`DELETE FROM jobs WHERE type = $1 AND status = 'failed' RETURNING asset_id`, [type]);
    const col = STATUS_COL[type]!;
    const typeFilter = typeFilterFor(type);
    // Offline-assets tas med: jobben ser etter filen igjen (og merker den offline på nytt hvis den fortsatt er borte).
    const rows = await sql.query<{ id: string }>(
      `SELECT a.id FROM assets a LEFT JOIN asset_job_status s ON s.asset_id = a.id
        WHERE NOT a.is_trashed ${typeFilter} ${mode === 'missing' ? `AND s.${col} IS NULL` : ''}`,
    );
    const ids = [...new Set([...rows.map((r) => r.id), ...failed.map((r) => r.asset_id).filter((x): x is string => Boolean(x))])];
    await this.enqueueMany(type, ids, type === 'thumbnail' || type === 'video' ? PRI_VISNING : type === 'transcode' ? PRI_OMKODING : analysejobber.includes(type) ? -10 : 0);
    return ids.length;
  }

  // ---------- selve jobbene ----------

  private async markDone(assetId: string, type: JobType) {
    const col = STATUS_COL[type];
    if (!col) return;
    await this.ctx.sql.query(
      `INSERT INTO asset_job_status (asset_id, ${col}) VALUES ($1, now()) ON CONFLICT (asset_id) DO UPDATE SET ${col} = now()`,
      [assetId],
    );
  }

  private async handle(job: JobRow) {
    const { sql } = this.ctx;
    if (job.type === 'face-cluster') {
      if (job.payload?.mode === 'all') await reclusterAll(sql);
      else await clusterPending(sql, job.payload?.owner_id);
      // Nye personer på bildene: automatisk deling (deling.ts) tar dem med.
      await planleggDeling(this.ctx, job.payload?.owner_id);
      return;
    }
    if (job.type === 'auto-deling') {
      await kjorRegler(sql, job.payload?.owner_id || undefined);
      return;
    }
    if (job.type === 'library-scan') {
      await scanLibrary(this.ctx, job.payload.library_id);
      return;
    }
    if (!job.asset_id) return;
    const asset = await one<AssetRow>(sql, 'SELECT * FROM assets WHERE id = $1', [job.asset_id]);
    if (!asset) return; // slettet i mellomtiden
    if (analysejobber.includes(job.type)) {
      const v=await valg(this.ctx,asset.owner_id);
      if(v.pause) throw new Vent();
      if(!(job.type==='faces'?v.ansikter:job.type==='ocr'?v.tekst:job.type==='tale'?v.tale:
        job.type==='scener'?v.enabled && (v.ansikter || v.motiv || v.tekst):v.motiv)) return;
      // Arkiverte bilder leses som før. De holdes utenfor søket, men er klare når de hentes ut av arkivet.
      if(asset.is_trashed || await isLivePart(sql,asset.id)) return;
    }
    if (job.type === 'objects' && job.payload?.colorsOnly) {
      const file = await one<{path:string}>(sql, "SELECT path FROM asset_files WHERE asset_id=$1 AND kind='preview'", [asset.id]);
      if (!file || !existsSync(file.path)) return;
      const rows = await sql.query('SELECT id,x1,y1,x2,y2 FROM objects WHERE asset_id=$1 AND score>=0.4 AND color IS NULL', [asset.id]);
      const colors = await objektfarger(file.path, rows.map(o => [o.x1,o.y1,o.x2,o.y2]));
      for (const [i,o] of rows.entries()) {
        if (colors[i]) await sql.query('UPDATE objects SET color=$1 WHERE id=$2', [colors[i],o.id]);
      }
      return;
    }
    if (!existsSync(asset.original_path)) {
      const found = await relocate(this.ctx, asset);
      if (!found) {
        // Ikke en feil som hjelper å prøve igjen: filen er borte. Admin ser det under «Filer som ikke finnes».
        await markOffline(this.ctx, asset);
        return;
      }
      asset.original_path = found;
    } else if (asset.is_offline) {
      await sql.query('UPDATE assets SET is_offline = false, offline_reason = NULL WHERE id = $1', [asset.id]);
    }
    if (ML_JOBS.has(job.type) && !this.ctx.ml.enabled) return;

    switch (job.type) {
      case 'metadata':
        await this.metadata(asset);
        break;
      case 'thumbnail':
        await this.thumbnail(asset);
        break;
      case 'video':
        await this.video(asset);
        break;
      case 'transcode':
        await this.transcodeVideo(asset);
        break;
      case 'live':
        await this.live(asset);
        break;
      case 'scener':
      case 'tale': {
        if(asset.type!=='video') return;
        const kilde=job.type==='tale'?'tale':'tekst';
        const sjekk=async()=>{
          const v=await valg(this.ctx,asset.owner_id);
          if(v.pause || !v.enabled || (kilde==='tale' && !v.tale)) throw new Vent();
          return v;
        };
        const linjer:Segment[]=[];
        if(kilde==='tale') {
          const deler=await tale(asset.original_path,process.env.BILDER_TALE_URL!,async()=>{await sjekk();});
          for(const del of deler) linjer.push(del);
        } else {
          await scener(asset.original_path,async(file,ms)=>{
            const v=await sjekk();
            if(v.motiv){
              await this.objects(asset,ms,file);
              await this.clip(asset,ms,file);
            }
            if(v.ansikter) await this.faces(asset,ms,file);
            if(v.tekst){
              const {tekst}=await gjenkjenn(file);
              if(tekst) linjer.push({ms,tekst});
            }
          });
        }
        if(kilde==='tale'||(await sjekk()).tekst) await sql.tx(async q=>{
          await q.query('DELETE FROM video_tekst WHERE asset_id=$1 AND kilde=$2',[asset.id,kilde]);
          for(const l of linjer) await q.query(`INSERT INTO video_tekst(asset_id,kilde,video_ms,tekst) VALUES($1,$2,$3,$4)
            ON CONFLICT(asset_id,kilde,video_ms) DO UPDATE SET tekst=video_tekst.tekst||' '||excluded.tekst`,[asset.id,kilde,l.ms,l.tekst]);
        });
        break;
      }
      case 'ocr': {
        if (!ocrAktiv || asset.type !== 'image') return;
        const resultat = await gjenkjenn(await this.previewOf(asset));
        await sql.query(`INSERT INTO asset_ocr (asset_id,tekst,ord) VALUES ($1,$2,$3::jsonb)
          ON CONFLICT (asset_id) DO UPDATE SET tekst=excluded.tekst,ord=excluded.ord`,
          [asset.id,resultat.tekst,JSON.stringify(resultat.ord)]);
        break;
      }
      case 'faces':
        await this.faces(asset);
        await planleggDeling(this.ctx, asset.owner_id);
        break;
      case 'objects':
        await this.objects(asset);
        break;
      case 'clip':
        await this.clip(asset);
        break;
      case 'stack':
        await stabelJobb(this.ctx, asset.id);
        break;
    }
    await this.markDone(asset.id, job.type);
  }

  private async metadata(a: AssetRow) {
    const { sql, geocoder } = this.ctx;
    const m = await readMetadata(a.original_path);
    let width = m.width;
    let height = m.height;
    let duration = m.duration_ms;
    if (a.type === 'video') {
      const p = await probe(a.original_path).catch(() => null);
      if (p) {
        width = p.width ?? width;
        height = p.height ?? height;
        duration = p.duration_ms ?? duration;
      }
    }
    const lat = a.lat ?? m.lat;
    const lon = a.lon ?? m.lon;
    const place = lat !== null && lon !== null ? geocoder.lookup(lat, lon) : { city: null, country: null };
    // Sted og tid som allerede er satt av brukeren eller av Immich-importen, beholdes.
    await sql.query(
      `UPDATE assets SET
         taken_at = COALESCE($2, taken_at), local_taken_at = COALESCE($3, local_taken_at), timezone = COALESCE($4, timezone),
         lat = $5, lon = $6, city = COALESCE(city, $7), country = COALESCE(country, $8),
         width = COALESCE($9, width), height = COALESCE($10, height), duration_ms = COALESCE($11, duration_ms),
         camera_make = $12, camera_model = $13, lens = $14, iso = $15, aperture = $16, shutter = $17, focal_length = $18,
         orientation = $19, description = COALESCE(description, $20), live_photo_cid = $21,
         mime_type = COALESCE($22, mime_type), burst_id = COALESCE($23, burst_id), updated_at = now()
       WHERE id = $1`,
      [
        a.id, a.source === 'immich' ? null : m.taken_at, a.source === 'immich' ? null : m.local_taken_at, m.timezone,
        lat, lon, place.city, place.country, width, height, duration,
        m.camera_make, m.camera_model, m.lens, m.iso, m.aperture, m.shutter, m.focal_length,
        m.orientation, m.description, m.live_photo_cid, m.mime_type, m.burst_id,
      ],
    );
    // Immich-assets har tid fra Immich; mangler den helt, bruk filens.
    await sql.query(`UPDATE assets SET taken_at = COALESCE(taken_at, $2), local_taken_at = COALESCE(local_taken_at, $3) WHERE id = $1`, [a.id, m.taken_at, m.local_taken_at]);
    // Apple Live Photo: bildet og videoen har samme ContentIdentifier. Koble dem (rekkefølgen de kommer i, spiller
    // ingen rolle: den som får metadata sist, kobler).
    if (m.live_photo_cid) await linkByCid(sql, a.owner_id, m.live_photo_cid);
    // Google/Samsung: videoen inne i bildet. En feil her skal ikke stoppe resten av behandlingen.
    if (a.type === 'image') {
      try {
        await this.live({ ...a, live_photo_cid: m.live_photo_cid });
        await this.markDone(a.id, 'live');
      } catch (e) {
        this.ctx.log.warn(`Levende bilde ${a.id}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    // Miniatyrene fra Immich-importen er allerede på plass: gå rett videre til ML (og omkoding for video).
    if (await this.hasThumbs(a.id, a.type)) {
      if (this.ctx.ml.enabled && !(await isLivePart(sql, a.id))) {
        const st = await one<Record<string, unknown>>(sql, 'SELECT faces_at, objects_at, clip_at, scener_at, tale_at FROM asset_job_status WHERE asset_id = $1', [a.id]);
        for (const type of ['faces', 'objects', 'clip'] as const) if (!st?.[`${type}_at`]) await this.enqueue(type, a.id,undefined,-5);
        if(a.type==='video') for(const type of ['scener','tale'] as const) if (!st?.[`${type}_at`]) await this.enqueue(type,a.id,undefined,-10);
      }
      if (a.type === 'image') await this.enqueue('stack', a.id,undefined,-6);
      if (a.type === 'video') {
        await sql.query(`INSERT INTO asset_files (asset_id, kind, path) VALUES ($1, 'video_web', $2) ON CONFLICT (asset_id, kind) DO NOTHING`, [a.id, a.original_path]);
        await this.markDone(a.id, 'video');
        await this.enqueue('transcode', a.id, undefined, PRI_OMKODING);
      }
      return;
    }
    await this.enqueue(a.type === 'video' ? 'video' : 'thumbnail', a.id, undefined, PRI_VISNING);
  }

  /** Finnes miniatyr og forhåndsvisning (og stillbilde for video) på disken? */
  private async hasThumbs(id: string, type: 'image' | 'video'): Promise<boolean> {
    const files = await this.ctx.sql.query<{ kind: string; path: string }>(`SELECT kind, path FROM asset_files WHERE asset_id = $1 AND kind IN ('thumb', 'preview', 'still')`, [id]);
    const need = type === 'video' ? ['thumb', 'preview', 'still'] : ['thumb', 'preview'];
    return need.every((k) => files.some((f) => f.kind === k && existsSync(f.path)));
  }

  private async thumbnail(a: AssetRow, sourceOverride?: string) {
    const { sql, storage } = this.ctx;
    const t = await makeThumbs(sourceOverride ?? a.original_path, storage.thumbPath(a.owner_id, a.id), storage.previewPath(a.owner_id, a.id), a.orientation);
    await sql.query(
      `INSERT INTO asset_files (asset_id, kind, path) VALUES ($1, 'thumb', $2), ($1, 'preview', $3)
       ON CONFLICT (asset_id, kind) DO UPDATE SET path = EXCLUDED.path`,
      [a.id, t.thumb, t.preview],
    );
    await sql.query(
      `UPDATE assets SET thumbhash = $2, width = COALESCE(width, $3), height = COALESCE(height, $4), updated_at = now() WHERE id = $1`,
      [a.id, t.thumbhash, t.width, t.height],
    );
    if (this.ctx.ml.enabled && !(await isLivePart(sql, a.id))) {
      for (const type of ['faces', 'objects', 'clip'] as const) await this.enqueue(type, a.id,undefined,-5);
      if(a.type==='video') for(const type of ['scener','tale'] as const) await this.enqueue(type,a.id,undefined,-10);
    }
    // Stabler: etter CLIP i køen (samme prioritet, lagt inn etter), så likheten kan bruke CLIP når den finnes.
    if (a.type === 'image' && !sourceOverride) await this.enqueue('stack', a.id,undefined,-6);
    if (ocrAktiv && a.type === 'image') await this.enqueue('ocr',a.id,undefined,-5);
    if (sourceOverride) await this.markDone(a.id, 'thumbnail');
  }

  private async video(a: AssetRow) {
    const { sql, storage } = this.ctx;
    const p = await probe(a.original_path);
    const still = storage.stillPath(a.owner_id, a.id);
    await videoStill(a.original_path, still, p.duration_ms, p);
    await sql.query(
      `INSERT INTO asset_files (asset_id, kind, path) VALUES ($1, 'still', $2) ON CONFLICT (asset_id, kind) DO UPDATE SET path = EXCLUDED.path`,
      [a.id, still],
    );
    await this.thumbnail({ ...a, orientation: null }, still);
    // Til omkodingen er ferdig spilles originalen (de fleste nettlesere og telefoner klarer den).
    await sql.query(
      `INSERT INTO asset_files (asset_id, kind, path) VALUES ($1, 'video_web', $2) ON CONFLICT (asset_id, kind) DO NOTHING`,
      [a.id, a.original_path],
    );
    await this.enqueue('transcode', a.id, undefined, PRI_OMKODING);
  }

  private async transcodeVideo(a: AssetRow) {
    const { sql, storage } = this.ctx;
    if (a.type !== 'video') return;
    const p = await probe(a.original_path);
    const out = await transcode(a.original_path, storage.videoPath(a.owner_id, a.id), p);
    await sql.query(
      `INSERT INTO asset_files (asset_id, kind, path) VALUES ($1, 'video_web', $2) ON CONFLICT (asset_id, kind) DO UPDATE SET path = EXCLUDED.path`,
      [a.id, out ?? a.original_path],
    );
  }

  /**
   * Levende bilde: finn videoen som hører til bildet. Har bildet en video fra før (Apple, eller Immich har hentet den
   * ut), er det nok. Ellers hentes MP4-en ut av Google- og Samsung-bilder og lagres som egen fil under lagringen
   * (originalen endres ikke). Gir video-ID-en, eller null for et vanlig bilde.
   */
  async live(a: AssetRow): Promise<string | null> {
    const { sql, storage } = this.ctx;
    if (a.type !== 'image') return null;
    const cur = await one<{ v: string | null; ok: boolean }>(
      sql,
      `SELECT a.live_photo_video_id AS v, EXISTS (SELECT 1 FROM assets v WHERE v.id = a.live_photo_video_id) AS ok FROM assets a WHERE a.id = $1`,
      [a.id],
    );
    if (cur?.v && cur.ok) return cur.v;
    if (a.live_photo_cid) {
      await linkByCid(sql, a.owner_id, a.live_photo_cid);
      const v = (await one<{ v: string | null }>(sql, 'SELECT live_photo_video_id AS v FROM assets WHERE id = $1', [a.id]))?.v;
      if (v) return v;
    }
    const name = a.original_name ?? basename(a.original_path);
    if (!MOTION_EXT.test(a.original_path) && !MOTION_EXT.test(name)) return null;
    const st = await stat(a.original_path);
    if (st.size > 512 * 1024 * 1024) return null;
    const buf = await readFile(a.original_path);
    const found = findEmbeddedVideo(buf, name);
    if (!found) return null;
    const video = buf.subarray(found.offset, found.offset + found.length);
    const dest = storage.motionPath(a.owner_id, a.id);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, video);
    const img = (await one<{ taken_at: Date | null; local_taken_at: string | null; is_archived: boolean; is_trashed: boolean }>(
      sql,
      'SELECT taken_at, local_taken_at::text, is_archived, is_trashed FROM assets WHERE id = $1',
      [a.id],
    ))!;
    const stem = name.slice(0, name.length - extname(name).length).replace(/\.MP$/i, '');
    const r = await insertAsset(sql, {
      owner_id: a.owner_id, type: 'video', original_path: dest, original_name: `${stem}.mp4`,
      checksum: createHash('sha1').update(video).digest('hex'), file_size: video.length, file_mtime: st.mtime,
      source: 'upload', taken_at: img.taken_at, local_taken_at: img.local_taken_at,
    });
    if (r.duplicate) {
      const existing = await one<{ original_path: string }>(sql, 'SELECT original_path FROM assets WHERE id = $1', [r.id]);
      if (existing?.original_path !== dest) await rm(dest, { force: true });
    }
    await sql.query('UPDATE assets SET live_photo_video_id = $2 WHERE id = $1', [a.id, r.id]);
    // Videoen følger bildet i arkivet og papirkurven.
    await sql.query('UPDATE assets SET is_archived = $2, is_trashed = $3, trashed_at = CASE WHEN $3 THEN now() END WHERE id = $1', [r.id, img.is_archived, img.is_trashed]);
    if (!r.duplicate) await this.enqueue('metadata', r.id, undefined, 1);
    this.ctx.log.info(`Levende bilde (${found.kind}): hentet ut ${video.length} byte video fra ${name}`);
    return r.id;
  }

  private async previewOf(a: AssetRow): Promise<string> {
    const f = await one<{ path: string }>(this.ctx.sql, `SELECT path FROM asset_files WHERE asset_id = $1 AND kind = 'preview'`, [a.id]);
    if (!f || !existsSync(f.path)) {
      await this.enqueue(a.type === 'video' ? 'video' : 'thumbnail', a.id, undefined, PRI_VISNING);
      throw new Error('Forhåndsvisningen mangler ennå');
    }
    return f.path;
  }

  private async faces(a: AssetRow,ms:number|null=null,scene?:string) {
    const { sql, ml } = this.ctx;
    const found = await ml.faces(scene??await this.previewOf(a));
    const existing = await sql.query<{ id: string; x1: number; y1: number; x2: number; y2: number; has: boolean; source: string; person_id: string | null }>(
      `SELECT id, x1, y1, x2, y2, embedding IS NOT NULL AS has, source, person_id FROM faces WHERE asset_id = $1 AND video_ms IS NOT DISTINCT FROM $2::int`,
      [a.id,ms],
    );
    const used = new Set<string>();
    const fresh: string[] = [];
    for (const f of found) {
      if (!Array.isArray(f.embedding) || f.embedding.length !== 512) continue;
      const box = f.box.map((v) => Math.min(1, Math.max(0, v))) as [number, number, number, number];
      // Finnes ansiktet fra før (fra Immich, eller fra en tidligere kjøring)? Da får det bare innebyggingen.
      let match: (typeof existing)[number] | undefined;
      let best = 0.35;
      for (const e of existing) {
        if (used.has(e.id)) continue;
        const o = iou(box, [e.x1, e.y1, e.x2, e.y2]);
        if (o > best) {
          best = o;
          match = e;
        }
      }
      const vec = toVector(normalize(f.embedding));
      if (match) {
        used.add(match.id);
        await sql.query('UPDATE faces SET embedding = $2::vector, score = GREATEST(score, $3) WHERE id = $1', [match.id, vec, f.score]);
        if (!match.person_id && match.source !== 'user') fresh.push(match.id);
      } else {
        const [row] = await sql.query<{ id: string }>(
          `INSERT INTO faces (asset_id, owner_id, x1, y1, x2, y2, embedding, score, source, video_ms) VALUES ($1, $2, $3, $4, $5, $6, $7::vector, $8, 'ml', $9) RETURNING id`,
          [a.id, a.owner_id, box[0], box[1], box[2], box[3], vec, f.score,ms],
        );
        fresh.push(row.id);
      }
    }
    // Ansikter fra en tidligere ML-kjøring som ikke ble funnet igjen (og ikke er gitt en person), fjernes.
    const stale = existing.filter((e) => !used.has(e.id) && e.source === 'ml' && !e.person_id).map((e) => e.id);
    if (stale.length) await sql.query('DELETE FROM faces WHERE id = ANY($1::uuid[])', [stale]);
    const touched = new Set<string>();
    for (const id of fresh) {
      const p = await assignFace(sql, id);
      if (p) touched.add(p);
    }
    for (const p of touched) await refreshCover(sql, p);
  }

  private async objects(a: AssetRow,ms:number|null=null,scene?:string) {
    const { sql, ml } = this.ctx;
    const file = scene??await this.previewOf(a);
    const found = await ml.objects(file);
    const boxes = found.map(o => (o.box ?? [0, 0, 1, 1]).map(v => Math.min(1, Math.max(0, Number(v) || 0))));
    const colors = await objektfarger(file, boxes);
    await sql.tx(async (q) => {
      await q.query('DELETE FROM objects WHERE asset_id = $1 AND video_ms IS NOT DISTINCT FROM $2::int', [a.id,ms]);
      for (const [i,o] of found.entries()) {
        await q.query(
          'INSERT INTO objects (asset_id, label, label_en, score, x1, y1, x2, y2, color, video_ms) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
          [a.id, o.label || o.label_en, o.label_en || o.label, o.score ?? 0, ...boxes[i], colors[i],ms],
        );
      }
    });
  }

  private async clip(a: AssetRow,ms:number|null=null,file?:string) {
    const { sql, ml } = this.ctx;
    const labels:string[]=[];
    const e = await ml.clipImage(file??await this.previewOf(a),labels);
    await sql.tx(async q=>{
      if(ms===null) await q.query(
        `INSERT INTO clip_embeddings (asset_id, embedding) VALUES ($1, $2::vector)
         ON CONFLICT (asset_id) DO UPDATE SET embedding = EXCLUDED.embedding, created_at = now()`,
        [a.id, toVector(normalize(e))],
      );
      await q.query('DELETE FROM clip_motiv WHERE asset_id=$1 AND video_ms IS NOT DISTINCT FROM $2::int',[a.id,ms]);
      if(labels.length) await q.query('INSERT INTO clip_motiv(asset_id,video_ms,label) SELECT $1,$2,unnest($3::text[])',[a.id,ms,labels]);
    });
  }
}

/** Er dette videodelen av et levende bilde? */
export async function isLivePart(sql: Sql, id: string): Promise<boolean> {
  return Boolean(await one(sql, 'SELECT 1 FROM assets WHERE live_photo_video_id = $1 LIMIT 1', [id]));
}

/** Apple Live Photo: koble bildet og videoen med samme ContentIdentifier (hos samme eier). */
export async function linkByCid(sql: Sql, ownerId: string, cid: string) {
  await sql.query(
    `UPDATE assets img SET live_photo_video_id = vid.id
       FROM assets vid
      WHERE img.owner_id = $1 AND vid.owner_id = $1 AND img.live_photo_cid = $2 AND vid.live_photo_cid = $2
        AND img.type = 'image' AND vid.type = 'video' AND img.live_photo_video_id IS NULL`,
    [ownerId, cid],
  );
}

/** Fjern miniatyrer og videoer vi har laget for en asset (originalen slettes av kalleren, hvis den er vår). */
export async function removeDerived(ctx: Ctx, assetId: string) {
  const files = await ctx.sql.query<{ path: string; kind: string }>('SELECT path, kind FROM asset_files WHERE asset_id = $1', [assetId]);
  const asset = await one<{ original_path: string }>(ctx.sql, 'SELECT original_path FROM assets WHERE id = $1', [assetId]);
  for (const f of files) {
    if (f.path === asset?.original_path) continue;
    if (ctx.storage.owns(f.path)) await rm(f.path, { force: true });
  }
}
