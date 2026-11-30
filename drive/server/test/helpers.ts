import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp, type App } from '../src/app.js';
import type { CloudOptions } from '../src/cloud.js';
import type { SmbKlient } from '../src/smb/klient.js';
import { loadConfig } from '../src/config.js';

export interface TestApp {
  app: App;
  dir: string;
  token: string;
  /** JSON-kall. `token` = '' gir et kall uten innlogging. */
  api(method: string, url: string, body?: unknown, token?: string, headers?: Record<string, string>): Promise<{ status: number; json: any; headers: Record<string, any>; body: string }>;
  /** Rå opplasting (PUT med bytes). */
  put(url: string, data: string | Buffer, headers?: Record<string, string>, token?: string): Promise<{ status: number; json: any; headers: Record<string, any> }>;
  stop(): Promise<void>;
}

/** En server med egne, tomme mapper for data og filer. Samme `dir` igjen gir «samme server etter omstart». */
export async function makeApp(opts: { env?: Record<string, string>; dir?: string; cloud?: CloudOptions; keep?: boolean; smbKlient?: SmbKlient } = {}): Promise<TestApp> {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'skjold-drive-'));
  const config = loadConfig({
    DATA_DIR: join(dir, 'data'),
    FILES_DIR: join(dir, 'filer'),
    BACKGROUND: 'false',
    WATCH: 'false',
    SKJOLD_CLOUD_URL: 'http://127.0.0.1:9',
    SKJOLD_LOCAL_URL: 'http://192.168.1.20:8484',
    LONG_POLL_MS: '3000',
    CHUNK_SIZE: '4096',
    ...opts.env,
  });
  const app = await buildApp({ config, smbKlient: opts.smbKlient, cloud: opts.cloud ?? { schedule: () => () => undefined, spawn: () => ({ on: () => undefined, kill: () => undefined }) } });
  await app.cloudReady;
  const t: TestApp = {
    app,
    dir,
    token: '',
    async api(method, url, body, token, headers = {}) {
      const tok = token ?? t.token;
      const r = await app.f.inject({
        method: method as any,
        url,
        headers: { ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...headers },
        ...(body !== undefined ? { payload: body as any } : {}),
      });
      let json: any;
      try {
        json = r.json();
      } catch {
        json = undefined;
      }
      return { status: r.statusCode, json, headers: r.headers, body: r.body };
    },
    async put(url, data, headers = {}, token) {
      const tok = token ?? t.token;
      const r = await app.f.inject({
        method: 'PUT',
        url,
        headers: { 'content-type': 'application/octet-stream', ...(tok ? { authorization: `Bearer ${tok}` } : {}), ...headers },
        payload: typeof data === 'string' ? Buffer.from(data) : data,
      });
      let json: any;
      try {
        json = r.json();
      } catch {
        json = undefined;
      }
      return { status: r.statusCode, json, headers: r.headers };
    },
    async stop() {
      await app.close();
      if (!opts.keep && !opts.dir) rmSync(dir, { recursive: true, force: true });
    },
  };
  return t;
}

export async function setupAdmin(t: TestApp, username = 'kari', password = 'hemmelig-passord') {
  const r = await t.api('POST', '/api/setup', { username, email: `${username}@eksempel.no`, password, name: 'Kari Nordmann' }, '');
  if (r.status !== 200) throw new Error(`oppsett feilet: ${r.status} ${JSON.stringify(r.json)}`);
  t.token = r.json.token;
  return r.json;
}

/** Lag en vanlig bruker (som admin) og logg inn som den. Gir tokenet. */
export async function addUser(t: TestApp, username: string, password = 'annet-passord') {
  const c = await t.api('POST', '/api/admin/users', { username, email: `${username}@eksempel.no`, name: username, password });
  if (c.status !== 200) throw new Error(`ny bruker feilet: ${c.status} ${JSON.stringify(c.json)}`);
  const l = await t.api('POST', '/api/auth/login', { username, password }, '');
  return { token: l.json.token as string, user: c.json };
}

export const enc = encodeURIComponent;
