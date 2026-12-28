// Plex-synk (docs/PLEX-SYNK.md): tilkobling, brukerkobling og status. Tokenet kommer aldri hit – bare hasToken.
import { request } from './client';

export type PlexDirection = 'both' | 'from-plex' | 'to-plex';

export interface PlexRunStats {
  kind: 'full' | 'incremental' | 'item';
  matched: number;
  total: number;
  toPlex: number;
  toSkjold: number;
  errors: number;
  done: number;
}

export interface PlexLogEntry {
  at: string;
  user: string | null;
  title: string;
  change: string;
  direction: 'from-plex' | 'to-plex' | 'error';
}

export interface PlexOverview {
  engineReady: boolean;
  builtin?: boolean;
  externalJellyfin?: { userId:string; url:string; name:string; lastSync:string|null; error:string|null; matched:number }[];
  url: string;
  hasToken: boolean;
  account: { id: number; uuid: string; username: string; title: string } | null;
  server: { name: string; machineId: string; version: string } | null;
  direction: PlexDirection;
  enabled: boolean;
  webhookUrl: string | null;
  linkedItems: number;
  users: { id: string; username: string; isAdmin: boolean; isKid: boolean; plex: { id: number; title: string; isMain: boolean; lastSyncAt: string | null } | null }[];
  status: {
    running: boolean;
    kind: PlexRunStats['kind'] | null;
    phase: string | null;
    progress: PlexRunStats | null;
    startedAt: string | null;
    lastRun: (PlexRunStats & { at: string; finishedAt: string; error: string | null }) | null;
    nextRunAt: string | null;
  };
  log: PlexLogEntry[];
  errors: PlexLogEntry[];
  serverError?: string | null;
}

export interface PlexAccountOption {
  id: number;
  title: string;
  isMain: boolean;
  protected: boolean;
}

export interface PlexServerOption {
  name: string;
  owned: boolean;
  machineId: string;
  connections: { uri: string; local: boolean }[];
}

/** «Sammenlign med Plex»: ett element i Plex' «Fortsett å se» */
export type PlexCompareStatus = 'same' | 'pending' | 'unmatched' | 'blocked';
export interface PlexCompareItem {
  ratingKey: string;
  kind: 'movie' | 'episode';
  title: string;
  name: string | null;
  showTitle: string | null;
  season: number | null;
  episode: number | null;
  posterUrl: string | null;
  plex: { played: boolean; posMs: number; durationMs: number | null; count: number; lastViewedAt: string | null };
  match: { jfId: string; by: string; byLabel: string; saved: boolean } | null;
  reason: string | null;
  skjold: { played: boolean; posMs: number; count: number; lastPlayedAt: string | null; inHome: boolean } | null;
  status: PlexCompareStatus;
  statusText: string;
  note: string | null;
}
export interface PlexCompare {
  userId: string;
  username: string;
  plexUser: string;
  isMain: boolean;
  source: 'continueWatching' | 'onDeck';
  direction: PlexDirection;
  cwWeeks: number;
  fetchedAt: string;
  items: PlexCompareItem[];
}

export const plexApi = {
  overview: () => request<PlexOverview>('/api/admin/plex'),
  save: (body: { url?: string; token?: string; direction?: PlexDirection; enabled?: boolean }) => request<PlexOverview>('/api/admin/plex', { method: 'PUT', body }),
  test: (url: string, token?: string) =>
    request<{ ok: boolean; url?: string; name?: string; version?: string; error?: string }>('/api/admin/plex/test', { method: 'POST', body: { url, token } }),
  pin: () => request<{ id: number; code: string; authUrl: string; expiresAt: string | null }>('/api/admin/plex/pin', { method: 'POST', body: {} }),
  pinStatus: (id: number) => request<{ done: boolean; serverError?: string | null; overview?: PlexOverview }>(`/api/admin/plex/pin/${id}`),
  servers: () => request<PlexServerOption[]>('/api/admin/plex/servers'),
  accounts: () => request<PlexAccountOption[]>('/api/admin/plex/accounts'),
  linkUser: (userId: string, plexUserId: number | null, pin?: string) =>
    request<PlexOverview>(`/api/admin/plex/users/${encodeURIComponent(userId)}`, { method: 'PUT', body: { plexUserId, pin } }),
  sync: (full = false) => request<PlexOverview>('/api/admin/plex/sync', { method: 'POST', body: { full } }),
  /** «Synk alt på nytt (full)» for én profil: glemmer det som er husket og sammenligner alt som første gang */
  resync: (userId: string) => request<PlexOverview>('/api/admin/plex/sync', { method: 'POST', body: { full: true, reset: true, userId } }),
  compare: (userId: string) => request<PlexCompare>(`/api/admin/plex/compare?userId=${encodeURIComponent(userId)}`),
  syncItem: (userId: string, ratingKey: string) =>
    request<{ ok: boolean; matched: boolean; toSkjold: number; toPlex: number; error: string | null }>('/api/admin/plex/compare/sync', { method: 'POST', body: { userId, ratingKey } }),
  disconnect: () => request<PlexOverview>('/api/admin/plex', { method: 'DELETE' }),
};
