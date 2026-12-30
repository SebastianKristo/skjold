import { cleanPath } from './paths';
import type { ActivityItem, Change, ChangesPage, Entry, EntryInfo, HomeData, Label, LabelKey, Me, MyShare, Project, Share, SystemInfo, Usage, Version } from './types';

// Gjør svarene fra serveren om til typene appen bruker. Tåler at felt mangler, at tall kommer som tekst,
// og at datoer kommer som ISO-tekst i stedet for millisekunder.

type O = Record<string, unknown>;
const obj = (x: unknown): O => (x && typeof x === 'object' ? (x as O) : {});
const str = (x: unknown, d = '') => (x === null || x === undefined ? d : String(x));
const num = (x: unknown, d = 0) => { const n = Number(x); return Number.isFinite(n) ? n : d; };
const bool = (x: unknown) => x === true || x === 1 || x === '1' || x === 'true';

/** Tid som millisekunder. Tåler sekunder, ms og ISO-tekst. */
export function ms(x: unknown): number {
  if (x === null || x === undefined || x === '') return 0;
  if (typeof x === 'number') return x < 1e11 ? x * 1000 : x;
  if (/^\d+$/.test(String(x))) return ms(Number(x));
  const t = Date.parse(String(x));
  return Number.isNaN(t) ? 0 : t;
}

/** De fem etikettene i fast rekkefølge (som serveren). */
export const LABEL_KEYS: LabelKey[] = ['rod', 'gronn', 'bla', 'gra', 'gul'];

/** Etiketter kan komme som liste eller kommaliste. Ukjente hoppes over. */
export function labelList(x: unknown): LabelKey[] {
  const raw = Array.isArray(x) ? x.map(String) : typeof x === 'string' ? x.split(',') : [];
  const set = new Set(raw.map((v) => v.trim()));
  return LABEL_KEYS.filter((k) => set.has(k));
}

export function entry(x: unknown): Entry {
  const o = obj(x);
  const path = cleanPath(str(o.path, '/'));
  const name = str(o.name) || (path === '/' ? '' : path.slice(path.lastIndexOf('/') + 1));
  const owner = o.owner ? obj(o.owner) : null;
  return {
    id: str(o.id),
    name,
    path,
    type: o.type === 'folder' || o.type === 'dir' || o.type === 'directory' ? 'folder' : 'file',
    size: num(o.size),
    mime: str(o.mime, o.type === 'folder' ? 'inode/directory' : 'application/octet-stream'),
    mtime: ms(o.mtime),
    etag: str(o.etag),
    starred: bool(o.starred),
    shared: bool(o.shared),
    has_thumb: bool(o.has_thumb),
    color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : null,
    labels: labelList(o.labels),
    link_shared: bool(o.link_shared),
    locked: bool(o.locked),
    encrypted: bool(o.encrypted),
    created_at: o.created_at === undefined || o.created_at === null ? undefined : ms(o.created_at),
    shared_at: o.shared_at === undefined || o.shared_at === null ? undefined : ms(o.shared_at),
    role: o.role === 'owner' || o.role === 'editor' || o.role === 'viewer' ? o.role : undefined,
    trashed_at: o.trashed_at === undefined || o.trashed_at === null ? null : ms(o.trashed_at),
    owner: owner ? { id: str(owner.id), name: str(owner.name) || undefined, username: str(owner.username) || undefined, avatar_url: (owner.avatar_url as string | null) ?? null, ring: bool(owner.ring) } : null,
  };
}

/** Aktivitet (v1.2). Ukjente typer hoppes over. */
const ACT_TYPES = ['created', 'folder_created', 'edited', 'moved', 'renamed', 'trashed', 'shared_link', 'shared_user', 'shared_with_you'];
export function activity(x: unknown): ActivityItem[] {
  const o = obj(x);
  const list = Array.isArray(o.items) ? o.items : [];
  return list.map(obj).filter((a) => ACT_TYPES.includes(str(a.type))).map((a) => {
    const actor = a.actor ? obj(a.actor) : null;
    const target = a.target ? obj(a.target) : null;
    return {
      id: str(a.id),
      type: str(a.type) as ActivityItem['type'],
      at: ms(a.at),
      actor: actor ? { id: str(actor.id), name: str(actor.name) || str(actor.username), avatar_url: (actor.avatar_url as string | null) ?? null, ring: bool(actor.ring) } : null,
      entry: a.entry ? entry(a.entry) : null,
      name: str(a.name),
      path: str(a.path, '/'),
      from_path: a.from_path ? str(a.from_path) : null,
      target: target ? { id: str(target.id), name: str(target.name) || str(target.username) } : null,
      role: a.role ? str(a.role) : null,
      count: Math.max(1, num(a.count, 1)),
      entries: Array.isArray(a.entries) ? a.entries.map(entry) : [],
    };
  });
}

/** Lister kan komme som [..] eller {entries: [..]} (eller items/files). */
export function entries(x: unknown, key = 'entries'): Entry[] {
  const o = obj(x);
  const list = Array.isArray(x) ? x : (o[key] ?? o.entries ?? o.items ?? o.files ?? []);
  return Array.isArray(list) ? list.map(entry) : [];
}

export function share(x: unknown): Share {
  const o = obj(x);
  return {
    id: str(o.id),
    kind: o.kind === 'user' ? 'user' : 'link',
    url: (o.url as string | null) ?? null,
    token: (o.token as string | null) ?? null,
    role: o.role === 'editor' ? 'editor' : 'viewer',
    user_id: (o.user_id as string | null) ?? null,
    expires_at: (o.expires_at as number | string | null) ?? null,
    allow_upload: bool(o.allow_upload),
    has_password: bool(o.has_password),
    created_at: (o.created_at as number | string | undefined) ?? undefined,
    invitasjon: bool(o.invitasjon),
  };
}

export function info(x: unknown): EntryInfo {
  const o = obj(x);
  return {
    ...entry(o),
    versions: num(o.versions),
    shares: Array.isArray(o.shares) ? o.shares.map(share) : [],
    pinned: bool(o.pinned),
    projects: Array.isArray(o.projects) ? o.projects.map(obj).map((p) => ({ id: str(p.id), name: str(p.name), color: typeof p.color === 'string' ? p.color : null })) : [],
  };
}

export function myShare(x: unknown): MyShare {
  const o = obj(x);
  const user = o.user ? obj(o.user) : null;
  return {
    ...share(o),
    path: cleanPath(str(o.path, '/')),
    name: str(o.name),
    type: o.type === 'folder' ? 'folder' : 'file',
    file_id: str(o.file_id),
    user_name: user ? str(user.name) || str(user.username) || null : null,
  };
}

export function project(x: unknown): Project {
  const o = obj(x);
  return {
    id: str(o.id),
    name: str(o.name),
    description: str(o.description),
    color: typeof o.color === 'string' && /^#[0-9a-f]{6}$/i.test(o.color) ? o.color : null,
    created_at: ms(o.created_at),
    updated_at: ms(o.updated_at),
    file_count: num(o.file_count),
    size: num(o.size),
    preview: Array.isArray(o.preview) ? o.preview.map(entry) : [],
  };
}

export function labels(x: unknown): Label[] {
  const o = obj(x);
  const list = Array.isArray(o.labels) ? o.labels.map(obj) : [];
  return list.filter((l) => LABEL_KEYS.includes(str(l.key) as LabelKey)).map((l) => ({ key: str(l.key) as LabelKey, name: str(l.name), color: str(l.color), count: num(l.count) }));
}

export function home(x: unknown): HomeData {
  const o = obj(x);
  const st = obj(o.storage);
  const by = obj(st.by_type);
  return {
    folders: (Array.isArray(o.folders) ? o.folders : []).map((f) => ({ ...entry(f), last_activity: ms(obj(f).last_activity), item_count: num(obj(f).item_count) })),
    files: (Array.isArray(o.files) ? o.files : []).map((f) => {
      const r = str(obj(f).reason);
      return { ...entry(f), reason: (['opened', 'edited', 'uploaded', 'shared'].includes(r) ? r : 'edited') as HomeData['files'][number]['reason'], reason_at: ms(obj(f).reason_at) || ms(obj(f).mtime) };
    }),
    pins: entries(o.pins),
    storage: {
      used_bytes: num(st.used_bytes),
      quota_bytes: st.quota_bytes === null || st.quota_bytes === undefined ? null : num(st.quota_bytes),
      free_bytes: st.free_bytes === null || st.free_bytes === undefined ? null : num(st.free_bytes),
      by_type: Object.fromEntries(Object.entries(by).map(([k, v]) => {
        const t = obj(v);
        // Eldre form: bare antall byte per type.
        return [k, typeof v === 'number' || typeof v === 'string' ? { count: 0, bytes: num(v) } : { count: num(t.count), bytes: num(t.bytes) }];
      })),
    },
  };
}

export function version(x: unknown): Version {
  const o = obj(x);
  return { id: str(o.id), size: num(o.size), mtime: ms(o.mtime), created_at: (o.created_at as number | string) ?? 0 };
}

export function me(x: unknown): Me {
  const o = obj(x);
  return {
    id: str(o.id),
    username: str(o.username),
    email: str(o.email),
    name: str(o.name) || str(o.username) || str(o.email),
    avatar_url: (o.avatar_url as string | null) ?? null,
    role: o.role === 'admin' ? 'admin' : 'user',
    skjold: bool(o.skjold),
    skjold_session: bool(o.skjold_session),
    ring: bool(o.ring),
    quota_bytes: o.quota_bytes === null || o.quota_bytes === undefined ? null : num(o.quota_bytes),
    used_bytes: num(o.used_bytes),
  };
}

export function usage(x: unknown): Usage {
  const o = obj(x);
  const by = obj(o.by_type);
  return {
    used_bytes: num(o.used_bytes),
    quota_bytes: o.quota_bytes === null || o.quota_bytes === undefined ? null : num(o.quota_bytes),
    by_type: Object.fromEntries(Object.entries(by).map(([k, v]) => [k, num(v)])),
  };
}

export function systemInfo(x: unknown): SystemInfo {
  const o = obj(x);
  const sk = obj(o.skjold);
  return { name: str(o.name, 'Skjold Drive'), version: str(o.version), setup: bool(o.setup), skjold: { login: bool(sk.login) }, webdav: str(o.webdav, '/dav') };
}

export function change(x: unknown): Change {
  const o = obj(x);
  const op = o.op === 'delete' || o.op === 'move' ? o.op : 'upsert';
  return { seq: num(o.seq), op, path: cleanPath(str(o.path)), from_path: o.from_path ? cleanPath(str(o.from_path)) : null, entry: o.entry ? entry(o.entry) : null };
}

export function changesPage(x: unknown): ChangesPage {
  const o = obj(x);
  return { cursor: num(o.cursor), more: bool(o.more), reset: bool(o.reset), changes: Array.isArray(o.changes) ? o.changes.map(change) : [] };
}
