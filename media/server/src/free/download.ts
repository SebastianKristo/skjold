/**
 * «Last ned til biblioteket» for Gratis filmer (docs/GRATIS-FILMER.md). Bare administratorer.
 *
 *  - Bare det modulen selv viser kan lastes ned: detaljene hentes på nytt (samme lisensregel), og filen må ligge hos
 *    archive.org, upload.wikimedia.org eller download.blender.org. YouTube lastes aldri ned («Kan bare strømmes»).
 *  - Filmer går til en bibliotekmappe for filmer, serier til en for serier (library.ts), med Jellyfin-navn (naming.ts).
 *  - Køen er tasks.ts sin kø «free-download» (1 eller 2 samtidige). Filen skrives først til en skjult mappe i
 *    biblioteket (`.skjold-nedlasting/<id>.part`) og flyttes på plass med rename når den er ferdig. Avbrutt nedlasting
 *    fortsetter der den slapp (HTTP Range) når serveren starter igjen eller den prøves på nytt.
 *  - Størrelsesgrense (Innstillinger › Gratis filmer) og ledig plass sjekkes før og under nedlastingen.
 *  - Ved siden av filen skrives en .nfo med lisensen og kilden i <plot>, og en kilde.txt.
 *  - Når filen er på plass, skannes bare den nye mappen (Jellyfin: jellyfinScanChanges; innebygd motor: skanneren).
 */
import fs from 'node:fs';
import path from 'node:path';
import { all, db, get, json, run } from '../db.js';
import { engineActive } from '../engine/state.js';
import { getSettings } from '../settings.js';
import { enqueue, setQueueConcurrency } from '../tasks.js';
import { badRequest, HttpError, newId, now } from '../util/misc.js';
import { CURATED_SERIES } from './curated.js';
import { UA, upstream } from './http.js';
import { destinationFor, freeSpace, writeError, type FolderType, type LibraryFolder } from './library.js';
import { creditLine, episodeNfo, episodePath, filmPath, isSafeRelPath, movieNfo, showNfo, sourceText, videoExt, type Credit } from './naming.js';
import type { FreeDetail, FreeDownloadState, FreeEpisode, FreeItem, PlayInfo } from './types.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS free_downloads (
    id TEXT PRIMARY KEY,
    item_id TEXT NOT NULL,          -- film: «archive:x»; episode: «<serie-id>#<episode-id>»
    alias_id TEXT,                  -- Archive-posten episoden ligger i («archive:x»), så kortet for den viser tilstanden
    series_id TEXT,                 -- serien episoden hører til
    kind TEXT NOT NULL,             -- film | episode
    title TEXT NOT NULL,
    url TEXT NOT NULL,
    root TEXT NOT NULL,             -- bibliotekmappen slik Skjold ser den
    engine_root TEXT NOT NULL,      -- samme mappe slik motoren (Jellyfin) ser den
    library_id TEXT,
    rel_path TEXT NOT NULL,         -- «Tittel (År)/Tittel (År).mp4»
    meta TEXT NOT NULL DEFAULT '{}',-- lisens og kilde (til .nfo og kilde.txt)
    status TEXT NOT NULL,           -- queued | running | done | failed | cancelled
    bytes_total INTEGER,
    bytes_done INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    created_by TEXT,
    created_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS free_downloads_item ON free_downloads(item_id);
`);

export interface FreeDownloadRow {
  id: string;
  item_id: string;
  alias_id: string | null;
  series_id: string | null;
  kind: 'film' | 'episode';
  title: string;
  url: string;
  root: string;
  engine_root: string;
  library_id: string | null;
  rel_path: string;
  meta: string;
  status: FreeDownloadState['status'];
  bytes_total: number | null;
  bytes_done: number;
  error: string | null;
  created_by: string | null;
  created_at: string;
  finished_at: string | null;
}

interface Meta {
  credit: Credit;
  series?: { folder: string; credit: Credit };
  season?: number;
  episode?: number;
}

/** Det klientene ser i «Nedlastinger» (Innstillinger › Gratis filmer). */
export interface FreeDownloadView {
  id: string;
  itemId: string;
  seriesId: string | null;
  kind: 'film' | 'episode';
  title: string;
  status: FreeDownloadState['status'];
  progress: number;
  bytesDone: number;
  bytesTotal: number | null;
  /** byte per sekund mens den laster ned */
  speed: number | null;
  error: string | null;
  /** bibliotekmappen (motorens sti) og stien under den */
  folder: string;
  path: string;
  createdAt: string;
  finishedAt: string | null;
  /** ferdig, men filen er borte fra biblioteket */
  missing: boolean;
}

/** Kan byttes ut i testene. */
export const downloadDeps = {
  fetch: (...a: Parameters<typeof fetch>) => upstream.fetch(...a),
  /** ingen bytes på så lenge: avbryt (og la den fortsette senere) */
  stallMs: 60_000,
  /** ledig plass som alltid skal være igjen på disken */
  reserveBytes: 1024 ** 3,
  /** vent litt før skanning, så en hel serie gir én skanning */
  scanDelayMs: 15_000,
  /** skanningen når filene er på plass */
  scan: defaultScan,
};

const QUEUE = 'free-download';
setQueueConcurrency(QUEUE, () => Math.min(2, Math.max(1, Math.round(getSettings().freeDownloadConcurrency || 1))));

const TMP_DIR = '.skjold-nedlasting';
const controllers = new Map<string, AbortController>();
const live = new Map<string, { bytes: number; at: number; speed: number | null }>();

// ───────────── rene hjelpere

/** Bare filer fra kildene modulen bruker lastes ned (https). */
export function isAllowedDownloadUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== 'https:' || u.username || u.password || (u.port && u.port !== '443')) return false;
  const h = u.hostname.toLowerCase();
  return h === 'archive.org' || h.endsWith('.archive.org') || h === 'upload.wikimedia.org' || h === 'download.blender.org';
}

const progressOf = (r: Pick<FreeDownloadRow, 'status' | 'bytes_done' | 'bytes_total'>) =>
  r.status === 'done' ? 1 : r.bytes_total && r.bytes_total > 0 ? Math.min(1, r.bytes_done / r.bytes_total) : 0;

/** Tilstanden for ett kort: én nedlasting (film/episode) eller alle episodene i en serie. */
export function stateOf(rows: Pick<FreeDownloadRow, 'status' | 'bytes_done' | 'bytes_total'>[]): FreeDownloadState | null {
  if (!rows.length) return null;
  if (rows.length === 1) return { status: rows[0]!.status, progress: progressOf(rows[0]!) };
  const done = rows.filter((r) => r.status === 'done').length;
  const active = rows.filter((r) => r.status === 'running' || r.status === 'queued');
  const progress = rows.reduce((n, r) => n + progressOf(r), 0) / rows.length;
  const status: FreeDownloadState['status'] = active.some((r) => r.status === 'running')
    ? 'running'
    : active.length
      ? 'queued'
      : done === rows.length
        ? 'done'
        : rows.some((r) => r.status === 'failed')
          ? 'failed'
          : done
            ? 'done'
            : 'cancelled';
  return { status, progress, done, total: rows.length };
}

const statesRows = () => all<FreeDownloadRow>('SELECT id, item_id, alias_id, series_id, status, bytes_done, bytes_total FROM free_downloads');

/** Legger nedlastingstilstanden på kortene (rader, søk og forslag). */
export function decorateItems<T extends FreeItem>(items: T[], rows: Pick<FreeDownloadRow, 'item_id' | 'alias_id' | 'series_id' | 'status' | 'bytes_done' | 'bytes_total'>[] = safeRows()): T[] {
  if (!rows.length) return items.map((it) => ({ ...it, kind: it.kind ?? 'film', download: null }));
  return items.map((it) => {
    const own = rows.filter((r) => r.item_id === it.id || r.alias_id === it.id);
    const series = own.length ? own : rows.filter((r) => r.series_id === it.id);
    return { ...it, kind: it.kind ?? 'film', download: stateOf(series.map((r) => withLive(r))) };
  });
}

/** …og på detaljene, med hver episode. */
export function decorateDetail(d: FreeDetail, rows = safeRows()): FreeDetail {
  const [top] = decorateItems([d], rows);
  const episodes = d.episodes?.map((e) => {
    const own = rows.filter((r) => r.item_id === `${d.id}#${e.id}`);
    return { ...e, download: stateOf(own.map((r) => withLive(r))) };
  });
  return { ...top!, ...(episodes ? { episodes } : {}) };
}

function safeRows() {
  try {
    return statesRows();
  } catch {
    return [];
  }
}

function withLive<R extends Pick<FreeDownloadRow, 'status' | 'bytes_done' | 'bytes_total'> & { id?: string }>(r: R): R {
  const l = r.id ? live.get(r.id) : undefined;
  return l && r.status === 'running' ? { ...r, bytes_done: l.bytes } : r;
}

// ───────────── fra detaljer til nedlastinger

export interface DownloadTarget {
  itemId: string;
  aliasId: string | null;
  seriesId: string | null;
  kind: 'film' | 'episode';
  folderType: FolderType;
  title: string;
  url: string;
  sizeBytes: number | null;
  relPath: string;
  meta: Meta;
}

const creditOf = (d: Pick<FreeItem, 'title' | 'year' | 'overview' | 'licence' | 'attribution' | 'sourceLabel' | 'sourceUrl'>): Credit => ({
  title: d.title,
  year: d.year,
  overview: d.overview,
  licence: d.licence,
  attribution: d.attribution,
  sourceLabel: d.sourceLabel,
  sourceUrl: d.sourceUrl,
});

/** Mappenavnet for en serie: kuraterte serier har et navn Jellyfin kan finne, andre bruker tittelen. */
export function seriesFolderName(series: Pick<FreeDetail, 'sourceId' | 'title'>): string {
  const key = series.sourceId.startsWith('serie:') ? series.sourceId.slice(6) : '';
  return CURATED_SERIES.find((s) => s.slug === key)?.folder ?? series.title;
}

function fileNameOf(play: Extract<PlayInfo, { kind: 'file' }>) {
  try {
    return decodeURIComponent(new URL(play.url).pathname.split('/').pop() ?? '');
  } catch {
    return '';
  }
}

/** En film (ren funksjon). */
export function filmTarget(d: FreeDetail): DownloadTarget {
  if (d.source === 'youtube' || d.play?.kind === 'youtube') throw badRequest('Kan bare strømmes – YouTube-filmer lastes aldri ned');
  if (!d.play || d.play.kind !== 'file') throw badRequest('Fant ingen fil å laste ned');
  if (!isAllowedDownloadUrl(d.play.url)) throw badRequest('Filen ligger ikke hos en kilde Skjold laster ned fra');
  const ext = videoExt(fileNameOf(d.play), d.play.mime);
  return {
    itemId: d.id,
    aliasId: null,
    seriesId: null,
    kind: 'film',
    folderType: 'movies',
    title: d.year ? `${d.title} (${d.year})` : d.title,
    url: d.play.url,
    sizeBytes: d.play.sizeBytes,
    relPath: filmPath(d.title, d.year, ext),
    meta: { credit: creditOf(d) },
  };
}

/** En episode (ren funksjon). `play` er filen (for episoder som er egne Archive-poster: fra detaljene til posten). */
export function episodeTarget(series: FreeDetail, ep: FreeEpisode, play: PlayInfo | null): DownloadTarget {
  if (!play || play.kind !== 'file') throw badRequest(`Fant ingen fil å laste ned for «${ep.title}»`);
  if (!isAllowedDownloadUrl(play.url)) throw badRequest('Filen ligger ikke hos en kilde Skjold laster ned fra');
  const folder = seriesFolderName(series);
  const ext = videoExt(ep.file ?? fileNameOf(play), play.mime);
  const code = `S${String(ep.season).padStart(2, '0')}E${String(ep.episode).padStart(2, '0')}`;
  return {
    itemId: `${series.id}#${ep.id}`,
    aliasId: ep.file ? null : `archive:${ep.itemId}`,
    seriesId: series.id,
    kind: 'episode',
    folderType: 'shows',
    title: `${series.title} – ${code} – ${ep.title}`,
    url: play.url,
    sizeBytes: play.sizeBytes,
    relPath: episodePath(folder, ep.season, ep.episode, ep.title, ext),
    meta: {
      credit: { ...creditOf(series), title: ep.title, year: ep.year, overview: null, licence: ep.licence, sourceUrl: ep.sourceUrl },
      series: { folder, credit: creditOf(series) },
      season: ep.season,
      episode: ep.episode,
    },
  };
}

/** Avgjør hva som skal lastes ned (detaljene hentes på nytt, så lisensregelen gjelder). */
export async function resolveTargets(source: string, id: string, episodeIds: string[] | null, loadDetail: (source: string, id: string) => Promise<FreeDetail>): Promise<DownloadTarget[]> {
  if (source === 'youtube') throw badRequest('Kan bare strømmes – YouTube-filmer lastes aldri ned');
  const d = await loadDetail(source, id);
  if (d.kind === 'series' && d.episodes?.length) {
    const want = episodeIds?.length ? d.episodes.filter((e) => episodeIds.includes(e.id)) : d.episodes;
    if (!want.length) throw badRequest('Fant ikke episodene');
    const out: DownloadTarget[] = [];
    for (const ep of want) {
      const play = ep.play ?? (await loadDetail('archive', ep.itemId).then((x) => x.play).catch(() => null));
      out.push(episodeTarget(d, ep, play));
    }
    return out;
  }
  // En enkelt episode av en serie (egen side): lastes ned som en episode av serien
  if (d.seriesId && d.source === 'archive') {
    const series = await loadDetail('archive', d.seriesId.replace(/^archive:/, '')).catch(() => null);
    const ep = series?.episodes?.find((e) => e.itemId === d.sourceId && !e.file);
    if (series && ep) return [episodeTarget(series, ep, d.play)];
  }
  return [filmTarget(d)];
}

// ───────────── køen

const view = (r: FreeDownloadRow): FreeDownloadView => {
  const l = live.get(r.id);
  const bytesDone = r.status === 'running' && l ? l.bytes : r.bytes_done;
  return {
    id: r.id,
    itemId: r.item_id,
    seriesId: r.series_id,
    kind: r.kind,
    title: r.title,
    status: r.status,
    progress: progressOf({ ...r, bytes_done: bytesDone }),
    bytesDone,
    bytesTotal: r.bytes_total,
    speed: r.status === 'running' ? (l?.speed ?? null) : null,
    error: r.error,
    folder: r.engine_root,
    path: r.rel_path,
    createdAt: r.created_at,
    finishedAt: r.finished_at,
    missing: r.status === 'done' && !fs.existsSync(path.join(r.root, r.rel_path)),
  };
};

const rowById = (id: string) => get<FreeDownloadRow>('SELECT * FROM free_downloads WHERE id = ?', id);

export function listFreeDownloads(): FreeDownloadView[] {
  return all<FreeDownloadRow>('SELECT * FROM free_downloads ORDER BY created_at DESC, title').map(view);
}

function schedule(id: string) {
  enqueue(QUEUE, 'free-download', `Laster ned ${rowById(id)?.title ?? ''}`.trim(), (p) => runDownload(id, p), `free-download:${id}`, { item: rowById(id)?.title ?? null });
}

/** Legg nedlastinger i køen. Det som allerede ligger i køen eller er ferdig (og finnes), legges ikke inn på nytt. */
export async function queueTargets(targets: DownloadTarget[], userId: string | null): Promise<FreeDownloadView[]> {
  const maxBytes = Math.max(1, getSettings().freeDownloadMaxGb || 20) * 1e9;
  for (const t of targets) {
    if (t.sizeBytes && t.sizeBytes > maxBytes) throw badRequest(`«${t.title}» er for stor (${(t.sizeBytes / 1e9).toFixed(1)} GB). Grensen er ${maxBytes / 1e9} GB – endre den under Innstillinger › Gratis filmer.`);
    if (!isSafeRelPath(t.relPath)) throw badRequest('Ugyldig filnavn');
  }
  const dest = new Map<FolderType, LibraryFolder>();
  for (const type of new Set(targets.map((t) => t.folderType))) dest.set(type, await destinationFor(type));
  const ids: string[] = [];
  for (const t of targets) {
    const folder = dest.get(t.folderType)!;
    const existing = get<FreeDownloadRow>('SELECT * FROM free_downloads WHERE item_id = ? ORDER BY created_at DESC LIMIT 1', t.itemId);
    if (existing && (existing.status === 'queued' || existing.status === 'running')) {
      ids.push(existing.id);
      continue;
    }
    if (existing && existing.status === 'done' && fs.existsSync(path.join(existing.root, existing.rel_path))) {
      ids.push(existing.id);
      continue;
    }
    const fields = [t.aliasId, t.seriesId, t.kind, t.title, t.url, folder.path!, folder.enginePath, folder.libraryId, t.relPath, JSON.stringify(t.meta), t.sizeBytes];
    if (existing) {
      run(
        `UPDATE free_downloads SET alias_id = ?, series_id = ?, kind = ?, title = ?, url = ?, root = ?, engine_root = ?, library_id = ?, rel_path = ?, meta = ?,
           bytes_total = ?, status = 'queued', error = NULL, finished_at = NULL, bytes_done = 0 WHERE id = ?`,
        ...fields,
        existing.id,
      );
      ids.push(existing.id);
    } else {
      const id = newId();
      run(
        `INSERT INTO free_downloads (id, item_id, alias_id, series_id, kind, title, url, root, engine_root, library_id, rel_path, meta, bytes_total, status, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`,
        id,
        t.itemId,
        ...fields,
        userId,
        now(),
      );
      ids.push(id);
    }
    schedule(ids[ids.length - 1]!);
  }
  return ids.map((id) => view(rowById(id)!));
}

export function cancelFreeDownload(id: string): FreeDownloadView {
  const r = rowById(id);
  if (!r) throw new HttpError(404, 'Fant ikke nedlastingen');
  if (r.status !== 'queued' && r.status !== 'running') throw badRequest('Nedlastingen er ikke i gang');
  run("UPDATE free_downloads SET status = 'cancelled', finished_at = ?, error = NULL WHERE id = ?", now(), id);
  const c = controllers.get(id);
  if (c) c.abort(new Error('Avbrutt'));
  else removeTemp(r);
  return view(rowById(id)!);
}

export function retryFreeDownload(id: string): FreeDownloadView {
  const r = rowById(id);
  if (!r) throw new HttpError(404, 'Fant ikke nedlastingen');
  if (r.status === 'queued' || r.status === 'running') return view(r);
  run("UPDATE free_downloads SET status = 'queued', error = NULL, finished_at = NULL WHERE id = ?", id);
  schedule(id);
  return view(rowById(id)!);
}

/** Fjern fra listen (ikke filen i biblioteket). Kjører den, avbrytes den først. */
export function removeFreeDownload(id: string) {
  const r = rowById(id);
  if (!r) throw new HttpError(404, 'Fant ikke nedlastingen');
  if (r.status === 'queued' || r.status === 'running') cancelFreeDownload(id);
  removeTemp(r);
  run('DELETE FROM free_downloads WHERE id = ?', id);
}

/** Ved oppstart: det som var i kø eller i gang, startes igjen (og fortsetter der det slapp). */
export function resumeFreeDownloads() {
  try {
    run("UPDATE free_downloads SET status = 'queued' WHERE status = 'running'");
    for (const r of all<{ id: string }>("SELECT id FROM free_downloads WHERE status = 'queued' ORDER BY created_at")) schedule(r.id);
  } catch (e) {
    console.warn(`[gratis filmer] Kunne ikke starte nedlastingene igjen: ${String((e as Error)?.message ?? e)}`);
  }
}

const tempPath = (r: Pick<FreeDownloadRow, 'root' | 'id'>) => path.join(r.root, TMP_DIR, `${r.id}.part`);

function removeTemp(r: Pick<FreeDownloadRow, 'root' | 'id'>) {
  fs.promises.rm(tempPath(r), { force: true }).catch(() => undefined);
}

const fmtGb = (n: number) => `${(n / 1e9).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} GB`;

/** Content-Range: «bytes 100-999/1000» → 1000. */
export function totalFromContentRange(v: string | null): number | null {
  const m = /\/(\d+)\s*$/.exec(v ?? '');
  return m ? Number(m[1]) : null;
}

/** Selve nedlastingen (kjøres av køen). Eksportert for testene. */
export async function runDownload(id: string, progress: (p: number) => void = () => undefined): Promise<void> {
  let r = rowById(id);
  if (!r || r.status !== 'queued') return; // avbrutt eller fjernet mens den sto i kø
  run("UPDATE free_downloads SET status = 'running', error = NULL WHERE id = ?", id);
  r = rowById(id)!;
  const ctrl = new AbortController();
  controllers.set(id, ctrl);
  const finalPath = path.join(r.root, r.rel_path);
  const tmp = tempPath(r);
  let lastByte = Date.now();
  const watchdog = setInterval(() => {
    if (Date.now() - lastByte > downloadDeps.stallMs) ctrl.abort(new Error('Kilden sluttet å sende data'));
  }, Math.min(5_000, downloadDeps.stallMs));
  watchdog.unref?.();
  try {
    const wErr = await writeError(r.root);
    if (wErr) throw new HttpError(409, wErr);
    if (!isSafeRelPath(r.rel_path)) throw new Error('Ugyldig filnavn');
    if (fs.existsSync(finalPath)) {
      // Finnes allerede (lastet ned før, eller lagt der for hånd): ikke skriv over
      const size = fs.statSync(finalPath).size;
      await writeSidecars(r);
      run("UPDATE free_downloads SET status = 'done', bytes_done = ?, bytes_total = ?, finished_at = ? WHERE id = ?", size, size, now(), id);
      return;
    }
    await fs.promises.mkdir(path.dirname(tmp), { recursive: true });
    const have = await fs.promises.stat(tmp).then((s) => s.size, () => 0);
    const res = await downloadDeps.fetch(r.url, {
      headers: { 'User-Agent': UA, Accept: '*/*', ...(have > 0 ? { Range: `bytes=${have}-` } : {}) },
      redirect: 'follow',
      signal: ctrl.signal,
    });
    if (res.url && !isAllowedDownloadUrl(res.url)) throw new Error('Kilden sendte videre til en adresse Skjold ikke laster ned fra');
    let start = 0;
    let total: number | null = null;
    if (res.status === 206 && have > 0) {
      start = have;
      total = totalFromContentRange(res.headers.get('content-range'));
    } else if (res.status === 416 && have > 0) {
      // Alt er allerede hentet
      start = have;
      total = have;
    } else if (res.ok) {
      const len = Number(res.headers.get('content-length'));
      total = Number.isFinite(len) && len > 0 ? len : null;
    } else if (res.status === 404) {
      throw new Error('Filen finnes ikke lenger hos kilden');
    } else {
      throw new Error(`Kilden svarte med en feil (${res.status})`);
    }
    total ??= r.bytes_total;
    const maxBytes = Math.max(1, getSettings().freeDownloadMaxGb || 20) * 1e9;
    if (total && total > maxBytes) throw new Error(`Filen er for stor (${fmtGb(total)}). Grensen er ${fmtGb(maxBytes)} – endre den under Innstillinger › Gratis filmer.`);
    const free = await freeSpace(r.root);
    if (free != null && total && total - start + downloadDeps.reserveBytes > free) {
      throw new Error(`Ikke nok ledig plass i ${r.engine_root}: trenger ${fmtGb(total - start)}, ${fmtGb(free)} ledig`);
    }
    run('UPDATE free_downloads SET bytes_total = ?, bytes_done = ? WHERE id = ?', total, start, id);
    let bytes = start;
    if (res.status !== 416) {
      if (!res.body) throw new Error('Kilden sendte ingen fil');
      const fh = await fs.promises.open(tmp, start > 0 ? 'a' : 'w');
      let lastSave = Date.now();
      let speedFrom = { at: Date.now(), bytes };
      live.set(id, { bytes, at: Date.now(), speed: null });
      // Avbryt (eller stopp i kilden) skal stoppe lesingen selv om strømmen ikke reagerer på signalet
      const reader = (res.body as ReadableStream<Uint8Array>).getReader();
      const stop = () => void reader.cancel().catch(() => undefined);
      ctrl.signal.addEventListener('abort', stop, { once: true });
      try {
        for (;;) {
          const { done, value: chunk } = await reader.read();
          if (done || ctrl.signal.aborted) break;
          await fh.write(chunk);
          bytes += chunk.byteLength;
          lastByte = Date.now();
          if (bytes > maxBytes) throw new Error(`Filen er større enn grensen på ${fmtGb(maxBytes)}`);
          const t = Date.now();
          const l = live.get(id)!;
          l.bytes = bytes;
          if (t - speedFrom.at >= 2_000) {
            l.speed = Math.round(((bytes - speedFrom.bytes) * 1000) / (t - speedFrom.at));
            speedFrom = { at: t, bytes };
          }
          if (total) progress(bytes / total);
          if (t - lastSave > 1_000) {
            lastSave = t;
            run('UPDATE free_downloads SET bytes_done = ? WHERE id = ?', bytes, id);
          }
        }
      } finally {
        ctrl.signal.removeEventListener('abort', stop);
        await fh.close();
      }
    }
    if (ctrl.signal.aborted) throw ctrl.signal.reason ?? new Error('Avbrutt');
    if (total && bytes < total) throw new Error('Nedlastingen ble avbrutt – prøv igjen for å fortsette');
    // På plass: mappen, .nfo og kilde.txt først, så flyttes filen inn med rename (samme disk)
    await fs.promises.mkdir(path.dirname(finalPath), { recursive: true });
    await writeSidecars(r);
    await fs.promises.rename(tmp, finalPath);
    run("UPDATE free_downloads SET status = 'done', bytes_done = ?, bytes_total = ?, finished_at = ?, error = NULL WHERE id = ?", bytes, total ?? bytes, now(), id);
    queueScan(r);
  } catch (e) {
    const cur = rowById(id);
    if (!cur || cur.status === 'cancelled') {
      removeTemp(r);
      return;
    }
    const msg = ctrl.signal.aborted ? String((ctrl.signal.reason as Error)?.message ?? 'Avbrutt') : String((e as Error)?.message ?? e);
    run("UPDATE free_downloads SET status = 'failed', error = ?, finished_at = ?, bytes_done = ? WHERE id = ?", msg, now(), live.get(id)?.bytes ?? cur.bytes_done, id);
    // Ikke en feil i tasks.ts sin forstand (Varsler): listen viser den
  } finally {
    clearInterval(watchdog);
    controllers.delete(id);
    live.delete(id);
  }
}

/** .nfo ved siden av filen, kilde.txt (og tvshow.nfo for serier). Krediteringen følger filen. */
async function writeSidecars(r: FreeDownloadRow) {
  const meta = json<Meta>(r.meta, { credit: { title: r.title, year: null, overview: null, licence: { code: 'pd', label: 'Offentlig eiendom', url: null }, attribution: null, sourceLabel: '', sourceUrl: r.url } });
  const finalPath = path.join(r.root, r.rel_path);
  const nfo = finalPath.replace(/\.[^.\/]+$/, '.nfo');
  const writeIfMissing = async (p: string, text: string) => {
    if (!fs.existsSync(p)) await fs.promises.writeFile(p, text, 'utf8');
  };
  await fs.promises.mkdir(path.dirname(finalPath), { recursive: true });
  if (r.kind === 'film') {
    await writeIfMissing(nfo, movieNfo(meta.credit));
    await writeIfMissing(path.join(path.dirname(finalPath), 'kilde.txt'), sourceText(meta.credit));
    return;
  }
  const seriesDir = path.join(r.root, r.rel_path.split('/')[0]!);
  const s = meta.series?.credit ?? meta.credit;
  await writeIfMissing(nfo, episodeNfo({ ...meta.credit, series: s.title, season: meta.season ?? 1, episode: meta.episode ?? 1 }));
  await writeIfMissing(path.join(seriesDir, 'tvshow.nfo'), showNfo(s));
  // kilde.txt i seriemappen: serien øverst, én linje per episode
  const src = path.join(seriesDir, 'kilde.txt');
  const line = `S${String(meta.season ?? 1).padStart(2, '0')}E${String(meta.episode ?? 1).padStart(2, '0')} ${meta.credit.title} – ${creditLine(meta.credit)}`;
  const old = await fs.promises.readFile(src, 'utf8').catch(() => null);
  if (old == null) await fs.promises.writeFile(src, sourceText(s, ['', 'Episoder:', line]), 'utf8');
  else if (!old.includes(line)) await fs.promises.writeFile(src, `${old.trimEnd()}\n${line}\n`, 'utf8');
}

// ───────────── skanning

const pendingScan = new Map<string, { engineRoot: string; top: string; libraryId: string | null }>();
let scanTimer: NodeJS.Timeout | null = null;

function queueScan(r: FreeDownloadRow) {
  const top = r.rel_path.split('/')[0]!;
  pendingScan.set(`${r.engine_root}\u0000${top}`, { engineRoot: r.engine_root, top, libraryId: r.library_id });
  if (scanTimer) clearTimeout(scanTimer);
  scanTimer = setTimeout(() => {
    scanTimer = null;
    const list = [...pendingScan.values()];
    pendingScan.clear();
    void downloadDeps.scan(list).catch((e) => console.warn(`[gratis filmer] Skanning etter nedlasting feilet: ${String(e?.message ?? e)}`));
  }, downloadDeps.scanDelayMs);
  scanTimer.unref?.();
}

/** Jellyfin: skann bare de nye mappene. Innebygd motor: skann bibliotekene de ligger i. */
async function defaultScan(list: { engineRoot: string; top: string; libraryId: string | null }[]) {
  if (!list.length) return;
  if (engineActive()) {
    const { jellyfinScanChanges } = await import('../engine/jellyfin/partialScan.js');
    await jellyfinScanChanges(list.map((x) => ({ path: path.posix.join(x.engineRoot.replace(/\\/g, '/'), x.top), type: 'Created' as const })));
    return;
  }
  const { scanLibraryTask } = await import('../library/scanner.js');
  for (const id of new Set(list.map((x) => x.libraryId).filter((x): x is string => !!x))) scanLibraryTask(id);
}

export const _test = { pendingScan, flushScan: () => scanTimer && (clearTimeout(scanTimer), (scanTimer = null)) };
