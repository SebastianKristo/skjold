/**
 * API for lydbøker og e-bøker (/api/books/…). Alt krever innlogging (samme token som resten av API-et, også som
 * ?t= i adressen for lyd, bilder og leseren). Filer sendes med Range-støtte, så spoling og nedlasting kan fortsette.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { HttpError } from '../types.js';
import type { UserRow } from '../db.js';
import { isAbsId, type AbsUpstream } from './abs.js';
import type { Books } from './library.js';
import { readerPage } from './reader.js';
import { ZipFile } from './zip.js';
import { publicAudioBook, publicEBook, type AudioBook } from './types.js';

export interface BooksContext {
  books: Books;
  me: (req: FastifyRequest) => UserRow;
  requireAdmin: (req: FastifyRequest) => void;
  /** Byttes ut i tester (Audiobookshelf). */
  fetch?: typeof fetch;
  /** Serveren er en del av Skjold OS: der velges mappene i oppsettet, ikke med miljøvariabler. */
  skjoldOs?: boolean;
}

const EBOOK_MIME = { epub: 'application/epub+zip', pdf: 'application/pdf', cbz: 'application/vnd.comicbook+zip' } as const;
const IMG_MIME: Record<string, string> = { png: 'image/png', webp: 'image/webp', gif: 'image/gif', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const imgType = (name: string) => IMG_MIME[(/\.([a-z]+)$/i.exec(name)?.[1] ?? 'jpg').toLowerCase()] ?? 'image/jpeg';
/** Trygt filnavn til Content-Disposition (ASCII), med UTF-8-navnet ved siden av. */
function disposition(kind: 'inline' | 'attachment', name: string) {
  const ascii = name.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/["\\;]/g, '').trim() || 'bok';
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Send en fil fra disken med Range-støtte. */
export function sendLocal(req: FastifyRequest, reply: FastifyReply, path: string, type: string, opts: { download?: string; cache?: string } = {}) {
  const { size } = statSync(path);
  reply.header('accept-ranges', 'bytes').header('content-type', type).header('cache-control', opts.cache ?? 'private, max-age=3600');
  if (opts.download) reply.header('content-disposition', disposition('attachment', opts.download));
  const range = String(req.headers.range ?? '');
  const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
  if (range && m && (m[1] || m[2])) {
    let start: number;
    let end: number;
    if (m[1]) {
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    } else {
      start = Math.max(0, size - Number(m[2]));
      end = size - 1;
    }
    if (start >= size || start > end) {
      reply.status(416).header('content-range', `bytes */${size}`);
      return reply.send();
    }
    reply.status(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', String(end - start + 1));
    return reply.send(createReadStream(path, { start, end }));
  }
  reply.header('content-length', String(size));
  return reply.send(createReadStream(path));
}

/** Videresend fra Audiobookshelf med Range, så spoling virker. Tokenet blir på serveren. */
async function proxy(req: FastifyRequest, reply: FastifyReply, up: AbsUpstream, fetchImpl: typeof fetch, cache = 'no-store') {
  const headers: Record<string, string> = { ...up.headers };
  if (req.headers.range) headers.Range = String(req.headers.range);
  const ctrl = new AbortController();
  req.raw.on('close', () => ctrl.abort());
  let res: Response;
  try {
    res = await fetchImpl(up.url, { headers, signal: ctrl.signal });
  } catch (err) {
    throw new HttpError(502, `Fikk ikke kontakt med Audiobookshelf: ${(err as Error).message}`);
  }
  if (!res.ok && res.status !== 206) throw new HttpError(res.status === 404 ? 404 : 502, `Audiobookshelf svarte ${res.status}`);
  reply.status(res.status);
  for (const h of ['content-type', 'content-length', 'content-range', 'last-modified', 'etag']) {
    const v = res.headers.get(h);
    if (v) reply.header(h, v);
  }
  reply.header('accept-ranges', 'bytes').header('cache-control', cache);
  return reply.send(res.body ? Readable.fromWeb(res.body as import('node:stream/web').ReadableStream) : null);
}

const lib = createRequire(import.meta.url);
/** epub.js og JSZip til leseren (fra node_modules, så leseren virker uten nett). */
const ASSETS: Record<string, () => string> = {
  'epub.js': () => lib.resolve('epubjs/dist/epub.min.js'),
  'jszip.js': () => lib.resolve('jszip/dist/jszip.min.js'),
};

export function registerBooks(app: FastifyInstance, ctx: BooksContext) {
  const { books, me, requireAdmin } = ctx;
  const fetchImpl = ctx.fetch ?? fetch;

  const audioOr404 = async (id: string): Promise<AudioBook> => {
    let b: AudioBook | undefined;
    try {
      b = await books.audiobook(id);
    } catch (err) {
      throw new HttpError(424, (err as Error).message);
    }
    if (!b) throw new HttpError(404, 'Fant ikke lydboka');
    return b;
  };
  const ebookOr404 = (id: string) => {
    const b = books.ebook(id);
    if (!b) throw new HttpError(404, 'Fant ikke e-boka');
    return b;
  };
  const kindOf = (id: string): 'lydbok' | 'ebok' | null =>
    books.audiobooks().some((b) => b.id === id) ? 'lydbok' : books.ebooks().some((b) => b.id === id) ? 'ebok' : null;

  /** Spill av del n av en lydbok (også brukt av /api/stream/bok:<id>:<n>, som Lyrion og Chromecast henter). */
  async function streamPart(req: FastifyRequest, reply: FastifyReply, id: string, n: number, dl = false) {
    const b = await audioOr404(id);
    const part = b.parts[n];
    if (!part) throw new HttpError(404, 'Fant ikke delen');
    const name = `${b.title}${b.parts.length > 1 ? ` (${n + 1})` : ''}.${part.ext}`;
    if (b.source === 'audiobookshelf') {
      const c = books.absClient();
      if (!c || !part.absIno) throw new HttpError(424, 'Audiobookshelf er ikke satt opp');
      if (dl) reply.header('content-disposition', disposition('attachment', name));
      return proxy(req, reply, c.partStream(id, part.absIno), fetchImpl);
    }
    const path = part.file ? books.localFile('lydbok', part.file) : null;
    if (!path) throw new HttpError(404, 'Fant ikke lydfila');
    return sendLocal(req, reply, path, part.mime, { download: dl ? name : undefined });
  }

  app.get('/api/books', async (req) => {
    await books.ensureFresh();
    const u = me(req);
    const progress = books.progress(u.id);
    return {
      configured: { audio: Boolean(books.audioDir), ebook: Boolean(books.ebookDir), audiobookshelf: Boolean(books.absClient()) },
      skjoldOs: Boolean(ctx.skjoldOs),
      scanning: books.isScanning,
      scannedAt: books.scannedAt,
      error: u.role === 'admin' ? books.absError : null,
      audiobooks: books.audiobooks().map((b) => publicAudioBook(b, false)),
      ebooks: books.ebooks().map(publicEBook),
      progress,
    };
  });

  app.post('/api/books/scan', async (req) => {
    requireAdmin(req);
    return books.scan();
  });

  app.get('/api/books/settings', async (req) => {
    requireAdmin(req);
    const abs = books.absSettings();
    return { audioDir: books.audioDir ?? null, ebookDir: books.ebookDir ?? null, absUrl: abs.url || null, absToken: Boolean(abs.token), skjoldOs: Boolean(ctx.skjoldOs) };
  });

  app.put('/api/books/settings', async (req) => {
    requireAdmin(req);
    const b = (req.body ?? {}) as { absUrl?: string; absToken?: string };
    if (b.absUrl !== undefined && b.absUrl.trim() && !/^https?:\/\/[^\s]+$/i.test(b.absUrl.trim())) throw new HttpError(400, 'Adressen må starte med http:// eller https://');
    books.setAbs(b.absUrl, b.absToken);
    const c = books.absClient();
    const test = c ? await c.test() : null;
    if (test?.ok) void books.scan().catch(() => undefined);
    return { ok: true, audiobookshelf: test };
  });

  app.get('/api/books/audio/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    const b = await audioOr404(id);
    return { ...publicAudioBook(b), progress: books.progress(me(req).id)[id] ?? null };
  });

  app.get('/api/books/audio/:id/part/:n', async (req, reply) => {
    const p = req.params as { id: string; n: string };
    const n = Number(p.n);
    if (!Number.isInteger(n) || n < 0) throw new HttpError(400, 'Ugyldig del');
    return streamPart(req, reply, p.id, n, Boolean((req.query as Record<string, string>).dl));
  });

  app.get('/api/books/ebook/:id', async (req) => {
    const id = (req.params as { id: string }).id;
    const b = ebookOr404(id);
    return { ...publicEBook(b), progress: books.progress(me(req).id)[id] ?? null };
  });

  app.get('/api/books/ebook/:id/file', async (req, reply) => {
    const b = ebookOr404((req.params as { id: string }).id);
    const dl = Boolean((req.query as Record<string, string>).dl);
    const name = `${b.title}.${b.format}`;
    if (b.source === 'audiobookshelf') {
      const c = books.absClient();
      if (!c) throw new HttpError(424, 'Audiobookshelf er ikke satt opp');
      if (dl) reply.header('content-disposition', disposition('attachment', name));
      return proxy(req, reply, c.ebook(b.id), fetchImpl);
    }
    const path = b.file ? books.localFile('ebok', b.file) : null;
    if (!path) throw new HttpError(404, 'Fant ikke fila');
    return sendLocal(req, reply, path, EBOOK_MIME[b.format], { download: dl ? name : undefined });
  });

  // Tegneserier (CBZ): én side om gangen, så hele arkivet ikke må lastes ned for å lese.
  app.get('/api/books/ebook/:id/page/:n', async (req, reply) => {
    const p = req.params as { id: string; n: string };
    const b = ebookOr404(p.id);
    const n = Number(p.n);
    if (b.format !== 'cbz' || !b.pages || !b.file) throw new HttpError(404, 'Bare tegneserier (CBZ) har sider');
    if (!Number.isInteger(n) || n < 0 || n >= b.pages.length) throw new HttpError(404, 'Fant ikke siden');
    const path = books.localFile('ebok', b.file);
    if (!path) throw new HttpError(404, 'Fant ikke fila');
    const zip = await ZipFile.open(path);
    try {
      const entry = zip.find(b.pages[n]);
      if (!entry) throw new HttpError(404, 'Fant ikke siden');
      reply.header('content-type', imgType(entry.name)).header('cache-control', 'private, max-age=86400');
      return reply.send(await zip.read(entry));
    } finally {
      await zip.close();
    }
  });

  app.get('/api/books/:id/cover', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const b = books.audiobooks().find((x) => x.id === id) ?? books.ebook(id);
    if (!b?.cover) throw new HttpError(404, 'Ingen omslag');
    if (b.cover === 'abs' && isAbsId(id)) {
      const c = books.absClient();
      if (!c) throw new HttpError(404, 'Ingen omslag');
      return proxy(req, reply, c.cover(id), fetchImpl, 'private, max-age=604800');
    }
    if (b.cover.startsWith('ut:')) {
      const name = b.cover.slice(3);
      if (!/^[\w.-]+$/.test(name)) throw new HttpError(404, 'Ingen omslag');
      const path = join(books.coverDir, name);
      if (!existsSync(path)) throw new HttpError(404, 'Ingen omslag');
      return sendLocal(req, reply, path, imgType(name), { cache: 'private, max-age=604800' });
    }
    if (b.cover.startsWith('fil:')) {
      const path = books.localFile(b.kind, b.cover.slice(4));
      if (!path) throw new HttpError(404, 'Ingen omslag');
      return sendLocal(req, reply, path, imgType(path), { cache: 'private, max-age=604800' });
    }
    throw new HttpError(404, 'Ingen omslag');
  });

  app.put('/api/books/:id/progress', async (req) => {
    const id = (req.params as { id: string }).id;
    const kind = kindOf(id);
    if (!kind) throw new HttpError(404, 'Fant ikke boka');
    const b = (req.body ?? {}) as { positionSec?: unknown; durationSec?: unknown; cfi?: unknown; percent?: unknown; completed?: unknown };
    const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    if (num(b.positionSec) === undefined && typeof b.cfi !== 'string' && num(b.percent) === undefined && typeof b.completed !== 'boolean') {
      throw new HttpError(400, 'positionSec, cfi, percent eller completed må være med');
    }
    return books.saveProgress(me(req).id, id, kind, {
      positionSec: num(b.positionSec), durationSec: num(b.durationSec), cfi: typeof b.cfi === 'string' ? b.cfi : undefined,
      percent: num(b.percent), completed: typeof b.completed === 'boolean' ? b.completed : undefined,
    });
  });

  app.delete('/api/books/:id/progress', async (req) => {
    books.clearProgress(me(req).id, (req.params as { id: string }).id);
    return { ok: true };
  });

  // Leseren (EPUB og CBZ) som egen side: i en iframe på web, og i nettleservinduet i appen på iPhone og Android.
  app.get('/api/books/ebook/:id/read', async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const b = ebookOr404(id);
    if (b.format === 'pdf') throw new HttpError(400, 'PDF åpnes direkte (/file)');
    const p = books.progress(me(req).id)[id];
    reply.header('content-type', 'text/html; charset=utf-8').header('cache-control', 'no-store');
    reply.header('content-security-policy', "default-src 'self' blob: data:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' blob: data:; frame-ancestors *");
    return readerPage({ id, title: b.title, author: b.author, format: b.format, pageCount: b.pageCount ?? 0, cfi: p?.cfi ?? null, percent: p?.percent ?? 0 });
  });

  app.get('/api/books/reader/:file', async (req, reply) => {
    const f = ASSETS[(req.params as { file: string }).file];
    if (!f) throw new HttpError(404, 'Fant ikke');
    return sendLocal(req, reply, f(), 'text/javascript; charset=utf-8', { cache: 'private, max-age=86400' });
  });

  return { streamPart };
}
