import type { FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';
import { readdir, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, all, run, get, tx } from '../db.js';
import { notFound, badRequest, HttpError } from '../util/misc.js';
import { sendFileRange } from '../routes/playback.js';
import { run as execute } from '../library/probe.js';
import { admin, adult } from './plusAccess.js';
const base = '/api/media-plus/books';
const mime: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4b: 'audio/mp4',
  m4a: 'audio/mp4',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  epub: '',
  cbz: '',
};
const helper = fileURLToPath(new URL('../../helpers/book.py', import.meta.url));
let busy = 0;
async function read(file: string, index: number) {
  if (busy >= 4) throw new HttpError(429, 'Bokleseren er opptatt');
  busy++;
  try {
    const result = await execute(process.env.SKJOLD_PYTHON || 'python3', [helper, file, String(index)], {
      timeoutMs: 10000,
      maxBuffer: 16000000,
    });
    if (result.code !== 0) throw badRequest('Kan ikke lese denne utgaven');
    return result.stdout;
  } finally {
    busy--;
  }
}
async function root() {
  const dir = process.env.SKJOLD_BOOK_ROOT;
  if (!dir || !path.isAbsolute(dir) || dir === '/') throw badRequest('Angi en egen bokmappe med SKJOLD_BOOK_ROOT');
  const root = await realpath(dir);
  if (root === '/') throw badRequest('Velg en bokmappe');
  return root;
}
export function installBooks(app: FastifyInstance) {
  db.exec(`CREATE TABLE IF NOT EXISTS plus_books(id TEXT PRIMARY KEY,title TEXT,ext TEXT,file TEXT,root TEXT);
 CREATE TABLE IF NOT EXISTS plus_reading(uid TEXT REFERENCES users(id) ON DELETE CASCADE,book TEXT,position REAL,at TEXT,PRIMARY KEY(uid,book));`);
  app.post(base + '/scan', admin, async () => {
    const dir = await root(),
      found: string[] = [];
    async function walk(folder: string, depth: number) {
      if (depth > 20) throw badRequest('For mange mappenivåer');
      for (const entry of await readdir(folder, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || entry.isSymbolicLink()) continue;
        const file = path.join(folder, entry.name);
        if (entry.isDirectory()) await walk(file, depth + 1);
        else if (entry.isFile() && Object.hasOwn(mime, path.extname(file).slice(1).toLowerCase())) found.push(file);
        if (found.length > 50000) throw badRequest('Bokmappen er for stor');
      }
    }
    await walk(dir, 0);
    tx(() => {
      run('DELETE FROM plus_books');
      for (const file of found) {
        const name = path.relative(dir, file),
          ext = path.extname(name);
        run(
          'INSERT INTO plus_books VALUES(?,?,?,?,?)',
          createHash('sha256').update(file).digest('hex'),
          name.slice(0, -ext.length).replaceAll('/', ' · '),
          ext.slice(1).toLowerCase(),
          file,
          dir
        );
      }
    });
    return { count: found.length };
  });
  app.get<{ Querystring: { q?: string; offset?: string } }>(base, async (r) => {
    adult(r);
    const query = String(r.query.q ?? '').slice(0, 120);
    return all(
      `SELECT b.id,b.title,b.ext,coalesce(p.position,0) AS position FROM plus_books b LEFT JOIN plus_reading p ON p.book=b.id AND p.uid=? WHERE b.root=? AND instr(lower(title),lower(?))>0 ORDER BY p.at DESC,title COLLATE NOCASE LIMIT 60 OFFSET ?`,
      r.user.id,
      await root(),
      query,
      Math.max(0, Number(r.query.offset) | 0)
    );
  });
  app.put<{ Params: { id: string }; Body: { position: number } }>(base + '/:id', async (r) => {
    adult(r);
    const pos = r.body?.position;
    if (
      !Number.isFinite(pos) ||
      pos < 0 ||
      pos > 1e7 ||
      !get('SELECT 1 FROM plus_books WHERE id=? AND root=?', r.params.id, await root())
    )
      throw badRequest('Ugyldig bokmerke');
    run('INSERT OR REPLACE INTO plus_reading VALUES(?,?,?,?)', r.user.id, r.params.id, pos, new Date().toISOString());
    return { ok: true };
  });
  app.get<{ Params: { id: string }; Querystring: { page?: string } }>(base + '/:id', async (r, reply) => {
    adult(r);
    const dir = await root(),
      book = get('SELECT * FROM plus_books WHERE id=? AND root=?', r.params.id, dir);
    if (
      !book ||
      !book.file.startsWith(dir + path.sep) ||
      (await realpath(book.file).catch(() => null)) !== book.file ||
      !(await stat(book.file)).isFile()
    )
      throw notFound();
    if (mime[book.ext]) return sendFileRange(r, reply, book.file, mime[book.ext]!);
    const index = Number(r.query.page ?? -1);
    if (!Number.isInteger(index) || index < -1 || index >= 12000) throw badRequest('Ugyldig side');
    const data = await read(book.file, index);
    if (index === -1) return { pages: Number(data.toString()) };
    if (book.ext === 'epub') return JSON.parse(data.toString());
    return reply.type(data[0] === 255 ? 'image/jpeg' : data[0] === 137 ? 'image/png' : 'image/webp').send(data);
  });
}
