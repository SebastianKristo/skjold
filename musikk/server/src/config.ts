import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

export interface AppConfig {
  port: number;
  host: string;
  dataDir: string;
  /** Passordet til admin-brukeren. Brukes første gang, og hver gang det endres i .env. */
  password: string;
  /** Brukernavnet til admin (standard «admin»). */
  adminUser: string;
  /** Mappe med det ferdigbygde web-grensesnittet (valgfritt). */
  webDir?: string;
  yubalUrl?: string;
  ytmusicSearch: boolean;
  publicUrl?: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const dataDir = resolve(env.KLANG_DATA_DIR ?? './data');
  mkdirSync(dataDir, { recursive: true });
  const password = env.KLANG_PASSWORD ?? '';
  return {
    port: Number(env.KLANG_PORT ?? 4747),
    host: env.KLANG_HOST ?? '0.0.0.0',
    dataDir,
    password,
    adminUser: (env.KLANG_ADMIN_USER ?? 'admin').trim() || 'admin',
    webDir: env.KLANG_WEB_DIR ? resolve(env.KLANG_WEB_DIR) : undefined,
    yubalUrl: env.YUBAL_URL?.replace(/\/+$/, '') || undefined,
    ytmusicSearch: (env.KLANG_YTMUSIC_SEARCH ?? 'true') !== 'false',
    publicUrl: env.KLANG_PUBLIC_URL || undefined,
  };
}
