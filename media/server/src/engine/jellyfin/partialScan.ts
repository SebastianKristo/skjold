/**
 * Delvis skanning i Jellyfin-modus – «Skann bare mappen som endret seg» (innstillingen `partialScan`, som i Plex).
 *
 * Når vi vet hvilke stier som endret seg, ber Skjold Jellyfin skanne bare dem med `POST /Library/Media/Updated`
 * (samme vei som Jellyfins egen sanntidsovervåking bruker) i stedet for å skanne alle bibliotekene med `/Library/Refresh`.
 * Stiene kommer fra:
 *  - webhooken fra Sonarr/Radarr (arr/webhook.ts): filen eller mappen i hendelsen,
 *  - nedlastingskøen (arr/queue.ts): serie- eller filmmappen til nedlastingen som ble ferdig,
 *  - pollingen under: bibliotekmapper der Jellyfins sanntidsovervåking (inotify) ikke kan stoles på – FUSE (Unraid shfs),
 *    overlay, nettverksdisker, ukjent filsystem, og alltid bind-mounts i en container (Docker på Unraid). Der ser ikke
 *    inotify endringer som gjøres fra andre containere, over SMB eller av Unraids mover.
 *
 * Pollingen er billig: hvert minutt (SKJOLD_PARTIAL_POLL_MS) leses øverste nivå av hver bibliotekmappe med endringstid,
 * for seriebiblioteker ett nivå til (sesongmappene), og antall filer i hver sesong- og filmmappe (bare readdir) – på shfs
 * endres ikke alltid mappens endringstid når en fil legges til. I tillegg skannes alt som sikring hver 6. time
 * (SKJOLD_FULL_SCAN_HOURS, ellers «Skann jevnlig»). Pollingen kjører når «Skann biblioteker automatisk» er på (standard);
 * med «Skann bare mappen som endret seg» av gir en endring full skanning. Lokale disker utenfor container polles ikke:
 * der er Jellyfins sanntidsovervåking på (EnableRealtimeMonitor følger libraryAutoScan).
 *
 * Hver skanning følges av scanTracker.ts (aktivitetsringen og resultatet «Serier: 3 nye …»).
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
import { adoptJellyfinScan, beginScan, failScan, type ScanSource } from './scanTracker.js';
import type { Dto } from './map.js';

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

/**
 * sti → signatur for øverste nivå og (serier) nivået under. Filer: endringstiden. Mapper der vi også teller filene
 * (sesongmapper i seriebiblioteker, filmmapper): «endringstid/antall», fordi endringstiden på Unraid-shares (shfs) ikke
 * alltid endrer seg når en fil legges i mappen (filen havner på en annen disk enn mappen ble lest fra).
 */
export type Snapshot = Map<string, number | string>;

/**
 * Hva som endret seg mellom to øyeblikksbilder av en bibliotekmappe (`root`). Nye oppføringer → Created, borte →
 * Deleted, ny signatur → Modified. Er en hel mappe ny eller borte, tas ikke innholdet med; er noe under en mappe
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

/** Antall video- og undertekstfiler rett i en mappe (bare readdir, ingen stat per fil). null = kan ikke leses. */
async function countFiles(dir: string): Promise<number | null> {
  try {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    let n = 0;
    for (const e of entries) if (!SKIP.test(e.name) && !e.isDirectory() && (isVideoFile(e.name) || isSubtitleFile(e.name))) n++;
    return n;
  } catch {
    return null;
  }
}

/**
 * Øverste nivå av `root` med endringstid. Serier (`deep`): også nivået under, og antall filer i hver sesongmappe.
 * Filmer: antall filer i hver filmmappe. Kaster når roten ikke kan leses.
 */
export async function readSnapshot(root: string, deep: boolean): Promise<Snapshot> {
  const snap: Snapshot = new Map();
  const sig = async (full: string, mtime: number, count: boolean) => {
    if (!count) return mtime;
    const n = await countFiles(full);
    return n == null ? mtime : `${mtime}/${n}`;
  };
  const list = async (dir: string, level: number) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      const full = path.posix.join(dir, e.name);
      if (!relevant(e, full)) continue;
      const st = await fs.promises.stat(full).catch(() => null);
      if (!st) continue;
      const isDir = st.isDirectory();
      // Filmmapper (nivå 1 uten deep) og sesongmapper (nivå 2) telles
      snap.set(full, await sig(full, st.mtimeMs, isDir && ((level === 1 && !deep) || level === 2)));
      if (level === 1 && deep && isDir) await list(full, 2).catch(() => undefined);
    }
  };
  await list(root, 1);
  return snap;
}

// ───────────── Når må Skjold polle? (inotify virker ikke over FUSE/nettverk, og sjelden gjennom bind-mounts i Docker)

export interface MountInfo {
  mountPoint: string;
  root: string;
  fsType: string;
  source: string;
}

const unescapeMount = (s: string) => s.replace(/\\([0-7]{3})/g, (_m, o) => String.fromCharCode(parseInt(o, 8)));

/** /proc/self/mountinfo → monteringene. */
export function parseMountInfo(text: string): MountInfo[] {
  const out: MountInfo[] = [];
  for (const line of String(text ?? '').split('\n')) {
    const parts = line.trim().split(' ');
    const dash = parts.indexOf('-');
    if (parts.length < 7 || dash < 6) continue;
    out.push({ root: unescapeMount(parts[3]!), mountPoint: unescapeMount(parts[4]!), fsType: parts[dash + 1] ?? '', source: unescapeMount(parts[dash + 2] ?? '') });
  }
  return out;
}

/** Monteringen en sti ligger på (lengste monteringspunkt som er en forelder). */
export function mountFor(p: string, mounts: MountInfo[]): MountInfo | null {
  const s = normPath(p);
  let best: MountInfo | null = null;
  for (const m of mounts) {
    const mp = normPath(m.mountPoint);
    if (!isUnder(s, mp)) continue;
    if (!best || mp.length >= normPath(best.mountPoint).length) best = m;
  }
  return best;
}

const NETWORK_TYPES = /^(nfs4?|cifs|smb3?|smbfs|9p|ceph|glusterfs|afs|gpfs|davfs|lustre|beegfs|virtiofs)$/i;

export interface PollDecision {
  poll: boolean;
  /** Filsystemet slik Skjold ser det («fuse.shfs», «nfs4», «xfs» …), null = ukjent. */
  fsType: string | null;
  /** Norsk forklaring til Admin › Biblioteker. */
  reason: string;
}

/**
 * Skal Skjold polle mappen? Ja for FUSE (Unraid shfs, mergerfs, rclone), overlay, nettverk og ukjent filsystem, og alltid
 * i en container når mappen er en egen montering (bind-mount). Nei bare for lokale disker utenfor container – der ser
 * Jellyfins sanntidsovervåking (inotify) endringene selv. Ren funksjon (testet).
 */
export function pollDecision(mount: MountInfo | null, inContainer: boolean, statfsName: string | null = null): PollDecision {
  const fsType = mount?.fsType || statfsName || null;
  if (!fsType) return { poll: true, fsType: null, reason: 'Ukjent filsystem' };
  const t = fsType.toLowerCase();
  if (t.startsWith('fuse') || t === 'shfs') return { poll: true, fsType, reason: t.includes('shfs') ? 'Unraid-share (FUSE)' : 'FUSE-filsystem' };
  if (t === 'overlay' || t === 'aufs') return { poll: true, fsType, reason: 'Overlay-filsystem' };
  if (NETWORK_TYPES.test(t) || /^(nfs|smb|cifs|afs|gpfs)$/i.test(t)) return { poll: true, fsType, reason: 'Nettverksdisk' };
  if (inContainer && mount && normPath(mount.mountPoint) !== '/') return { poll: true, fsType, reason: 'Montert inn i containeren' };
  return { poll: false, fsType, reason: 'Lokal disk – Jellyfin ser endringene selv' };
}

let mountCache: { at: number; mounts: MountInfo[] } | null = null;
export function readMounts(): MountInfo[] {
  if (mountCache && Date.now() - mountCache.at < 60_000) return mountCache.mounts;
  let mounts: MountInfo[] = [];
  try {
    mounts = parseMountInfo(fs.readFileSync('/proc/self/mountinfo', 'utf8'));
  } catch {
    /* ikke Linux */
  }
  mountCache = { at: Date.now(), mounts };
  return mounts;
}

export const inContainer = () => fs.existsSync('/.dockerenv') || fs.existsSync('/run/.containerenv') || process.env.SKJOLD_IN_CONTAINER === '1';

/** Standard: mountinfo + statfs. */
export function watchModeOf(p: string): PollDecision {
  const t = fsTypeOf(p);
  return pollDecision(mountFor(p, readMounts()), inContainer(), t.name);
}

// ───────────── Skann i Jellyfin

export const partialStats = { partial: 0, full: 0, lastAt: null as string | null, lastPaths: [] as string[] };

async function fullRefresh(source: ScanSource) {
  partialStats.full++;
  partialStats.lastAt = new Date().toISOString();
  partialStats.lastPaths = [];
  const tracked = await beginScan({ scope: 'all', source }).catch(() => null);
  try {
    await jf('POST', '/Library/Refresh');
  } catch (e) {
    failScan(tracked, e);
    throw e;
  }
}

/**
 * Skann det som endret seg. Uten stier, med «Skann bare mappen som endret seg» av, eller når en sti ikke kan plasseres
 * i et bibliotek: full skanning som før. `source` sier hvem som startet den (vises i aktivitetslisten og loggen).
 */
export async function jellyfinScanChanges(changes?: PathChange[] | null, opts: { source?: ScanSource } = {}): Promise<'partial' | 'full'> {
  const source = opts.source ?? 'arr';
  if (!getSettings().partialScan || !changes?.length || changes.length > MAX_PARTIAL_UPDATES) {
    await fullRefresh(source);
    return 'full';
  }
  const { virtualFolders } = await import('./items.js');
  const vfs = await virtualFolders().catch(() => []);
  const roots = vfs.flatMap((v) => v.Locations ?? []);
  const map = parsePathMap(process.env.SKJOLD_PATH_MAP);
  const mapped = changes.map((c) => ({ ...c, path: toJellyfinPath(c.path, roots, map) }));
  if (!roots.length || mapped.some((c) => !c.path)) {
    await fullRefresh(source);
    return 'full';
  }
  const updates = dedupe(mapped as PathChange[]);
  const tracked = await beginScan({ scope: 'paths', source, paths: updates.map((u) => u.path), vfs }).catch(() => null);
  try {
    await jf('POST', '/Library/Media/Updated', { body: { Updates: updates.map((u) => ({ Path: u.path, UpdateType: u.type })) } });
  } catch (e) {
    console.warn(`[delvis skanning] Jellyfin avviste ${updates.length} stier – skanner alt: ${String((e as Error)?.message ?? e)}`);
    failScan(tracked, e);
    await fullRefresh(source);
    return 'full';
  }
  partialStats.partial++;
  partialStats.lastAt = new Date().toISOString();
  partialStats.lastPaths = updates.slice(0, 20).map((u) => u.path);
  return 'partial';
}

// ───────────── Polling av bibliotekmappene

/** Kan byttes ut i testene (en tmp-mappe på en lokal disk polles ellers ikke utenfor container). */
export const partialDeps = { watchMode: watchModeOf, now: () => Date.now() };

export const partialTiming = {
  pollMs: Math.max(5_000, Number(process.env.SKJOLD_PARTIAL_POLL_MS) || 60_000),
  /** null = libraryMonitorDelaySec */
  delayMs: null as number | null,
};

/**
 * Hvor ofte alt skannes som sikring (timer), som «Skann periodisk» i Plex: SKJOLD_FULL_SCAN_HOURS når den er satt
 * (0 = aldri), ellers «Skann jevnlig» (libraryScanIntervalHours, standard 6). Telles fra forrige fulle skanning,
 * også de Jellyfin starter selv, så det blir aldri to rett etter hverandre.
 */
export function fullScanHours(env: string | undefined = process.env.SKJOLD_FULL_SCAN_HOURS, setting = getSettings().libraryScanIntervalHours): number {
  if (env !== undefined && env.trim() !== '' && Number.isFinite(Number(env))) return Math.max(0, Number(env));
  return Math.max(0, Number(setting) || 0);
}

/** Når neste fulle skanning skal gå (ms), eller null når den er av. Ren funksjon (testet). */
export function nextFullScanAt(lastFullAt: number | null, startedAt: number, hours: number): number | null {
  if (!(hours > 0)) return null;
  // Aldri skannet: regnes fra oppstart. Ellers fra forrige fulle skanning – var den for lenge siden, skannes alt med en
  // gang (da kommer også det som ble lagt til mens serveren var nede).
  return (lastFullAt ?? startedAt) + hours * 3600_000;
}

export interface PollStatus {
  status: 'active' | 'error';
  fsType: string | null;
  message: string | null;
  pollSec: number;
  reason: string;
}

interface Watched {
  jfRoot: string;
  localRoot: string;
  library: string;
  deep: boolean;
  fsType: string | null;
  reason: string;
  snapshot: Snapshot | null;
  status: PollStatus['status'];
  message: string | null;
}

const watched = new Map<string, Watched>();
let pending = new Map<string, UpdateType>();
let flushTimer: NodeJS.Timeout | null = null;
let pollTimer: NodeJS.Timeout | null = null;
let polling = false;
const startedAt = Date.now();

/** Status for Admin › Biblioteker («Sist funnet», «Neste fulle skanning»). */
export const autoScanInfo = {
  lastFound: null as { name: string; library: string; at: string } | null,
  lastFullAt: null as number | null,
  nextFullAt: null as number | null,
  lastCheckAt: null as string | null,
};

/** Polling kjører når «Skann biblioteker automatisk» er på (standard). «Skann bare mappen som endret seg» av gir full skanning. */
export const pollerEnabled = () => engineActive() && getSettings().libraryAutoScan;

/** Status for en bibliotekmappe (Jellyfins sti) i Biblioteker-tabellen; null = Skjold poller ikke mappen. */
export function pollStatus(jfPath: string): PollStatus | null {
  const w = watched.get(normPath(jfPath));
  if (!w || !pollerEnabled()) return null;
  return { status: w.status, fsType: w.fsType, message: w.message, pollSec: Math.round(partialTiming.pollMs / 1000), reason: w.reason };
}

/** Sammendrag for Admin › Biblioteker. */
export function autoScanStatus() {
  const on = pollerEnabled();
  const hours = fullScanHours();
  return {
    enabled: on,
    partial: getSettings().partialScan,
    watching: on ? watched.size : 0,
    pollSec: Math.round(partialTiming.pollMs / 1000),
    lastFound: autoScanInfo.lastFound,
    lastCheckAt: autoScanInfo.lastCheckAt,
    fullScanHours: hours,
    lastFullScanAt: autoScanInfo.lastFullAt ? new Date(autoScanInfo.lastFullAt).toISOString() : null,
    nextFullScanAt: on && autoScanInfo.nextFullAt ? new Date(autoScanInfo.nextFullAt).toISOString() : null,
  };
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
      const mode = local ? partialDeps.watchMode(local) : null;
      const prev = watched.get(jfRoot);
      if (!local || !mode?.poll) {
        // Lokal disk utenfor container: Jellyfins sanntidsovervåking ser endringene selv. Mapper Skjold ikke ser
        // (Jellyfin i en annen container/maskin) hoppes over – der kan Jellyfin se dem selv.
        watched.delete(jfRoot);
        continue;
      }
      if (prev && prev.localRoot === local) {
        prev.deep = v.CollectionType === 'tvshows';
        prev.library = v.Name;
        continue;
      }
      watched.set(jfRoot, {
        jfRoot, localRoot: local, library: v.Name, deep: v.CollectionType === 'tvshows', fsType: mode.fsType, reason: mode.reason, snapshot: null, status: 'active', message: null,
      });
    }
  }
  for (const k of [...watched.keys()]) if (!seen.has(k)) watched.delete(k);
}

/** «The Blacklist», «The Blacklist og 2 til» – til loggen og «Sist funnet». */
export function describeChanges(changes: PathChange[], roots: { root: string; library: string }[]): { name: string; library: string } | null {
  const names: string[] = [];
  const libs = new Set<string>();
  for (const c of changes) {
    const r = roots.find((x) => isUnder(c.path, x.root));
    if (!r) continue;
    libs.add(r.library);
    const top = c.path === r.root ? r.library : c.path.slice(r.root.length + 1).split('/')[0]!;
    if (!names.includes(top)) names.push(top);
  }
  if (!names.length) return null;
  return { name: names.length > 1 ? `${names[0]} og ${names.length - 1} til` : names[0]!, library: [...libs].join(', ') };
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
    if (!list.length) return;
    const d = describeChanges(list, [...watched.values()].map((w) => ({ root: w.jfRoot, library: w.library })));
    console.log(`[automatisk skanning] Nytt i ${d?.library ?? 'biblioteket'}: ${d?.name ?? `${list.length} endringer`} – skanner ${getSettings().partialScan ? 'mappen' : 'alt'} nå`);
    void jellyfinScanChanges(list, { source: 'auto' }).catch((e) => console.warn(`[delvis skanning] ${String(e?.message ?? e)}`));
  }, delay);
  flushTimer.unref();
}

/** Følg med på Jellyfins fulle skanning: start den som sikring når det er lenge siden, og vis den når Jellyfin starter den selv. */
export async function checkFullScan(): Promise<'started' | 'running' | 'idle' | 'off'> {
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } }).catch(() => null);
  if (!tasks) return 'idle';
  const t = tasks.find((x) => x.Key === 'RefreshLibrary') ?? tasks.find((x) => /scan media library/i.test(x.Name ?? ''));
  const end = t?.LastExecutionResult?.EndTimeUtc ? Date.parse(t.LastExecutionResult.EndTimeUtc) : NaN;
  if (Number.isFinite(end)) autoScanInfo.lastFullAt = Math.max(autoScanInfo.lastFullAt ?? 0, end);
  const hours = fullScanHours();
  autoScanInfo.nextFullAt = nextFullScanAt(autoScanInfo.lastFullAt, startedAt, hours);
  if (t?.State === 'Running' || t?.State === 'Cancelling') {
    await adoptJellyfinScan().catch(() => undefined);
    return 'running';
  }
  if (autoScanInfo.nextFullAt === null) return 'off';
  if (partialDeps.now() < autoScanInfo.nextFullAt) return 'idle';
  console.log(`[automatisk skanning] Full skanning som sikring (hver ${hours}. time) – finner det mappesjekken kan ha gått glipp av`);
  autoScanInfo.lastFullAt = partialDeps.now();
  autoScanInfo.nextFullAt = nextFullScanAt(autoScanInfo.lastFullAt, startedAt, hours);
  await fullRefresh('periodic').catch((e) => console.warn(`[automatisk skanning] ${String(e?.message ?? e)}`));
  return 'started';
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
    autoScanInfo.lastCheckAt = new Date().toISOString();
    if (found.length) {
      const d = describeChanges(found, [...watched.values()].map((w) => ({ root: w.jfRoot, library: w.library })));
      if (d) autoScanInfo.lastFound = { ...d, at: new Date().toISOString() };
      queueChanges(found);
    }
    await checkFullScan().catch(() => undefined);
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
  autoScanInfo.lastFound = null;
  autoScanInfo.lastFullAt = null;
  autoScanInfo.nextFullAt = null;
}
