import { spawn } from 'node:child_process';
import { link, lstat, mkdir, mkdtemp, realpath, rm } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { validUsername } from './auth.js';
import type { Ctx } from './context.js';
import { HttpError, requireAdmin } from './http.js';
import { mimeFor } from './mime.js';
import { within } from './store.js';

const mål = ['proton', 'google', 'onedrive'] as const;
type Mål = typeof mål[number];
type Valg = { bruker: string; bilder: boolean; mapper: string[] };
type Plan = { mål: Mål; timer: number; aktiv: boolean; utvalg: Valg[] };
type Resultat = { tid: number; filer: number; feil?: string };
const nøkkel = 'drive.skybackup';
const resultat = nøkkel + '.siste';
const tom: Plan = { mål: 'proton', timer: 24, aktiv: false, utvalg: [] };

function brukere(ctx: Ctx) {
  return ctx.db.all<{ id: string; username: string; name: string }>(
    'SELECT id, username, name FROM users WHERE disabled = 0 ORDER BY username');
}

function mapper(ctx: Ctx, eier: string) {
  const låste = ctx.store.laas!.mapper(eier);
  return ctx.db.all<{ id: string; path: string }>(
    "SELECT id, path FROM files WHERE owner_id = ? AND type = 'folder' AND trashed_at IS NULL AND laas_id IS NULL ORDER BY path", eier
  ).filter(m => !ctx.store.laas!.mappeFor(eier, m.path, låste));
}

// Tom mappeliste betyr aldri hele kontoen. Roten må velges eksplisitt.
function sjekk(ctx: Ctx, plan: Plan, tilgjengelig: readonly Mål[]) {
  if (!plan || !tilgjengelig.includes(plan.mål) || ![1, 6, 12, 24, 168].includes(plan.timer)
    || typeof plan.aktiv !== 'boolean' || !Array.isArray(plan.utvalg) || !plan.utvalg.length)
    throw new HttpError(400, 'Velg et konfigurert mål, intervall og minst én bruker.');
  const kontoer = new Set(brukere(ctx).map(u => u.id));
  return plan.utvalg.map(v => {
    if (!v || !kontoer.delete(v.bruker) || typeof v.bilder !== 'boolean' || !Array.isArray(v.mapper) || !v.mapper.length)
      throw new HttpError(400, 'Sjekk brukerne og velg minst én mappe per bruker.');
    const liste = new Map(mapper(ctx, v.bruker).map(m => [m.id, m.path]));
    if (v.mapper.length === 1) liste.set('root', '/');
    const stier = v.mapper.map(id => {
      const sti = liste.get(id);
      if (!sti) throw new HttpError(400, 'En mappe mangler, er låst eller tilhører en annen bruker.');
      return sti;
    });
    return { ...v, stier };
  });
}

// Et privat tre med harde lenker holder de valgte filene tilgjengelige ved flytting.
// Restic får aldri en brukermappe som den kan skanne rekursivt.
export async function klargjør(ctx: Ctx, plan: Plan, rot: string, signal: AbortSignal) {
  const valg = sjekk(ctx, plan, mål);
  const base = await realpath(ctx.config.filesDir);
  let antall = 0;
  for (const v of valg) {
    const navn = ctx.store.username(v.bruker);
    if (!validUsername(navn)) throw new Error('Ugyldig brukernavn');
    const låste = ctx.store.laas!.mapper(v.bruker);
    const filer = ctx.db.all<{ path: string; size: number }>(
      "SELECT path, size FROM files WHERE owner_id = ? AND type = 'file' AND trashed_at IS NULL AND laas_id IS NULL AND laas_nokkel IS NULL", v.bruker);
    for (const fil of filer) {
      signal.throwIfAborted();
      if (!v.stier.some(s => within(fil.path, s)) || (v.bilder && !mimeFor(fil.path).startsWith('image/'))
        || ctx.store.laas!.mappeFor(v.bruker, fil.path, låste)) continue;
      const fra = ctx.store.abs(v.bruker, fil.path);
      const sti = relative(ctx.config.filesDir, fra);
      if (await realpath(fra) !== join(base, sti)) throw new Error('Uventet filsti');
      const før = await lstat(fra);
      if (!før.isFile() || før.size !== fil.size) throw new Error('Filen er endret');
      const til = join(rot, sti);
      await mkdir(dirname(til), { recursive: true });
      await link(fra, til);
      const etter = await lstat(til);
      if (!etter.isFile() || etter.ino !== før.ino || etter.dev !== før.dev || etter.size !== før.size)
        throw new Error('Filen er byttet');
      antall++;
    }
  }
  return antall;
}

function kopier(katalog: string, tjeneste: Mål, rot: string, signal: AbortSignal) {
  return new Promise<void>((ok, feil) => {
    const jobb = spawn('restic', ['backup', '--host', 'skjold-drive', '--tag', 'drive', '.'], {
      cwd: rot, stdio: 'ignore', signal, timeout: 24 * 3600_000,
      env: {
        PATH: process.env.PATH, HOME: katalog, RESTIC_CACHE_DIR: join(katalog, 'cache'),
        RCLONE_CONFIG: join(katalog, 'rclone.conf'), RESTIC_PASSWORD_FILE: join(katalog, tjeneste + '.pass'),
        RESTIC_REPOSITORY: 'rclone:' + tjeneste + ':SkjoldDrive',
      },
    });
    // Vent på at prosessen faktisk har stanset før lenkene fjernes.
    let mislyktes = false;
    jobb.on('error', () => { mislyktes = true; });
    jobb.on('close', kode => kode === 0 && !mislyktes ? ok() : feil(new Error('Restic feilet')));
  });
}

export function skybackup(f: FastifyInstance, ctx: Ctx) {
  const { config, db } = ctx;
  const katalog = config.skybackupDir;
  if (katalog && (katalog === config.filesDir || katalog.startsWith(config.filesDir + sep)))
    throw new Error('SKYBACKUP_DIR må ligge utenfor FILES_DIR.');
  const tjenester = mål.filter(m => katalog && config.reserveSted !== 'hytta' && config.skybackupMål.includes(m));
  const plan = () => db.getSetting<Plan>(nøkkel) ?? { ...tom, mål: tjenester[0] ?? tom.mål };
  const siste = () => db.getSetting<Resultat>(resultat);
  let jobb: Promise<void> | undefined;
  const stopp = new AbortController();
  const status = () => ({ plan: plan(), tjenester, automatikk: config.background, siste: siste(), kjører: Boolean(jobb), brukere: brukere(ctx) });

  async function kjør(p: Plan) {
    let rot: string | undefined;
    let filer = 0;
    let feil = 'Sjekk brukere, mapper, disktilgang og støtte for harde lenker.';
    try {
      rot = await mkdtemp(join(ctx.store.skjoldDir, 'tmp', 'sky-'));
      filer = await klargjør(ctx, p, rot, stopp.signal);
      if (filer) {
        feil = 'Kontroller nett, skykonto, arkivpassord og ledig plass.';
        await kopier(katalog!, p.mål, rot, stopp.signal);
      }
      feil = '';
    } catch {
      ctx.log.warn('Skybackup mislyktes. ' + feil);
    } finally {
      if (rot) await rm(rot, { recursive: true, force: true }).catch(() => { feil = 'Kunne ikke rydde midlertidige lenker.'; });
      db.setSetting(resultat, { tid: Date.now(), filer, feil: feil || undefined });
    }
  }

  function start(manuell: boolean) {
    const p = plan();
    if (jobb || stopp.signal.aborted) throw new HttpError(409, 'En sikkerhetskopiering pågår.');
    if (!tjenester.includes(p.mål) || !p.utvalg.length) throw new HttpError(400, 'Konfigurer skybackup først.');
    const sist = siste();
    if (!manuell && (!p.aktiv || (sist && Date.now() - sist.tid < (sist.feil ? 3600_000 : p.timer * 3600_000)))) return;
    jobb = kjør(p).catch(() => ctx.log.warn('Kunne ikke lagre status for skybackup.')).finally(() => { jobb = undefined; });
  }

  const sti = '/api/admin/skybackup';
  f.get(sti, async req => { requireAdmin(req); return status(); });
  f.get(sti + '/mapper/:id', async req => {
    requireAdmin(req);
    const { id } = req.params as { id: string };
    if (!tjenester.length || !brukere(ctx).some(u => u.id === id)) throw new HttpError(404, 'Ikke tilgjengelig');
    return mapper(ctx, id);
  });
  f.put(sti, async req => {
    requireAdmin(req);
    if (jobb) throw new HttpError(409, 'Vent til kopieringen er ferdig.');
    const p = req.body as Plan;
    sjekk(ctx, p, tjenester);
    if (p.aktiv && !config.background) throw new HttpError(400, 'Bakgrunnsjobber er slått av på serveren.');
    const utvalg = p.utvalg.map(({ bruker, bilder, mapper }) => ({ bruker, bilder, mapper }));
    db.tx(() => {
      db.setSetting(nøkkel, { mål: p.mål, timer: p.timer, aktiv: p.aktiv, utvalg });
      db.deleteSetting(resultat);
    });
    return status();
  });
  f.post(sti + '/start', async req => { requireAdmin(req); start(true); return status(); });
  f.post(sti + '/pause', async req => {
    requireAdmin(req);
    db.setSetting(nøkkel, { ...plan(), aktiv: false });
    return status();
  });

  if (config.background && tjenester.length) {
    const timer = setInterval(() => {
      try {
        const p = plan();
        if (!jobb && !stopp.signal.aborted && p.aktiv && tjenester.includes(p.mål)) start(false);
      } catch { ctx.log.warn('Kunne ikke lese planen for skybackup.'); }
    }, 60_000);
    timer.unref();
    f.addHook('onClose', async () => { clearInterval(timer); });
  }
  f.addHook('onClose', async () => { stopp.abort(); await jobb; });
}
