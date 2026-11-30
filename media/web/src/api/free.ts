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
}

export type FreePlay =
  | { kind: 'file'; url: string; mime: string | null; width: number | null; height: number | null; sizeBytes: number | null }
  | { kind: 'youtube'; videoId: string; embedUrl: string; watchUrl: string };

export interface FreeDetail extends FreeItem {
  play: FreePlay | null;
  tags: string[];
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
};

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
