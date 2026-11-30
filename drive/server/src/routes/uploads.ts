import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { readdir, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Transform, type Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { deviceName, resolveTarget } from '../access.js';
import { HttpError, requireUser, str } from '../http.js';
import { hashFile } from '../store.js';
import { rawBody } from './files.js';

interface UploadRow {
  id: string;
  user_id: string;
  owner_id: string;
  path: string;
  size: number;
  mtime: number | null;
  if_match: string | null;
  conflict: string | null;
  device: string | null;
  created_at: number;
}

/**
 * Store filer i biter: POST /api/uploads → {id, chunk_size}; PUT /api/uploads/:id?offset= med hver bit;
 * GET /api/uploads/:id gir hvor langt vi har kommet (fortsett etter brudd); POST …/finish legger filen på plass.
 * Bitene skrives rett i /filer/.skjold/opplastinger/<id>.
 */
export function uploadRoutes(f: FastifyInstance, app: App) {
  const { db, store, config } = app.ctx;
  const partFile = (id: string) => join(store.skjoldDir, 'opplastinger', id);
  const sizeOf = async (id: string) => (await stat(partFile(id)).catch(() => null))?.size ?? 0;
  const get = (id: string, userId: string) => {
    const u = db.get<UploadRow>('SELECT * FROM uploads WHERE id = ? AND user_id = ?', id, userId);
    if (!u) throw new HttpError(404, 'Opplastingen finnes ikke (eller er utløpt)');
    return u;
  };

  f.post('/api/uploads', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const t = resolveTarget(store, u, b);
    const size = Number(b.size);
    if (!Number.isSafeInteger(size) || size < 0) throw new HttpError(400, 'size må være antall byte');
    const q = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', t.ownerId)?.quota_bytes;
    if (q != null) {
      const used = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, t.ownerId)!.n;
      if (used + size > q) throw new HttpError(507, 'Det er ikke nok lagringsplass igjen');
    }
    const id = randomUUID();
    db.run(
      'INSERT INTO uploads (id, user_id, owner_id, path, size, mtime, if_match, conflict, device, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id, u.id, t.ownerId, t.path, size, Number(b.mtime) || null, str(b.if_match) ?? str(req.headers['if-match']) ?? null,
      str(b.conflict) ?? null, deviceName(req) ?? null, Date.now(),
    );
    await rm(partFile(id), { force: true });
    return { id, chunk_size: config.chunkSize, offset: 0, size };
  });

  f.get('/api/uploads/:id', async (req) => {
    const u = requireUser(req);
    const up = get((req.params as { id: string }).id, u.id);
    return { id: up.id, offset: await sizeOf(up.id), size: up.size, path: up.path };
  });

  f.delete('/api/uploads/:id', async (req) => {
    const u = requireUser(req);
    const up = get((req.params as { id: string }).id, u.id);
    db.run('DELETE FROM uploads WHERE id = ?', up.id);
    await rm(partFile(up.id), { force: true });
    return { ok: true };
  });

  void f.register(async (s) => {
    rawBody(s);
    s.put('/api/uploads/:id', async (req, reply) => {
      const u = requireUser(req);
      const up = get((req.params as { id: string }).id, u.id);
      const have = await sizeOf(up.id);
      const offset = Number((req.query as { offset?: string }).offset ?? have);
      if (offset !== have) {
        // Klienten er ute av takt (f.eks. etter et brudd). Den får vite hvor den skal fortsette.
        (req.body as Readable).resume();
        return reply.code(409).send({ error: `Feil offset. Fortsett fra ${have}.`, offset: have });
      }
      // For mye data: skriv det som får plass, les (og kast) resten, og svar 400 etterpå.
      // (Å avbryte strømmen midt i gjør at svaret aldri kommer fram til klienten.)
      let n = have;
      let over = false;
      const limit = new Transform({
        transform(chunk: Buffer, _e, cb) {
          const room = up.size - n;
          n += chunk.length;
          if (chunk.length > room) {
            over = true;
            return cb(null, room > 0 ? chunk.subarray(0, room) : undefined);
          }
          cb(null, chunk);
        },
      });
      try {
        await pipeline(req.body as Readable, limit, createWriteStream(partFile(up.id), { flags: 'a' }));
      } catch {
        // Brudd underveis: det som kom fram, er lagret. Klienten spør GET /api/uploads/:id og fortsetter.
      }
      if (over) throw new HttpError(400, 'Mer data enn størrelsen som ble oppgitt', { offset: await sizeOf(up.id) });
      return { offset: await sizeOf(up.id), size: up.size };
    });
  });

  f.post('/api/uploads/:id/finish', async (req) => {
    const u = requireUser(req);
    const up = get((req.params as { id: string }).id, u.id);
    const b = (req.body ?? {}) as { sha256?: unknown };
    if (b.sha256 !== undefined && b.sha256 !== null && typeof b.sha256 !== 'string') throw new HttpError(400, 'sha256 må være tekst');
    const have = await sizeOf(up.id);
    if (have !== up.size) throw new HttpError(409, `Opplastingen er ikke ferdig (${have} av ${up.size} byte)`, { offset: have });
    const part = partFile(up.id);
    if (up.size === 0) await writeFile(part, '', { flag: 'a' });
    const etag = await hashFile(part);
    if (typeof b.sha256 === 'string' && b.sha256 && b.sha256.toLowerCase() !== etag) {
      db.run('DELETE FROM uploads WHERE id = ?', up.id);
      await rm(part, { force: true });
      throw new HttpError(400, 'Kontrollsummen stemmer ikke. Last opp filen på nytt.');
    }
    db.run('DELETE FROM uploads WHERE id = ?', up.id);
    const row = await store.commit(up.owner_id, up.path, part, {
      size: up.size, etag, mtime: up.mtime ?? undefined, ifMatch: up.if_match ?? undefined, conflict: up.conflict ?? undefined, device: up.device ?? undefined,
    });
    return store.entry(row, u.id);
  });
}

/** Rydd bort opplastinger som ikke er gjort ferdig på 7 dager. */
export async function cleanUploads(app: App) {
  const { db, store } = app.ctx;
  const old = db.all<{ id: string }>('SELECT id FROM uploads WHERE created_at < ?', Date.now() - 7 * 86400_000);
  for (const o of old) {
    db.run('DELETE FROM uploads WHERE id = ?', o.id);
    await rm(join(store.skjoldDir, 'opplastinger', o.id), { force: true });
  }
  const known = new Set(db.all<{ id: string }>('SELECT id FROM uploads').map((r) => r.id));
  for (const f of await readdir(join(store.skjoldDir, 'opplastinger')).catch(() => [] as string[])) {
    if (!known.has(f)) await rm(join(store.skjoldDir, 'opplastinger', f), { force: true });
  }
}
