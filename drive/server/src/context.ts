import type { AppConfig } from './config.js';
import type { Db } from './db.js';
import type { Store } from './store.js';
import type { Thumbs } from './thumbs.js';

export interface Logger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

/** Alt de ulike delene av serveren trenger, samlet ett sted. */
export interface Ctx {
  db: Db;
  config: AppConfig;
  store: Store;
  thumbs: Thumbs;
  log: Logger;
  /** fetch mot Skjold Cloud og OIDC. Byttes ut i tester ved behov. */
  fetch: typeof fetch;
  /** Hemmelighet for signaturer (delelenker med passord). */
  secret: string;
}
