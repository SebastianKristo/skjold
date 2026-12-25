import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import multipart from '@fastify/multipart';
import sharp from 'sharp';
import pg from 'pg';
import { buildApp, type App } from '../src/app.js';
import { loadConfig, type AppConfig } from '../src/config.js';
import type { Hjelper } from '../src/gammel.js';
import { exiftool } from '../src/media/exif.js';

export interface TestApp extends App {
  dir: string;
  token: string;
  /** Kall API-et som innlogget admin. */
  api(method: string, url: string, body?: unknown, token?: string): Promise<{ status: number; json: any; headers: Record<string, any>; body: string }>;
  upload(file: Buffer, name: string, fields?: Record<string, string>, token?: string): Promise<{ status: number; json: any }>;
  stop(): Promise<void>;
}

/** En server med PGlite i minnet, egen UPLOAD_DIR og uten bakgrunnsarbeidere (testene kjører jobbene selv). */
export async function makeApp(opts: { mlUrl?: string; env?: Record<string, string>; fetch?: typeof fetch; config?: (c: AppConfig) => void; gammelHjelper?: Hjelper } = {}): Promise<TestApp> {
  const dir = mkdtempSync(join(tmpdir(), 'skjold-bilder-test-'));
  const config = loadConfig({
    UPLOAD_DIR: join(dir, 'upload'),
    ML_URL: opts.mlUrl ?? '',
    START_WORKER: 'false',
    DATABASE_URL: process.env.TEST_DATABASE_URL ?? '',
    ...opts.env,
  });
  opts.config?.(config);
  if (process.env.TEST_DATABASE_URL) {
    // Mot ekte Postgres deler testene database: start med tomme tabeller.
    const c = new pg.Client({ connectionString: process.env.TEST_DATABASE_URL });
    await c.connect();
    await c.query(`TRUNCATE users, assets, albums, people, faces, tags, jobs, libraries, shared_links, settings, oidc_states CASCADE`).catch(() => {});
    await c.end();
  }
  const app = await buildApp({ config, fetch: opts.fetch, gammelHjelper: opts.gammelHjelper });
  const t: TestApp = Object.assign(app, {
    dir,
    token: '',
    async api(method: string, url: string, body?: unknown, token?: string) {
      const r = await app.f.inject({
        method: method as any,
        url,
        headers: { ...(token ?? t.token ? { authorization: `Bearer ${token ?? t.token}` } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
        payload: body !== undefined ? JSON.stringify(body) : undefined,
      });
      let json: any = null;
      try {
        json = r.json();
      } catch {
        /* ikke JSON */
      }
      return { status: r.statusCode, json, headers: r.headers, body: r.body };
    },
    async upload(file: Buffer, name: string, fields: Record<string, string> = {}, token?: string) {
      const boundary = '----skjoldtest' + Math.random().toString(16).slice(2);
      const parts: Buffer[] = [];
      for (const [k, v] of Object.entries(fields)) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
      parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${name}"\r\nContent-Type: application/octet-stream\r\n\r\n`), file, Buffer.from(`\r\n--${boundary}--\r\n`));
      const r = await app.f.inject({
        method: 'POST',
        url: '/api/assets',
        headers: { authorization: `Bearer ${token ?? t.token}`, 'content-type': `multipart/form-data; boundary=${boundary}` },
        payload: Buffer.concat(parts),
      });
      return { status: r.statusCode, json: r.json() };
    },
    async stop() {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    },
  });
  return t;
}

/** Lag admin og logg inn. */
export async function setupAdmin(t: TestApp, email = 'admin@eksempel.no', password = 'hemmelig-passord') {
  const r = await t.api('POST', '/api/setup', { email, name: 'Admin', password });
  t.token = r.json.token;
  return r.json;
}

export interface ImageOpts {
  color?: { r: number; g: number; b: number };
  width?: number;
  height?: number;
  date?: string; // «2024:07:14 12:00:00»
  gps?: { lat: number; lon: number };
  make?: string;
  model?: string;
  /** Et tall som gjør filen unik (en piksel endres). */
  seed?: number;
}

/** Lager et JPEG-bilde med EXIF (dato, GPS, kamera). */
export async function makeImage(dir: string, name: string, o: ImageOpts = {}): Promise<string> {
  const path = join(dir, name);
  const w = o.width ?? 640;
  const h = o.height ?? 480;
  const c = o.color ?? { r: 200, g: 40, b: 40 };
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    raw[i * 3] = c.r;
    raw[i * 3 + 1] = c.g;
    raw[i * 3 + 2] = c.b;
  }
  const s = o.seed ?? Math.floor(Math.random() * 1e6);
  for (let k = 0; k < 8; k++) raw[((s * 7919 + k * 104729) % (w * h)) * 3] = (s + k) % 256;
  await sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toFile(path);
  const tags: Record<string, unknown> = {};
  if (o.date) {
    tags.DateTimeOriginal = o.date;
    tags.CreateDate = o.date;
  }
  if (o.gps) {
    tags.GPSLatitude = Math.abs(o.gps.lat);
    tags.GPSLatitudeRef = o.gps.lat >= 0 ? 'N' : 'S';
    tags.GPSLongitude = Math.abs(o.gps.lon);
    tags.GPSLongitudeRef = o.gps.lon >= 0 ? 'E' : 'W';
  }
  if (o.make) tags.Make = o.make;
  if (o.model) tags.Model = o.model;
  if (Object.keys(tags).length) await exiftool().write(path, tags as any, { writeArgs: ['-overwrite_original'] });
  return path;
}

/**
 * Falsk ML-tjeneste. Innebyggingene bestemmes av fargen i bildet, så testene vet hva som er likt:
 * rødt → person A / «rød», blått → person B / «blå». Hvert bilde har ett ansikt midt i.
 */
export async function fakeMl(): Promise<{ url: string; calls: string[]; close(): Promise<void> }> {
  const f: FastifyInstance = Fastify();
  await f.register(multipart);
  const calls: string[] = [];
  const dims = 512;
  const basis = (i: number, noise = 0) => Array.from({ length: dims }, (_, k) => (k === i ? 1 : 0) + (noise ? Math.sin(k * 13.37 + noise) * 0.02 : 0));
  const colorOf = async (buf: Buffer) => {
    const st = await sharp(buf).stats();
    const [r, g, b] = st.channels.map((c) => c.mean);
    return r >= g && r >= b ? 0 : b >= g ? 1 : 2;
  };
  const read = async (req: any): Promise<Buffer> => {
    const file = await req.file();
    if (file.fieldname !== 'image') throw new Error('feltet skal hete image');
    return file.toBuffer();
  };
  f.post('/faces', async (req) => {
    calls.push('faces');
    const buf = await read(req);
    const c = await colorOf(buf);
    const meta = await sharp(buf).metadata();
    return { faces: [{ box: [0.3, 0.2, 0.6, 0.7], score: 0.95, embedding: basis(c, (meta.width ?? 1) + calls.length) }] };
  });
  f.post('/objects', async (req) => {
    calls.push('objects');
    const c = await colorOf(await read(req));
    return { objects: [{ label_en: c === 0 ? 'dog' : 'boat', label: c === 0 ? 'hund' : 'båt', score: 0.9, box: [0.1, 0.1, 0.9, 0.9] }] };
  });
  f.post('/clip/image', async (req) => {
    calls.push('clip/image');
    const c = await colorOf(await read(req));
    return { embedding: basis(c).slice(0, 8) };
  });
  f.post('/clip/text', async (req) => {
    calls.push('clip/text');
    const text = String((req.body as { text?: string }).text ?? '');
    const i = /rød|red/i.test(text) ? 0 : /blå|blue/i.test(text) ? 1 : 2;
    return { embedding: basis(i).slice(0, 8) };
  });
  f.get('/health', async () => ({ ok: true, models: { faces: 'falsk', objects: 'falsk', clip: 'falsk' } }));
  await f.listen({ port: 0, host: '127.0.0.1' });
  const addr = f.server.address() as { port: number };
  return { url: `http://127.0.0.1:${addr.port}`, calls, close: () => f.close() };
}
