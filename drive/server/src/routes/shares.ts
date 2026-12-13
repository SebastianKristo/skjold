import { randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { App } from '../app.js';
import { eierAktiv, resolveRow } from '../access.js';
import { hashPassword, publicUser, randomKey, safeEqual, shareAccess, verifyPassword, Innloggingssperre, sperretMelding, type UserRow } from '../auth.js';
import { HttpError, baseUrl, requireUser, sendFile, str } from '../http.js';
import { ROOT_ID, freeName, isHidden, joinPath, normPath, parentPath, type Entry, type FileRow } from '../store.js';
import { rawBody, sendZip, sortRows, uploadRaw } from './files.js';
import type { InvitasjonRow } from '../gjest.js';
import { ikkeLaastDeling, synlig } from '../laast/index.js';

export interface ShareRow {
  id: string;
  file_id: string;
  owner_id: string;
  kind: 'link' | 'user';
  token: string | null;
  user_id: string | null;
  /** 'commenter' («Kan kommentere») er som 'viewer' i Drive, men kan kommentere i Skjold Kontor. */
  role: 'viewer' | 'commenter' | 'editor';
  password_hash: string | null;
  expires_at: number | null;
  allow_upload: number;
  created_at: number;
  /** Delingen styres av en bolig (bolig.ts). */
  bolig_id?: string | null;
  /** Lenken hører til en invitasjon på e-post (gjest.ts) og krever gjesteøkt. */
  invitasjon_id?: string | null;
}

function parseExpiry(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Date.parse(String(v));
  if (!Number.isFinite(n)) throw new HttpError(400, 'Ugyldig utløpsdato');
  return n;
}

/** Delinger: lenker (med valgfritt passord, utløp og opplasting) og deling med andre brukere på serveren. */
export class Shares {
  constructor(private app: App) {}

  url(req: FastifyRequest, token: string) {
    return `${this.app.ctx.config.publicUrl ?? this.app.cloud.publicUrl() ?? baseUrl(req)}/s/${token}`;
  }

  view(s: ShareRow, req: FastifyRequest) {
    const { db } = this.app.ctx;
    const user = s.user_id ? db.get<UserRow>('SELECT * FROM users WHERE id = ?', s.user_id) : undefined;
    return {
      id: s.id,
      file_id: s.file_id,
      kind: s.kind,
      role: s.role,
      token: s.token,
      url: s.token ? this.url(req, s.token) : null,
      user: user ? publicUser(user) : null,
      has_password: Boolean(s.password_hash),
      expires_at: s.expires_at,
      allow_upload: Boolean(s.allow_upload),
      created_at: s.created_at,
      bolig_id: s.bolig_id ?? null,
      invitasjon: Boolean(s.invitasjon_id),
    };
  }

  list(fileId: string, req: FastifyRequest) {
    return this.app.ctx.db.all<ShareRow>('SELECT * FROM shares WHERE file_id = ? ORDER BY created_at', fileId).map((s) => this.view(s, req));
  }
}

export function shareRoutes(f: FastifyInstance, app: App) {
  const { db, store, thumbs, secret } = app.ctx;
  const sperre = new Innloggingssperre({ hva: 'delelenke', logg: (m) => app.ctx.log.warn(m) });

  const own = (u: UserRow, id: string) => {
    const s = db.get<ShareRow>('SELECT * FROM shares WHERE id = ? AND owner_id = ?', id, u.id);
    if (!s) throw new HttpError(404, 'Delingen finnes ikke');
    return s;
  };

  f.post('/api/shares', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Record<string, unknown>;
    const row = resolveRow(store, u, b);
    if (row.id === ROOT_ID) throw new HttpError(400, 'Du kan ikke dele hele Min Drive. Del en mappe.');
    if (row.owner_id !== u.id) throw new HttpError(403, 'Bare eieren kan dele');
    // Låste mapper deles aldri (heller ikke mapper med en låst mappe i seg).
    ikkeLaastDeling(store, row);
    const role = b.role === 'editor' ? 'editor' : b.role === 'commenter' ? 'commenter' : 'viewer';
    const now = Date.now();
    const id = randomUUID();
    if (b.kind === 'user') {
      const key = str(b.user_id) ?? str(b.email) ?? str(b.username);
      const other = key ? db.get<UserRow>('SELECT * FROM users WHERE (id = ? OR lower(email) = lower(?) OR username = ?) AND disabled = 0', key, key, key.toLowerCase()) : undefined;
      if (!other) throw new HttpError(404, 'Fant ingen bruker med det navnet eller den e-posten på denne serveren');
      if (other.id === u.id) throw new HttpError(400, 'Du eier allerede filen');
      const existing = db.get<ShareRow>(`SELECT * FROM shares WHERE file_id = ? AND kind = 'user' AND user_id = ?`, row.id, other.id);
      if (existing) {
        db.run('UPDATE shares SET role = ? WHERE id = ?', role, existing.id);
        return app.shares.view({ ...existing, role }, req);
      }
      db.run(
        `INSERT INTO shares (id, file_id, owner_id, kind, user_id, role, expires_at, created_at) VALUES (?, ?, ?, 'user', ?, ?, ?, ?)`,
        id, row.id, u.id, other.id, role, parseExpiry(b.expires_at), now,
      );
    } else {
      const pw = str(b.password);
      db.run(
        `INSERT INTO shares (id, file_id, owner_id, kind, token, role, password_hash, expires_at, allow_upload, created_at) VALUES (?, ?, ?, 'link', ?, ?, ?, ?, ?, ?)`,
        id, row.id, u.id, randomKey(18), role, pw ? await hashPassword(pw) : null, parseExpiry(b.expires_at),
        row.type === 'folder' && (b.allow_upload === true || role === 'editor'), now,
      );
    }
    store.events.emit('change', u.id);
    return app.shares.view(db.get<ShareRow>('SELECT * FROM shares WHERE id = ?', id)!, req);
  });

  f.get('/api/shares', async (req) => {
    const u = requireUser(req);
    const q = req.query as Record<string, unknown>;
    if (q.path !== undefined || q.id !== undefined) {
      const row = resolveRow(store, u, q);
      if (row.owner_id !== u.id) return { shares: [] };
      return { shares: app.shares.list(row.id, req) };
    }
    const rows = db.all<ShareRow & { file_path: string; file_name: string; file_type: string }>(
      `SELECT s.*, f.path AS file_path, f.name AS file_name, f.type AS file_type FROM shares s JOIN files f ON f.id = s.file_id
        WHERE s.owner_id = ? AND f.trashed_at IS NULL ORDER BY s.created_at DESC`,
      u.id,
    );
    return { shares: rows.map((s) => ({ ...app.shares.view(s, req), path: s.file_path, name: s.file_name, type: s.file_type })) };
  });

  f.patch('/api/shares/:id', async (req) => {
    const u = requireUser(req);
    const s = own(u, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Record<string, unknown>;
    if (b.role === 'viewer' || b.role === 'commenter' || b.role === 'editor') db.run('UPDATE shares SET role = ? WHERE id = ?', b.role, s.id);
    if ('expires_at' in b) db.run('UPDATE shares SET expires_at = ? WHERE id = ?', parseExpiry(b.expires_at), s.id);
    if (typeof b.allow_upload === 'boolean') db.run('UPDATE shares SET allow_upload = ? WHERE id = ?', b.allow_upload, s.id);
    if (b.password === null || b.password === '') db.run('UPDATE shares SET password_hash = NULL WHERE id = ?', s.id);
    else if (typeof b.password === 'string') db.run('UPDATE shares SET password_hash = ? WHERE id = ?', await hashPassword(b.password), s.id);
    return app.shares.view(db.get<ShareRow>('SELECT * FROM shares WHERE id = ?', s.id)!, req);
  });

  f.delete('/api/shares/:id', async (req) => {
    const u = requireUser(req);
    const s = own(u, (req.params as { id: string }).id);
    if (s.bolig_id) throw new HttpError(400, 'Delingen hører til en bolig. Administratoren kan fjerne medlemmet fra boligen.');
    if (s.invitasjon_id) app.gjester.fjern(db.get<InvitasjonRow>('SELECT * FROM invitasjoner WHERE id = ?', s.invitasjon_id)!, req);
    db.run('DELETE FROM shares WHERE id = ?', s.id);
    return { ok: true };
  });

  // ---------- offentlig (delelenker) ----------
  /** Delingen bak et token, sjekket for utløp og passord. */
  const open = (req: FastifyRequest, needAccess = true) => {
    const token = (req.params as { token: string }).token;
    const s = db.get<ShareRow>(`SELECT * FROM shares WHERE token = ? AND kind = 'link'`, token);
    const root = s ? store.byId(s.file_id) : undefined;
    // Er eieren deaktivert, virker ikke lenkene hans (samme svar som en stoppet deling, så det ikke røper noe).
    if (!s || !root || root.trashed_at || !eierAktiv(store, s.owner_id) || !synlig(store)(root)) throw new HttpError(404, 'Lenken finnes ikke, eller delingen er stoppet');
    if (s.expires_at && s.expires_at < Date.now()) throw new HttpError(410, 'Lenken er utløpt');
    // Invitasjon på e-post: bare gjesten med økt (navnet er skrevet inn) kommer inn.
    const gjest = app.gjester.krev(req, s);
    const q = req.query as Record<string, unknown>;
    const access = str(q.access) ?? str(req.headers['x-share-access']);
    const ok = !s.password_hash || (access !== undefined && safeEqual(access, shareAccess(secret, token, s.password_hash)));
    if (needAccess && !ok) throw new HttpError(401, 'Lenken er beskyttet med passord', { needs_password: true });
    return { s, root, ok, gjest };
  };

  /** En sti inne i delingen («/» er det som er delt). */
  const inside = (root: FileRow, p: unknown): FileRow => {
    const rel = normPath(p ?? '/');
    if (rel === '/') return root;
    if (root.type !== 'folder') throw new HttpError(404, 'Finnes ikke');
    const row = store.byPath(root.owner_id, root.path + rel);
    // Låste mapper finnes ikke for den som har lenken (selv om de skulle havne i en delt mappe).
    if (!row || isHidden(row.name) || !synlig(store)(row)) throw new HttpError(404, 'Finnes ikke');
    return row;
  };

  /** Stiene i en deling vises relativt til det som er delt. */
  const pub = (root: FileRow, r: FileRow): Entry => {
    const e = store.entry(r);
    e.path = r.id === root.id ? '/' : r.path.slice(root.type === 'folder' ? root.path.length : parentPath(root.path).length) || '/';
    e.shared = false;
    e.starred = false;
    return e;
  };

  f.get('/api/public/:token', async (req) => {
    const { s, root, ok, gjest } = open(req, false);
    const owner = db.get<UserRow>('SELECT * FROM users WHERE id = ?', s.owner_id)!;
    const share = {
      role: s.role,
      allow_upload: Boolean(s.allow_upload),
      expires_at: s.expires_at,
      needs_password: !ok,
      owner: { name: owner.name || owner.username, avatar_url: owner.avatar_url, ring: Boolean(owner.skjold_sub) },
      gjest: gjest ? { navn: gjest.navn } : null,
    };
    if (!ok) return { share, entry: null, entries: [] };
    const vis = synlig(store);
    const entries = root.type === 'folder' ? sortRows(store.children(root.owner_id, root.id).filter((r) => !isHidden(r.name) && vis(r))).map((r) => pub(root, r)) : [];
    return { share, entry: pub(root, root), entries };
  });

  f.post('/api/public/:token/access', async (req) => {
    const { s } = open(req, false);
    const vent = sperre.vent(req.ip, `lenke:${s.id}`);
    if (vent > 0) throw new HttpError(429, sperretMelding(vent), { needs_password: true, retry_after: Math.ceil(vent / 1000) });
    const pw = String((req.body as { password?: string } | undefined)?.password ?? '');
    if (s.password_hash && !(await verifyPassword(s.password_hash, pw))) {
      sperre.feilet(req.ip, `lenke:${s.id}`);
      throw new HttpError(401, 'Feil passord', { needs_password: true });
    }
    sperre.lyktes(req.ip, `lenke:${s.id}`);
    return { access: shareAccess(secret, s.token!, s.password_hash) };
  });

  f.get('/api/public/:token/files', async (req) => {
    const { root } = open(req);
    const dir = inside(root, (req.query as { path?: string }).path);
    if (dir.type !== 'folder') throw new HttpError(400, 'Dette er en fil');
    const q = req.query as Record<string, string>;
    const vis = synlig(store);
    return { folder: pub(root, dir), entries: sortRows(store.children(root.owner_id, dir.id).filter((r) => !isHidden(r.name) && vis(r)), q.sort, q.order).map((r) => pub(root, r)) };
  });

  const download = async (req: FastifyRequest, reply: FastifyReply) => {
    const { root, gjest } = open(req);
    const q = req.query as Record<string, string>;
    const row = inside(root, q.path);
    if (gjest && q.inline !== '1') app.gjester.logg(gjest.inv.id, 'lastet_ned', req);
    if (row.type === 'folder') return sendZip(store, reply, row);
    return sendFile(req, reply, store.abs(row.owner_id, row.path), row.mime ?? 'application/octet-stream', { name: row.name, inline: q.inline === '1', etag: row.etag, mtime: row.mtime });
  };
  f.get('/api/public/:token/download', download);

  f.get('/api/public/:token/zip', async (req, reply) => {
    const { root, gjest } = open(req);
    if (gjest) app.gjester.logg(gjest.inv.id, 'lastet_ned', req);
    return sendZip(store, reply, inside(root, (req.query as { path?: string }).path));
  });

  f.get('/api/public/:token/thumb', async (req, reply) => {
    const { root } = open(req);
    const q = req.query as Record<string, string>;
    const row = inside(root, q.path);
    const size = Number(q.size) > 300 ? 1024 : 256;
    const out = await thumbs.get(row, store.abs(row.owner_id, row.path), size);
    if (!out) throw new HttpError(404, 'Ingen miniatyr');
    return sendFile(req, reply, out, 'image/webp', { cache: 'public, max-age=86400' });
  });

  /**
   * Hvor mye som kan lastes opp via lenken nå. Ingen er logget inn, så uten grenser kunne hvem som helst med lenken
   * fylle disken. Har eieren lagringsgrense, gjelder den (507 i uploadRaw). Ellers høyst LENKE_OPPLASTING_GB per lenke
   * i alt (413). Disken skal alltid ha MIN_LEDIG_GB igjen (507).
   */
  const lenkeGrense = async (share: ShareRow & { uploaded_bytes?: number }): Promise<{ max: number; feil: () => HttpError }> => {
    const { lenkeMaksByte, minLedigByte, filesDir } = app.ctx.config;
    const kvote = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', share.owner_id)?.quota_bytes;
    const disk = await statfs(filesDir).catch(() => null);
    const ledig = disk ? Math.max(0, disk.bavail * disk.bsize - minLedigByte) : Infinity;
    const lenke = kvote == null && lenkeMaksByte > 0 ? Math.max(0, lenkeMaksByte - (share.uploaded_bytes ?? 0)) : Infinity;
    if (lenke <= ledig) {
      return { max: lenke, feil: () => new HttpError(413, 'Lenken har nådd grensen for opplasting. Be eieren om en ny lenke.') };
    }
    return { max: ledig, feil: () => new HttpError(507, 'Det er ikke nok ledig plass på serveren') };
  };

  void f.register(async (s) => {
    rawBody(s);
    /** Opplasting til en delt mappe (når lenken tillater det). Finnes navnet, får filen et ledig navn. */
    s.put('/api/public/:token/upload', async (req) => {
      const { s: share, root, gjest } = open(req);
      if (root.type !== 'folder' || !(share.allow_upload || share.role === 'editor')) throw new HttpError(403, 'Denne lenken tillater ikke opplasting');
      const q = req.query as Record<string, unknown>;
      const rel = normPath(q.path ?? q.name);
      if (rel === '/') throw new HttpError(400, 'Mangler filnavn');
      const dirRel = parentPath(rel);
      const dir = dirRel === '/' ? root : inside(root, dirRel);
      if (dir.type !== 'folder') throw new HttpError(400, 'Ugyldig mappe');
      const name = rel.slice(rel.lastIndexOf('/') + 1);
      const free = share.role === 'editor' ? name : freeName(name, (n) => Boolean(store.byPath(root.owner_id, joinPath(dir.path, n))));
      const grense = await lenkeGrense(share);
      const lengde = Number(req.headers['content-length']);
      if (Number.isFinite(lengde) && lengde > grense.max) throw grense.feil();
      const row = await uploadRaw(app, req, root.owner_id, joinPath(dir.path, free), { mtime: q.mtime }, grense);
      db.run('UPDATE shares SET uploaded_bytes = uploaded_bytes + ? WHERE id = ?', row.size, share.id);
      if (gjest) app.gjester.logg(gjest.inv.id, 'lastet_opp', req);
      return pub(root, row);
    });
  });
}
