/**
 * Hvor Gratis filmer lagrer nedlastinger: bibliotekmappene som er satt opp i Skjold (docs/GRATIS-FILMER.md).
 *  - Jellyfin-motoren: Jellyfins biblioteker (`/Library/VirtualFolders`, `Locations`) med CollectionType `movies` eller
 *    `tvshows`. Stien Skjold ser finnes med localRootFor (samme sti, SKJOLD_PATH_MAP eller Skjolds egne mapper).
 *  - Den innebygde motoren: tabellen `libraries` (type `movies` eller `shows`).
 * Administratoren kan velge mappe under Innstillinger › Gratis filmer («Mappe for filmer» / «Mappe for serier»);
 * ellers brukes den første mappen Skjold kan skrive til.
 */
import fs from 'node:fs';
import { all, json } from '../db.js';
import { engineActive } from '../engine/state.js';
import { getSettings } from '../settings.js';
import { HttpError } from '../util/misc.js';

export type FolderType = 'movies' | 'shows';

export interface LibraryFolder {
  /** stien Skjold skriver til; null når Skjold ikke ser mappen */
  path: string | null;
  /** stien slik motoren ser den (Jellyfin), brukes i valget og til skanningen */
  enginePath: string;
  library: string;
  libraryId: string | null;
  type: FolderType;
  writable: boolean;
  /** norsk forklaring når Skjold ikke kan skrive dit */
  error: string | null;
  freeBytes: number | null;
}

/** Kan byttes ut i testene. */
export const libraryDeps = {
  async jellyfinFolders(): Promise<{ Name: string; ItemId: string; CollectionType?: string; Locations: string[] }[]> {
    const { virtualFolders } = await import('../engine/jellyfin/items.js');
    return virtualFolders(true);
  },
  async localRoot(p: string): Promise<string | null> {
    const { localRootFor } = await import('../engine/jellyfin/partialScan.js');
    return localRootFor(p);
  },
};

/** Kan Skjold skrive til mappen? null = ja, ellers en norsk feilmelding. */
export async function writeError(dir: string): Promise<string | null> {
  try {
    const st = await fs.promises.stat(dir);
    if (!st.isDirectory()) return `${dir} er ikke en mappe`;
  } catch {
    return `Mappen ${dir} finnes ikke (eller Skjold ser den ikke)`;
  }
  try {
    await fs.promises.access(dir, fs.constants.W_OK);
    return null;
  } catch (e: any) {
    if (e?.code === 'EROFS') return `Mappen ${dir} er montert skrivebeskyttet. Fjern «:ro» for mappen i docker-compose (eller gi Skjold skrivetilgang) og start på nytt.`;
    return `Skjold har ikke skrivetilgang til ${dir}. Gi brukeren Skjold kjører som (PUID/PGID) skrivetilgang, eller velg en annen mappe.`;
  }
}

export async function freeSpace(dir: string): Promise<number | null> {
  try {
    const s = await fs.promises.statfs(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

async function check(f: Omit<LibraryFolder, 'writable' | 'error' | 'freeBytes'>): Promise<LibraryFolder> {
  if (!f.path) {
    return {
      ...f,
      writable: false,
      freeBytes: null,
      error: `Skjold ser ikke mappen ${f.enginePath} (Jellyfin kjører et annet sted). Monter samme mappe i Skjold, eller sett SKJOLD_PATH_MAP.`,
    };
  }
  const error = await writeError(f.path);
  return { ...f, writable: !error, error, freeBytes: error ? null : await freeSpace(f.path) };
}

/** Alle bibliotekmappene for filmer og serier, med om Skjold kan skrive dit. */
export async function listLibraryFolders(): Promise<{ movies: LibraryFolder[]; shows: LibraryFolder[] }> {
  const raw: Omit<LibraryFolder, 'writable' | 'error' | 'freeBytes'>[] = [];
  if (engineActive()) {
    let vfs: Awaited<ReturnType<typeof libraryDeps.jellyfinFolders>>;
    try {
      vfs = await libraryDeps.jellyfinFolders();
    } catch {
      throw new HttpError(502, 'Får ikke kontakt med Jellyfin for å finne bibliotekmappene');
    }
    for (const v of vfs) {
      const type: FolderType | null = v.CollectionType === 'movies' ? 'movies' : v.CollectionType === 'tvshows' ? 'shows' : null;
      if (!type) continue;
      for (const loc of v.Locations ?? []) raw.push({ path: await libraryDeps.localRoot(loc), enginePath: loc, library: v.Name, libraryId: v.ItemId, type });
    }
  } else {
    for (const l of all<{ id: string; name: string; type: string; paths: string }>('SELECT id, name, type, paths FROM libraries ORDER BY created_at')) {
      if (l.type !== 'movies' && l.type !== 'shows') continue;
      for (const p of json<string[]>(l.paths, [])) raw.push({ path: p, enginePath: p, library: l.name, libraryId: l.id, type: l.type });
    }
  }
  const checked = await Promise.all(raw.map(check));
  return { movies: checked.filter((f) => f.type === 'movies'), shows: checked.filter((f) => f.type === 'shows') };
}

/**
 * Velg mappen: den administratoren har valgt (sammenlignes med `enginePath`), ellers den første Skjold kan skrive til,
 * ellers den første. null = det finnes ingen bibliotekmappe av denne typen.
 */
export function pickFolder(folders: LibraryFolder[], chosen: string | null | undefined): LibraryFolder | null {
  if (chosen) {
    const hit = folders.find((f) => f.enginePath === chosen || f.path === chosen);
    if (hit) return hit;
  }
  return folders.find((f) => f.writable) ?? folders[0] ?? null;
}

/** Mappen en nedlasting skal til. Kaster en norsk feil når den mangler eller ikke kan skrives til. */
export async function destinationFor(type: FolderType): Promise<LibraryFolder> {
  const all = await listLibraryFolders();
  const s = getSettings();
  const f = pickFolder(type === 'movies' ? all.movies : all.shows, type === 'movies' ? s.freeMoviesFolder : s.freeShowsFolder);
  const what = type === 'movies' ? 'filmer' : 'serier';
  if (!f) throw new HttpError(409, `Det finnes ikke noe bibliotek for ${what}. Lag et under Innstillinger › Biblioteker først.`);
  if (!f.writable || !f.path) throw new HttpError(409, f.error ?? `Skjold kan ikke skrive til mappen for ${what}`);
  return f;
}
