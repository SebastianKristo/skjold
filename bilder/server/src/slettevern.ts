import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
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
 */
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

/** Flytt originalen til bufferen før raden slettes. Gir true når den ble flyttet. */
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
  await rename(a.original_path, join(dir, fil));
  const b: Buffret = {
    id: a.id, owner_id: a.owner_id, original_name: a.original_name, type: a.type, checksum: a.checksum, file_size: Number(a.file_size),
    taken_at: a.taken_at ? new Date(a.taken_at).toISOString() : null, local_taken_at: a.local_taken_at, purged_at: Date.now(), fil,
  };
  await writeFile(join(dir, `${a.id}.json`), JSON.stringify(b));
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
  const til = await ctx.storage.uploadPath(b.owner_id, når, b.original_name);
  await rename(fra, til);
  const ny = await leggInn(b, til);
  await rm(join(mappe(ctx), `${id}.json`), { force: true });
  return ny;
}

/** Fjern det som har ligget i bufferen lenger enn `dager` (alt når den er slått av). */
export async function ryddBuffer(ctx: Ctx, dager: number, nå = Date.now()) {
  const grense = nå - dager * 86400_000;
  const dir = mappe(ctx);
  for (const f of await readdir(dir).catch(() => [] as string[])) {
    const id = f.replace(/\.[^.]*$/, '');
    const b = gyldigId(id) ? await les(ctx, id).catch(() => undefined) : undefined;
    const tid = b?.purged_at ?? (await stat(join(dir, f)).catch(() => undefined))?.mtimeMs ?? 0;
    if (tid < grense) await rm(join(dir, f), { force: true, recursive: true });
  }
}
