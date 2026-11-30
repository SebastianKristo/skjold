import type { Ctx } from './context.js';
import { getSetting, setSetting } from './context.js';
import { one } from './db.js';
import type { ImmichImporter, ImportOptions } from './immich.js';

/**
 * Koblingen Immich-bruker → Bilder-bruker (tabellen `immich_users`). Den samme brukes av koblingstabellen under
 * Immich-import («importer alle») og av «Ny bruker» / redigering under Administrasjon → Brukere.
 */

/** Valgene fra siste import startet i Immich-skjermen (modus, hva som tas med). Brukes når én bruker kobles. */
export type ImportDefaults = Omit<ImportOptions, 'users' | 'owner_id'>;
const KEY = 'immich_import_opts';

export async function importDefaults(ctx: Ctx): Promise<ImportDefaults> {
  const saved = await getSetting<Partial<ImportDefaults>>(ctx.sql, KEY);
  return {
    mode: saved?.mode ?? 'link', albums: saved?.albums ?? true, people: saved?.people ?? true, favorites: saved?.favorites ?? true,
    tags: saved?.tags ?? true, archived: saved?.archived ?? true, thumbs: saved?.thumbs ?? true, copy_missing: saved?.copy_missing ?? false,
    path_map: [...ctx.config.immichPathMap],
  };
}

export async function saveImportDefaults(ctx: Ctx, o: ImportOptions) {
  const { users, owner_id, path_map, ...rest } = o;
  await setSetting(ctx.sql, KEY, rest);
}

/** Koble (eller ta bort koblingen med `userId = null`). En Immich-bruker kan bare høre til én Bilder-bruker. */
export async function linkImmichUser(ctx: Ctx, immichId: string, userId: string | null, info: { email?: string; name?: string } = {}) {
  await ctx.sql.query(
    `INSERT INTO immich_users (immich_id, email, name, user_id, skip, updated_at) VALUES ($1, $2, $3, $4, false, now())
     ON CONFLICT (immich_id) DO UPDATE SET user_id = EXCLUDED.user_id, skip = false, updated_at = now(),
       email = CASE WHEN EXCLUDED.email <> '' THEN EXCLUDED.email ELSE immich_users.email END,
       name = CASE WHEN EXCLUDED.name <> '' THEN EXCLUDED.name ELSE immich_users.name END`,
    [immichId, info.email ?? '', info.name ?? '', userId],
  );
}

/** Immich-brukeren som er koblet til en Bilder-bruker (for brukerlisten). */
export async function immichOf(ctx: Ctx, userId: string) {
  return one<{ immich_id: string; email: string; name: string; last_import_at: Date | null }>(
    ctx.sql,
    'SELECT immich_id, email, name, last_import_at FROM immich_users WHERE user_id = $1 AND NOT skip LIMIT 1',
    [userId],
  );
}

/** Koble og importer bildene, albumene og personene til Immich-brukeren inn i Bilder-brukeren (eller legg i kø). */
export async function linkAndImport(ctx: Ctx, importer: ImmichImporter, immichId: string, userId: string) {
  const src = await importer.source();
  try {
    const u = (await src.users()).find((x) => x.id === immichId);
    if (!u) throw new Error('Fant ikke Immich-brukeren');
    if (!(await src.forUser(immichId))) throw new Error('Mangler API-nøkkel for denne Immich-brukeren. Legg den inn under Immich-import, eller koble til Immich sin database.');
    await linkImmichUser(ctx, immichId, userId, { email: u.email, name: u.name });
  } finally {
    await src.close?.();
  }
  const opts: ImportOptions = { ...(await importDefaults(ctx)), users: [{ immich_id: immichId, user_id: userId }] };
  return importer.startOrQueue(opts);
}
