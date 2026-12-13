import { randomUUID } from 'node:crypto';
import { statfs } from 'node:fs/promises';
import type { FastifyInstance } from 'fastify';
import type { App } from '../app.js';
import { roleFor } from '../access.js';
import { publicUser, type UserRow } from '../auth.js';
import { HttpError, idList, requireUser, str } from '../http.js';
import { kindOf } from '../mime.js';
import { lagAppvelger } from '../appvelger.js';
import { appAdresser } from './snarvei.js';
import { stiILaast, synlig } from '../laast/index.js';
import { SNARVEI_APPER } from '../snarvei.js';
import { LABELS, SEL, checkColor, isHidden, parentPath, type Entry, type FileRow } from '../store.js';

/**
 * Det som kom i v1.2: Hjem (dashbordet), Aktivitet, festede, etiketter, prosjekter og appvelgeren.
 * Se docs/KONTRAKT.md («v1.2»).
 */

type Q = Record<string, unknown>;

export const LABEL_INFO: Record<(typeof LABELS)[number], { name: string; color: string }> = {
  rod: { name: 'Rød', color: '#e0705a' },
  gronn: { name: 'Grønn', color: '#5fb3a1' },
  bla: { name: 'Blå', color: '#7a8cff' },
  gra: { name: 'Grå', color: '#8b8b86' },
  gul: { name: 'Gul', color: '#f0c46a' },
};


export type ActivityType = 'created' | 'folder_created' | 'edited' | 'moved' | 'renamed' | 'trashed' | 'shared_link' | 'shared_user' | 'shared_with_you';

export interface ActivityItem {
  id: string;
  type: ActivityType;
  at: number;
  actor: ReturnType<typeof publicUser> | null;
  /** Filen nå (null hvis den er slettet for godt eller ikke lenger tilgjengelig). */
  entry: Entry | null;
  name: string;
  path: string;
  from_path: string | null;
  /** Den det ble delt med (shared_user). */
  target: ReturnType<typeof publicUser> | null;
  role: string | null;
  /** Like hendelser i samme mappe innen ti minutter slås sammen. */
  count: number;
  entries: Entry[];
}

const GROUP_MS = 10 * 60_000;
const GROUPABLE = new Set<ActivityType>(['created', 'folder_created', 'edited', 'moved', 'trashed']);

export function workspaceRoutes(f: FastifyInstance, app: App) {
  const { db, store } = app.ctx;
  const userById = (id: string) => db.get<UserRow>('SELECT * FROM users WHERE id = ?', id);
  /** Raden hvis brukeren fortsatt kan se den (eier eller delt), ellers undefined. */
  const visible = (u: UserRow, id: string | null): FileRow | undefined => {
    if (!id) return undefined;
    const r = store.byId(id);
    if (!r || r.trashed_at || isHidden(r.name)) return undefined;
    // Låste mapper: innholdet er aldri med på Hjem, i Aktivitet, festede eller prosjekter (selve mappa kan være det).
    if (!synlig(store, u, { alltidSkjul: true })(r)) return undefined;
    return roleFor(store, u, r) ? r : undefined;
  };

  // ---------- aktivitet ----------
  f.get('/api/activity', async (req) => {
    const u = requireUser(req);
    const q = req.query as Q;
    const limit = Math.min(200, Math.max(1, Number(q.limit) || 50));
    const before = Number(q.before) || Date.now() + 1;
    const fileId = str(q.id);
    const me = publicUser(u, true);
    const raw: ActivityItem[] = [];
    const base = (o: Partial<ActivityItem> & Pick<ActivityItem, 'id' | 'type' | 'at' | 'name' | 'path'>): ActivityItem => ({
      actor: me, entry: null, from_path: null, target: null, role: null, count: 1, entries: [], ...o,
    });

    // Endringsloggen (eget tre). Loggen lagrer ikke hvem som gjorde endringen, så «actor» er eieren.
    const changes = db.all<{ seq: number; op: string; path: string; from_path: string | null; file_id: string | null; created_at: number; first_seq: number | null; f_type: string | null; f_trashed: number | null }>(
      `SELECT c.seq, c.op, c.path, c.from_path, c.file_id, c.created_at, (SELECT min(c2.seq) FROM changes c2 WHERE c2.file_id = c.file_id AND c2.op = 'upsert') AS first_seq, f.type AS f_type, f.trashed_at AS f_trashed
         FROM changes c LEFT JOIN files f ON f.id = c.file_id
        WHERE c.user_id = ? AND c.created_at < ? ${fileId ? 'AND c.file_id = ?' : ''}
        ORDER BY c.seq DESC LIMIT 2000`,
      ...(fileId ? [u.id, before, fileId] : [u.id, before]),
    );
    const låste = store.laas?.mapper(u.id) ?? [];
    for (const c of changes) {
      const name = c.path.slice(c.path.lastIndexOf('/') + 1);
      if (isHidden(name)) continue;
      if (stiILaast(store, u.id, c.path, låste) || stiILaast(store, u.id, c.from_path, låste)) continue;
      // «Slettet» for en rad som fortsatt finnes: mappa ble låst (bare synk skal fjerne sin kopi).
      if (c.op === 'delete' && c.f_type && !c.f_trashed) continue;
      let type: ActivityType;
      if (c.op === 'delete') type = 'trashed';
      else if (c.op === 'move') type = parentPath(c.path) === parentPath(c.from_path ?? '') ? 'renamed' : 'moved';
      else if (c.first_seq === c.seq) type = c.f_type === 'folder' ? 'folder_created' : 'created';
      else if (c.f_type === 'folder') continue; // mapper «endres» ikke av seg selv
      else type = 'edited';
      const row = c.op === 'delete' ? undefined : visible(u, c.file_id);
      raw.push(base({ id: `c${c.seq}`, type, at: c.created_at, name, path: c.path, from_path: c.from_path, entry: row ? store.entry(row, u.id) : null }));
    }

    // Delinger jeg har laget, og det andre har delt med meg.
    const shares = db.all<{ id: string; file_id: string; owner_id: string; kind: string; user_id: string | null; role: string; created_at: number }>(
      `SELECT id, file_id, owner_id, kind, user_id, role, created_at FROM shares
        WHERE (owner_id = ? OR (kind = 'user' AND user_id = ?)) AND created_at < ? ${fileId ? 'AND file_id = ?' : ''}
        ORDER BY created_at DESC LIMIT 500`,
      ...(fileId ? [u.id, u.id, before, fileId] : [u.id, u.id, before]),
    );
    for (const s of shares) {
      const row = visible(u, s.file_id);
      if (!row) continue;
      const mine = s.owner_id === u.id;
      const owner = mine ? undefined : userById(s.owner_id);
      const target = s.user_id && mine ? userById(s.user_id) : undefined;
      raw.push(base({
        id: `s${s.id}`,
        type: mine ? (s.kind === 'link' ? 'shared_link' : 'shared_user') : 'shared_with_you',
        at: s.created_at, name: row.name, path: row.path, entry: store.entry(row, u.id), role: s.role,
        actor: owner ? publicUser(owner) : me, target: target ? publicUser(target) : null,
      }));
    }

    raw.sort((a, b) => b.at - a.at);
    // Slå sammen: samme type i samme mappe innen ti minutter (f.eks. en mappe med 40 bilder).
    const items: ActivityItem[] = [];
    const seen = new Map<ActivityItem, Set<string>>();
    for (const it of raw) {
      const prev = items[items.length - 1];
      if (prev && GROUPABLE.has(it.type) && (prev.type === it.type || (prev.type === 'created' && it.type === 'folder_created'))
        && parentPath(prev.path) === parentPath(it.path) && prev.at - it.at < GROUP_MS) {
        const ids = seen.get(prev)!;
        if (!ids.has(it.entry?.id ?? it.path)) {
          ids.add(it.entry?.id ?? it.path);
          prev.count++;
          if (it.entry && prev.entries.length < 6) prev.entries.push(it.entry);
        }
        continue;
      }
      // Samme fil endret flere ganger på rad: vis én gang.
      if (prev && it.type === 'edited' && prev.type === 'edited' && prev.path === it.path) continue;
      if (items.length >= limit) break;
      if (it.entry) it.entries = [it.entry];
      seen.set(it, new Set([it.entry?.id ?? it.path]));
      items.push(it);
    }
    return { items, next_before: items.length >= limit ? items[items.length - 1]!.at : null };
  });

  // ---------- Hjem ----------
  f.get('/api/home', async (req) => {
    const u = requireUser(req);
    const now = Date.now();
    type Reason = 'opened' | 'edited' | 'uploaded' | 'shared';
    const files = new Map<string, Entry & { reason: Reason; reason_at: number }>();
    const add = (r: FileRow, reason: Reason, at: number) => {
      if (r.type !== 'file' || isHidden(r.name)) return;
      const cur = files.get(r.id);
      if (!cur || cur.reason_at < at) files.set(r.id, { ...store.entry(r, u.id), reason, reason_at: at });
    };
    for (const o of db.all<{ file_id: string; opened_at: number }>('SELECT file_id, opened_at FROM file_opens WHERE user_id = ? ORDER BY opened_at DESC LIMIT 60', u.id)) {
      const r = visible(u, o.file_id);
      if (r) add(r, 'opened', o.opened_at);
    }
    const vis = synlig(store, u, { alltidSkjul: true });
    for (const r of db.all<FileRow>(`${SEL} WHERE f.owner_id = ? AND f.trashed_at IS NULL AND f.type = 'file' ORDER BY f.updated_at DESC LIMIT 60`, u.id)) {
      if (!vis(r)) continue;
      add(r, r.updated_at - r.created_at < 3000 ? 'uploaded' : 'edited', r.updated_at);
    }
    for (const s of db.all<{ file_id: string; created_at: number }>(`SELECT file_id, created_at FROM shares WHERE kind = 'user' AND user_id = ? AND created_at > ? ORDER BY created_at DESC LIMIT 20`, u.id, now - 60 * 86400_000)) {
      const r = visible(u, s.file_id);
      if (r) add(r, 'shared', s.created_at);
    }
    const suggested = [...files.values()].sort((a, b) => b.reason_at - a.reason_at).slice(0, 24);

    // Foreslåtte mapper: mappene der det har skjedd noe sist, ellers de sist endrede.
    const folderIds: string[] = [];
    for (const e of suggested) if (e.parent_id && !folderIds.includes(e.parent_id)) folderIds.push(e.parent_id);
    for (const r of db.all<{ id: string }>(`SELECT id FROM files WHERE owner_id = ? AND type = 'folder' AND trashed_at IS NULL ORDER BY updated_at DESC LIMIT 12`, u.id)) {
      if (!folderIds.includes(r.id)) folderIds.push(r.id);
    }
    const folders = folderIds
      .map((id) => visible(u, id))
      .filter((r): r is FileRow => Boolean(r))
      .slice(0, 8)
      .map((r) => {
        const last = db.get<{ m: number | null; n: number }>('SELECT max(updated_at) AS m, count(*) AS n FROM files WHERE parent_id = ? AND trashed_at IS NULL', r.id)!;
        return { ...store.entry(r, u.id), last_activity: Math.max(r.updated_at, last.m ?? 0), item_count: last.n };
      });

    // Lagring per kategori.
    const by: Record<string, { count: number; bytes: number }> = {};
    let used = 0;
    for (const r of db.all<{ mime: string | null; size: number; name: string }>(`SELECT mime, size, name FROM files WHERE owner_id = ? AND type = 'file' AND trashed_at IS NULL`, u.id)) {
      if (isHidden(r.name)) continue;
      const k = kindOf(r.mime, 'file');
      by[k] ??= { count: 0, bytes: 0 };
      by[k].count++;
      by[k].bytes += r.size;
      used += r.size;
    }
    const disk = await statfs(app.ctx.config.filesDir).catch(() => null);
    const diskFree = disk ? disk.bavail * disk.bsize : null;
    const free = u.quota_bytes != null ? Math.max(0, u.quota_bytes - used) : diskFree;
    return { folders, files: suggested, pins: pinList(u), storage: { used_bytes: used, quota_bytes: u.quota_bytes, free_bytes: free, by_type: by } };
  });

  // ---------- festede ----------
  const pinList = (u: UserRow): Entry[] =>
    db.all<{ file_id: string }>('SELECT file_id FROM pins WHERE user_id = ? ORDER BY pinned_at', u.id)
      .map((p) => visible(u, p.file_id))
      .filter((r): r is FileRow => Boolean(r))
      .map((r) => store.entry(r, u.id));

  f.get('/api/pins', async (req) => ({ entries: pinList(requireUser(req)) }));
  f.post('/api/pins', async (req) => {
    const u = requireUser(req);
    const id = str(((req.body ?? {}) as Q).id);
    const row = id ? visible(u, id) : undefined;
    if (!row) throw new HttpError(404, 'Finnes ikke');
    db.run('INSERT INTO pins (user_id, file_id, pinned_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', u.id, row.id, Date.now());
    return { entries: pinList(u) };
  });
  f.delete('/api/pins/:id', async (req) => {
    const u = requireUser(req);
    db.run('DELETE FROM pins WHERE user_id = ? AND file_id = ?', u.id, (req.params as { id: string }).id);
    return { entries: pinList(u) };
  });

  // ---------- etiketter ----------
  f.get('/api/labels', async (req) => {
    const u = requireUser(req);
    const rows = db.all<{ labels: string }>(`SELECT labels FROM files WHERE owner_id = ? AND trashed_at IS NULL AND labels IS NOT NULL`, u.id);
    return {
      labels: LABELS.map((key) => ({ key, ...LABEL_INFO[key], count: rows.filter((r) => r.labels.split(',').includes(key)).length })),
    };
  });

  // ---------- prosjekter ----------
  interface ProjectRow { id: string; owner_id: string; name: string; description: string; color: string | null; created_at: number; updated_at: number }
  const projectFiles = (u: UserRow, p: ProjectRow): FileRow[] =>
    db.all<{ file_id: string }>('SELECT file_id FROM project_files WHERE project_id = ? ORDER BY added_at DESC', p.id)
      .map((x) => visible(u, x.file_id))
      .filter((r): r is FileRow => Boolean(r));
  const view = (u: UserRow, p: ProjectRow) => {
    const rows = projectFiles(u, p);
    return {
      id: p.id, name: p.name, description: p.description, color: p.color, created_at: p.created_at, updated_at: p.updated_at,
      file_count: rows.length,
      size: rows.reduce((n, r) => n + (r.type === 'file' ? r.size : 0), 0),
      preview: rows.slice(0, 4).map((r) => store.entry(r, u.id)),
    };
  };
  const ownProject = (u: UserRow, id: string) => {
    const p = db.get<ProjectRow>('SELECT * FROM projects WHERE id = ? AND owner_id = ?', id, u.id);
    if (!p) throw new HttpError(404, 'Prosjektet finnes ikke');
    return p;
  };
  const projectName = (v: unknown) => {
    const n = String(v ?? '').trim();
    if (!n || n.length > 120) throw new HttpError(400, 'Prosjektet må ha et navn (opptil 120 tegn)');
    return n;
  };
  const touch = (id: string) => db.run('UPDATE projects SET updated_at = ? WHERE id = ?', Date.now(), id);

  f.get('/api/projects', async (req) => {
    const u = requireUser(req);
    return { projects: db.all<ProjectRow>('SELECT * FROM projects WHERE owner_id = ? ORDER BY updated_at DESC', u.id).map((p) => view(u, p)) };
  });
  f.post('/api/projects', async (req) => {
    const u = requireUser(req);
    const b = (req.body ?? {}) as Q;
    const id = randomUUID();
    const now = Date.now();
    db.run('INSERT INTO projects (id, owner_id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id, u.id, projectName(b.name), String(b.description ?? '').slice(0, 2000), checkColor(b.color), now, now);
    const ids = b.ids !== undefined ? idList(b.ids) : [];
    for (const fid of ids) if (visible(u, fid)) db.run('INSERT INTO project_files (project_id, file_id, added_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', id, fid, now);
    return view(u, ownProject(u, id));
  });
  f.get('/api/projects/:id', async (req) => {
    const u = requireUser(req);
    const p = ownProject(u, (req.params as { id: string }).id);
    return { ...view(u, p), entries: projectFiles(u, p).map((r) => store.entry(r, u.id)) };
  });
  f.patch('/api/projects/:id', async (req) => {
    const u = requireUser(req);
    const p = ownProject(u, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Q;
    db.run('UPDATE projects SET name = ?, description = ?, color = ?, updated_at = ? WHERE id = ?',
      b.name !== undefined ? projectName(b.name) : p.name,
      b.description !== undefined ? String(b.description ?? '').slice(0, 2000) : p.description,
      b.color !== undefined ? checkColor(b.color) : p.color,
      Date.now(), p.id);
    return view(u, ownProject(u, p.id));
  });
  f.delete('/api/projects/:id', async (req) => {
    const u = requireUser(req);
    const p = ownProject(u, (req.params as { id: string }).id);
    db.run('DELETE FROM projects WHERE id = ?', p.id);
    return { ok: true };
  });
  f.get('/api/projects/:id/files', async (req) => {
    const u = requireUser(req);
    const p = ownProject(u, (req.params as { id: string }).id);
    return { entries: projectFiles(u, p).map((r) => store.entry(r, u.id)) };
  });
  f.post('/api/projects/:id/files', async (req) => {
    const u = requireUser(req);
    const p = ownProject(u, (req.params as { id: string }).id);
    const ids = idList(((req.body ?? {}) as Q).ids);
    let added = 0;
    for (const fid of ids) {
      if (!visible(u, fid)) throw new HttpError(404, 'En av filene finnes ikke');
      added += Number(db.run('INSERT INTO project_files (project_id, file_id, added_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', p.id, fid, Date.now()).changes);
    }
    touch(p.id);
    return { added, ...view(u, ownProject(u, p.id)) };
  });
  f.delete('/api/projects/:id/files', async (req) => {
    const u = requireUser(req);
    const p = ownProject(u, (req.params as { id: string }).id);
    const b = (req.body ?? {}) as Q;
    const q = req.query as Q;
    const ids = b.ids !== undefined ? idList(b.ids) : typeof q.ids === 'string' ? q.ids.split(',') : [];
    let removed = 0;
    for (const fid of ids) removed += Number(db.run('DELETE FROM project_files WHERE project_id = ? AND file_id = ?', p.id, fid).changes);
    touch(p.id);
    return { removed, ...view(u, ownProject(u, p.id)) };
  });

  // ---------- appvelgeren ----------
  // Appvelgeren: lenkene går rett til tjenestene (naboene i Skjold Cloud). Se appvelger.ts.
  const appvelger = lagAppvelger({
    her: 'drive',
    fetch: (...a) => app.ctx.fetch(...a),
    kobling: () => {
      const s = db.getSetting<{ url: string; server_id: string; server_secret: string }>('cloud');
      return s?.server_id && s.server_secret ? s : null;
    },
    // Skriv og Notat: adressen administratoren har lagt inn (Administrasjon eller miljøet) går foran naboen.
    overstyr: () => {
      const k = appAdresser(app);
      const valgt = (a: 'skriv' | 'notat') => (k[a].fra === 'innstilling' || k[a].fra === 'miljo' ? k[a].adresser[0] : undefined);
      return { skriv: valgt('skriv'), notat: valgt('notat') };
    },
  });
  f.get('/api/apps', async (req) => {
    requireUser(req);
    const kjente = appAdresser(app);
    const liste = await appvelger.liste();
    return {
      source: liste.cloud_url ? 'skjold-cloud' : 'standard',
      cloud_url: liste.cloud_url,
      apps: liste.apps.map((a) => {
        if (a.id !== 'skriv' && a.id !== 'notat') return a;
        return {
          ...a,
          // Ingen nabo i Skjold Cloud: standardadressen (skriv.<samme domene som Drive>), hvis Drive har en.
          url: a.url ?? kjente[a.id].adresser[0] ?? null,
          // Om Drive kan lage dokumenter der («Ny») og åpne snarveiene.
          snarvei: { ext: SNARVEI_APPER[a.id].ext, mime: SNARVEI_APPER[a.id].mime, ny: kjente[a.id].adresser.length > 0 },
          adresser: kjente[a.id].adresser,
        };
      }),
    };
  });
}
