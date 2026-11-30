/**
 * Buffer for svar fra kildene: i minnet (med felles venting på samme nøkkel) og i SQLite, så serveren slipper å
 * spørre på nytt etter en omstart. Feiler kilden, brukes et utløpt svar fra SQLite hvis vi har et («heller gammelt
 * enn ingenting»).
 */
import { db, get, run } from '../db.js';

db.exec(`
  CREATE TABLE IF NOT EXISTS free_cache (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    expires_at INTEGER NOT NULL      -- ms siden epoch
  );
`);

const memory = new Map<string, { until: number; v: Promise<unknown> }>();
const MAX_MEMORY = 2000;
/** Utløpte rader eldre enn dette slettes (de brukes bare når kilden feiler). */
const KEEP_STALE_MS = 30 * 24 * 3600_000;

export const TTL = {
  rows: 6 * 3600_000,
  detail: 24 * 3600_000,
  search: 3600_000,
  feed: 3600_000,
  handle: 7 * 24 * 3600_000,
};

export function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = memory.get(key);
  if (hit && hit.until > now) return hit.v as Promise<T>;
  const row = get<{ value: string; expires_at: number }>('SELECT value, expires_at FROM free_cache WHERE key = ?', key);
  if (row && row.expires_at > now) {
    try {
      const v = Promise.resolve(JSON.parse(row.value) as T);
      memory.set(key, { until: row.expires_at, v });
      return v;
    } catch {
      /* ødelagt rad: hent på nytt */
    }
  }
  const v = load().then(
    (value) => {
      try {
        run(
          'INSERT INTO free_cache (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at',
          key,
          JSON.stringify(value),
          Date.now() + ttlMs,
        );
      } catch {
        /* bufferen må ikke stoppe svaret */
      }
      return value;
    },
    (err) => {
      memory.delete(key);
      if (row) {
        try {
          return JSON.parse(row.value) as T;
        } catch {
          /* faller gjennom */
        }
      }
      throw err;
    },
  );
  if (memory.size > MAX_MEMORY) memory.clear();
  memory.set(key, { until: now + ttlMs, v });
  return v;
}

/** Tøm bufferen (admin: «Tøm bufferen», og når kildene endres). */
export function clearFreeCache() {
  memory.clear();
  run('DELETE FROM free_cache');
}

/** Fjern gamle rader (kalles innimellom fra rutene). */
export function pruneFreeCache() {
  try {
    run('DELETE FROM free_cache WHERE expires_at < ?', Date.now() - KEEP_STALE_MS);
  } catch {
    /* ikke viktig */
  }
}

/** Lagre en verdi direkte (f.eks. hver YouTube-video vi har sett, så detaljsiden virker etter at den falt ut av strømmen). */
export function putCached(key: string, value: unknown, ttlMs: number) {
  try {
    run(
      'INSERT INTO free_cache (key, value, expires_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, expires_at = excluded.expires_at',
      key,
      JSON.stringify(value),
      Date.now() + ttlMs,
    );
    memory.delete(key);
  } catch {
    /* ikke viktig */
  }
}

/** Les en lagret verdi, også utløpt (null = finnes ikke). */
export function peekCached<T>(key: string): T | null {
  const row = get<{ value: string }>('SELECT value FROM free_cache WHERE key = ?', key);
  if (!row) return null;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return null;
  }
}
