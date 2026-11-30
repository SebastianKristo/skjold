// Gratis filmer (docs/API.md «Gratis filmer», docs/GRATIS-FILMER.md): lovlig gratis innhold fra Internet Archive,
// offisielle YouTube-kanaler, Blender Studio og Wikimedia Commons.
import { request } from './client';
import type { SystemInfo, User } from './types';

export type FreeSource = 'archive' | 'youtube' | 'blender' | 'commons';

export interface FreeLicence {
  code: string;
  label: string;
  url: string | null;
}

export interface FreeItem {
  id: string;
  source: FreeSource;
  sourceId: string;
  title: string;
  year: number | null;
  overview: string | null;
  runtime: number | null;
  posterUrl: string | null;
  thumbUrl: string | null;
  licence: FreeLicence;
  attribution: string | null;
  sourceUrl: string;
  sourceLabel: string;
  /** «series» = en serie med episoder; mangler = film */
  kind?: 'film' | 'series';
  /** Nedlasting til biblioteket: «Lastes ned 42 %», «I biblioteket» */
  download?: FreeDownloadState | null;
}

export interface FreeDownloadState {
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  progress: number;
  done?: number;
  total?: number;
}

export interface FreeEpisode {
  id: string;
  season: number;
  episode: number;
  title: string;
  year: number | null;
  runtime: number | null;
  itemId: string;
  file: string | null;
  play: FreePlay | null;
  thumbUrl: string | null;
  licence: FreeLicence;
  sourceUrl: string;
  download?: FreeDownloadState | null;
}

export type FreePlay =
  | { kind: 'file'; url: string; mime: string | null; width: number | null; height: number | null; sizeBytes: number | null }
  | { kind: 'youtube'; videoId: string; embedUrl: string; watchUrl: string };

export interface FreeDetail extends FreeItem {
  play: FreePlay | null;
  tags: string[];
  episodes?: FreeEpisode[];
  seriesId?: string;
  /** false for YouTube («Kan bare strømmes») */
  downloadable?: boolean;
}

export interface FreeDownload {
  id: string;
  itemId: string;
  seriesId: string | null;
  kind: 'film' | 'episode';
  title: string;
  status: FreeDownloadState['status'];
  progress: number;
  bytesDone: number;
  bytesTotal: number | null;
  speed: number | null;
  error: string | null;
  folder: string;
  path: string;
  createdAt: string;
  finishedAt: string | null;
  missing: boolean;
}

export interface FreeFolder {
  path: string | null;
  enginePath: string;
  library: string;
  libraryId: string | null;
  type: 'movies' | 'shows';
  writable: boolean;
  error: string | null;
  freeBytes: number | null;
}

export interface FreeRow {
  id: string;
  title: string;
  source: FreeSource;
  layout: 'poster' | 'thumb';
  items: FreeItem[];
}

export interface FreeSourceError {
  source: FreeSource;
  message: string;
}

export interface FreeSourceTest {
  source: FreeSource;
  label: string;
  ok: boolean;
  ms: number;
  count: number;
  error: string | null;
}

const enc = encodeURIComponent;

export const freeApi = {
  rows: () => request<{ rows: FreeRow[]; errors: FreeSourceError[] }>('/api/free/rows'),
  search: (q: string, signal?: AbortSignal) =>
    request<{ query: string; sections: { source: FreeSource; title: string; items: FreeItem[] }[]; errors: FreeSourceError[] }>('/api/free/search', { query: { q }, signal }),
  item: (source: string, id: string) => request<FreeDetail>(`/api/free/items/${enc(source)}/${enc(id)}`),
  test: () => request<{ sources: FreeSourceTest[] }>('/api/admin/free/test', { method: 'POST' }),
  clearCache: () => request<{ ok: boolean }>('/api/admin/free/clear-cache', { method: 'POST' }),
  folders: () => request<{ movies: FreeFolder[]; shows: FreeFolder[] }>('/api/admin/free/folders'),
  downloads: () => request<{ downloads: FreeDownload[] }>('/api/admin/free/downloads'),
  download: (source: string, id: string, episodes?: string[]) =>
    request<{ downloads: FreeDownload[] }>('/api/admin/free/downloads', { method: 'POST', body: { source, id, ...(episodes?.length ? { episodes } : {}) } }),
  cancel: (id: string) => request<FreeDownload>(`/api/admin/free/downloads/${enc(id)}/cancel`, { method: 'POST' }),
  retry: (id: string) => request<FreeDownload>(`/api/admin/free/downloads/${enc(id)}/retry`, { method: 'POST' }),
  remove: (id: string) => request<{ ok: boolean }>(`/api/admin/free/downloads/${enc(id)}`, { method: 'DELETE' }),
};

/** Kan filmen lastes ned til biblioteket? Aldri YouTube («Kan bare strømmes»). */
export const freeCanDownload = (it: Pick<FreeItem, 'source'>) => it.source !== 'youtube';

/** Teksten på kortet: «Lastes ned 42 %», «I kø», «I biblioteket» … null = ingenting. */
export function freeDownloadLabel(d: FreeDownloadState | null | undefined): string | null {
  if (!d) return null;
  const pct = `${Math.round(Math.max(0, Math.min(1, d.progress)) * 100)} %`;
  const of = d.total && d.total > 1 ? ` (${d.done ?? 0}/${d.total})` : '';
  switch (d.status) {
    case 'running':
      return `Lastes ned ${pct}${of}`;
    case 'queued':
      return `I kø${of}`;
    case 'done':
      return d.total && d.total > 1 && (d.done ?? 0) < d.total ? `I biblioteket${of}` : 'I biblioteket';
    case 'failed':
      return 'Nedlastingen feilet';
    default:
      return null;
  }
}

/** Skal menypunktet «Gratis filmer» vises for denne brukeren? (Serveren sjekker det samme.) */
export function freeFilmsVisible(system: SystemInfo | null | undefined, user: User | null | undefined): boolean {
  const f = system?.freeFilms;
  if (!f?.enabled || !user || user.isKid) return false;
  return f.visibility === 'all' || !!user.isAdmin;
}

export const freeHref = (it: Pick<FreeItem, 'source' | 'sourceId'>) => `/gratis/${enc(it.source)}/${enc(it.sourceId)}`;
export const freePlayHref = (it: Pick<FreeItem, 'source' | 'sourceId'>) => `${freeHref(it)}/spill`;

export const SOURCE_NAME: Record<FreeSource, string> = {
  archive: 'Internet Archive',
  youtube: 'YouTube',
  blender: 'Blender Studio',
  commons: 'Wikimedia Commons',
};
