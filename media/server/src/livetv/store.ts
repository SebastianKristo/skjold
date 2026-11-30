/**
 * Lagring for Direkte-TV: kilder (ferdige kanaler eller egne M3U-lister), kanaler (nummer, rekkefølge, på/av) og
 * innstillinger/status. Egne tabeller (CREATE IF NOT EXISTS) som resten av motor-tilstanden.
 */
import crypto from 'node:crypto';
import { db, all, get, run, json } from '../db.js';
import { config } from '../config.js';
import { now } from '../util/misc.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS livetv_sources (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,                 -- 'presets' (ferdige kanaler) | 'm3u' (egen kilde)
    name TEXT NOT NULL,
    m3u_url TEXT, xmltv_url TEXT, user_agent TEXT,
    enabled INTEGER NOT NULL DEFAULT 1,
    jf_tuner_id TEXT, jf_listing_id TEXT,
    last_sync_at TEXT, last_error TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS livetv_channels (
    id TEXT PRIMARY KEY,                -- forhåndsvalg: preset-id (nrk1); egen kilde: c_<hash>
    source_id TEXT NOT NULL,
    preset_id TEXT,
    tvg_id TEXT NOT NULL,               -- id i M3U og XMLTV
    name TEXT NOT NULL,
    number INTEGER,
    logo TEXT,
    stream_url TEXT,                    -- bare egne kilder
    group_title TEXT,
    enabled INTEGER NOT NULL DEFAULT 1
  );
  CREATE INDEX IF NOT EXISTS livetv_channels_source ON livetv_channels(source_id);
  CREATE TABLE IF NOT EXISTS livetv_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

export const PRESET_SOURCE = 'presets';

export interface SourceRow {
  id: string;
  kind: 'presets' | 'm3u';
  name: string;
  m3u_url: string | null;
  xmltv_url: string | null;
  user_agent: string | null;
  enabled: number;
  jf_tuner_id: string | null;
  jf_listing_id: string | null;
  last_sync_at: string | null;
  last_error: string | null;
  created_at: string;
}

export interface ChannelRow {
  id: string;
  source_id: string;
  preset_id: string | null;
  tvg_id: string;
  name: string;
  number: number | null;
  logo: string | null;
  stream_url: string | null;
  group_title: string | null;
  enabled: number;
}

export const sources = () => all<SourceRow>('SELECT * FROM livetv_sources ORDER BY kind DESC, created_at');
export const sourceById = (id: string) => get<SourceRow>('SELECT * FROM livetv_sources WHERE id = ?', id);
export const channels = () => all<ChannelRow>('SELECT * FROM livetv_channels ORDER BY number IS NULL, number, name');
export const channelsOf = (sourceId: string) => all<ChannelRow>('SELECT * FROM livetv_channels WHERE source_id = ? ORDER BY number IS NULL, number, name', sourceId);
export const channelById = (id: string) => get<ChannelRow>('SELECT * FROM livetv_channels WHERE id = ?', id);
/** Påslåtte kanaler i påslåtte kilder */
export const activeChannels = () =>
  all<ChannelRow>('SELECT c.* FROM livetv_channels c JOIN livetv_sources s ON s.id = c.source_id WHERE c.enabled = 1 AND s.enabled = 1 ORDER BY c.number IS NULL, c.number, c.name');
export const activeCount = () =>
  get<{ n: number }>('SELECT COUNT(*) AS n FROM livetv_channels c JOIN livetv_sources s ON s.id = c.source_id WHERE c.enabled = 1 AND s.enabled = 1')?.n ?? 0;

export function meta<T>(key: string, fallback: T): T {
  return json<T>(get<{ value: string }>('SELECT value FROM livetv_meta WHERE key = ?', key)?.value, fallback);
}
export function setMeta(key: string, value: unknown) {
  run('INSERT INTO livetv_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}

/** Hemmelig nøkkel i adressene Jellyfin henter spillelisten/programoversikten fra. */
export function feedKey(): string {
  let k = meta<string>('feedKey', '');
  if (!k) {
    k = crypto.randomBytes(24).toString('base64url');
    setMeta('feedKey', k);
  }
  return k;
}
export function feedKeyOk(k: unknown): boolean {
  if (typeof k !== 'string' || !k) return false;
  const a = Buffer.from(k);
  const b = Buffer.from(feedKey());
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface LiveTvSettings {
  /** Adressen Jellyfin bruker for å nå Skjold (tom = http://127.0.0.1:<port>, riktig for den innebygde Jellyfin) */
  internalUrl: string;
  /** SVT Tablåtjänsten-nøkkel (valgfri) */
  svtApiKey: string;
}
export function liveSettings(): LiveTvSettings {
  return { internalUrl: '', svtApiKey: '', ...meta<Partial<LiveTvSettings>>('settings', {}) };
}
export function setLiveSettings(patch: Partial<LiveTvSettings>) {
  setMeta('settings', { ...liveSettings(), ...patch });
}
export const defaultInternalUrl = () => `http://127.0.0.1:${config.port}`;
export const internalBase = () => (liveSettings().internalUrl || defaultInternalUrl()).replace(/\/+$/, '');

export function feedUrl(path: string): string {
  return `${internalBase()}/api/livetv/feed/${path}?k=${encodeURIComponent(feedKey())}`;
}

export function ensurePresetSource(): SourceRow {
  if (!sourceById(PRESET_SOURCE)) {
    run('INSERT INTO livetv_sources (id, kind, name, enabled, created_at) VALUES (?, ?, ?, 1, ?)', PRESET_SOURCE, 'presets', 'Ferdige kanaler', now());
  }
  return sourceById(PRESET_SOURCE)!;
}

/** Første ledige kanalnummer fra og med `wanted`. */
export function freeNumber(wanted: number | null, taken: Set<number>): number {
  let n = wanted && wanted > 0 ? wanted : 1;
  while (taken.has(n)) n++;
  taken.add(n);
  return n;
}
export const takenNumbers = (exceptId?: string) =>
  new Set(all<{ number: number }>('SELECT number FROM livetv_channels WHERE number IS NOT NULL AND id != ?', exceptId ?? '').map((r) => r.number));
