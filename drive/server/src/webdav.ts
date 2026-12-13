import { randomUUID } from 'node:crypto';
import { statfs, writeFile } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from './app.js';
import { Innloggingssperre, sha256, userForAppPassword, userForToken, type UserRow } from './auth.js';
import { HttpError, sendFile, str } from './http.js';
import { rawBody, uploadRaw } from './routes/files.js';
import { synlig } from './laast/index.js';
import { ROOT_ID, baseName, normPath, parentPath, type FileRow } from './store.js';

/**
 * WebDAV på /dav (RFC 4918, klasse 1 og 2). Finder (Gå → Koble til tjener), Windows Utforsker
 * (Tilordne nettverksstasjon) og Filer-appen på iPhone/iPad kan åpne Drive direkte.
 * Innlogging: Basic med brukernavn (eller e-post) og et app-passord fra innstillingene.
 *
 * LOCK er enkel: låsene holdes i minnet og gis tilbake i PROPFIND, men stopper ingen (alle i treet er samme bruker).
 *
 * Låste mapper (laast/) finnes ikke i WebDAV: verken mappa eller det som er i den, heller ikke når den er låst opp i appen.
 */
const PREFIX = '/dav';
const METHODS = ['OPTIONS', 'PROPFIND', 'PROPPATCH', 'MKCOL', 'GET', 'HEAD', 'PUT', 'DELETE', 'COPY', 'MOVE', 'LOCK', 'UNLOCK'];

interface Lock {
  token: string;
  ownerId: string;
  path: string;
  depth: string;
  scope: 'exclusive' | 'shared';
  owner: string;
  expires: number;
}

const esc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

export function hrefFor(path: string, folder: boolean) {
  const enc = path.split('/').map((p) => encodeURIComponent(p)).join('/');
  return `${PREFIX}${enc === '' ? '/' : enc}${folder && path !== '/' ? '/' : ''}`;
}

/** /dav/Dokumenter/rapport.pdf → /Dokumenter/rapport.pdf */
export function davPath(url: string): string {
  let p = url.split('?')[0];
  try {
    p = new URL(p, 'http://x').pathname;
  } catch {
    throw new HttpError(400, 'Ugyldig adresse');
  }
  if (!p.startsWith(PREFIX)) throw new HttpError(502, 'Feil mål');
  const rest = p.slice(PREFIX.length);
  let dec: string;
  try {
    dec = rest.split('/').map((s) => decodeURIComponent(s)).join('/');
  } catch {
    throw new HttpError(400, 'Ugyldig adresse');
  }
  return normPath(dec);
}

async function readText(body: unknown, max = 1024 * 1024): Promise<string> {
  const s = body as Readable | undefined;
  if (!s || typeof (s as Readable).on !== 'function') return '';
  const chunks: Buffer[] = [];
  let n = 0;
  for await (const c of s) {
    n += (c as Buffer).length;
    if (n > max) throw new HttpError(413, 'For stor forespørsel');
    chunks.push(c as Buffer);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function webdav(f: FastifyInstance, app: App) {
  const { store, db } = app.ctx;
  const locks = new Map<string, Lock>();
  const sperre = new Innloggingssperre({ hva: 'WebDAV', logg: (m) => app.ctx.log.warn(m) });

  for (const m of ['PROPFIND', 'PROPPATCH', 'MKCOL', 'COPY', 'MOVE', 'LOCK', 'UNLOCK']) {
    if (!f.supportedMethods.includes(m)) f.addHttpMethod(m, { hasBody: true });
  }

  const lockKey = (ownerId: string, path: string) => `${ownerId}:${path}`;
  const activeLock = (ownerId: string, path: string) => {
    const l = locks.get(lockKey(ownerId, path));
    if (l && l.expires < Date.now()) {
      locks.delete(lockKey(ownerId, path));
      return undefined;
    }
    return l;
  };

  function auth(req: FastifyRequest): UserRow | undefined {
    const h = req.headers.authorization ?? '';
    if (h.startsWith('Bearer ')) return userForToken(db, h.slice(7).trim());
    if (!h.startsWith('Basic ')) return undefined;
    let dec = '';
    try {
      dec = Buffer.from(h.slice(6), 'base64').toString('utf8');
    } catch {
      return undefined;
    }
    const i = dec.indexOf(':');
    if (i < 0) return undefined;
    const login = dec.slice(0, i).trim();
    const pw = dec.slice(i + 1);
    if (sperre.vent(req.ip, login) > 0) return undefined;
    const u = userForAppPassword(db, login, pw);
    if (u) sperre.lyktes(req.ip, login);
    else sperre.feilet(req.ip, login);
    return u;
  }

  const find = (u: UserRow, path: string): FileRow | undefined => {
    if (path === '/') return store.rootRow(u.id);
    const r = store.byPath(u.id, path);
    return r && synlig(store)(r) ? r : undefined;
  };
  const barn = (u: UserRow, row: FileRow) => store.children(u.id, row.id === ROOT_ID ? null : row.id).filter(synlig(store));

  function lockXml(l: Lock) {
    const secs = Math.max(0, Math.round((l.expires - Date.now()) / 1000));
    return `<D:activelock><D:locktype><D:write/></D:locktype><D:lockscope><D:${l.scope}/></D:lockscope><D:depth>${l.depth}</D:depth>${l.owner ? `<D:owner>${l.owner}</D:owner>` : ''}<D:timeout>Second-${secs}</D:timeout><D:locktoken><D:href>${esc(l.token)}</D:href></D:locktoken><D:lockroot><D:href>${esc(hrefFor(l.path, false))}</D:href></D:lockroot></D:activelock>`;
  }

  function propXml(r: FileRow, quota?: { used: number; available: number }) {
    const folder = r.type === 'folder';
    const l = activeLock(r.owner_id, r.path);
    const p = [
      `<D:displayname>${esc(r.id === ROOT_ID ? 'Skjold Drive' : r.name)}</D:displayname>`,
      `<D:resourcetype>${folder ? '<D:collection/>' : ''}</D:resourcetype>`,
      `<D:getlastmodified>${new Date(r.mtime || Date.now()).toUTCString()}</D:getlastmodified>`,
      `<D:creationdate>${new Date(r.created_at || r.mtime || Date.now()).toISOString()}</D:creationdate>`,
      `<D:getetag>"${r.etag}"</D:getetag>`,
      `<D:supportedlock><D:lockentry><D:lockscope><D:exclusive/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry><D:lockentry><D:lockscope><D:shared/></D:lockscope><D:locktype><D:write/></D:locktype></D:lockentry></D:supportedlock>`,
      `<D:lockdiscovery>${l ? lockXml(l) : ''}</D:lockdiscovery>`,
    ];
    if (!folder) {
      p.push(`<D:getcontentlength>${r.size}</D:getcontentlength>`, `<D:getcontenttype>${esc(r.mime ?? 'application/octet-stream')}</D:getcontenttype>`);
    } else if (quota) {
      p.push(`<D:quota-used-bytes>${quota.used}</D:quota-used-bytes>`, `<D:quota-available-bytes>${quota.available}</D:quota-available-bytes>`);
    }
    return `<D:response><D:href>${esc(hrefFor(r.path, folder))}</D:href><D:propstat><D:prop>${p.join('')}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  }

  async function quotaFor(u: UserRow) {
    const used = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, u.id)!.n;
    const disk = await statfs(app.ctx.config.filesDir).catch(() => null);
    const free = disk ? disk.bavail * disk.bsize : 0;
    const quota = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', u.id)?.quota_bytes;
    return { used, available: quota != null ? Math.max(0, Math.min(quota - used, free || Infinity)) : free };
  }

  const multistatus = (reply: FastifyReply, body: string) =>
    reply.code(207).type('application/xml; charset=utf-8').send(`<?xml version="1.0" encoding="utf-8"?>\n<D:multistatus xmlns:D="DAV:">${body}</D:multistatus>`);

  function destination(req: FastifyRequest): string {
    const d = str(req.headers.destination);
    if (!d) throw new HttpError(400, 'Destination mangler');
    let p: string;
    try {
      p = new URL(d, 'http://x').pathname;
    } catch {
      throw new HttpError(400, 'Ugyldig Destination');
    }
    return davPath(p);
  }

  async function handle(req: FastifyRequest, reply: FastifyReply) {
    const method = req.method.toUpperCase();
    reply.header('dav', '1, 2');
    reply.header('ms-author-via', 'DAV');
    if (method === 'OPTIONS') {
      (req.body as Readable | undefined)?.resume?.();
      return reply.code(200).header('allow', METHODS.join(', ')).header('content-length', 0).send();
    }
    const u = auth(req);
    if (!u) {
      (req.body as Readable | undefined)?.resume?.();
      return reply.code(401).header('www-authenticate', 'Basic realm="Skjold Drive", charset="UTF-8"').send('Logg inn med brukernavn og app-passord');
    }
    await store.ensureRoot(u.id);
    const path = davPath(req.url);
    const row = find(u, path);

    switch (method) {
      case 'PROPFIND': {
        await readText(req.body);
        if (!row) return reply.code(404).send();
        const depth = String(req.headers.depth ?? 'infinity');
        const quota = row.type === 'folder' ? await quotaFor(u) : undefined;
        let out = propXml(row, quota);
        if (row.type === 'folder' && depth !== '0') {
          for (const c of barn(u, row)) out += propXml(c, c.type === 'folder' ? quota : undefined);
        }
        return multistatus(reply, out);
      }
      case 'PROPPATCH': {
        const text = await readText(req.body);
        if (!row) return reply.code(404).send();
        // Egenskapene lagres ikke, men vi svarer at de er satt (Windows og Finder setter tider og attributter).
        const ns = new Map<string, string>();
        for (const m of text.matchAll(/xmlns:([\w.-]+)="([^"]*)"/g)) ns.set(m[1], m[2]);
        const props: string[] = [];
        for (const block of text.matchAll(/<(?:[\w.-]+:)?prop(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?prop>/g)) {
          for (const t of block[1].matchAll(/<([\w.-]+:)?([\w.-]+)((?:\s[^>]*?)?)\/?>/g)) {
            if (t[0].startsWith('</')) continue;
            const prefix = t[1]?.slice(0, -1);
            const own = /xmlns="([^"]*)"/.exec(t[3] ?? '')?.[1];
            const uri = own ?? (prefix ? ns.get(prefix) : undefined) ?? 'DAV:';
            props.push(`<x:${t[2]} xmlns:x="${esc(uri)}"/>`);
          }
        }
        return multistatus(reply, `<D:response><D:href>${esc(hrefFor(path, row.type === 'folder'))}</D:href><D:propstat><D:prop>${props.join('')}</D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`);
      }
      case 'MKCOL': {
        const text = await readText(req.body);
        if (text.length) return reply.code(415).send();
        if (row) return reply.code(405).send();
        const parent = find(u, parentPath(path));
        if (!parent || parent.type !== 'folder') return reply.code(409).send();
        await store.mkdir(u.id, path);
        return reply.code(201).send();
      }
      case 'GET':
      case 'HEAD': {
        if (!row) return reply.code(404).send();
        if (row.type === 'folder') {
          const list = barn(u, row);
          const html = `<!doctype html><meta charset="utf-8"><title>Skjold Drive – ${esc(path)}</title><body style="font-family:Sora,sans-serif;background:#0b0b0c;color:#f2f2ee;padding:24px"><h1>${esc(path)}</h1><ul>${list.map((c) => `<li><a style="color:#f0c46a" href="${esc(hrefFor(c.path, c.type === 'folder'))}">${esc(c.name)}${c.type === 'folder' ? '/' : ''}</a></li>`).join('')}</ul></body>`;
          return reply.type('text/html; charset=utf-8').send(method === 'HEAD' ? '' : html);
        }
        // Åpnes /dav i en nettleser, skal en opplastet HTML-fil aldri kjøre skript fra Drive-adressen.
        reply.header('content-security-policy', 'sandbox');
        return sendFile(req, reply, store.abs(u.id, row.path), row.mime ?? 'application/octet-stream', { etag: row.etag, mtime: row.mtime });
      }
      case 'PUT': {
        if (path === '/' || row?.type === 'folder') {
          (req.body as Readable).resume();
          return reply.code(405).send();
        }
        const parent = find(u, parentPath(path));
        if (!parent || parent.type !== 'folder') {
          (req.body as Readable).resume();
          return reply.code(409).send();
        }
        const saved = await uploadRaw(app, req, u.id, path, {});
        reply.header('etag', `"${saved.etag}"`);
        return reply.code(row ? 204 : 201).send();
      }
      case 'DELETE': {
        if (!row) return reply.code(404).send();
        if (row.id === ROOT_ID) return reply.code(403).send();
        await store.trash(u.id, row);
        locks.delete(lockKey(u.id, path));
        return reply.code(204).send();
      }
      case 'COPY':
      case 'MOVE': {
        (req.body as Readable | undefined)?.resume?.();
        if (!row) return reply.code(404).send();
        if (row.id === ROOT_ID) return reply.code(403).send();
        const to = destination(req);
        if (to === path) return reply.code(403).send();
        const overwrite = String(req.headers.overwrite ?? 'T').toUpperCase() !== 'F';
        const exists = find(u, to);
        if (exists && !overwrite) return reply.code(412).send();
        const parent = find(u, parentPath(to));
        if (!parent || parent.type !== 'folder') return reply.code(409).send();
        if (method === 'MOVE') {
          await store.move(u.id, row, to, overwrite);
          const l = locks.get(lockKey(u.id, path));
          if (l) locks.delete(lockKey(u.id, path));
        } else {
          await store.copy(u.id, row, to, u.id, overwrite);
        }
        return reply.code(exists ? 204 : 201).send();
      }
      case 'LOCK': {
        const text = await readText(req.body);
        const timeout = /Second-(\d+)/i.exec(String(req.headers.timeout ?? ''))?.[1];
        const secs = Math.min(Number(timeout ?? 3600) || 3600, 86400);
        const existing = activeLock(u.id, path);
        if (!text.trim()) {
          // Fornying av en lås (If-headeren har tokenet).
          if (!existing) return reply.code(412).send();
          existing.expires = Date.now() + secs * 1000;
          return reply.code(200).type('application/xml; charset=utf-8').send(`<?xml version="1.0" encoding="utf-8"?>\n<D:prop xmlns:D="DAV:"><D:lockdiscovery>${lockXml(existing)}</D:lockdiscovery></D:prop>`);
        }
        let created = false;
        if (!row) {
          // Lås på en fil som ikke finnes: lag en tom fil (slik Finder og Office forventer).
          const parent = find(u, parentPath(path));
          if (!parent || parent.type !== 'folder') return reply.code(409).send();
          const tmp = store.tmpFile();
          await writeFile(tmp, '');
          await store.commit(u.id, path, tmp, { size: 0, etag: sha256('') });
          created = true;
        }
        const ownerXml = /<(?:[\w.-]+:)?owner[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?owner>/.exec(text)?.[1] ?? '';
        const l: Lock = {
          token: `opaquelocktoken:${randomUUID()}`,
          ownerId: u.id,
          path,
          depth: String(req.headers.depth ?? 'infinity') === '0' ? '0' : 'infinity',
          scope: /shared/.test(text) ? 'shared' : 'exclusive',
          owner: ownerXml.replace(/<(\/?)[\w.-]+:/g, '<$1D:').slice(0, 1000),
          expires: Date.now() + secs * 1000,
        };
        // Utløpte låser ryddes her også, ikke bare når stien spørres om igjen (ellers vokser lista i minnet).
        const nå = Date.now();
        for (const [k, x] of locks) if (x.expires < nå) locks.delete(k);
        locks.set(lockKey(u.id, path), l);
        return reply
          .code(created ? 201 : 200)
          .header('lock-token', `<${l.token}>`)
          .type('application/xml; charset=utf-8')
          .send(`<?xml version="1.0" encoding="utf-8"?>\n<D:prop xmlns:D="DAV:"><D:lockdiscovery>${lockXml(l)}</D:lockdiscovery></D:prop>`);
      }
      case 'UNLOCK': {
        (req.body as Readable | undefined)?.resume?.();
        locks.delete(lockKey(u.id, path));
        return reply.code(204).send();
      }
      default:
        return reply.code(405).send();
    }
  }

  void f.register(async (s) => {
    rawBody(s);
    s.setErrorHandler((err: any, _req, reply) => {
      const status = err instanceof HttpError ? err.status : err?.statusCode && err.statusCode < 500 ? err.statusCode : 500;
      if (status >= 500) app.ctx.log.error(err?.stack ?? String(err));
      return reply.code(status).type('text/plain; charset=utf-8').send(err?.message ?? 'Feil');
    });
    for (const url of [PREFIX, `${PREFIX}/*`]) s.route({ method: METHODS, url, exposeHeadRoute: false, handler: handle });
  });
}

export { baseName };
