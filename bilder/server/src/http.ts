import { createReadStream, existsSync, statSync } from 'node:fs';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRow } from './auth.js';

export class HttpError extends Error {
  constructor(readonly status: number, message: string, readonly extra?: Record<string, unknown>) {
    super(message);
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    user?: UserRow;
    token?: string;
  }
}

export function requireUser(req: FastifyRequest): UserRow {
  if (!req.user) throw new HttpError(401, 'Du må logge inn');
  return req.user;
}

export function requireAdmin(req: FastifyRequest): UserRow {
  const u = requireUser(req);
  if (u.role !== 'admin') throw new HttpError(403, 'Bare for administratorer');
  return u;
}

export const COOKIE = 'skjold_bilder';

export function parseCookies(h: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (h ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      try {
        out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        /* ugyldig cookie */
      }
    }
  }
  return out;
}

/** Tokenet fra Authorization-headeren, cookien eller ?t= (for <img>/<video> som ikke kan sette headere). */
export function tokenFrom(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7).trim();
  const t = (req.query as Record<string, string> | undefined)?.t;
  if (typeof t === 'string' && t) return t;
  return parseCookies(req.headers.cookie)[COOKIE];
}

export function sessionCookie(token: string, secure: boolean, maxAgeDays = 365): string {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeDays * 86400}${secure ? '; Secure' : ''}`;
}

export const clearCookie = (secure: boolean) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? '; Secure' : ''}`;

/** Den offentlige adressen: PUBLIC_URL, ellers fra forespørselen (bak en proxy med X-Forwarded-*). */
export function baseUrl(req: FastifyRequest, publicUrl?: string): string {
  if (publicUrl) return publicUrl;
  const proto = String(req.headers['x-forwarded-proto'] ?? req.protocol ?? 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? 'localhost').split(',')[0].trim();
  return `${proto}://${host}`;
}

/**
 * Typen en fil sendes med. Typen kan komme fra innholdet (exiftool), så en «.jpg» med HTML eller SVG inni skal aldri
 * vises som en side fra vår adresse: bare bilder, video og lyd sendes med sin type, resten som nedlasting.
 */
export function trygMediaType(type: string): string {
  const t = String(type ?? '').toLowerCase();
  if (/^image\/svg/.test(t) || /xml|html|javascript/.test(t)) return 'application/octet-stream';
  if (/^(image|video|audio)\/[\w.+-]+$/.test(t)) return t;
  return 'application/octet-stream';
}

/** Sender en fil, med støtte for Range (video i nettleseren og på iPhone trenger det). */
export function sendFile(req: FastifyRequest, reply: FastifyReply, path: string, type: string, opts: { cache?: string; download?: string } = {}) {
  if (!existsSync(path)) throw new HttpError(404, 'Filen finnes ikke');
  const st = statSync(path);
  const size = st.size;
  // ETag og Last-Modified: nettleseren og appene kan spørre «er den endret?» og få 304 i stedet for hele filen.
  const etag = `W/"${size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
  reply.header('content-type', trygMediaType(type));
  reply.header('x-content-type-options', 'nosniff');
  reply.header('accept-ranges', 'bytes');
  reply.header('cache-control', opts.cache ?? 'private, max-age=86400');
  reply.header('etag', etag);
  reply.header('last-modified', st.mtime.toUTCString());
  if (opts.download) reply.header('content-disposition', `attachment; filename*=UTF-8''${encodeURIComponent(opts.download)}`);
  const inm = req.headers['if-none-match'];
  if (inm && String(inm).split(',').some((t) => t.trim() === etag || t.trim() === '*')) return reply.code(304).send();
  const range = req.headers.range;
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (m && (m[1] || m[2])) {
    let start = m[1] ? Number(m[1]) : size - Number(m[2]);
    let end = m[1] && m[2] ? Number(m[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end || start >= size) {
      reply.code(416).header('content-range', `bytes */${size}`);
      return reply.send();
    }
    reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`).header('content-length', end - start + 1);
    return reply.send(createReadStream(path, { start, end }));
  }
  reply.header('content-length', size);
  return reply.send(createReadStream(path));
}

export const isUuid = (s: unknown): s is string => typeof s === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

export function uuidList(v: unknown): string[] {
  if (!Array.isArray(v)) throw new HttpError(400, 'ids må være en liste');
  const ids = v.filter(isUuid);
  if (ids.length !== v.length) throw new HttpError(400, 'Ugyldig ID i listen');
  return ids;
}

export function needUuid(v: unknown, what = 'ID'): string {
  if (!isUuid(v)) throw new HttpError(404, `Ugyldig ${what}`);
  return v;
}
