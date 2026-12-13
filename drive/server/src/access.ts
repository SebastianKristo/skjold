import type { FastifyRequest } from 'fastify';
import type { UserRow } from './auth.js';
import { boligEier } from './bolig.js';
import { HttpError, str } from './http.js';
import { sjekk, sjekkMaal } from './laast/index.js';
import { ROOT_ID, baseName, checkName, joinPath, normPath, type FileRow, type Store } from './store.js';

/**
 * Hvem kan gjøre hva. Eieren kan alt. Andre brukere får tilgang gjennom en deling (kind 'user') på filen
 * eller en mappe over den: 'viewer' kan se og laste ned, 'editor' kan også laste opp, endre og slette.
 */
export type Role = 'owner' | 'editor' | 'viewer';
const RANK: Record<Role, number> = { viewer: 1, editor: 2, owner: 3 };

/**
 * SQL-vilkår for at en deling (alias `s`) fortsatt gjelder: eieren er ikke deaktivert. Bolig-delinger styres av
 * administratoren og gjelder uansett. Delinger fra en deaktivert bruker slutter å virke, men slettes ikke, så de
 * virker igjen hvis brukeren aktiveres på nytt.
 */
export const AKTIV_DELING = `(s.bolig_id IS NOT NULL OR EXISTS (SELECT 1 FROM users o WHERE o.id = s.owner_id AND o.disabled = 0))`;

/** Er eieren av en fil eller deling aktiv (finnes og er ikke deaktivert)? */
export function eierAktiv(store: Store, ownerId: string): boolean {
  return Boolean(store.db.get('SELECT 1 AS x FROM users WHERE id = ? AND disabled = 0', ownerId));
}

export function roleFor(store: Store, user: UserRow, row: FileRow): Role | null {
  if (row.owner_id === user.id) return 'owner';
  if (row.trashed_at || row.id === ROOT_ID) return null;
  const rows = store.db.all<{ role: string }>(
    `WITH RECURSIVE up(id, parent_id) AS (
        SELECT id, parent_id FROM files WHERE id = ?
        UNION ALL SELECT f.id, f.parent_id FROM files f JOIN up ON f.id = up.parent_id)
     SELECT s.role FROM shares s WHERE s.kind = 'user' AND s.user_id = ? AND s.file_id IN (SELECT id FROM up)
       AND (s.expires_at IS NULL OR s.expires_at > ?) AND ${AKTIV_DELING}`,
    row.id, user.id, Date.now(),
  );
  if (!rows.length) return null;
  return rows.some((r) => r.role === 'editor') ? 'editor' : 'viewer';
}

export function need(store: Store, user: UserRow, row: FileRow, min: Role): Role {
  const r = roleFor(store, user, row);
  if (!r) throw new HttpError(404, 'Finnes ikke');
  // Låste mapper: bare eieren, og innholdet bare når mappa er låst opp i denne økten (laast/).
  sjekk(store, user, row);
  if (RANK[r] < RANK[min]) throw new HttpError(403, 'Du har bare lesetilgang her');
  return r;
}

/** En eksisterende fil eller mappe fra `?path=` (i eget tre) eller `?id=` (også delt med meg). */
export function resolveRow(store: Store, user: UserRow, q: Record<string, unknown>, min: Role = 'viewer'): FileRow {
  const id = str(q.id);
  if (id) {
    if (id === ROOT_ID) return store.rootRow(user.id);
    const row = store.byId(id);
    if (!row || row.trashed_at) throw new HttpError(404, 'Finnes ikke');
    need(store, user, row, min);
    return row;
  }
  const path = normPath(q.path ?? '/');
  if (path === '/') return store.rootRow(user.id);
  // /Bolig/<navn>/… for et medlem: filene ligger hos eieren av boligen (bolig.ts).
  const bolig = boligEier(store.db, user.id, path);
  if (bolig) {
    const r = store.byPath(bolig.eier_id, path);
    if (!r) throw new HttpError(404, `Finnes ikke: ${path}`);
    need(store, user, r, min);
    return r;
  }
  const row = store.byPath(user.id, path);
  if (!row) throw new HttpError(404, `Finnes ikke: ${path}`);
  sjekk(store, user, row);
  return row;
}

/**
 * Et mål som kanskje ikke finnes ennå (opplasting, ny mappe, flytt): `path` i eget tre, eller
 * `parent_id` + `name` (også i en mappe som er delt med meg som redaktør).
 */
export function resolveTarget(store: Store, user: UserRow, q: Record<string, unknown>, pathKey = 'path'): { ownerId: string; path: string } {
  const parentId = str(q.parent_id);
  if (parentId) {
    const name = checkName(String(q.name ?? ''));
    if (parentId === ROOT_ID) return { ownerId: user.id, path: `/${name}` };
    const parent = store.byId(parentId);
    if (!parent || parent.trashed_at || parent.type !== 'folder') throw new HttpError(404, 'Mappa finnes ikke');
    need(store, user, parent, 'editor');
    const p = joinPath(parent.path, name);
    sjekkMaal(store, user, parent.owner_id, p);
    return { ownerId: parent.owner_id, path: p };
  }
  const path = normPath(q[pathKey]);
  const bolig = boligEier(store.db, user.id, path);
  if (bolig) {
    const mappe = store.byPath(bolig.eier_id, bolig.sti);
    if (!mappe) throw new HttpError(404, 'Mappa finnes ikke');
    if (path === bolig.sti) throw new HttpError(409, `«${mappe.name}» er bolig-mappa`);
    need(store, user, mappe, 'editor');
    sjekkMaal(store, user, bolig.eier_id, path);
    return { ownerId: bolig.eier_id, path };
  }
  sjekkMaal(store, user, user.id, path);
  return { ownerId: user.id, path };
}

/** Enhetsnavnet i konfliktkopier: X-Device-Name, ellers navnet på økten. */
export function deviceName(req: FastifyRequest): string | undefined {
  const h = req.headers['x-device-name'];
  return (typeof h === 'string' && h.trim() ? h.trim() : req.user?.session_device ?? undefined)?.slice(0, 40);
}

export { baseName };
