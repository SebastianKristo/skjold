/**
 * Tabellene til Plex-synken (docs/PLEX-SYNK.md). Egne tabeller (CREATE IF NOT EXISTS) som Jellyfin-motorens store.ts.
 *
 *  plex_users  – hvilken Plex-bruker hver Skjold-bruker/profil er koblet til (hovedkontoen eller en Plex Home-bruker)
 *  plex_links  – koblingen Plex-element (ratingKey) ↔ Jellyfin-element, og hvordan de ble matchet
 *  plex_state  – siste synkede tilstand per bruker, element og side (så bare det som faktisk endret seg sendes)
 *  plex_log    – de siste endringene og feilene (Innstillinger › Plex-synk › Logg)
 */
import { db, all, get, run } from '../db.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS plex_users (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    plex_id INTEGER NOT NULL,          -- plex.tv-ID-en til kontoen / Plex Home-brukeren
    plex_uuid TEXT,
    plex_title TEXT NOT NULL,
    is_main INTEGER NOT NULL DEFAULT 0, -- 1 = hovedkontoen (bruker plexToken)
    server_token TEXT,                  -- Plex Home-brukerens token til serveren (aldri sendt ut)
    last_sync_at TEXT,                  -- siste vellykkede kjøring for brukeren (inkrementell synk henter det nyere)
    last_full_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS plex_links (
    rating_key TEXT PRIMARY KEY,
    jf_id TEXT NOT NULL,
    kind TEXT NOT NULL,                 -- movie / episode
    title TEXT NOT NULL,
    matched_by TEXT NOT NULL,           -- imdb / tmdb / tvdb / episode (serie + SxE) / path
    matched_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS plex_links_jf ON plex_links(jf_id);
  CREATE TABLE IF NOT EXISTS plex_state (
    user_id TEXT NOT NULL,
    rating_key TEXT NOT NULL,
    side TEXT NOT NULL,                 -- plex / skjold
    played INTEGER NOT NULL,
    pos_ms INTEGER NOT NULL,
    count INTEGER NOT NULL,
    at INTEGER NOT NULL,                -- tidsstempelet siden hadde (ms), 0 = ukjent
    synced_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, rating_key, side)
  );
  CREATE TABLE IF NOT EXISTS plex_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    at TEXT NOT NULL,
    user_id TEXT,
    title TEXT NOT NULL,
    change TEXT NOT NULL,               -- «sett», «ikke sett», «fremdrift 12:30», «sett igjen», eller feilmeldingen
    direction TEXT NOT NULL             -- from-plex / to-plex / error
  );
`);
// Plex Home-brukerens eget plex.tv-token (til å fornye server-tokenet når Plex avviser det)
try {
  db.exec('ALTER TABLE plex_users ADD COLUMN user_token TEXT');
} catch {
  /* finnes fra før */
}

export interface PlexUserRow {
  user_id: string;
  plex_id: number;
  plex_uuid: string | null;
  plex_title: string;
  is_main: number;
  server_token: string | null;
  user_token: string | null;
  last_sync_at: string | null;
  last_full_at: string | null;
}

export interface LinkRow {
  rating_key: string;
  jf_id: string;
  kind: 'movie' | 'episode';
  title: string;
  matched_by: string;
}

/** Visningsstatus på én side, normalisert (ms). */
export interface WatchState {
  played: boolean;
  posMs: number;
  count: number;
  /** Sist sett / sist endret (ms siden 1970), 0 = ukjent */
  at: number;
}

export type Side = 'plex' | 'skjold';

/**
 * Generasjon per bruker: øker når koblingen endres (ny Plex-bruker, koblet fra, alt glemt). En synk som startet før
 * endringen, lagrer da verken tilstand eller «sist synket» – ellers ville den nye koblingen se ferdig synket ut
 * med tilstanden til den gamle Plex-brukeren.
 */
const gens = new Map<string, number>();
export const userGen = (userId: string) => gens.get(userId) ?? 0;
const bump = (userId: string) => gens.set(userId, userGen(userId) + 1);

export const linkedUsers = () => all<PlexUserRow>('SELECT * FROM plex_users ORDER BY is_main DESC, created_at');
export const linkedUser = (userId: string) => get<PlexUserRow>('SELECT * FROM plex_users WHERE user_id = ?', userId);

export function linkUser(userId: string, u: { plexId: number; uuid: string | null; title: string; isMain: boolean; serverToken: string | null; userToken?: string | null }) {
  run(
    `INSERT INTO plex_users (user_id, plex_id, plex_uuid, plex_title, is_main, server_token, user_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET plex_id = excluded.plex_id, plex_uuid = excluded.plex_uuid, plex_title = excluded.plex_title,
       is_main = excluded.is_main, server_token = excluded.server_token, user_token = excluded.user_token, last_sync_at = NULL, last_full_at = NULL`,
    userId, u.plexId, u.uuid, u.title, u.isMain ? 1 : 0, u.serverToken, u.userToken ?? null, new Date().toISOString(),
  );
  // Ny Plex-bruker → det som var synket for den gamle gjelder ikke lenger
  run('DELETE FROM plex_state WHERE user_id = ?', userId);
  bump(userId);
}

export function unlinkUser(userId: string) {
  run('DELETE FROM plex_users WHERE user_id = ?', userId);
  run('DELETE FROM plex_state WHERE user_id = ?', userId);
  bump(userId);
}

/** Glem den synkede tilstanden for en bruker (ett element eller alt), så neste synk sammenligner på nytt. */
export function forgetState(userId: string, ratingKey?: string) {
  if (ratingKey) run('DELETE FROM plex_state WHERE user_id = ? AND rating_key = ?', userId, ratingKey);
  else run('DELETE FROM plex_state WHERE user_id = ?', userId);
}

export const linkByKey = (ratingKey: string) => get<LinkRow>('SELECT * FROM plex_links WHERE rating_key = ?', ratingKey);
export const linksByJf = (jfId: string) => all<LinkRow>('SELECT * FROM plex_links WHERE jf_id = ?', jfId);
export const linkCount = () => get<{ n: number }>('SELECT COUNT(*) AS n FROM plex_links')?.n ?? 0;

export function saveLink(l: LinkRow) {
  run(
    `INSERT INTO plex_links (rating_key, jf_id, kind, title, matched_by, matched_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(rating_key) DO UPDATE SET jf_id = excluded.jf_id, kind = excluded.kind, title = excluded.title, matched_by = excluded.matched_by, matched_at = excluded.matched_at`,
    l.rating_key, l.jf_id, l.kind, l.title, l.matched_by, new Date().toISOString(),
  );
}

export function snapshot(userId: string, ratingKey: string, side: Side): WatchState | null {
  const r = get<{ played: number; pos_ms: number; count: number; at: number }>('SELECT * FROM plex_state WHERE user_id = ? AND rating_key = ? AND side = ?', userId, ratingKey, side);
  return r ? { played: !!r.played, posMs: r.pos_ms, count: r.count, at: r.at } : null;
}

export function saveSnapshot(userId: string, ratingKey: string, side: Side, s: WatchState) {
  run(
    `INSERT INTO plex_state (user_id, rating_key, side, played, pos_ms, count, at, synced_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, rating_key, side) DO UPDATE SET played = excluded.played, pos_ms = excluded.pos_ms, count = excluded.count, at = excluded.at, synced_at = excluded.synced_at`,
    userId, ratingKey, side, s.played ? 1 : 0, Math.round(s.posMs), s.count, Math.round(s.at), Date.now(),
  );
}

export function addLog(e: { userId: string | null; title: string; change: string; direction: 'from-plex' | 'to-plex' | 'error' }) {
  run('INSERT INTO plex_log (at, user_id, title, change, direction) VALUES (?, ?, ?, ?, ?)', new Date().toISOString(), e.userId, e.title, e.change, e.direction);
  // Hold loggen kort
  run('DELETE FROM plex_log WHERE id < (SELECT MIN(id) FROM (SELECT id FROM plex_log ORDER BY id DESC LIMIT 500))');
}

export function recentLog(limit = 20, kind: 'changes' | 'errors' = 'changes') {
  return all<{ at: string; user_id: string | null; title: string; change: string; direction: string }>(
    `SELECT at, user_id, title, change, direction FROM plex_log WHERE direction ${kind === 'errors' ? "= 'error'" : "!= 'error'"} ORDER BY id DESC LIMIT ?`,
    limit,
  );
}

/** Koble fra Plex helt: brukere, koblinger, tilstand og logg. */
export function clearAll() {
  for (const u of linkedUsers()) bump(u.user_id);
  run('DELETE FROM plex_users');
  run('DELETE FROM plex_links');
  run('DELETE FROM plex_state');
  run('DELETE FROM plex_log');
}

/** Nye tokens for en Plex Home-bruker (fornyet etter at Plex avviste det gamle). Tilstanden beholdes. */
export function setUserTokens(userId: string, serverToken: string, userToken: string | null) {
  run('UPDATE plex_users SET server_token = ?, user_token = COALESCE(?, user_token) WHERE user_id = ?', serverToken, userToken, userId);
}
