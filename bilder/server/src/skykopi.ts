import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { promisify } from 'node:util';
import type { FastifyInstance } from 'fastify';
import { sha1File } from './assets.js';
import { getSetting, setSetting, type Ctx } from './context.js';
import { HttpError, needUuid, requireAdmin } from './http.js';

const tjenester = ['protondrive', 'drive', 'onedrive'] as const;
type Tjeneste = typeof tjenester[number];
type Valg = { tjeneste: Tjeneste; brukere: string[]; album: string[] | null; kunBilder: boolean };
type Plan = Valg & { id: string; aktiv: boolean };
type Fil = { id: string; owner_id: string; original_name: string; original_path: string; checksum: string };
type Resultat = { id: string; tid: number; kopiert: number; feil: number; melding?: string };
const key = 'skykopi';
const config = '/data/skykopi/rclone.conf';
const exec = promisify(execFile);

// Bare faste, lokale tilkoblinger. Ingen filstier, nøkler eller rclone-flagg fra klienten.
async function rclone(args: string[], signal: AbortSignal, timeout = 45000) {
  const { stdout } = await exec('rclone', ['--config', config, '--ask-password=false', '--retries', '2', ...args],
    { signal, timeout, maxBuffer: 1024 * 1024 });
  return stdout;
}

export const skyLager = {
  async test(t: Tjeneste, signal: AbortSignal) {
    const navn = await rclone(['listremotes', '--type', t, '--exact'], signal);
    if (!navn.split(/\r?\n/).includes(t + ':')) throw new Error('Mangler tilkobling');
    await rclone(['lsd', t + ':', '--max-depth', '1'], signal);
  },
  async kopier(t: Tjeneste, fil: Fil, signal: AbortSignal) {
    const sti = fil.original_path;
    if (!isAbsolute(sti) || !(await lstat(sti)).isFile() || await sha1File(sti) !== fil.checksum) {
      throw new Error('Originalen er ikke tilgjengelig eller er endret');
    }
    const navn = fil.original_name.replace(/[^\p{L}\p{N}._ -]/gu, '_').slice(-60) || 'fil';
    const maal = t + ':Skjold Bilder/' + fil.owner_id + '/' + fil.id + '-' + navn;
    await rclone(['copyto', '--immutable', '--checksum', sti, maal], signal, 6 * 3600_000);
  },
};

function tjeneste(v: unknown): Tjeneste {
  if (!tjenester.includes(v as Tjeneste)) throw new HttpError(400, 'Velg en skytjeneste.');
  return v as Tjeneste;
}

function liste(v: unknown) {
  if (!Array.isArray(v) || !v.length) throw new HttpError(400, 'Velg minst én oppføring.');
  return [...new Set(v.map(id => needUuid(id)))];
}

async function valider(ctx: Ctx, v: Partial<Valg>): Promise<Valg> {
  const t = tjeneste(v?.tjeneste);
  const brukere = liste(v.brukere);
  const album = v.album === null ? null : liste(v.album);
  const aktive = await ctx.sql.query('SELECT id FROM users WHERE NOT is_disabled AND id=ANY($1::uuid[])', [brukere]);
  if (aktive.length !== brukere.length || typeof v.kunBilder !== 'boolean') throw new HttpError(400, 'Ugyldig utvalg.');
  if (album) {
    const egne = await ctx.sql.query('SELECT id FROM albums WHERE id=ANY($1::uuid[]) AND owner_id=ANY($2::uuid[])', [album, brukere]);
    if (egne.length !== album.length) throw new HttpError(400, 'Velg album som tilhører de valgte brukerne.');
  }
  return { tjeneste: t, brukere, album, kunBilder: v.kunBilder };
}

// Sjekk eier på både original og album, også etter at en deling er endret.
function neste(ctx: Ctx, p: Plan, etter: string | null) {
  return ctx.sql.query<Fil>(`SELECT a.id,a.owner_id,a.original_name,a.original_path,a.checksum
    FROM assets a JOIN users u ON u.id=a.owner_id
    WHERE a.owner_id=ANY($1::uuid[]) AND NOT u.is_disabled AND a.folder_id IS NULL
      AND NOT a.is_offline AND NOT a.is_trashed AND (NOT $2::boolean OR a.type='image')
      AND ($3::uuid[] IS NULL OR EXISTS (
        SELECT 1 FROM album_assets aa JOIN albums al ON al.id=aa.album_id
        WHERE al.id=ANY($3::uuid[]) AND al.owner_id=a.owner_id AND
          (aa.asset_id=a.id OR (a.type='video' AND EXISTS (
            SELECT 1 FROM assets bilde WHERE bilde.id=aa.asset_id AND bilde.live_photo_video_id=a.id
            AND bilde.owner_id=a.owner_id AND bilde.folder_id IS NULL AND NOT bilde.is_trashed AND NOT bilde.is_offline)))))
      AND NOT EXISTS (SELECT 1 FROM skykopier k WHERE k.plan=$4 AND k.asset_id=a.id AND k.checksum=a.checksum)
      AND ($5::uuid IS NULL OR a.id>$5)
    ORDER BY a.id LIMIT 1`, [p.brukere, p.kunBilder, p.album, p.id, etter]);
}

export function registrerSkykopi(f: FastifyInstance, ctx: Ctx) {
  const { sql } = ctx;
  const plan = () => getSetting<Plan>(sql, key);
  let jobb: AbortController | undefined;
  let tall: Resultat | undefined;
  let endrer = false;
  // Ved vedvarende filfeil skal neste runde komme videre i stedet for å stå fast på de samme filene.
  let fortsett: { id: string; etter: string } | undefined;

  async function start() {
    if (jobb || endrer) return;
    const kontroll = jobb = new AbortController();
    const { signal } = kontroll;
    try {
      const p = await plan();
      if (!p?.aktiv || signal.aborted) return;
      const r: Resultat = { id: p.id, tid: Date.now(), kopiert: 0, feil: 0 };
      tall = r;
      try {
        await skyLager.test(p.tjeneste, signal);
        let etter: string | null = fortsett?.id === p.id ? fortsett.etter : null;
        fortsett = undefined;
        let feilPaaRad = 0;
        while (!signal.aborted) {
          const rad: Fil | undefined = (await neste(ctx, p, etter))[0];
          if (!rad || signal.aborted) break;
          etter = rad.id;
          try {
            await skyLager.kopier(p.tjeneste, rad, signal);
            await sql.query(`INSERT INTO skykopier(plan,asset_id,checksum) VALUES($1,$2,$3)
              ON CONFLICT(plan,asset_id) DO UPDATE SET checksum=excluded.checksum,kopiert=now()`, [p.id, rad.id, rad.checksum]);
            r.kopiert++;
            feilPaaRad = 0;
          } catch {
            r.feil++;
            if (++feilPaaRad >= 3) {
              fortsett = { id: p.id, etter: rad.id };
              r.melding = 'Tre filer feilet på rad. Kontroller tilgang og ledig plass.';
              break;
            }
          }
        }
      } catch { r.melding = 'Kunne ikke lese kilden eller kontakte skytjenesten.'; }
      if (!signal.aborted) await setSetting(sql, key + '-sist', { ...r, tid: Date.now() });
    } catch { ctx.log.warn('Kunne ikke kjøre skybackup.'); }
    finally { jobb = undefined; tall = undefined; }
  }

  const url = '/api/admin/skykopi';
  f.get(url, async req => {
    requireAdmin(req);
    const p = await plan();
    const sist = tall ?? await getSetting<Resultat>(sql, key + '-sist');
    return {
      plan: p, kjorer: !!tall, sist: sist?.id === p?.id ? sist : undefined,
      brukere: await sql.query("SELECT id,COALESCE(NULLIF(name,''),email) AS navn,email FROM users WHERE NOT is_disabled ORDER BY navn"),
      album: await sql.query('SELECT id,name AS navn,owner_id FROM albums ORDER BY name'),
    };
  });
  f.post(url, async req => {
    requireAdmin(req);
    if (endrer) throw new HttpError(409, 'En endring pågår.');
    endrer = true;
    try {
      const v = req.body as Partial<Valg> & { handling?: string };
      const p = await plan();
      if (v?.handling === 'stopp') {
        if (p) await setSetting(sql, key, { ...p, aktiv: false });
        jobb?.abort();
        return { ok: true };
      }
      if (jobb) throw new HttpError(409, 'Stopp den pågående kopieringen først.');
      if (v?.handling === 'test' || v?.handling === 'lagre') {
        const t = tjeneste(v.tjeneste);
        const valg = v.handling === 'lagre' ? await valider(ctx, v) : null;
        try { await skyLager.test(t, new AbortController().signal); }
        catch { throw new HttpError(400, 'Tilkoblingen feilet. Sjekk rclone-oppsettet og logg inn på nytt på serveren.'); }
        if (!valg) return { ok: true };
        await sql.tx(async q => {
          // En ny tilkobling kan peke på en annen konto. Kontroller alle valgte originaler på nytt.
          await setSetting(q, key, { ...valg, id: randomUUID(), aktiv: true });
          if (p) await q.query('DELETE FROM skykopier WHERE plan=$1', [p.id]);
        });
      } else if (v?.handling !== 'start' || !p?.aktiv) throw new HttpError(400, 'Lagre utvalget først.');
    } finally { endrer = false; }
    void start();
    return { ok: true };
  });
  if (ctx.config.startWorker) {
    const timer = setInterval(() => void start(), 30 * 60_000);
    timer.unref();
    void start();
    f.addHook('onClose', async () => { clearInterval(timer); });
  }
  f.addHook('onClose', async () => { jobb?.abort(); });
}
