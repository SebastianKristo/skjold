/**
 * Delvis skanning i Jellyfin-modus – «Skann bare mappen som endret seg» (innstillingen `partialScan`, som i Plex).
 *
 * Når vi vet hvilke stier som endret seg, ber Skjold Jellyfin skanne bare dem med `POST /Library/Media/Updated`
 * (samme vei som Jellyfins egen sanntidsovervåking bruker) i stedet for å skanne alle bibliotekene med `/Library/Refresh`.
 * Stiene kommer fra:
 *  - webhooken fra Sonarr/Radarr (arr/webhook.ts): filen eller mappen i hendelsen,
 *  - nedlastingskøen (arr/queue.ts): serie- eller filmmappen til nedlastingen som ble ferdig,
 *  - pollingen under: bibliotekmapper på nettverksdisker (NFS, SMB, FUSE/Unraid-shares). Der ser ikke Jellyfins
 *    sanntidsovervåking (inotify) endringer som gjøres fra andre maskiner eller containere.
 *
 * Pollingen er billig: hvert minutt (SKJOLD_PARTIAL_POLL_MS) leses bare øverste nivå av hver bibliotekmappe med
 * endringstid, og for seriebiblioteker ett nivå til (sesongmappene). Den kjører bare når «Skann biblioteker automatisk»
 * og «Skann bare mappen som endret seg» er på. Lokale disker polles ikke: der er Jellyfins sanntidsovervåking på
 * (EnableRealtimeMonitor følger libraryAutoScan) og skanner allerede bare mappen som endret seg.
 *
 * Stiene i Sonarr/Radarr (f.eks. /tv) er ofte andre enn Jellyfins (/media/tv). De oversettes slik (toJellyfinPath):
 * SKJOLD_PATH_MAP («/tv=/media/tv;/movies=/media/movies») først, så stier som allerede ligger under en bibliotekmappe,
 * så en mappe med samme navn som bibliotekmappen (/data/tv/Serie → /media/tv/Serie). Finnes ingen treff, skannes alt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { all, json } from '../../db.js';
import { getSettings, onSettingsChange } from '../../settings.js';
import { engineActive, engineState } from '../state.js';
import { fsTypeOf } from '../../admin/libraryAuto.js';
import { isSubtitleFile, isVideoFile } from '../../library/parser.js';
import { jf } from './client.js';

export type UpdateType = 'Created' | 'Modified' | 'Deleted';
export interface PathChange {
  path: string;
  type: UpdateType;
}
export interface PathMapping {
  from: string;
  to: string;
}

/** Flere endringer enn dette i én omgang (f.eks. omdøping av et helt bibliotek): da er én full skanning billigere. */
export const MAX_PARTIAL_UPDATES = 500;

// ───────────── Rene hjelpere (testet)

/** Skråstreker fremover, ingen doble eller avsluttende skråstreker. */
export function normPath(p: string): string {
  const s = String(p ?? '').trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
  return s.length > 1 ? s.replace(/\/+$/, '') : s;
}

const isUnder = (p: string, root: string) => p === root || p.startsWith(root === '/' ? '/' : `${root}/`);

/** «/tv=/media/tv;/movies=/media/movies» (også komma eller linjeskift mellom parene). */
export function parsePathMap(s: string | undefined): PathMapping[] {
  return String(s ?? '')
    .split(/[;,\n]/)
    .map((x) => x.split('='))
    .filter((x) => x.length === 2 && x[0]!.trim() && x[1]!.trim())
    .map(([a, b]) => ({ from: normPath(a!), to: normPath(b!) }))
    .sort((a, b) => b.from.length - a.from.length);
}

/**
 * Oversett en sti fra en annen maskin/container (Sonarr, Radarr) til en sti under en av `roots` (Jellyfins
 * bibliotekmapper). Rekkefølge: SKJOLD_PATH_MAP, stier som allerede ligger under en rot, en overordnet mappe med samme
 * navn som en rot (nærmest roten vinner; ved flere røtter med samme navn den med flest like mappenavn bakover).
 * `null` når stien ikke kan plasseres – da skannes alt.
 */
export function toJellyfinPath(p: string, roots: string[], map: PathMapping[] = []): string | null {
  let s = normPath(p);
  if (!s.startsWith('/')) return null;
  const rs = roots.map(normPath).filter((r) => r.startsWith('/'));
  for (const m of map) {
    if (isUnder(s, m.from)) {
      s = normPath(m.to + s.slice(m.from.length));
      break;
    }
  }
  if (rs.some((r) => isUnder(s, r))) return s;
  const segs = s.split('/').filter(Boolean);
  for (let i = 1; i <= segs.length; i++) {
    const name = segs[i - 1]!.toLowerCase();
    const hits = rs.filter((r) => path.posix.basename(r).toLowerCase() === name);
    if (!hits.length) continue;
    const score = (r: string) => {
      const rseg = r.split('/').filter(Boolean);
      let n = 0;
      while (n < rseg.length && n < i && rseg[rseg.length - 1 - n]!.toLowerCase() === segs[i - 1 - n]!.toLowerCase()) n++;
      return n;
    };
    const best = hits.sort((a, b) => score(b) - score(a))[0]!;
    const rest = segs.slice(i).join('/');
    return rest ? `${best}/${rest}` : best;
  }
  return null;
}

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v : null);
const joinRel = (folder: unknown, rel: unknown) => (str(folder) && str(rel) ? path.posix.join(normPath(String(folder)), normPath(String(rel))) : null);

/**
 * Stiene i en webhook-hendelse fra Sonarr/Radarr (filer når de finnes, ellers serie-/filmmappen). Tom liste = hendelsen
 * sier ikke hvor endringen er (da skannes alt).
 */
export function webhookChanges(body: Record<string, any>): PathChange[] {
  const type = String(body?.eventType ?? '');
  const folder = str(body?.series?.path) ?? str(body?.movie?.folderPath) ?? str(body?.movie?.path);
  const out: PathChange[] = [];
  const add = (p: string | null, t: UpdateType) => {
    if (p) out.push({ path: normPath(p), type: t });
  };
  const fileOf = (f: any) => str(f?.path) ?? joinRel(folder, f?.relativePath);
  switch (type) {
    case 'Download':
    case 'ImportComplete': {
      for (const f of Array.isArray(body.deletedFiles) ? body.deletedFiles : []) add(fileOf(f), 'Deleted');
      const files = [body.episodeFile, body.movieFile, ...(Array.isArray(body.episodeFiles) ? body.episodeFiles : []), ...(Array.isArray(body.movieFiles) ? body.movieFiles : [])].filter(Boolean);
      for (const f of files) add(fileOf(f), 'Created');
      break;
    }
    case 'Rename': {
      for (const f of [...(Array.isArray(body.renamedEpisodeFiles) ? body.renamedEpisodeFiles : []), ...(Array.isArray(body.renamedMovieFiles) ? body.renamedMovieFiles : [])]) {
        add(str(f?.previousPath) ?? joinRel(folder, f?.previousRelativePath), 'Deleted');
        add(fileOf(f), 'Created');
      }
      break;
    }
    case 'EpisodeFileDelete':
    case 'MovieFileDelete':
      add(fileOf(body.episodeFile ?? body.movieFile), 'Deleted');
      break;
    case 'SeriesDelete':
    case 'MovieDelete':
      add(folder, 'Deleted');
      return dedupe(out);
    default:
      return [];
  }
  // Ingen filstier i hendelsen (eldre versjoner): hele serie-/filmmappen
  if (!out.length) add(folder, type.endsWith('Delete') ? 'Deleted' : 'Modified');
  return dedupe(out);
}

/** Én oppføring per sti; siste type vinner. */
export function dedupe(changes: PathChange[]): PathChange[] {
  const m = new Map<string, UpdateType>();
  for (const c of changes) {
    m.delete(c.path);
    m.set(c.path, c.type);
  }
  return [...m].map(([p, type]) => ({ path: p, type }));
}

/** sti → endringstid (ms) for øverste nivå og (serier) nivået under. */
export type Snapshot = Map<string, number>;

/**
 * Hva som endret seg mellom to øyeblikksbilder av en bibliotekmappe (`root`). Nye oppføringer → Created, borte →
 * Deleted, ny endringstid → Modified. Er en hel mappe ny eller borte, tas ikke innholdet med; er noe under en mappe
 * endret, rapporteres bare det (en ny episode skanner sesongmappen, ikke hele serien).
 */
export function diffSnapshot(prev: Snapshot, next: Snapshot): PathChange[] {
  const raw: PathChange[] = [];
  for (const [p, m] of next) {
    const old = prev.get(p);
    if (old === undefined) raw.push({ path: p, type: 'Created' });
    else if (old !== m) raw.push({ path: p, type: 'Modified' });
  }
  for (const p of prev.keys()) if (!next.has(p)) raw.push({ path: p, type: 'Deleted' });
  const byPath = new Map(raw.map((c) => [c.path, c]));
  const out = raw.filter((c) => {
    const parent = byPath.get(path.posix.dirname(c.path));
    // Ny/borte mappe dekker innholdet
    if (parent && parent.type !== 'Modified') return false;
    // Endret mappe der vi vet hva under den som endret seg: bare det
    if (c.type === 'Modified' && raw.some((x) => path.posix.dirname(x.path) === c.path)) return false;
    return true;
  });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

const SKIP = /^(\.|@eaDir|#recycle|\$RECYCLE\.BIN|System Volume Information|lost\+found)/i;
const relevant = (e: fs.Dirent, full: string) => !SKIP.test(e.name) && (e.isDirectory() || isVideoFile(full) || isSubtitleFile(full));

/** Øverste nivå av `root` (og for serier nivået under) med endringstid. Kaster når roten ikke kan leses. */
export async function readSnapshot(root: string, deep: boolean): Promise<Snapshot> {
  const snap: Snapshot = new Map();
  const list = async (dir: string, level: number) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.posix.join(dir, e.name);
      if (!relevant(e, full)) continue;
      const st = await fs.promises.stat(full).catch(() => null);
      if (!st) continue;
      snap.set(full, st.mtimeMs);
      if (level === 1 && deep && st.isDirectory()) await list(full, 2).catch(() => undefined);
    }
  };
  await list(root, 1);
  return snap;
}

// ───────────── Skann i Jellyfin

export const partialStats = { partial: 0, full: 0, lastAt: null as string | null, lastPaths: [] as string[] };

async function fullRefresh() {
  partialStats.full++;
  partialStats.lastAt = new Date().toISOString();
  partialStats.lastPaths = [];
  await jf('POST', '/Library/Refresh');
}

/**
 * Skann det som endret seg. Uten stier, med «Skann bare mappen som endret seg» av, eller når en sti ikke kan plasseres
 * i et bibliotek: full skanning som før.
 */
export async function jellyfinScanChanges(changes?: PathChange[] | null): Promise<'partial' | 'full'> {
  if (!getSettings().partialScan || !changes?.length || changes.length > MAX_PARTIAL_UPDATES) {
    await fullRefresh();
    return 'full';
  }
  const { virtualFolders } = await import('./items.js');
  const roots = (await virtualFolders().catch(() => [])).flatMap((v) => v.Locations ?? []);
  const map = parsePathMap(process.env.SKJOLD_PATH_MAP);
  const mapped = changes.map((c) => ({ ...c, path: toJellyfinPath(c.path, roots, map) }));
  if (!roots.length || mapped.some((c) => !c.path)) {
    await fullRefresh();
    return 'full';
  }
  const updates = dedupe(mapped as PathChange[]);
  try {
    await jf('POST', '/Library/Media/Updated', { body: { Updates: updates.map((u) => ({ Path: u.path, UpdateType: u.type })) } });
  } catch (e) {
    console.warn(`[delvis skanning] Jellyfin avviste ${updates.length} stier – skanner alt: ${String((e as Error)?.message ?? e)}`);
    await fullRefresh();
    return 'full';
  }
  partialStats.partial++;
  partialStats.lastAt = new Date().toISOString();
  partialStats.lastPaths = updates.slice(0, 20).map((u) => u.path);
  return 'partial';
}

// ───────────── Polling av nettverksdisker

/** Kan byttes ut i testene (en tmp-mappe er aldri en nettverksdisk). */
export const partialDeps = { fsType: fsTypeOf };

export const partialTiming = {
  pollMs: Math.max(5_000, Number(process.env.SKJOLD_PARTIAL_POLL_MS) || 60_000),
  /** null = libraryMonitorDelaySec */
  delayMs: null as number | null,
};

export interface PollStatus {
  status: 'active' | 'error';
  fsType: string | null;
  message: string | null;
  pollSec: number;
}

interface Watched {
  jfRoot: string;
  localRoot: string;
  deep: boolean;
  fsType: string | null;
  snapshot: Snapshot | null;
  status: PollStatus['status'];
  message: string | null;
}

const watched = new Map<string, Watched>();
let pending = new Map<string, UpdateType>();
let flushTimer: NodeJS.Timeout | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let polling = false;

export const pollerEnabled = () => {
  const s = getSettings();
  return engineActive() && s.libraryAutoScan && s.partialScan;
};

/** Status for en bibliotekmappe (Jellyfins sti) i Biblioteker-tabellen; null = ikke en nettverksdisk Skjold poller. */
export function pollStatus(jfPath: string): PollStatus | null {
  const w = watched.get(normPath(jfPath));
  if (!w || !pollerEnabled()) return null;
  return { status: w.status, fsType: w.fsType, message: w.message, pollSec: Math.round(partialTiming.pollMs / 1000) };
}

/** Skjolds egne bibliotekmapper (SKJOLD_LIBRARIES / innebygd motor) – brukes når Jellyfin ser mappene under et annet navn. */
function skjoldRoots(): string[] {
  try {
    return all<{ paths: string }>('SELECT paths FROM libraries').flatMap((l) => json<string[]>(l.paths, []));
  } catch {
    return [];
  }
}

/** Hvor Skjold ser en av Jellyfins bibliotekmapper (samme sti når Jellyfin kjører i samme container). */
export function localRootFor(jfRoot: string, exists: (p: string) => boolean = fs.existsSync, candidates: string[] = skjoldRoots()): string | null {
  if (exists(jfRoot)) return jfRoot;
  const map = parsePathMap(process.env.SKJOLD_PATH_MAP).map((m) => ({ from: m.to, to: m.from }));
  const p = toJellyfinPath(jfRoot, candidates.filter(exists), map);
  return p && exists(p) ? normPath(p) : null;
}

async function syncWatched() {
  const { virtualFolders } = await import('./items.js');
  const vfs = await virtualFolders();
  const seen = new Set<string>();
  for (const v of vfs) {
    for (const loc of v.Locations ?? []) {
      const jfRoot = normPath(loc);
      seen.add(jfRoot);
      const local = localRootFor(jfRoot);
      const t = local ? partialDeps.fsType(local) : { name: null, network: false };
      const prev = watched.get(jfRoot);
      if (!local || !t.network) {
        // Lokal disk: Jellyfins sanntidsovervåking ser endringene selv. Mapper Skjold ikke ser (Jellyfin i en annen
        // container/maskin) hoppes over – der vet vi ikke hva slags disk det er, og Jellyfin kan se dem selv.
        watched.delete(jfRoot);
        continue;
      }
      if (prev && prev.localRoot === local) {
        prev.deep = v.CollectionType === 'tvshows';
        continue;
      }
      watched.set(jfRoot, { jfRoot, localRoot: local, deep: v.CollectionType === 'tvshows', fsType: t.name, snapshot: null, status: 'active', message: null });
    }
  }
  for (const k of [...watched.keys()]) if (!seen.has(k)) watched.delete(k);
}

function queueChanges(changes: PathChange[]) {
  for (const c of changes) {
    pending.delete(c.path);
    pending.set(c.path, c.type);
  }
  if (flushTimer) clearTimeout(flushTimer);
  const delay = partialTiming.delayMs ?? (getSettings().libraryMonitorDelaySec ?? 30) * 1000;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const list = [...pending].map(([p, type]) => ({ path: p, type }));
    pending = new Map();
    if (list.length) void jellyfinScanChanges(list).catch((e) => console.warn(`[delvis skanning] ${String(e?.message ?? e)}`));
  }, delay);
  flushTimer.unref();
}

/** Én runde: les øyeblikksbildene og meld fra om det som endret seg. Eksportert for testene. */
export async function pollOnce(): Promise<PathChange[]> {
  if (polling || !pollerEnabled() || !engineState.ready) return [];
  polling = true;
  const found: PathChange[] = [];
  try {
    await syncWatched();
    for (const w of watched.values()) {
      let snap: Snapshot;
      try {
        snap = await readSnapshot(w.localRoot, w.deep);
      } catch (e: any) {
        w.status = 'error';
        w.message = e?.code === 'ENOENT' ? 'Mappen finnes ikke' : `Kan ikke lese mappen: ${String(e?.message ?? e)}`;
        continue;
      }
      // Tom mappe som hadde innhold: disken er trolig frakoblet – ikke meld alt som slettet
      if (snap.size === 0 && w.snapshot && w.snapshot.size > 0) {
        w.status = 'error';
        w.message = 'Mappen er tom – er disken frakoblet?';
        continue;
      }
      w.status = 'active';
      w.message = null;
      if (w.snapshot) {
        const local = w.localRoot;
        const changes = diffSnapshot(w.snapshot, snap).map((c) => ({ ...c, path: w.jfRoot + c.path.slice(local.length) }));
        found.push(...changes);
      }
      w.snapshot = snap;
    }
    if (found.length) queueChanges(found);
  } catch (e: any) {
    console.warn(`[delvis skanning] ${String(e?.message ?? e)}`);
  } finally {
    polling = false;
  }
  return found;
}

function restartPoller() {
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = null;
  if (!pollerEnabled()) {
    watched.clear();
    return;
  }
  pollTimer = setInterval(() => void pollOnce(), partialTiming.pollMs);
  pollTimer.unref();
  // Første runde lager bare øyeblikksbildene
  setTimeout(() => void pollOnce(), 5_000).unref();
}

let started = false;
/** Kalles én gang ved oppstart (admin/index.ts). */
export function startPartialScanPoller() {
  if (started) return;
  started = true;
  restartPoller();
  onSettingsChange((changed) => {
    if (changed.some((k) => k === 'libraryAutoScan' || k === 'partialScan' || k === 'engineMode')) restartPoller();
  });
}

/** For testene. */
export function resetPartialScan() {
  watched.clear();
  pending = new Map();
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = null;
}
