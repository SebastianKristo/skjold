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

export const COOKIE = 'skjold_drive';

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

/**
 * Rutene der økt-tokenet kan stå i adressen (`?t=`): filer og bilder som `<img>`, `<video>` og nedlastingslenker åpner,
 * og som ikke kan sette headere. Bare GET og HEAD. Alt annet må bruke headeren eller cookien, så tokenet ikke havner
 * i logger og historikk for vanlige API-kall.
 */
const MEDIERUTE = /^\/api\/(files\/(download|zip|versions\/[^/]+\/download|[^/]+\/thumbnail)|thumb|disks\/[^/]+\/(download|thumb))$/;
export const tokenIAdressen = (method: string, url: string) =>
  (method === 'GET' || method === 'HEAD') && MEDIERUTE.test(url.split('?')[0]!);

/** Tokenet fra Authorization-headeren, cookien eller ?t= (bare på medierutene over). */
export function tokenFrom(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  if (h?.startsWith('Bearer ')) return h.slice(7).trim();
  if (tokenIAdressen(req.method, req.url)) {
    const t = (req.query as Record<string, string> | undefined)?.t;
    if (typeof t === 'string' && t) return t;
  }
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

export function contentDisposition(name: string, inline: boolean) {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${inline ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Typen en opplastet fil vises med i nettleseren. HTML, SVG og XML (som kan ha XHTML med skript) vises aldri som en
 * side fra vår adresse, bare som tekst.
 */
export function trygInlineType(type: string): string {
  return /^(text\/html|application\/xhtml|image\/svg|text\/xml|application\/xml|application\/[\w.+-]+\+xml|text\/xsl)/i.test(type) ? 'text/plain; charset=utf-8' : type;
}

/** Sender en fil, med støtte for Range, ETag og If-None-Match. */
export function sendFile(
  req: FastifyRequest,
  reply: FastifyReply,
  path: string,
  type: string,
  opts: { cache?: string; name?: string; inline?: boolean; etag?: string; mtime?: number } = {},
) {
  if (!existsSync(path)) throw new HttpError(404, 'Filen finnes ikke');
  const size = statSync(path).size;
  reply.header('content-type', opts.inline ? trygInlineType(type) : type);
  reply.header('accept-ranges', 'bytes');
  reply.header('x-content-type-options', 'nosniff');
  reply.header('cache-control', opts.cache ?? 'private, no-cache');
  if (opts.etag) reply.header('etag', `"${opts.etag}"`);
  if (opts.mtime) reply.header('last-modified', new Date(opts.mtime).toUTCString());
  if (opts.name !== undefined) reply.header('content-disposition', contentDisposition(opts.name, Boolean(opts.inline)));
  if (opts.etag && String(req.headers['if-none-match'] ?? '').replace(/"/g, '') === opts.etag) {
    return reply.code(304).send();
  }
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
    if (req.method === 'HEAD') return reply.send();
    return reply.send(createReadStream(path, { start, end }));
  }
  reply.header('content-length', size);
  if (req.method === 'HEAD') return reply.send();
  return reply.send(createReadStream(path));
}

export function idList(v: unknown): string[] {
  if (!Array.isArray(v)) throw new HttpError(400, 'ids må være en liste');
  if (!v.every((x) => typeof x === 'string' && x.length <= 64)) throw new HttpError(400, 'Ugyldig ID i listen');
  return v as string[];
}

export const str = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
