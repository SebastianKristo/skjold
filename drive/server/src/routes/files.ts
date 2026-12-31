import archiver from 'archiver';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Readable } from 'node:stream';
import type { App } from '../app.js';
import { AKTIV_DELING, deviceName, need, resolveRow, resolveTarget, roleFor } from '../access.js';
import { BOLIG_ROT, boligMapper, boligSperre } from '../bolig.js';
import type { UserRow } from '../auth.js';
import { HttpError, contentDisposition, idList, requireAdmin, requireUser, sendFile, str } from '../http.js';
import { kindOf } from '../mime.js';
import { diskDelegat } from '../disker.js';
import type { MassevaktHendelse } from '../slettevern.js';
import { bildeinfo } from '../bildeinfo.js';
import { erKryptert, sendKryptert, sjekkInnhold, synlig } from '../laast/index.js';
import { lesDel } from '../laast/krypto.js';
import { ROOT_ID, SEL, baseName, checkColor, checkLabels, isHidden, receive, type FileRow, type Store } from '../store.js';

type Q = Record<string, unknown>;

export function sortRows(rows: FileRow[], sort = 'name', order = 'asc'): FileRow[] {
  const dir = order === 'desc' ? -1 : 1;
  const coll = new Intl.Collator('nb', { numeric: true, sensitivity: 'base' });
  return [...rows].sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
    let c = 0;
    if (sort === 'mtime') c = a.mtime - b.mtime;
    else if (sort === 'size') c = a.size - b.size;
    if (c === 0) c = coll.compare(a.name, b.name);
    return c * dir;
  });
}

/** Strømmer en mappe (eller én fil) som zip. */
export function sendZip(store: Store, reply: FastifyReply, row: FileRow, name?: string, vis?: (r: FileRow) => boolean) {
  const zipName = `${name ?? (row.name || 'Skjold Drive')}.zip`;
  reply.header('content-type', 'application/zip');
  reply.header('content-disposition', contentDisposition(zipName, false));
  const z = archiver('zip', { zlib: { level: 1 } });
  z.on('warning', () => undefined);
  // Låste mapper: med `vis` (eieren med opplåst mappe) dekrypteres filene; ellers er låste mapper ikke med i det hele tatt.
  const fil = async (d: FileRow, name: string) => {
    if (!erKryptert(d)) return z.file(store.abs(d.owner_id, d.path), { name, date: new Date(d.mtime) });
    z.append(d.size ? await lesDel(store.abs(d.owner_id, d.path), store.laas!.filnokkel(d), 0, d.size - 1) : '', { name, date: new Date(d.mtime) });
  };
  const ta = vis ?? synlig(store);
  void (async () => {
    if (row.type === 'file') await fil(row, row.name);
    else {
      const base = row.path === '/' ? '' : row.path;
      for (const d of store.descendants(row.owner_id, row.path)) {
        if (isHidden(d.name) || !ta(d)) continue;
        const rel = d.path.slice(base.length + 1);
        if (d.type === 'folder') z.append('', { name: `${rel}/`, date: new Date(d.mtime) });
        else await fil(d, rel);
      }
    }
    await z.finalize();
  })().catch((e) => z.destroy(e as Error));
  return reply.send(z);
}

/** Det som ikke er med i zip, søk og lister for denne brukeren (låste mapper). */
export function sendZipFor(store: Store, reply: FastifyReply, row: FileRow, user: UserRow | undefined, name?: string) {
  sjekkInnhold(store, user, row);
  return sendZip(store, reply, row, name, synlig(store, user));
}

/** Opplasting med rå body: les If-Match, mtime og konfliktvalg, motta og legg på plass. */
export async function uploadRaw(app: App, req: FastifyRequest, ownerId: string, path: string, q: Q, grense?: { max: number; feil: () => HttpError }) {
  // Med kvote: slutt å lagre når grensen er nådd (svarer 507), i stedet for å fylle disken først.
  const { db, store } = app.ctx;
  const quota = db.get<{ quota_bytes: number | null }>('SELECT quota_bytes FROM users WHERE id = ?', ownerId)?.quota_bytes;
  let max = Infinity;
  if (quota != null) {
    const used = db.get<{ n: number }>(`SELECT COALESCE(sum(size), 0) AS n FROM files WHERE owner_id = ? AND type = 'file'`, ownerId)!.n;
    max = Math.max(0, quota - used + (store.byPath(ownerId, path)?.size ?? 0));
  }
  // Egen grense (opplasting via delelenke): den minste av de to gjelder, med sin egen feilmelding.
  const egen = grense && grense.max < max;
  const got = await receive(store, req.body as Readable, egen ? grense.max : max, egen ? grense.feil : undefined);
  const mtime = Number(q.mtime);
  const row = await store.commit(ownerId, path, got.tmp, {
    size: got.size,
    etag: got.etag,
    mtime: Number.isFinite(mtime) && mtime > 0 ? mtime : undefined,
    ifMatch: str(req.headers['if-match']),
    ifNoneMatch: str(req.headers['if-none-match']),
    conflict: str(q.conflict),
    device: deviceName(req),
  });
  return row;
}

/** Rå body (ikke JSON) for opplastingsrutene: body er strømmen. */
export function rawBody(s: FastifyInstance) {
  s.removeAllContentTypeParsers();
  s.addContentTypeParser('*', (_req, payload, done) => done(null, payload));
  s.addHook('onRequest', async (req) => {
    const ct = req.headers['content-type'];
    if (!ct || !String(ct).trim()) req.headers['content-type'] = 'application/octet-stream';
  });
}

export function fileRoutes(f: FastifyInstance, app: App) {
  const { store, thumbs, db } = app.ctx;
  const entry = (r: FileRow, u: UserRow) => store.entry(r, u.id);
  const notRoot = (r: FileRow) => {
    if (r.id === ROOT_ID) throw new HttpError(400, 'Dette kan ikke gjøres med roten');
    return r;
  };
  /** Bolig-mappene (og mappene over dem) styres av administratoren. */
  const ikkeBolig = (r: FileRow) => {
    const sperre = boligSperre(db, r);
    if (sperre) throw new HttpError(400, sperre);
    return r;
  };

  f.get('/api/files', async (req) => {
    const u = requireUser(req);
    const q = req.query as Q;
    const folder = resolveRow(store, u, q);
    if (folder.type !== 'folder') throw new HttpError(400, 'Dette er en fil, ikke en mappe');
    // En låst mappe: innholdet bare når den er låst opp i denne økten (ellers 423 med `laast`).
    sjekkInnhold(store, u, folder);
    const vis = synlig(store, u);
    let rows = store.children(folder.owner_id, folder.id === ROOT_ID ? null : folder.id).filter((r) => !isHidden(r.name) && vis(r));
    // Egen /Bolig: boligene du er medlem av, men som ligger hos en annen (bolig.ts).
    if (folder.owner_id === u.id && folder.path === BOLIG_ROT) {
      const lånt = boligMapper(store, u.id);
      rows = [...rows.filter((r) => !lånt.some((b) => b.name === r.name)), ...lånt];
    }
    return { folder: entry(folder, u), entries: sortRows(rows, str(q.sort), str(q.order)).map((r) => entry(r, u)) };
  });

  f.get('/api/files/info', async (req, reply) => {
    // Filer på en ekstern disk (`?id=disk:<disk>:<sti>`) svares av disker.ts.
    const disk = await diskDelegat(app, req, reply, 'info');
    if (disk) return disk;
    const u = requireUser(req);
    const row = resolveRow(store, u, req.query as Q);
    const role = roleFor(store, u, row) ?? 'owner';
    const versions = db.get<{ n: number }>('SELECT count(*) AS n FROM versions WHERE file_id = ?', row.id)!.n;
    const shares = role === 'owner' ? app.shares.list(row.id, req) : [];
    const ancestors: { id: string; name: string; path: string }[] = [];
    for (let p = row.parent_id ? store.byId(row.parent_id) : undefined; p; p = p.parent_id ? store.byId(p.parent_id) : undefined) {
      if (role !== 'owner' && !roleFor(store, u, p)) break;
      ancestors.unshift({ id: p.id, name: p.name, path: p.path });
    }
    const projects = db.all<{ id: string; name: string; color: string | null }>(
      'SELECT p.id, p.name, p.color FROM project_files pf JOIN projects p ON p.id = pf.project_id WHERE pf.file_id = ? AND p.owner_id = ? ORDER BY p.name',
      row.id, u.id,
    );
    const pinned = Boolean(db.get('SELECT 1 AS x FROM pins WHERE user_id = ? AND file_id = ?', u.id, row.id));
    return { ...entry(row, u), versions, shares, role, ancestors, projects, pinned };
  });

  const download = async (req: FastifyRequest, reply: FastifyReply) => {
    const disk = await diskDelegat(app, req, reply, 'download');
    if (disk) return disk;
    const u = requireUser(req);
    const q = req.query as Q;
    const row = resolveRow(store, u, q);
    if (row.type === 'folder') return sendZipFor(store, reply, row, u);
    // «Kikk» (miniatyrtekst i kortene) teller ikke som at filen er åpnet. Filer i låste mapper huskes ikke.
    if (q.peek !== '1' && !erKryptert(row)) markOpened(app, u.id, row.id);
    const o = { name: row.name, inline: q.inline === '1' || q.inline === 'true', etag: row.etag, mtime: row.mtime };
    if (erKryptert(row)) return sendKryptert(store, req, reply, row, store.abs(row.owner_id, row.path), o);
    return sendFile(req, reply, store.abs(row.owner_id, row.path), row.mime ?? 'application/octet-stream', o);
  };
  f.get('/api/files/download', download);

  f.get('/api/files/zip', async (req, reply) => {
    const u = requireUser(req);
    return sendZipFor(store, reply, resolveRow(store, u, req.query as Q), u);
  });

  // Opplasting med rå body. Egen kontekst, så JSON-parseren ikke rører filer som tilfeldigvis er JSON.
  void f.register(async (s) => {
    rawBody(s);
    s.put('/api/files/upload', async (req) => {
      const u = requireUser(req);
      const q = req.query as Q;
      const t = resolveTarget(store, u, q);
      return entry(await uploadRaw(app, req, t.ownerId, t.path, q), u);
    });
  });

  f.post('/api/files/folder', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const color = checkColor(b.color);
    const t = resolveTarget(store, u, b);
    const row = await store.mkdir(t.ownerId, t.path, b.conflict === 'rename' ? 'rename' : 'error');
    if (color) db.run('UPDATE files SET color = ? WHERE id = ?', color, row.id);
    return entry(store.byId(row.id)!, u);
  });

  f.post('/api/files/move', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const src = ikkeBolig(notRoot(resolveRow(store, u, { path: b.from, id: b.id }, 'editor')));
    const t = resolveTarget(store, u, { ...b, name: b.name ?? src.name }, 'to');
    if (t.ownerId !== src.owner_id) throw new HttpError(400, 'Kan ikke flytte mellom to brukeres filer. Kopier i stedet.');
    return entry(await store.move(src.owner_id, src, t.path, b.overwrite === true), u);
  });

  f.post('/api/files/rename', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const src = ikkeBolig(notRoot(resolveRow(store, u, { path: b.path, id: b.id }, 'editor')));
    const name = String(b.name ?? '');
    const dir = src.path.slice(0, src.path.lastIndexOf('/')) || '/';
    const t = resolveTarget(store, u, { path: dir === '/' ? `/${name}` : `${dir}/${name}` });
    return entry(await store.move(src.owner_id, src, t.path), u);
  });

  f.post('/api/files/copy', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const src = notRoot(resolveRow(store, u, { path: b.from, id: b.id }, 'viewer'));
    const t = resolveTarget(store, u, { ...b, name: b.name ?? src.name }, 'to');
    return entry(await store.copy(src.owner_id, src, t.path, t.ownerId, b.overwrite === true), u);
  });

  f.delete('/api/files', async (req) => {
    const u = requireUser(req);
    const q = req.query as Q;
    const ids = typeof q.ids === 'string' ? q.ids.split(',') : null;
    const rows = ids ? ids.map((id) => resolveRow(store, u, { id }, 'editor')) : [resolveRow(store, u, q, 'editor')];
    for (const r of rows) ikkeBolig(notRoot(r));
    for (const r of rows) await store.trash(r.owner_id, r);
    return { ok: true, trashed: rows.length };
  });

  // Farge (mapper), etiketter og stjerne. Farge og etiketter krever redaktør; stjerne gjelder bare egne filer.
  f.patch('/api/files', async (req) => {
    const u = requireUser(req);
    const b = { ...(req.query as Q), ...((req.body ?? {}) as Q) };
    const row = notRoot(resolveRow(store, u, b, 'editor'));
    if (b.color !== undefined) {
      if (row.type !== 'folder') throw new HttpError(400, 'Bare mapper kan ha farge');
      db.run('UPDATE files SET color = ? WHERE id = ?', checkColor(b.color), row.id);
    }
    if (b.labels !== undefined) db.run('UPDATE files SET labels = ? WHERE id = ?', checkLabels(b.labels), row.id);
    if (b.starred !== undefined) {
      if (row.owner_id !== u.id) throw new HttpError(403, 'Bare eieren kan stjernemerke');
      db.run('UPDATE files SET starred = ? WHERE id = ?', b.starred === true, row.id);
    }
    if (b.color !== undefined || b.labels !== undefined) store.events.emit('change', row.owner_id);
    return entry(store.byId(row.id)!, u);
  });

  f.post('/api/files/star', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const row = notRoot(resolveRow(store, u, b));
    // Stjernen ligger på filen (eierens), så bare eieren kan sette den (som i PATCH /api/files).
    if (row.owner_id !== u.id) throw new HttpError(403, 'Bare eieren kan stjernemerke');
    db.run('UPDATE files SET starred = ? WHERE id = ?', b.starred !== false, row.id);
    return entry(store.byId(row.id)!, u);
  });

  // Størrelse, kamera, eksponering og sted for infopanelet i bildevisningen. Filer på eksterne disker gir tomme felt.
  f.get('/api/files/bildeinfo', async (req) => {
    const u = requireUser(req);
    const q = req.query as Q;
    if (String(q.id ?? '').startsWith('disk:')) return bildeinfo('', null);
    const row = resolveRow(store, u, q);
    if (row.type !== 'file') throw new HttpError(400, 'Ikke en fil');
    // Krypterte filer: ingen kamera- og stedsdata (de leses ikke ut av låste mapper).
    if (erKryptert(row)) return bildeinfo('', null);
    return bildeinfo(store.abs(row.owner_id, row.path), row.mime);
  });

  f.get('/api/thumb', async (req, reply) => {
    const disk = await diskDelegat(app, req, reply, 'thumb');
    if (disk) return disk;
    const u = requireUser(req);
    const q = req.query as Q;
    const row = resolveRow(store, u, q);
    const size = Number(q.size) > 300 ? 1024 : 256;
    // Låste mapper: aldri miniatyrer (de ville ligget ukryptert i hurtigbufferen).
    if (erKryptert(row)) throw new HttpError(404, 'Ingen miniatyr');
    const out = await thumbs.get(row, store.abs(row.owner_id, row.path), size);
    if (!out) throw new HttpError(404, 'Ingen miniatyr');
    return sendFile(req, reply, out, 'image/webp', { cache: 'private, max-age=604800', etag: thumbs.etag(row, size) });
  });

  // Samme miniatyr med fil-id i adressen: GET /api/files/<id>/thumbnail?w=256. Samme tilgang som fila selv (egne,
  // delte og bolig-filer). 404 når den ikke finnes (ennå): klienten viser ikonet. Se docs/KONTRAKT.md.
  f.get('/api/files/:id/thumbnail', async (req, reply) => {
    const id = String((req.params as { id: string }).id);
    const q = req.query as Q;
    if (id.startsWith('disk:')) {
      (req as { query: unknown }).query = { ...q, id, size: q.w ?? q.size };
      const disk = await diskDelegat(app, req, reply, 'thumb');
      if (disk) return disk;
    }
    const u = requireUser(req);
    const row = resolveRow(store, u, { id });
    const size = Number(q.w ?? q.size) > 300 ? 1024 : 256;
    if (erKryptert(row)) throw new HttpError(404, 'Ingen miniatyr');
    const out = await thumbs.get(row, store.abs(row.owner_id, row.path), size);
    if (!out) throw new HttpError(404, 'Ingen miniatyr');
    return sendFile(req, reply, out, 'image/webp', { cache: 'private, max-age=604800', etag: thumbs.etag(row, size) });
  });

  f.get('/api/search', async (req) => {
    const u = requireUser(req);
    const q = req.query as Q;
    const text = String(q.q ?? '').trim();
    const type = str(q.type);
    const label = str(q.label);
    const source = str(q.source) ?? 'mine';
    const after = Number(q.modified_after) || 0;
    if (!text && !type && !label && !after) return { entries: [] };
    const like = `%${text.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const rows: FileRow[] = [];
    if (source !== 'shared') {
      rows.push(...db.all<FileRow>(
        `${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL AND f.name LIKE ? ESCAPE '\\' AND f.mtime >= ? ORDER BY ${q.sort === 'size' ? 'f.size' : 'f.updated_at'} DESC LIMIT 1000`, u.id, like, after,
      ));
    }
    if (source !== 'mine') {
      // Det andre har delt med meg (og alt under delte mapper).
      rows.push(...db.all<FileRow>(
        `WITH RECURSIVE delt(id) AS (
            SELECT s.file_id FROM shares s WHERE s.kind = 'user' AND s.user_id = ? AND (s.expires_at IS NULL OR s.expires_at > ?) AND ${AKTIV_DELING}
            UNION SELECT f.id FROM files f JOIN delt ON f.parent_id = delt.id)
         ${SEL} WHERE f.id IN (SELECT id FROM delt) AND f.trashed_at IS NULL AND f.name LIKE ? ESCAPE '\\' AND f.mtime >= ? ORDER BY f.updated_at DESC LIMIT 1000`,
        u.id, Date.now(), like, after,
      ));
    }
    if (q.sort === 'size') rows.sort((a, b) => b.size - a.size);
    // Låste mapper: innholdet er aldri med i søk når mappa er låst (og aldri hos andre).
    const vis = synlig(store, u);
    const out = rows
      .filter((r) => !isHidden(r.name) && vis(r) && (!type || kindOf(r.mime, r.type) === type || (type === 'file' && r.type === 'file')))
      .filter((r) => !label || (r.labels ?? '').split(',').includes(label))
      .slice(0, 200);
    return { entries: out.map((r) => entry(r, u)) };
  });

  f.get('/api/recent', async (req) => {
    const u = requireUser(req);
    const rows = db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL AND f.type = 'file' ORDER BY f.updated_at DESC LIMIT 100`, u.id);
    // Nylige: filer i låste mapper er aldri med (heller ikke når mappa er låst opp).
    const vis = synlig(store, u, { alltidSkjul: true });
    return { entries: rows.filter((r) => !isHidden(r.name) && vis(r)).slice(0, 50).map((r) => entry(r, u)) };
  });

  f.get('/api/starred', async (req) => {
    const u = requireUser(req);
    const rows = db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL AND f.starred = 1`, u.id).filter(synlig(store, u));
    return { entries: sortRows(rows).map((r) => entry(r, u)) };
  });

  f.get('/api/shared-with-me', async (req) => {
    const u = requireUser(req);
    const rows = db.all<FileRow & { share_role: string; share_id: string; shared_at: number }>(
      `SELECT f.*, 1 AS share_count, s.role AS share_role, s.id AS share_id, s.created_at AS shared_at FROM shares s JOIN files f ON f.id = s.file_id
        WHERE s.kind = 'user' AND s.user_id = ? AND f.trashed_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > ?) AND ${AKTIV_DELING}
        ORDER BY s.created_at DESC`,
      u.id, Date.now(),
    );
    return { entries: rows.filter(synlig(store, u)).map((r) => ({ ...entry(r, u), role: r.share_role, shared_at: r.shared_at })) };
  });

  // ---------- versjoner ----------
  f.get('/api/files/versions', async (req) => {
    const u = requireUser(req);
    const row = resolveRow(store, u, req.query as Q);
    const versions = db.all<{ id: string; size: number; mtime: number; created_at: number; etag: string }>(
      'SELECT id, size, mtime, created_at, etag FROM versions WHERE file_id = ? ORDER BY created_at DESC, rowid DESC', row.id,
    );
    return { versions };
  });

  const versionRow = (u: UserRow, id: string, min: 'viewer' | 'editor') => {
    const v = db.get<{ id: string; file_id: string; size: number; mtime: number }>('SELECT * FROM versions WHERE id = ?', id);
    const row = v ? store.byId(v.file_id) : undefined;
    if (!v || !row) throw new HttpError(404, 'Versjonen finnes ikke');
    need(store, u, row, min);
    return { v, row };
  };

  f.post('/api/files/versions/:id/restore', async (req) => {
    const u = requireUser(req);
    const { row } = versionRow(u, (req.params as { id: string }).id, 'editor');
    return entry(await store.restoreVersion(row.owner_id, (req.params as { id: string }).id), u);
  });

  f.get('/api/files/versions/:id/download', async (req, reply) => {
    const u = requireUser(req);
    const { v, row } = versionRow(u, (req.params as { id: string }).id, 'viewer');
    const d = new Date(v.mtime);
    const i = row.name.lastIndexOf('.');
    const label = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const name = i > 0 ? `${row.name.slice(0, i)} (${label})${row.name.slice(i)}` : `${row.name} (${label})`;
    const o = { name, inline: (req.query as Q).inline === '1' };
    // Versjonene av en kryptert fil er kryptert med samme filnøkkel.
    if (erKryptert(row)) return sendKryptert(store, req, reply, row, store.versionFile(row.id, v.id), o);
    return sendFile(req, reply, store.versionFile(row.id, v.id), row.mime ?? 'application/octet-stream', o);
  });

  // ---------- papirkurv ----------
  f.get('/api/trash', async (req) => {
    const u = requireUser(req);
    // Det som ble slettet fra en låst mappe, vises bare når mappa er låst opp.
    const vis = synlig(store, u);
    return { entries: store.trashList(u.id).filter(vis).map((r) => ({ ...entry(r, u), trashed_at: r.trashed_at, purge_at: r.trashed_at! + app.ctx.config.trashDays * 86400_000 })) };
  });

  f.post('/api/trash/restore', async (req) => {
    const u = requireUser(req);
    const ids = idList((req.body as Q | undefined)?.ids);
    const vis = synlig(store, u);
    for (const id of ids) {
      const r = store.byId(id);
      if (r && r.owner_id === u.id && !vis(r)) throw new HttpError(423, 'Dette ble slettet fra en låst mappe. Lås opp mappa først.');
    }
    const rows = await store.restore(u.id, ids);
    return { entries: rows.map((r) => entry(r, u)) };
  });

  f.delete('/api/trash', async (req) => {
    const u = requireUser(req);
    const b = req.body as Q | undefined;
    const q = req.query as Q;
    const ids = b?.ids !== undefined ? idList(b.ids) : typeof q.ids === 'string' ? q.ids.split(',') : undefined;
    for (const r of store.trashList(u.id).filter((r) => !ids || ids.includes(r.id))) await thumbs.remove(r);
    return { ok: true, deleted: await store.purge(u.id, ids, { buffer: true }) };
  });

  // ---------- sikkerhetsbufferen (slettet for godt, bare for administratoren; se slettevern.ts) ----------
  f.get('/api/admin/slettet', async (req) => {
    requireAdmin(req);
    const navn = new Map(db.all<{ id: string; username: string }>('SELECT id, username FROM users').map((x) => [x.id, x.username]));
    const dager = app.ctx.config.slettetDager;
    return {
      dager,
      entries: (await store.bufferListe()).map((b) => ({ ...b, owner: { id: b.owner_id, username: navn.get(b.owner_id) ?? null }, slettes_at: b.purged_at + dager * 86400_000 })),
      // Siste gangene massevakten slo til (nyeste først).
      massevakt: (db.getSetting<MassevaktHendelse[]>('massevakt') ?? []).map((h) => ({ at: h.at, antall: h.antall, hva: h.hva, owner: { id: h.owner_id, username: navn.get(h.owner_id) ?? null } })),
    };
  });

  f.post('/api/admin/slettet/:id/gjenopprett', async (req) => {
    const admin = requireAdmin(req);
    const row = await store.fraBuffer((req.params as { id: string }).id);
    app.ctx.log.warn(`Sikkerhetsbufferen: ${admin.username} la «${row.path}» tilbake i papirkurven til ${store.username(row.owner_id)}`);
    return { ok: true, entry: entry(row, admin) };
  });

  // ---------- lagringsplass ----------
  f.get('/api/usage', async (req) => {
    const u = requireUser(req);
    const rows = db.all<{ mime: string | null; size: number; trashed_at: number | null }>(`SELECT mime, size, trashed_at FROM files WHERE owner_id = ? AND type = 'file'`, u.id);
    const by_type: Record<string, number> = {};
    let used = 0;
    let trash = 0;
    for (const r of rows) {
      used += r.size;
      if (r.trashed_at) trash += r.size;
      else {
        const k = kindOf(r.mime, 'file');
        by_type[k] = (by_type[k] ?? 0) + r.size;
      }
    }
    const versions = db.get<{ n: number }>('SELECT COALESCE(sum(v.size), 0) AS n FROM versions v JOIN files f ON f.id = v.file_id WHERE f.owner_id = ?', u.id)!.n;
    return { used_bytes: used, quota_bytes: u.quota_bytes, by_type, trash_bytes: trash, versions_bytes: versions };
  });
}

/** Husk at brukeren åpnet filen (for «Foreslåtte filer» på Hjem). */
export function markOpened(app: App, userId: string, fileId: string) {
  if (fileId === ROOT_ID) return;
  app.ctx.db.run(
    'INSERT INTO file_opens (user_id, file_id, opened_at) VALUES (?, ?, ?) ON CONFLICT (user_id, file_id) DO UPDATE SET opened_at = excluded.opened_at',
    userId, fileId, Date.now(),
  );
}

export { baseName };
