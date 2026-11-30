/**
 * Trailere og ekstramateriale (docs/API.md «Trailere og ekstramateriale»).
 *
 * Jellyfin-motoren: Jellyfins egne elementer (LocalTrailers / SpecialFeatures, se engine/jellyfin/extras.ts).
 * Builtin-motoren: filene i mappene `trailers/`, `extras/`, `behind the scenes/`, `deleted scenes/`, `featurettes/`,
 * `interviews/`, `shorts/` … ved siden av filmen/serien, og filer med endelse som `Film-trailer.mkv` (samme navneregler
 * som Jellyfin og Plex). Skanneren hopper over dem (parser.ts isExtra); her leses de fra disk når noen spør, og
 * resultatet huskes i tabellen `builtin_extras` (id = hash av stien, så id-en er stabil og kan spilles av).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { all, db, get, json, run } from './db.js';
import { pool } from './util/misc.js';
import { isVideoFile } from './library/parser.js';
import type { ItemRow } from './metadata/matcher.js';
import type { MediaSourceRow } from './items.js';

export type ExtraKind = 'trailer' | 'behindTheScenes' | 'deletedScene' | 'featurette' | 'interview' | 'short' | 'other';

export interface Extra {
  id: string;
  title: string;
  kind: ExtraKind;
  /** sekunder, null når ukjent */
  runtime: number | null;
  thumbUrl: string | null;
}

/** Rekkefølgen i raden «Ekstra»: trailere først. */
export const KIND_ORDER: ExtraKind[] = ['trailer', 'featurette', 'behindTheScenes', 'interview', 'deletedScene', 'short', 'other'];

/** Jellyfins ExtraType → vår kind. Temasanger/-videoer og «Sample» er ikke ekstramateriale (null). */
export function kindFromJellyfin(extraType: string | null | undefined, type?: string | null): ExtraKind | null {
  switch (extraType) {
    case 'Trailer': return 'trailer';
    case 'BehindTheScenes': return 'behindTheScenes';
    case 'DeletedScene': return 'deletedScene';
    case 'Featurette': return 'featurette';
    case 'Interview': return 'interview';
    case 'Short': return 'short';
    case 'ThemeSong':
    case 'ThemeVideo':
    case 'Sample': return null;
    case 'Clip':
    case 'Scene':
    case 'Unknown': return 'other';
    default: return type === 'Trailer' ? 'trailer' : 'other';
  }
}

const DIR_KIND: [RegExp, ExtraKind | null][] = [
  [/^trailers?$/i, 'trailer'],
  [/^behind[\s._-]*the[\s._-]*scenes$/i, 'behindTheScenes'],
  [/^deleted[\s._-]*scenes?$/i, 'deletedScene'],
  [/^featurettes?$/i, 'featurette'],
  [/^interviews?$/i, 'interview'],
  [/^shorts?$/i, 'short'],
  [/^(?:extras?|scenes|clips|other|others|bonus|specials? features?)$/i, 'other'],
  [/^samples?$/i, null],
  [/^(?:theme[\s-]*music|backdrops)$/i, null],
];

const SUFFIX_KIND: [RegExp, ExtraKind | null][] = [
  [/[-_. ]trailer\d*$/i, 'trailer'],
  [/[-_. ]behindthescenes$/i, 'behindTheScenes'],
  [/[-_. ]deleted(?:scene)?$/i, 'deletedScene'],
  [/[-_. ]featurette$/i, 'featurette'],
  [/[-_. ]interview$/i, 'interview'],
  [/[-_. ]short$/i, 'short'],
  [/[-_. ](?:scene|clip|extra|other)$/i, 'other'],
  [/[-_. ]sample$/i, null],
];

/** Kind for en mappe ved siden av filmen (`Trailers`, `Behind The Scenes` …); undefined = ikke en ekstramappe. */
export function kindFromDir(dir: string): ExtraKind | null | undefined {
  for (const [re, k] of DIR_KIND) if (re.test(dir.trim())) return k;
  return undefined;
}

/** Kind for et filnavn med endelse (`Film (2010)-trailer.mkv`); undefined = ikke ekstramateriale. */
export function kindFromSuffix(file: string): ExtraKind | null | undefined {
  const base = path.basename(file, path.extname(file));
  for (const [re, k] of SUFFIX_KIND) if (re.test(base)) return k;
  return undefined;
}

const KIND_WORD: Record<ExtraKind, string> = {
  trailer: 'Trailer', behindTheScenes: 'Bak kulissene', deletedScene: 'Slettet scene', featurette: 'Featurette',
  interview: 'Intervju', short: 'Kortfilm', other: 'Ekstra',
};

/** Tittel ut fra filnavnet: «Making.of_the-score» → «Making of the score»; bare endelsen → navnet på typen. */
export function extraTitle(file: string, kind: ExtraKind, owner?: string | null): string {
  let base = path.basename(file, path.extname(file));
  for (const [re] of SUFFIX_KIND) base = base.replace(re, '');
  if (owner && base.toLowerCase().startsWith(owner.toLowerCase())) base = base.slice(owner.length);
  base = base.replace(/\(\d{4}\)/g, ' ').replace(/[._]+/g, ' ').replace(/\s+-\s+|^\s*-\s*|\s*-\s*$/g, ' ').replace(/\s+/g, ' ').trim();
  return base || KIND_WORD[kind];
}

export function sortExtras<T extends { kind: ExtraKind; title: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind) || a.title.localeCompare(b.title, 'nb', { numeric: true }));
}

// ---------- Builtin ----------

db.exec(`CREATE TABLE IF NOT EXISTS builtin_extras (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  path TEXT NOT NULL,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  size INTEGER NOT NULL DEFAULT 0,
  mtime INTEGER NOT NULL DEFAULT 0,
  probe TEXT,
  seen_at TEXT
)`);
db.exec('CREATE INDEX IF NOT EXISTS builtin_extras_item ON builtin_extras (item_id)');

interface ExtraRow {
  id: string;
  item_id: string;
  path: string;
  kind: ExtraKind;
  title: string;
  size: number;
  mtime: number;
  probe: string | null;
}

export const extraIdFor = (file: string) => `bx${crypto.createHash('sha1').update(file).digest('hex').slice(0, 30)}`;
export const isBuiltinExtraId = (id: string) => /^bx[0-9a-f]{30}$/.test(id);

async function listDir(dir: string) {
  try {
    return await fs.promises.readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/** Ekstrafilene på disk for en film eller serie (ingen I/O utenfor mappen til elementet). */
export async function findExtraFiles(item: Pick<ItemRow, 'type' | 'path' | 'title'>, ownFiles: string[], roots: string[]): Promise<{ file: string; kind: ExtraKind }[]> {
  if (!item.path || (item.type !== 'movie' && item.type !== 'show')) return [];
  const dir = item.path;
  const out: { file: string; kind: ExtraKind }[] = [];
  const isRoot = roots.some((r) => path.resolve(r) === path.resolve(dir));
  const own = new Set(ownFiles.map((f) => path.resolve(f)));
  const ownBases = ownFiles.map((f) => path.basename(f, path.extname(f)).toLowerCase());
  for (const e of await listDir(dir)) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      // En film rett i bibliotekroten deler mapper med andre filmer – bare filer med endelse teller da
      if (isRoot) continue;
      const kind = kindFromDir(e.name);
      if (!kind) continue;
      for (const f of await listDir(full)) {
        if ((f.isFile() || f.isSymbolicLink()) && !f.name.startsWith('.') && isVideoFile(f.name)) {
          const sub = kindFromSuffix(f.name);
          if (sub === null) continue; // sample
          out.push({ file: path.join(full, f.name), kind: kind === 'other' && sub ? sub : kind });
        }
      }
    } else if ((e.isFile() || e.isSymbolicLink()) && isVideoFile(e.name) && !own.has(path.resolve(full))) {
      const kind = kindFromSuffix(e.name);
      if (!kind) continue;
      // I bibliotekroten: bare ekstra som hører til denne filmen (`<filnavn>-trailer.mkv`)
      if (isRoot && !ownBases.some((b) => e.name.toLowerCase().startsWith(b))) continue;
      out.push({ file: full, kind });
    }
  }
  return out;
}

const probeLimit = 3;

/** Builtin: ekstramateriale for et element (film/serie). Probing (spilletid) huskes per fil (størrelse + mtime). */
export async function builtinExtras(item: ItemRow): Promise<Extra[]> {
  if (item.type !== 'movie' && item.type !== 'show') return [];
  const lib = get<{ paths: string }>('SELECT paths FROM libraries WHERE id = ?', item.library_id);
  const roots = json<string[]>(lib?.paths, []);
  const ownFiles = all<{ path: string }>('SELECT path FROM media_sources WHERE item_id = ?', item.id).map((r) => r.path);
  const files = await findExtraFiles(item, ownFiles, roots);
  const known = new Map(all<ExtraRow>('SELECT * FROM builtin_extras WHERE item_id = ?', item.id).map((r) => [r.id, r]));
  const rows: ExtraRow[] = [];
  await pool(files, probeLimit, async ({ file, kind }) => {
    const id = extraIdFor(file);
    const st = await fs.promises.stat(file).catch(() => null);
    if (!st) return;
    let row = known.get(id);
    if (!row || row.size !== st.size || row.mtime !== Math.floor(st.mtimeMs) || row.kind !== kind) {
      let probe: string | null = null;
      try {
        const { probe: probeFile } = await import('./library/probe.js');
        probe = JSON.stringify(await probeFile(file));
      } catch {
        probe = null; // ffprobe mangler eller fila er skadet – vises uten spilletid
      }
      row = { id, item_id: item.id, path: file, kind, title: extraTitle(file, kind, item.title), size: st.size, mtime: Math.floor(st.mtimeMs), probe };
      run(
        `INSERT INTO builtin_extras (id, item_id, path, kind, title, size, mtime, probe, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET item_id = excluded.item_id, path = excluded.path, kind = excluded.kind, title = excluded.title,
           size = excluded.size, mtime = excluded.mtime, probe = excluded.probe, seen_at = excluded.seen_at`,
        id, item.id, file, kind, row.title, row.size, row.mtime, probe, new Date().toISOString(),
      );
    }
    rows.push(row);
  });
  // Filer som er borte
  const ids = new Set(rows.map((r) => r.id));
  for (const id of known.keys()) if (!ids.has(id)) run('DELETE FROM builtin_extras WHERE id = ?', id);
  return sortExtras(
    rows.map((r) => {
      const p = json<{ duration?: number } | null>(r.probe, null);
      return { id: r.id, title: r.title, kind: r.kind, runtime: p?.duration ? Math.round(p.duration) : null, thumbUrl: null };
    }),
  );
}

/** Builtin: ekstrafilen som en «mediekilde», så vanlig avspilling (direkte / HLS) kan bruke den. */
export function builtinExtraSource(id: string): (MediaSourceRow & { title: string; ownerId: string; kind: ExtraKind }) | null {
  if (!isBuiltinExtraId(id)) return null;
  const r = get<ExtraRow>('SELECT * FROM builtin_extras WHERE id = ?', id);
  if (!r) return null;
  const p = json<any>(r.probe, null);
  return {
    id: r.id,
    item_id: r.id,
    path: r.path,
    container: p?.container ?? path.extname(r.path).slice(1).toLowerCase(),
    size: r.size,
    mtime: r.mtime,
    duration: p?.duration ?? 0,
    bitrate: p?.bitrate ?? 0,
    video: p?.video ? JSON.stringify(p.video) : null,
    audio: JSON.stringify(p?.audio ?? []),
    subs: JSON.stringify(p?.subs ?? []),
    chapters: JSON.stringify(p?.chapters ?? []),
    title: r.title,
    ownerId: r.item_id,
    kind: r.kind,
  };
}

/** Builtin: et ekstramateriale som `ItemDetail` (spilleren henter tittel og spor herfra). */
export async function builtinExtraDetail(id: string) {
  const src = builtinExtraSource(id);
  if (!src) return null;
  const { mediaSource } = await import('./items.js');
  const owner = get<{ title: string; year: number | null }>('SELECT title, year FROM items WHERE id = ?', src.ownerId);
  const ms = mediaSource(src);
  return {
    id, type: 'movie' as const, title: src.title, year: owner?.year ?? null,
    posterUrl: null, backdropUrl: `/api/images/items/${src.ownerId}/backdrop`, thumbUrl: null, logoUrl: null,
    rating: null, officialRating: null, runtime: src.duration ? Math.round(src.duration) : null, genres: [],
    showId: null, showTitle: null, seasonId: null, seasonNumber: null, episodeNumber: null, episodeEnd: null,
    childCount: null, unplayedCount: null, premiereDate: null, addedAt: new Date(src.mtime || 0).toISOString(), badges: [],
    userData: { played: false, position: 0, progress: 0, lastPlayedAt: null, favorite: false, playCount: 0 },
    originalTitle: null, overview: null, tagline: null, studios: [], status: null,
    externalIds: { tmdb: null, imdb: null, tvdb: null }, cast: [], crew: [],
    mediaSources: [{ ...ms, subtitleTracks: [], name: src.title, edition: null }],
    seasons: null, nextUp: null, segments: [], lockedFields: [], trailerUrl: null, path: null, libraryId: null,
    /** Ekstramateriale: elementet det hører til og typen (docs/API.md «Trailere og ekstramateriale») */
    extraOf: src.ownerId, extraKind: src.kind,
  };
}
