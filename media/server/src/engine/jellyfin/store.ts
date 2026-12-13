/**
 * Skjold-side state for the Jellyfin engine. Own tables (CREATE IF NOT EXISTS) – deliberately not part of the
 * builtin migrations in db.ts, and without foreign keys to `items` (item ids here are Jellyfin ids).
 */
import { db } from '../../db.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS jf_users (
    user_id TEXT NOT NULL,              -- Skjold user id
    server_id TEXT NOT NULL,            -- Jellyfin server id the mapping belongs to (managed / external can differ)
    jf_user_id TEXT NOT NULL,
    jf_name TEXT NOT NULL,
    jf_password TEXT NOT NULL,
    jf_token TEXT,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, server_id)
  );
  CREATE TABLE IF NOT EXISTS jf_segments (
    item_id TEXT NOT NULL, id TEXT NOT NULL, type TEXT NOT NULL, start REAL NOT NULL, "end" REAL NOT NULL,
    created_at TEXT NOT NULL, PRIMARY KEY (item_id, id)
  );
  -- an item listed here uses only its Skjold (manual) segments, even if it has none (= cleared)
  CREATE TABLE IF NOT EXISTS jf_segment_overrides (item_id TEXT PRIMARY KEY, updated_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS jf_subtitles (
    id TEXT PRIMARY KEY,                -- "js_<mediaSourceId>_<streamIndex>"
    item_id TEXT NOT NULL, media_source_id TEXT NOT NULL, stream_index INTEGER NOT NULL,
    offset_ms INTEGER NOT NULL DEFAULT 0, edited_path TEXT,
    language TEXT, title TEXT, forced INTEGER, source TEXT,
    updated_at TEXT NOT NULL
  );
  -- metadata edited in Skjold: value is re-applied after Jellyfin refreshes / identifies
  CREATE TABLE IF NOT EXISTS jf_locks (item_id TEXT NOT NULL, field TEXT NOT NULL, value TEXT, PRIMARY KEY (item_id, field));
  CREATE TABLE IF NOT EXISTS jf_downloads (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, item_id TEXT NOT NULL, media_source_id TEXT NOT NULL,
    quality TEXT NOT NULL, audio_index INTEGER, status TEXT NOT NULL, progress REAL NOT NULL DEFAULT 0,
    file_key TEXT, size INTEGER, error TEXT, item_json TEXT, created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS jf_downloads_user ON jf_downloads(user_id);
  -- undertekstene slås opp per mediekilde for hver avspilling og detaljside (map.ts)
  CREATE INDEX IF NOT EXISTS jf_subtitles_source ON jf_subtitles(media_source_id);
  -- Skjold's own intro/credits detection for Jellyfin items (analysis.ts): audio fingerprints per media source and the
  -- seasons already analysed (signature = episodes + file sizes + marker kinds, so changed seasons are analysed again)
  CREATE TABLE IF NOT EXISTS jf_fingerprints (
    media_source_id TEXT NOT NULL, region TEXT NOT NULL, region_start REAL NOT NULL, file_size INTEGER NOT NULL,
    data BLOB NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (media_source_id, region)
  );
  CREATE TABLE IF NOT EXISTS jf_segment_scans (season_id TEXT PRIMARY KEY, signature TEXT NOT NULL, scanned_at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS jf_state (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`);

// jf_downloads.delete_watched: «slett etter sett» (downloadsTravel.ts)
if (!db.prepare('PRAGMA table_info(jf_downloads)').all().some((c: any) => c.name === 'delete_watched')) {
  db.exec('ALTER TABLE jf_downloads ADD COLUMN delete_watched INTEGER NOT NULL DEFAULT 0');
}

// jf_segments.source: 'manual' (Skjold editor, only used with an override row) or 'detected' / 'chapter' (analysis.ts)
if (!db.prepare('PRAGMA table_info(jf_segments)').all().some((c: any) => c.name === 'source')) {
  db.exec("ALTER TABLE jf_segments ADD COLUMN source TEXT NOT NULL DEFAULT 'manual'");
}

// jf_segment_scans.retried: 1 = sesongen er prøvd på nytt (manglet intro/rulletekst) uten at filene er endret siden.
// «Finn intro og rulletekst» prøver en sesong med hull på nytt én gang; etter det bare med `force` (analysis.ts).
if (!db.prepare('PRAGMA table_info(jf_segment_scans)').all().some((c: any) => c.name === 'retried')) {
  db.exec('ALTER TABLE jf_segment_scans ADD COLUMN retried INTEGER NOT NULL DEFAULT 0');
}
