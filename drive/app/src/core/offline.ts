import { cleanPath, isInside, rebase } from './paths';
import type { Change, Entry } from './types';

// «Tilgjengelig offline»: hvilke filer appen skal ha lokalt, og hva som må gjøres når /api/changes sier at noe er endret.
// Denne fila er ren logikk (testes i tests/offline.test.ts). Nedlastingen skjer i src/offline.ts.

export interface OfflineFile {
  id: string;
  path: string;
  name: string;
  size: number;
  mime: string;
  etag: string;
  mtime: number;
  /** Lokal fil når den er lastet ned, ellers null. */
  local: string | null;
}

export interface OfflineState {
  /** Mapper og filer brukeren har merket. En merket mappe tar med alt inni. */
  pins: string[];
  files: Record<string, OfflineFile>;
  /** Siste cursor fra /api/changes, null før første synk. */
  cursor: number | null;
}

export const emptyOffline = (): OfflineState => ({ pins: [], files: {}, cursor: null });

export function isPinned(state: OfflineState, path: string): boolean {
  return state.pins.some((p) => isInside(path, p));
}

/** Er akkurat denne stien merket (ikke bare via en mappe over)? */
export function isPinnedDirectly(state: OfflineState, path: string): boolean {
  return state.pins.includes(cleanPath(path));
}

export function addPin(state: OfflineState, path: string): OfflineState {
  const p = cleanPath(path);
  if (isPinned(state, p)) return state;
  // Merkes en mappe, trengs ikke merkene inni den lenger.
  return { ...state, pins: [...state.pins.filter((x) => !isInside(x, p)), p] };
}

/** Fjerner merket. Gir også filene som ikke lenger skal være lokale. */
export function removePin(state: OfflineState, path: string): { state: OfflineState; remove: OfflineFile[] } {
  const p = cleanPath(path);
  const pins = state.pins.filter((x) => x !== p);
  const files: Record<string, OfflineFile> = {};
  const remove: OfflineFile[] = [];
  for (const f of Object.values(state.files)) {
    if (pins.some((x) => isInside(f.path, x))) files[f.id] = f;
    else remove.push(f);
  }
  return { state: { ...state, pins, files }, remove };
}

export interface SyncPlan {
  state: OfflineState;
  /** Må lastes ned (ny eller endret). */
  download: OfflineFile[];
  /** Lokale filer som skal slettes. */
  remove: OfflineFile[];
}

function fromEntry(e: Entry, old?: OfflineFile): OfflineFile {
  return { id: e.id, path: cleanPath(e.path), name: e.name, size: e.size, mime: e.mime, etag: e.etag, mtime: e.mtime, local: old?.local ?? null };
}

/**
 * Går gjennom endringene fra /api/changes og finner ut hva som må lastes ned og slettes.
 * - upsert av en fil under et merke: last ned hvis etag er ny eller filen mangler lokalt.
 * - delete: slett lokal kopi (også alt inni en slettet mappe).
 * - move: merker og filer flytter med. Flyttes en fil ut av en merket mappe, slettes den lokalt.
 *   `move` og `delete` på en mappe gjelder alt under den (serveren sender ikke en linje per fil).
 * - `entry` er null for slettinger og for linjer der filen er borte senere (da kommer en `delete` etterpå).
 * - `full`: endringene er hele treet (cursor=0, eller `reset: true` fra serveren). Lokale filer som ikke er med,
 *   finnes ikke lenger og slettes.
 */
export function planSync(state: OfflineState, changes: Change[], cursor: number, opts: { full?: boolean } = {}): SyncPlan {
  let pins = [...state.pins];
  const files: Record<string, OfflineFile> = { ...state.files };
  const download = new Map<string, OfflineFile>();
  const remove = new Map<string, OfflineFile>();
  const byPath = (p: string) => Object.values(files).filter((f) => isInside(f.path, p));
  const seen = new Set<string>();

  for (const c of changes) {
    const path = cleanPath(c.path);
    if (c.op === 'delete') {
      for (const f of byPath(path)) { remove.set(f.id, f); download.delete(f.id); delete files[f.id]; }
      pins = pins.filter((p) => !isInside(p, path));
      continue;
    }
    if (c.op === 'move' && c.from_path) {
      const from = cleanPath(c.from_path);
      pins = pins.map((p) => (isInside(p, from) ? rebase(p, from, path) : p));
      for (const f of byPath(from)) {
        const np = rebase(f.path, from, path);
        files[f.id] = { ...f, path: np, name: np.slice(np.lastIndexOf('/') + 1) };
        const pending = download.get(f.id);
        if (pending) download.set(f.id, files[f.id]);
      }
    }
    const e = c.entry;
    if (!e || e.type !== 'file') {
      // Mapper: filene inni kommer som egne endringer. Flyttet mappe er tatt hånd om over.
      continue;
    }
    seen.add(e.id);
    const pinned = pins.some((p) => isInside(cleanPath(e.path), p));
    const old = files[e.id];
    if (!pinned) {
      if (old) { remove.set(old.id, old); delete files[old.id]; download.delete(old.id); }
      continue;
    }
    const next = fromEntry(e, old);
    files[e.id] = next;
    if (!old || old.etag !== e.etag || !old.local) { download.set(e.id, next); remove.delete(e.id); }
  }
  // Filer som er flyttet ut av alle merker, eller (ved full synk) ikke finnes på serveren lenger.
  for (const f of Object.values(files)) {
    if (!pins.some((p) => isInside(f.path, p)) || (opts.full && !seen.has(f.id))) { remove.set(f.id, f); delete files[f.id]; download.delete(f.id); }
  }
  return { state: { pins, files, cursor }, download: [...download.values()], remove: [...remove.values()] };
}

/** Filer under et merke som ikke er kjent ennå (når en mappe nettopp er merket): lag dem fra en liste over oppføringer. */
export function planPinned(state: OfflineState, entries: Entry[]): SyncPlan {
  const files = { ...state.files };
  const download: OfflineFile[] = [];
  for (const e of entries) {
    if (e.type !== 'file' || !isPinned(state, e.path)) continue;
    const old = files[e.id];
    const next = fromEntry(e, old);
    files[e.id] = next;
    if (!old || old.etag !== e.etag || !old.local) download.push(next);
  }
  return { state: { ...state, files }, download, remove: [] };
}

export function offlineBytes(state: OfflineState): number {
  return Object.values(state.files).reduce((n, f) => n + (f.local ? f.size : 0), 0);
}
