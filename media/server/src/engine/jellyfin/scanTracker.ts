/**
 * Synlig skanning i Jellyfin-modus: hva som skannes, hvor langt den har kommet og hva den fant.
 *
 * Jellyfin sier lite om en skanning:
 *  - full skanning (`POST /Library/Refresh`) blir den planlagte oppgaven «Scan Media Library» (RefreshLibrary) med prosent,
 *  - skanning av ett bibliotek (`POST /Items/{id}/Refresh`) er ingen planlagt oppgave – bare `RefreshStatus` /
 *    `RefreshProgress` på `/Library/VirtualFolders`,
 *  - delvis skanning (`POST /Library/Media/Updated`) venter `LibraryMonitorDelay` sekunder og skanner så mappene uten å
 *    melde fra noe sted.
 * Ingen av dem sier hvilken mappe som skannes nå. Derfor følger Skjold med selv mens skanningen går (hvert 3. sekund):
 * bibliotekenes status og prosent, oppgavens prosent, og nylig lagt til (`/Items?SortBy=DateCreated&MinDateCreated=<start>`)
 * så lista kan vise «Fant: The Blacklist · S11 E3». Når alt er stille, telles nye filmer og episoder (også ved å
 * sammenligne antallet før og etter) og resultatet vises: «Serier: 3 nye (The Blacklist S11 E3 …)» eller «Ingen nye filer».
 * Fant den noe, lages «Anbefalt» på nytt og telleren i libraryChanges.ts øker, så Hjem og biblioteksidene oppdateres.
 *
 * Radene går inn i GET /api/tasks (admin.ts) med `kind: "scan"`.
 */
import { getSettings } from '../../settings.js';
import type { Task } from '../../tasks.js';
import { markLibraryChanged } from '../../libraryChanges.js';
import { jf } from './client.js';
import { virtualFolders, type VirtualFolder } from './items.js';
import type { Dto } from './map.js';

export type ScanSource = 'manual' | 'auto' | 'periodic' | 'arr' | 'jellyfin';
export type ScanScope = 'all' | 'library' | 'paths';

export interface FoundItem {
  id: string;
  type: string;
  name: string;
  series: string | null;
  season: number | null;
  episode: number | null;
  year: number | null;
}

export interface ScanLib {
  id: string;
  name: string;
  /** 0–1, null når Jellyfin ikke sier det. */
  progress: number | null;
  busy: boolean;
  /** Antall filmer + episoder da skanningen startet (null = ukjent). */
  baseline: number | null;
  /** Nyeste funn (opptil 20), nyeste først. */
  found: FoundItem[];
  /** Antall funn etter dato lagt til (TotalRecordCount). */
  foundTotal: number;
  /** Nye etter skanningen (det største av funn og økning i antall). */
  added: number;
}

export interface TrackedScan {
  id: string;
  scope: ScanScope;
  source: ScanSource;
  libs: ScanLib[];
  /** Mappenavnene (øverste nivå under bibliotekmappen) ved delvis skanning: «The Blacklist». */
  folders: string[];
  startedAt: number;
  finishedAt: number | null;
  status: 'running' | 'done' | 'failed';
  summary: string | null;
  added: number;
  error: string | null;
  /** MinDateCreated for funnene. */
  since: string;
  seenBusy: boolean;
  idleTicks: number;
  lastChangeAt: number;
  minEndAt: number;
  maxEndAt: number;
  taskProgress: number | null;
}

/** Kan endres i testene. */
export const scanTiming = {
  tickMs: 3000,
  /** Korteste tid før en skanning regnes som ferdig. */
  minMs: 6000,
  /** Så lenge det må være stille (ingen nye funn) før den er ferdig. */
  quietMs: 10_000,
  /** Jellyfins venting før en delvis skanning (null = libraryMonitorDelaySec, som synkes til LibraryMonitorDelay). */
  partialDelayMs: null as number | null,
  /** Ferdige skanninger vises så lenge i lista. */
  keepMs: 15 * 60_000,
  maxPartialMs: 30 * 60_000,
  maxFullMs: 12 * 3600_000,
};

// ───────────── Rene hjelpere (testet)

const pad = (n: number | null) => (n == null ? '?' : String(n));

/** «The Blacklist · S11 E3», «Dune (2021)». */
export function foundLabel(f: FoundItem): string {
  if (f.type === 'Episode' && f.series) return `${f.series} · S${pad(f.season)} E${pad(f.episode)}`;
  return f.year ? `${f.name} (${f.year})` : f.name;
}

/** «The Blacklist S11 E3», «Dune (2021)» – i sammendraget. */
export function foundShort(f: FoundItem): string {
  if (f.type === 'Episode' && f.series) return `${f.series} S${pad(f.season)} E${pad(f.episode)}`;
  return foundLabel(f);
}

export function toFound(d: Dto): FoundItem {
  return {
    id: String(d.Id),
    type: String(d.Type ?? ''),
    name: String(d.Name ?? ''),
    series: d.SeriesName ?? null,
    season: typeof d.ParentIndexNumber === 'number' ? d.ParentIndexNumber : null,
    episode: typeof d.IndexNumber === 'number' ? d.IndexNumber : null,
    year: typeof d.ProductionYear === 'number' ? d.ProductionYear : null,
  };
}

/** «Serier: 3 nye (The Blacklist S11 E3, The Blacklist S11 E4 …)», null når biblioteket ikke fikk noe nytt. */
export function libSummary(lib: Pick<ScanLib, 'name' | 'added' | 'found'>): string | null {
  const n = lib.added;
  if (!(n > 0)) return null;
  const names = [...new Set(lib.found.map(foundShort))].slice(0, 2);
  const list = names.length ? ` (${names.join(', ')}${n > names.length ? ' …' : ''})` : '';
  return `${lib.name}: ${n} ${n === 1 ? 'ny' : 'nye'}${list}`;
}

export function scanSummary(libs: Pick<ScanLib, 'name' | 'added' | 'found'>[]): string {
  const parts = libs.map(libSummary).filter(Boolean);
  return parts.length ? parts.join(' · ') : 'Ingen nye filer';
}

/** Hva som skannes nå i et bibliotek: siste funn, ellers mappen ved delvis skanning. */
export function scanItem(scan: Pick<TrackedScan, 'folders' | 'libs'>, lib: Pick<ScanLib, 'found'>): string | null {
  const last = lib.found[0];
  if (last) return `Fant: ${foundLabel(last)}`;
  if (scan.libs.length === 1 && scan.folders.length === 1) return scan.folders[0]!;
  if (scan.libs.length === 1 && scan.folders.length > 1) return `${scan.folders.length} mapper`;
  return null;
}

/**
 * Én observasjon av en skanning. Ferdig når Jellyfin er stille i to runder, minstetiden er gått og det ikke har
 * kommet noe nytt på en stund – eller når den har gått altfor lenge. Endrer `scan`.
 */
export function observe(scan: TrackedScan, obs: { busy: boolean; newFound: boolean }, now: number): boolean {
  if (obs.busy) {
    scan.seenBusy = true;
    scan.idleTicks = 0;
  } else scan.idleTicks++;
  if (obs.newFound) scan.lastChangeAt = now;
  if (now >= scan.maxEndAt) return true;
  return !obs.busy && scan.idleTicks >= 2 && now >= scan.minEndAt && now - scan.lastChangeAt >= scanTiming.quietMs;
}

/** Øverste mappe under bibliotekmappen: /media/tv/The Blacklist/Season 11 → «The Blacklist». */
export function topFolder(p: string, roots: string[]): string | null {
  for (const r of roots) {
    const root = r.replace(/\/+$/, '');
    if (p === root) return null;
    if (p.startsWith(`${root}/`)) {
      const seg = p.slice(root.length + 1).split('/')[0];
      return seg ? seg.replace(/\.[a-z0-9]{2,4}$/i, '') : null;
    }
  }
  return null;
}

// ───────────── Sporing

const scans: TrackedScan[] = [];
let seq = 0;
let timer: NodeJS.Timeout | null = null;

const mediaLibs = (vfs: VirtualFolder[]) => vfs.filter((v) => v.CollectionType === 'movies' || v.CollectionType === 'tvshows' || !v.CollectionType);

async function libCount(id: string): Promise<number | null> {
  try {
    const r = await jf<{ TotalRecordCount: number }>('GET', '/Items', {
      query: { parentId: id, recursive: true, includeItemTypes: 'Movie,Episode', limit: 0, enableTotalRecordCount: true, enableImages: false },
      timeoutMs: 15_000,
    });
    return typeof r?.TotalRecordCount === 'number' ? r.TotalRecordCount : null;
  } catch {
    return null;
  }
}

function newLib(v: VirtualFolder, baseline: number | null): ScanLib {
  return { id: v.ItemId, name: v.Name, progress: null, busy: false, baseline, found: [], foundTotal: 0, added: 0 };
}

export function runningScans(): TrackedScan[] {
  return scans.filter((s) => s.status === 'running');
}

export function allScans(): readonly TrackedScan[] {
  return scans;
}

export interface BeginScan {
  scope: ScanScope;
  source: ScanSource;
  libraryIds?: string[];
  /** Jellyfins stier ved delvis skanning. */
  paths?: string[];
  vfs?: VirtualFolder[];
}

/**
 * Start sporing av en skanning – før forespørselen sendes til Jellyfin, så antallet før skanningen blir riktig.
 * Overlapper den en skanning som allerede går, slås de sammen (én rad per bibliotek).
 */
export async function beginScan(opts: BeginScan): Promise<TrackedScan | null> {
  const vfs = mediaLibs(opts.vfs ?? (await virtualFolders().catch(() => [] as VirtualFolder[])));
  let targets: VirtualFolder[];
  if (opts.scope === 'all') targets = vfs;
  else if (opts.scope === 'library') targets = vfs.filter((v) => opts.libraryIds?.includes(v.ItemId));
  else targets = vfs.filter((v) => (opts.paths ?? []).some((p) => topFolder(p, v.Locations ?? []) !== null || (v.Locations ?? []).some((l) => p === l.replace(/\/+$/, ''))));
  if (!targets.length) return null;
  const folders = opts.scope === 'paths' ? [...new Set((opts.paths ?? []).map((p) => topFolder(p, targets.flatMap((t) => t.Locations ?? []))).filter((x): x is string => !!x))] : [];
  const now = Date.now();
  const delay = scanTiming.partialDelayMs ?? (getSettings().libraryMonitorDelaySec ?? 30) * 1000;
  const minEnd = now + (opts.scope === 'paths' ? delay + scanTiming.quietMs : scanTiming.minMs);
  const maxEnd = now + (opts.scope === 'paths' ? delay + scanTiming.maxPartialMs : scanTiming.maxFullMs);

  const ids = targets.map((t) => t.ItemId);
  const existing = runningScans().find((s) => s.scope === 'all' || s.libs.some((l) => ids.includes(l.id)) || opts.scope === 'all');
  if (existing) {
    for (const t of targets) if (!existing.libs.some((l) => l.id === t.ItemId)) existing.libs.push(newLib(t, await libCount(t.ItemId)));
    if (opts.scope === 'all') existing.scope = 'all';
    else if (opts.scope === 'library' && existing.scope === 'paths') existing.scope = 'library';
    existing.folders = existing.scope === 'paths' ? [...new Set([...existing.folders, ...folders])] : [];
    existing.minEndAt = Math.max(existing.minEndAt, minEnd);
    existing.maxEndAt = Math.max(existing.maxEndAt, maxEnd);
    existing.idleTicks = 0;
    existing.lastChangeAt = now;
    if (opts.source === 'manual') existing.source = 'manual';
    schedule();
    return existing;
  }

  const counts = await Promise.all(targets.map((t) => libCount(t.ItemId)));
  const scan: TrackedScan = {
    id: `jf:scan:${++seq}`,
    scope: opts.scope,
    source: opts.source,
    libs: targets.map((t, i) => newLib(t, counts[i] ?? null)),
    folders,
    startedAt: now,
    finishedAt: null,
    status: 'running',
    summary: null,
    added: 0,
    error: null,
    // Litt slakk: Jellyfin og Skjold har samme klokke, men DateCreated kan rundes ned
    since: new Date(now - 5000).toISOString(),
    seenBusy: false,
    idleTicks: 0,
    lastChangeAt: now,
    minEndAt: minEnd,
    maxEndAt: maxEnd,
    taskProgress: null,
  };
  scans.push(scan);
  prune();
  schedule();
  return scan;
}

/** Jellyfin avviste skanningen. */
export function failScan(scan: TrackedScan | null, err: unknown) {
  if (!scan || scan.status !== 'running') return;
  scan.status = 'failed';
  scan.error = String((err as Error)?.message ?? err);
  scan.summary = `Skanningen feilet: ${scan.error}`;
  scan.finishedAt = Date.now();
}

/** Jellyfin skanner alt på egen hånd (planlagt oppgave): følg med på den også. */
export async function adoptJellyfinScan(): Promise<void> {
  if (runningScans().some((s) => s.scope === 'all')) return;
  await beginScan({ scope: 'all', source: 'jellyfin' });
}

async function refreshLibraryTask(): Promise<Dto | null> {
  const tasks = await jf<Dto[]>('GET', '/ScheduledTasks', { query: { isHidden: false } }).catch(() => [] as Dto[]);
  return tasks.find((t) => t.Key === 'RefreshLibrary') ?? tasks.find((t) => /scan media library/i.test(t.Name ?? '')) ?? null;
}

async function newSince(lib: ScanLib, since: string): Promise<{ total: number; items: FoundItem[] } | null> {
  try {
    const r = await jf<{ Items: Dto[]; TotalRecordCount: number }>('GET', '/Items', {
      query: {
        parentId: lib.id, recursive: true, includeItemTypes: 'Movie,Episode', sortBy: 'DateCreated', sortOrder: 'Descending', limit: 20,
        minDateCreated: since, enableTotalRecordCount: true, enableImages: false,
      },
      timeoutMs: 15_000,
    });
    const items = (r?.Items ?? []).map(toFound);
    return { total: typeof r?.TotalRecordCount === 'number' ? r.TotalRecordCount : items.length, items };
  } catch {
    return null;
  }
}

/** Én runde for alle skanninger som går. Eksportert for testene. */
export async function tickScans(now = () => Date.now()): Promise<void> {
  const active = runningScans();
  if (!active.length) return;
  const vfs = await virtualFolders(true).catch(() => null);
  const task = active.some((s) => s.scope === 'all') ? await refreshLibraryTask() : null;
  const taskRunning = task?.State === 'Running' || task?.State === 'Cancelling';
  for (const s of active) {
    // Ukjent status (Jellyfin svarer ikke): regnes som opptatt, så skanningen ikke ender for tidlig
    let busy = !vfs;
    let newFound = false;
    if (s.scope === 'all') s.taskProgress = taskRunning && typeof task?.CurrentProgressPercentage === 'number' ? task.CurrentProgressPercentage / 100 : null;
    for (const lib of s.libs) {
      const v = vfs?.find((x) => x.ItemId === lib.id);
      const st = v?.RefreshStatus;
      lib.busy = !!st && st !== 'Idle';
      if (lib.busy) busy = true;
      const own = lib.busy && typeof v?.RefreshProgress === 'number' && v.RefreshProgress > 0 ? v.RefreshProgress / 100 : null;
      lib.progress = own ?? (s.scope === 'all' && taskRunning ? s.taskProgress : null);
      const r = await newSince(lib, s.since);
      if (r) {
        if (r.total > lib.foundTotal) newFound = true;
        lib.foundTotal = r.total;
        lib.found = r.items;
      }
    }
    if (s.scope === 'all' && taskRunning) busy = true;
    if (observe(s, { busy, newFound }, now())) await finishScan(s);
  }
}

async function finishScan(s: TrackedScan) {
  for (const lib of s.libs) {
    const count = lib.baseline != null ? await libCount(lib.id) : null;
    const grew = lib.baseline != null && count != null ? count - lib.baseline : 0;
    lib.added = Math.max(lib.foundTotal, grew, 0);
    lib.busy = false;
    lib.progress = 1;
  }
  s.added = s.libs.reduce((a, l) => a + l.added, 0);
  s.summary = scanSummary(s.libs);
  s.status = 'done';
  s.finishedAt = Date.now();
  const what = s.scope === 'all' ? 'alle bibliotekene' : s.libs.map((l) => l.name).join(', ');
  console.log(s.added > 0 ? `[skanning] Ferdig: ${s.summary}` : `[skanning] Ferdig med ${what}: ${s.summary}`);
  if (s.added > 0) {
    // «Anbefalt» og sjangrene lages på nytt før klientene får beskjed, så de ikke henter de gamle radene
    const { refreshRowsFor } = await import('../../libraryRows.js');
    const { forgetGenres } = await import('./browse.js');
    forgetGenres();
    await Promise.race([refreshRowsFor('j:'), new Promise((r) => setTimeout(r, 20_000).unref())]).catch(() => undefined);
    markLibraryChanged(s.summary);
  }
}

function prune() {
  const cutoff = Date.now() - scanTiming.keepMs;
  for (let i = scans.length - 1; i >= 0; i--) {
    const s = scans[i]!;
    if (s.status !== 'running' && (s.finishedAt ?? 0) < cutoff) scans.splice(i, 1);
  }
  const done = scans.filter((s) => s.status !== 'running');
  while (done.length > 10) scans.splice(scans.indexOf(done.shift()!), 1);
}

function schedule() {
  if (timer || !runningScans().length) return;
  timer = setTimeout(() => {
    void tickScans()
      .catch((e) => console.warn(`[skanning] ${String(e?.message ?? e)}`))
      .finally(() => {
        timer = null;
        prune();
        schedule();
      });
  }, scanTiming.tickMs);
  timer.unref();
}

/** Radene i GET /api/tasks: én per bibliotek som skannes, og én med resultatet for hver ferdige skanning. */
export function scanTasks(): (Task & { result?: string | null; newItems?: number; source?: ScanSource })[] {
  prune();
  const out: (Task & { result?: string | null; newItems?: number; source?: ScanSource })[] = [];
  for (const s of [...scans].reverse()) {
    const startedAt = new Date(s.startedAt).toISOString();
    if (s.status === 'running') {
      for (const lib of s.libs) {
        const label = `Skanner ${lib.name}`;
        const item = scanItem(s, lib);
        out.push({
          id: `${s.id}:${lib.id}`, type: 'jellyfin:scan', kind: 'scan', label, item, title: item ? `${label} – ${item}` : label,
          progress: lib.progress ?? 0, status: 'running', startedAt, finishedAt: null, error: null, result: null, newItems: lib.foundTotal, source: s.source,
        });
      }
      continue;
    }
    out.push({
      id: s.id, type: 'jellyfin:scan', kind: 'scan', label: s.status === 'failed' ? 'Skanningen feilet' : 'Skanning ferdig', item: s.summary, title: s.summary ?? 'Skanning ferdig',
      progress: 1, status: s.status === 'failed' ? 'failed' : 'done', startedAt, finishedAt: new Date(s.finishedAt ?? Date.now()).toISOString(), error: s.error,
      result: s.summary, newItems: s.added, source: s.source,
    });
  }
  return out;
}

/** Siste ferdige skanning (Admin › Biblioteker). */
export function lastScanResult(): { summary: string; at: string; added: number } | null {
  const s = [...scans].reverse().find((x) => x.status === 'done');
  return s ? { summary: s.summary ?? '', at: new Date(s.finishedAt ?? Date.now()).toISOString(), added: s.added } : null;
}

/** For testene. */
export function resetScanTracker() {
  scans.length = 0;
  if (timer) clearTimeout(timer);
  timer = null;
}
