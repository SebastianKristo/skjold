import { lagreEksklusivt } from './storage.js';
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { one } from './db.js';
import { HttpError } from './http.js';
import type { Ctx } from './context.js';

/**
 * Sikkerhetsbuffer mot at én kompromittert konto (stjålet økt eller app) sletter alle bildene for godt på én gang.
 *
 * Når brukeren selv sletter for godt (tømmer papirkurven, eller «slett for godt» med `force`), flyttes originalen til
 * `<UPLOAD_DIR>/.slettet/<id><.ext>` med en `<id>.json` ved siden av, i SLETTET_DAGER dager (standard 7, 0 = av).
 * Brukeren ser den ikke. Administratoren kan legge bildet tilbake i biblioteket til eieren:
 *   GET  /api/admin/slettet                  → {dager, entries: [{id, owner_id, owner_name, original_name, type, file_size, taken_at, purged_at, slettes_at}]}
 *   POST /api/admin/slettet/:id/gjenopprett  → {id}   (nytt bilde i biblioteket; miniatyrer, ansikter og metadata lages på nytt)
 * Album, personer og tagger kommer ikke tilbake, men selve bildet gjør det.
 * Det som tømmes automatisk etter 30 dager i papirkurven, og filer i eksterne biblioteker, går ikke via bufferen.
 *
 * Massevakt (samme mønster som Skjold Drive): mange bilder lagt i papirkurven eller slettet for godt på kort tid er et
 * tegn på innbrudd. Det logges, og brukeren og eieren av serveren får et kritisk varsel i Skjold Cloud. Ingenting
 * stoppes (en stor opprydding er også mange slettinger), men papirkurven og bufferen gjør det mulig å rette.
 */

/** Én gang massevakten slo til (lagret i innstillingen `massevakt`, de siste 50). */
export interface MassevaktHendelse {
  at: number;
  owner_id: string;
  antall: number;
  hva: string;
}

/** Teller slettinger per bruker i et glidende vindu og sier fra én gang per vindu når grensen passeres. */
export class Massevakt {
  private spor = new Map<string, { t: number[]; varslet: number }>();
  constructor(private o: { grense: number; vinduMs: number; varsle: (ownerId: string, antall: number, hva: string) => void }) {}

  /** `n` bilder `hva` («lagt i papirkurven», «slettet for godt») for eieren. */
  tell(ownerId: string, n: number, hva: string, nå = Date.now()) {
    if (this.o.grense <= 0 || n <= 0) return;
    let s = this.spor.get(ownerId);
    if (!s) this.spor.set(ownerId, (s = { t: [], varslet: -Infinity }));
    const fra = nå - this.o.vinduMs;
    s.t = s.t.filter((x) => x > fra);
    for (let i = 0; i < Math.min(n, this.o.grense + 1); i++) s.t.push(nå);
    if (s.t.length >= this.o.grense && nå - s.varslet > this.o.vinduMs) {
      s.varslet = nå;
      this.o.varsle(ownerId, s.t.length, hva);
    }
    if (s.t.length > this.o.grense) s.t = s.t.slice(-this.o.grense);
    if (this.spor.size > 10_000) for (const [k, v] of this.spor) if (!v.t.some((x) => x > fra)) this.spor.delete(k);
  }
}
export interface Buffret {
  id: string;
  owner_id: string;
  original_name: string;
  type: 'image' | 'video';
  checksum: string;
  file_size: number;
  taken_at: string | null;
  local_taken_at: string | null;
  purged_at: number;
  /** Filnavnet i bufferen. */
  fil: string;
}

const mappe = (ctx: Ctx) => join(ctx.storage.root, '.slettet');
const gyldigId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** Sikre original og metadata før sletting. Behold kilden til databasen er oppdatert. */
export async function tilBuffer(ctx: Ctx, id: string): Promise<boolean> {
  const a = await one<{ id: string; owner_id: string; original_path: string; original_name: string; type: 'image' | 'video'; checksum: string; file_size: number; taken_at: Date | null; local_taken_at: string | null; library_id: string | null }>(
    ctx.sql,
    'SELECT id, owner_id, original_path, original_name, type, checksum, file_size, taken_at, local_taken_at::text AS local_taken_at, library_id FROM assets WHERE id = $1',
    [id],
  );
  if (!a || a.library_id || !ctx.storage.owns(a.original_path) || !existsSync(a.original_path) || !gyldigId(a.id)) return false;
  const dir = mappe(ctx);
  await mkdir(dir, { recursive: true });
  const fil = `${a.id}${extname(a.original_path).slice(0, 12)}`;
  await lagreEksklusivt(a.original_path, join(dir, fil));
  const b: Buffret = {
    id: a.id, owner_id: a.owner_id, original_name: a.original_name, type: a.type, checksum: a.checksum, file_size: Number(a.file_size),
    taken_at: a.taken_at ? new Date(a.taken_at).toISOString() : null, local_taken_at: a.local_taken_at, purged_at: Date.now(), fil,
  };
  try {
    await writeFile(join(dir, `${id}.json`), JSON.stringify(b), { flag: 'wx', flush: true });
  } catch (e) {
    await rm(join(dir, fil), { force: true });
    throw e;
  }
  return true;
}

async function les(ctx: Ctx, id: string): Promise<Buffret | undefined> {
  if (!gyldigId(id)) throw new HttpError(400, 'Ugyldig id');
  try {
    return JSON.parse(await readFile(join(mappe(ctx), `${id}.json`), 'utf8')) as Buffret;
  } catch {
    return undefined;
  }
}

export async function bufferListe(ctx: Ctx): Promise<Buffret[]> {
  const ut: Buffret[] = [];
  for (const f of await readdir(mappe(ctx)).catch(() => [] as string[])) {
    if (!f.endsWith('.json')) continue;
    const b = await les(ctx, f.slice(0, -5)).catch(() => undefined);
    if (b) ut.push(b);
  }
  return ut.sort((x, y) => y.purged_at - x.purged_at);
}

/** Flytt originalen tilbake og legg den inn som nytt bilde hos eieren. Gir id-en til bildet. */
export async function fraBuffer(ctx: Ctx, id: string, leggInn: (b: Buffret, sti: string) => Promise<string>): Promise<string> {
  const b = await les(ctx, id);
  if (!b || !(await one(ctx.sql, 'SELECT 1 FROM users WHERE id = $1', [b.owner_id]))) throw new HttpError(404, 'Finnes ikke i bufferen');
  const fra = join(mappe(ctx), b.fil);
  if (!existsSync(fra)) throw new HttpError(404, 'Filen finnes ikke i bufferen lenger');
  const når = b.taken_at ? new Date(b.taken_at) : new Date();
  const til = await ctx.storage.lagreOriginal(fra, b.owner_id, når, b.original_name);
  const ny = await leggInn(b, til);
  await rm(join(mappe(ctx), `${id}.json`), { force: true });
  await rm(fra, { force: true });
  return ny;
}

/** Filen i bufferen, til forhåndsvisning for administratoren. */
export async function bufferFil(ctx: Ctx, id: string): Promise<{ sti: string; b: Buffret }> {
  const b = await les(ctx, id);
  const sti = b ? join(mappe(ctx), b.fil) : '';
  if (!b || !existsSync(sti)) throw new HttpError(404, 'Finnes ikke i bufferen');
  return { sti, b };
}

/** Fjern det som har ligget i bufferen lenger enn `dager` (alt når den er slått av). */
export async function ryddBuffer(ctx: Ctx, dager: number, nå = Date.now()) {
  const grense = nå - dager * 86400_000;
  const dir = mappe(ctx);
  // Uten lesbare metadata kjenner vi ikke slettetiden. Filens egen dato kan være mange år gammel.
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    if (!f.endsWith('.json')) continue;
    const id = f.slice(0, -5);
    const b = await les(ctx, id).catch(() => undefined);
    if (!b || b.id !== id || !Number.isFinite(b.purged_at) || b.purged_at >= grense) continue;
    if (typeof b.fil !== 'string' || b.fil !== id + extname(b.fil)) continue;
    await rm(join(dir, b.fil), { force: true });
    await rm(join(dir, f), { force: true });
  }
}
