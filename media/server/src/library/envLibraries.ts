/**
 * Bibliotek fra SKJOLD_LIBRARIES («movies:Filmer:/sti;shows:Serier:/sti»). Leses ved hver oppstart, så en mappe som
 * legges til senere (Skjold OS starter Media på nytt med den nye listen), også blir et bibliotek.
 *
 * Mappene som er behandlet, huskes. Et bibliotek som brukeren har slettet eller endret, lages derfor ikke på nytt så
 * lenge mappen står i listen. Tas mappen ut av listen og legges inn igjen, regnes den som ny. Ingenting slettes her.
 */
import fs from 'node:fs';
import path from 'node:path';
import { all, get, json, run } from '../db.js';
import { config } from '../config.js';
import { newId, now } from '../util/misc.js';

export type LibraryType = 'movies' | 'shows';
export interface LibrarySpec {
  type: LibraryType;
  name: string;
  path: string;
}
export interface KnownLibrary {
  id: string;
  name: string;
  type: LibraryType | null;
  paths: string[];
}
export interface LibraryPlan {
  create: { name: string; type: LibraryType; paths: string[] }[];
  extend: { id: string; name: string; paths: string[] }[];
  /** Mappene som er behandlet etter denne runden. */
  seen: string[];
}

export function parseLibrarySpecs(text: string): LibrarySpec[] {
  const out: LibrarySpec[] = [];
  for (const spec of text.split(';')) {
    const [type, name, ...rest] = spec.trim().split(':');
    const p = rest.join(':').trim();
    if ((type === 'movies' || type === 'shows') && name?.trim() && p) out.push({ type, name: name.trim(), path: path.resolve(p) });
  }
  return out;
}

const within = (p: string, root: string) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/**
 * Hva som må gjøres. `seen` = null første gang en server kjører dette. Står Media da bak Skjold OS (`managed`) eller
 * har ingen bibliotek, er alle mappene nye. Ellers har eieren satt opp bibliotekene selv, og listen tas som den er.
 */
export function planLibraries(specs: LibrarySpec[], existing: KnownLibrary[], seen: string[] | null, managed: boolean, exists: (p: string) => boolean): LibraryPlan {
  const plan: LibraryPlan = { create: [], extend: [], seen: [] };
  const handled = new Set(seen ?? (managed || !existing.length ? [] : specs.map((s) => s.path)));
  const taken = existing.flatMap((l) => l.paths.map((p) => path.resolve(p)));
  for (const s of specs) {
    if (!handled.has(s.path)) {
      if (!exists(s.path)) continue; // ikke montert ennå: prøves igjen ved neste oppstart
      // Ligger mappen i (eller rundt) en mappe som alt er med, ville de samme filene kommet to ganger.
      if (!taken.some((t) => within(s.path, t) || within(t, s.path))) {
        const same = (l: { name: string; type: LibraryType | null }) => l.type === s.type && l.name.toLowerCase() === s.name.toLowerCase();
        const lib = existing.find(same);
        const fresh = plan.create.find(same);
        const extended = lib && plan.extend.find((e) => e.id === lib.id);
        if (fresh) fresh.paths.push(s.path);
        else if (extended) extended.paths.push(s.path);
        else if (lib) plan.extend.push({ id: lib.id, name: lib.name, paths: [s.path] });
        else plan.create.push({ name: s.name, type: s.type, paths: [s.path] });
        taken.push(s.path);
      }
    }
    if (!plan.seen.includes(s.path)) plan.seen.push(s.path);
  }
  return plan;
}

const isDir = (p: string) => {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
};

/** Hver motor husker sitt: et bibliotek i den innebygde motoren finnes ikke i Jellyfin før det er flyttet. */
const key = (engine: 'builtin' | 'jellyfin') => `envLibraries:${engine}`;

export function planFromEnv(engine: 'builtin' | 'jellyfin', existing: KnownLibrary[]): LibraryPlan | null {
  const specs = parseLibrarySpecs(config.initialLibraries);
  if (!specs.length) return null;
  const row = get<{ value: string }>('SELECT value FROM settings WHERE key = ?', key(engine));
  return planLibraries(specs, existing, row ? json<string[]>(row.value, []) : null, process.env.STUDIO_PRIVATE === '1', isDir);
}

export function rememberPlan(engine: 'builtin' | 'jellyfin', plan: LibraryPlan) {
  run('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)', key(engine), JSON.stringify(plan.seen));
}

/** Den innebygde motoren: bibliotekene ligger i databasen. Gir navnene som ble laget eller utvidet. */
export function syncBuiltinLibraries(): string[] {
  const libs = all<{ id: string; name: string; type: LibraryType; paths: string }>('SELECT id, name, type, paths FROM libraries')
    .map((l) => ({ ...l, paths: json<string[]>(l.paths, []) }));
  const plan = planFromEnv('builtin', libs);
  if (!plan) return [];
  for (const l of plan.create)
    run('INSERT INTO libraries (id, name, type, paths, created_at) VALUES (?, ?, ?, ?, ?)', newId(), l.name, l.type, JSON.stringify(l.paths), now());
  for (const e of plan.extend)
    run('UPDATE libraries SET paths = ? WHERE id = ?', JSON.stringify([...libs.find((l) => l.id === e.id)!.paths, ...e.paths]), e.id);
  rememberPlan('builtin', plan);
  return [...plan.create, ...plan.extend].map((l) => l.name);
}
