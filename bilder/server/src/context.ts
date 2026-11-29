import type { AppConfig } from './config.js';
import { one, type Sql } from './db.js';
import type { Geocoder } from './geocode.js';
import type { JobQueue } from './jobs.js';
import type { MlClient } from './ml.js';
import type { Storage } from './storage.js';

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

/** Alt de ulike delene av serveren trenger, samlet ett sted. */
export interface Ctx {
  sql: Sql;
  config: AppConfig;
  storage: Storage;
  ml: MlClient;
  geocoder: Geocoder;
  jobs: JobQueue;
  log: Logger;
  /** fetch mot andre tjenester (Immich, Skjold Cloud, OIDC). Byttes ut i tester ved behov. */
  fetch: typeof fetch;
  secret: string;
}

export async function getSetting<T>(sql: Sql, key: string): Promise<T | undefined> {
  const r = await one<{ value: T }>(sql, 'SELECT value FROM settings WHERE key = $1', [key]);
  return r?.value;
}

export async function setSetting(sql: Sql, key: string, value: unknown) {
  await sql.query(
    `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [key, JSON.stringify(value)],
  );
}

export async function deleteSetting(sql: Sql, key: string) {
  await sql.query('DELETE FROM settings WHERE key = $1', [key]);
}
