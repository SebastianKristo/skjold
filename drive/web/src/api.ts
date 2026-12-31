// Klienten mot drive/server. Web-appen bruker cookien (skjold_drive) som serveren setter ved innlogging.

export interface Entry {
  id: string;
  name: string;
  path: string;
  type: 'file' | 'folder';
  size: number;
  mime: string | null;
  mtime: number;
  etag: string;
  starred: boolean;
  shared: boolean;
  has_thumb: boolean;
  parent_id: string | null;
  /** Mappefarge (#rrggbb) eller null. */
  color: string | null;
  labels: LabelKey[];
  link_shared: boolean;
  created_at: number;
  /** En låst mappe (eget passord, filene er kryptert). */
  locked?: boolean;
  /** Ligger i en låst mappe. */
  encrypted?: boolean;
  owner?: { id: string; username: string; name: string; avatar_url: string | null; ring: boolean };
  trashed_at?: number;
  purge_at?: number;
  role?: 'owner' | 'viewer' | 'editor';
  shared_at?: number;
}

export type LabelKey = 'rod' | 'gronn' | 'bla' | 'gra' | 'gul';
export interface Label { key: LabelKey; name: string; color: string; count: number }

export interface ActivityItem {
  id: string;
  type: 'created' | 'folder_created' | 'edited' | 'moved' | 'renamed' | 'trashed' | 'shared_link' | 'shared_user' | 'shared_with_you';
  at: number;
  actor: User | null;
  entry: Entry | null;
  name: string;
  path: string;
  from_path: string | null;
  target: User | null;
  role: string | null;
  count: number;
  entries: Entry[];
}

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string | null;
  created_at: number;
  updated_at: number;
  file_count: number;
  size: number;
  preview: Entry[];
}

export interface HomeData {
  folders: (Entry & { last_activity: number; item_count: number })[];
  files: (Entry & { reason: 'opened' | 'edited' | 'uploaded' | 'shared'; reason_at: number })[];
  pins: Entry[];
  storage: { used_bytes: number; quota_bytes: number | null; free_bytes: number | null; by_type: Record<string, { count: number; bytes: number }> };
}

export interface AppTile {
  id: string; name: string; description: string; color: string;
  /** Adressen til tjenesten (naboen i Skjold Cloud), «/» for Drive selv, eller null (nedtonet). */
  url: string | null;
  /** Tjenesten man står i (Drive). */
  her?: boolean;
  /** Skriv og Notat: snarveiene i Drive, og om «Ny» virker (adressen er kjent). */
  snarvei?: { ext: string; mime: string; ny: boolean };
}

/** En snarvei til et dokument i Skjold Skriv eller Skjold Notat (GET /api/snarvei). */
export interface SnarveiInfo {
  app: 'skriv' | 'notat'; id: string; url: string; tittel: string; endret: string; utdrag?: string;
  /** Adressen hører til en app Drive kjenner. */
  kjent: boolean; produkt: string;
}

/** En ekstern disk (Skjold Drive Lager), f.eks. et datasett på TrueNAS hjemme hos brukeren. */
export interface Disk {
  id: string;
  name: string;
  online: boolean;
  host: string | null;
  version: string | null;
  read_only: boolean;
  total_bytes: number | null;
  free_bytes: number | null;
  /** Med i Skjold Backup (eierens backup får en kopi). */
  backup: boolean;
  backup_at: number | null;
  created_at: number;
  last_seen_at: number | null;
  /** Id-en til roten (`disk:<id>:/`). Filene på disken har id `disk:<id>:<sti>`. */
  root_id: string;
}

export interface User {
  id: string;
  username: string;
  email: string | null;
  name: string;
  avatar_url: string | null;
  role: 'admin' | 'user';
  skjold: boolean;
  skjold_session: boolean;
  ring: boolean;
}

export interface Me extends User {
  quota_bytes: number | null;
  used_bytes: number;
  has_password: boolean;
  /** Tofaktor (kode fra autentiseringsappen) er på for innlogging med passord. */
  two_factor?: boolean;
  /** Disken filene ligger på (null hvis serveren ikke kunne lese den). */
  disk_total_bytes?: number | null;
  disk_free_bytes?: number | null;
}

export interface Share {
  id: string;
  file_id: string;
  kind: 'link' | 'user';
  role: 'viewer' | 'commenter' | 'editor';
  token: string | null;
  url: string | null;
  user: User | null;
  has_password: boolean;
  expires_at: number | null;
  allow_upload: boolean;
  created_at: number;
  /** Lenken hører til en invitasjon på e-post (vises under «Gjester»). */
  invitasjon?: boolean;
}

export interface Info extends Entry {
  versions: number;
  shares: Share[];
  role: 'owner' | 'editor' | 'viewer';
  ancestors: { id: string; name: string; path: string }[];
  projects: { id: string; name: string; color: string | null }[];
  pinned: boolean;
}

export interface Version {
  id: string;
  size: number;
  mtime: number;
  created_at: number;
}

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly data?: any) {
    super(message);
  }
}

async function call<T>(method: string, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const r = await fetch(url, {
    method, signal,
    credentials: 'same-origin',
    headers: body !== undefined ? { 'content-type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data: any = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    /* ikke JSON */
  }
  if (!r.ok) {
    if (r.status === 401 && !url.startsWith('/api/public/')) window.dispatchEvent(new Event('drive:logget-ut'));
    throw new ApiError(r.status, data?.error ?? `Feil ${r.status}`, data);
  }
  return data as T;
}

const q = (o: Record<string, string | number | undefined | null>) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');

/** «Mappe» i appen: id ('root' for Min Drive). */
export const api = {
  get: <T>(url: string) => call<T>('GET', url),
  post: <T>(url: string, body?: unknown) => call<T>('POST', url, body ?? {}),
  patchUrl: <T>(url: string, body?: unknown) => call<T>('PATCH', url, body ?? {}),
  put: <T>(url: string, body?: unknown) => call<T>('PUT', url, body ?? {}),
  del: <T>(url: string, body?: unknown) => call<T>('DELETE', url, body),

  info: () => call<{ name: string; version: string; setup: boolean; skjold: { login: boolean; passkey?: boolean }; passkey?: boolean; webdav: string; chunk_size: number }>('GET', '/api/system/info'),
  me: () => call<Me>('GET', '/api/me', undefined, AbortSignal.timeout(20000)),
  list: (id: string, sort = 'name', order = 'asc') => call<{ folder: Entry; entries: Entry[] }>('GET', `/api/files?${q({ id, sort, order })}`),
  fileInfo: (id: string, signal?: AbortSignal) => call<Info>('GET', `/api/files/info?${q({ id })}`, undefined, signal),
  newFolder: (parent_id: string, name: string) => call<Entry>('POST', '/api/files/folder', { parent_id, name, conflict: 'rename' }),
  mkdir: (parentId: string, name: string, color?: string | null) => call<Entry>('POST', '/api/files/folder', { parent_id: parentId, name, color }),
  patch: (id: string, body: { color?: string | null; labels?: LabelKey[]; starred?: boolean }) => call<Entry>('PATCH', '/api/files', { id, ...body }),
  rename: (id: string, name: string) => call<Entry>('POST', '/api/files/rename', { id, name }),
  move: (id: string, parentId: string) => call<Entry>('POST', '/api/files/move', { id, parent_id: parentId }),
  copy: (id: string, parentId: string, name?: string) => call<Entry>('POST', '/api/files/copy', { id, parent_id: parentId, name }),
  trash: (ids: string[]) => call('DELETE', `/api/files?${q({ ids: ids.join(',') })}`),
  star: (id: string, starred: boolean) => call<Entry>('POST', '/api/files/star', { id, starred }),
  versions: (id: string) => call<{ versions: Version[] }>('GET', `/api/files/versions?${q({ id })}`),
  restoreVersion: (vid: string) => call<Entry>('POST', `/api/files/versions/${vid}/restore`),

  home: () => call<HomeData>('GET', '/api/home'),
  activity: (o: { id?: string; before?: number; limit?: number } = {}) => call<{ items: ActivityItem[]; next_before: number | null }>('GET', `/api/activity?${q(o)}`),
  labels: () => call<{ labels: Label[] }>('GET', '/api/labels'),
  pins: () => call<{ entries: Entry[] }>('GET', '/api/pins'),
  pin: (id: string, on: boolean) => (on ? call<{ entries: Entry[] }>('POST', '/api/pins', { id }) : call<{ entries: Entry[] }>('DELETE', `/api/pins/${encodeURIComponent(id)}`)),
  projects: () => call<{ projects: Project[] }>('GET', '/api/projects'),
  project: (id: string) => call<Project & { entries: Entry[] }>('GET', `/api/projects/${encodeURIComponent(id)}`),
  newProject: (b: { name: string; description?: string; color?: string | null; ids?: string[] }) => call<Project>('POST', '/api/projects', b),
  editProject: (id: string, b: { name?: string; description?: string; color?: string | null }) => call<Project>('PATCH', `/api/projects/${encodeURIComponent(id)}`, b),
  deleteProject: (id: string) => call('DELETE', `/api/projects/${encodeURIComponent(id)}`),
  addToProject: (id: string, ids: string[]) => call<Project & { added: number }>('POST', `/api/projects/${encodeURIComponent(id)}/files`, { ids }),
  removeFromProject: (id: string, ids: string[]) => call<Project>('DELETE', `/api/projects/${encodeURIComponent(id)}/files`, { ids }),
  snarvei: (id: string) => call<SnarveiInfo>('GET', `/api/snarvei?${q({ id })}`),
  apps: () => call<{ source: string; cloud_url: string | null; apps: AppTile[] }>('GET', '/api/apps'),
  search: (o: { q?: string; type?: string; source?: string; modified_after?: number; label?: string; sort?: string }) => call<{ entries: Entry[] }>('GET', `/api/search?${q(o)}`),

  disks: () => call<{ enabled: boolean; disks: Disk[] }>('GET', '/api/disks'),
  diskPair: (name: string) => call<{ code: string; expires_at: number; drive_url: string }>('POST', '/api/disks/pair', { name }),
  diskPatch: (id: string, b: { name?: string; backup?: boolean }) => call<Disk>('PATCH', `/api/disks/${encodeURIComponent(id)}`, b),
  diskRemove: (id: string) => call('DELETE', `/api/disks/${encodeURIComponent(id)}`),
  diskList: (id: string, path: string) => call<{ disk: Disk; folder: Entry; entries: Entry[] }>('GET', `/api/disks/${encodeURIComponent(id)}/files?${q({ path })}`),
  diskMkdir: (id: string, path: string) => call<Entry>('POST', `/api/disks/${encodeURIComponent(id)}/folder`, { path, conflict: 'rename' }),
  diskMove: (id: string, from: string, b: { to?: string; name?: string }) => call<Entry>('POST', `/api/disks/${encodeURIComponent(id)}/move`, { from, ...b }),
  diskDelete: (id: string, path: string) => call('DELETE', `/api/disks/${encodeURIComponent(id)}/files?${q({ path })}`),
  diskSearch: (id: string, qs: string) => call<{ entries: Entry[]; truncated: boolean }>('GET', `/api/disks/${encodeURIComponent(id)}/search?${q({ q: qs })}`),
  diskToDrive: (id: string, path: string) => call<Entry>('POST', `/api/disks/${encodeURIComponent(id)}/copy-to-drive`, { path }),

  download: (id: string) => `/api/files/download?${q({ id })}`,
  inline: (id: string) => `/api/files/download?${q({ id, inline: 1 })}`,
  zip: (id: string) => `/api/files/zip?${q({ id })}`,
  thumb: (e: Entry, size = 256) => `/api/thumb?${q({ id: e.id, size, v: e.etag.slice(0, 8) })}`,
};

export interface UploadJob {
  id: string;
  name: string;
  size: number;
  done: number;
  state: 'venter' | 'laster' | 'ferdig' | 'feil' | 'avbrutt';
  error?: string;
  abort?: () => void;
}

const CHUNK_OVER = 50 * 1024 * 1024;

function xhrPut(url: string, body: Blob, onProgress: (n: number) => void, setAbort: (f: () => void) => void, headers: Record<string, string> = {}): Promise<any> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.withCredentials = true;
    x.setRequestHeader('content-type', 'application/octet-stream');
    for (const [k, v] of Object.entries(headers)) x.setRequestHeader(k, v);
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onload = () => {
      let data: any;
      try {
        data = JSON.parse(x.responseText);
      } catch {
        data = undefined;
      }
      if (x.status >= 200 && x.status < 300) resolve(data);
      else reject(new ApiError(x.status, data?.error ?? `Feil ${x.status}`, data));
    };
    x.onerror = () => reject(new ApiError(0, 'Mistet forbindelsen'));
    x.onabort = () => reject(new ApiError(-1, 'Avbrutt'));
    setAbort(() => x.abort());
    x.send(body);
  });
}

/**
 * Last opp én fil til en mappe (parent_id + sti under den, for mapper som dras inn).
 * Små filer går i én PUT; store i biter (fortsetter der den slapp ved brudd).
 */
export async function uploadFile(file: File, parentId: string, relPath: string, job: UploadJob, onChange: () => void): Promise<Entry> {
  const parts = relPath.split('/').filter(Boolean);
  const name = parts.pop() ?? file.name;
  let parent = parentId;
  // Mapper fra dra-og-slipp: lag dem først (finnes de, brukes de).
  for (const dir of parts) {
    try {
      parent = (await api.mkdir(parent, dir)).id;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) throw e;
      const list = await api.list(parent);
      const found = list.entries.find((x) => x.name === dir && x.type === 'folder');
      if (!found) throw e;
      parent = found.id;
    }
  }
  job.state = 'laster';
  onChange();
  const mtime = file.lastModified || Date.now();
  if (file.size <= CHUNK_OVER) {
    return xhrPut(`/api/files/upload?${q({ parent_id: parent, name, mtime })}`, file, (n) => {
      job.done = n;
      onChange();
    }, (a) => (job.abort = a));
  }
  const s = await api.post<{ id: string; chunk_size: number }>('/api/uploads', { parent_id: parent, name, size: file.size, mtime });
  let offset = 0;
  let fails = 0;
  while (offset < file.size) {
    const end = Math.min(file.size, offset + s.chunk_size);
    try {
      const r = await xhrPut(`/api/uploads/${s.id}?offset=${offset}`, file.slice(offset, end), (n) => {
        job.done = offset + n;
        onChange();
      }, (a) => (job.abort = a));
      offset = r.offset;
      fails = 0;
    } catch (e) {
      if (e instanceof ApiError && e.status === -1) throw e;
      if (++fails > 5) throw e;
      // Brudd: spør hvor langt vi kom, vent litt og fortsett.
      await new Promise((res) => setTimeout(res, 1000 * fails));
      offset = (await api.get<{ offset: number }>(`/api/uploads/${s.id}`)).offset;
    }
  }
  return api.post<Entry>(`/api/uploads/${s.id}/finish`, {});
}

/** Last opp én fil til en ekstern disk. Store filer går i biter (16 MB), og fortsetter der de slapp ved brudd. */
export async function uploadToDisk(diskId: string, dir: string, file: File, job: UploadJob, onChange: () => void): Promise<Entry> {
  const path = `${dir === '/' ? '' : dir}/${file.name}`;
  const base = `/api/disks/${encodeURIComponent(diskId)}/upload`;
  const mtime = file.lastModified || Date.now();
  job.state = 'laster';
  onChange();
  const BIT = 16 * 1024 * 1024;
  if (file.size <= BIT * 2) {
    return xhrPut(`${base}?${q({ path, mtime, conflict: 'rename' })}`, file, (n) => {
      job.done = n;
      onChange();
    }, (a) => (job.abort = a));
  }
  let offset = 0;
  let fails = 0;
  for (;;) {
    const end = Math.min(file.size, offset + BIT);
    try {
      const r = await xhrPut(`${base}?${q({ path, offset, total: file.size, mtime, conflict: 'rename' })}`, file.slice(offset, end), (n) => {
        job.done = offset + n;
        onChange();
      }, (a) => (job.abort = a));
      if (!('offset' in r) || r.done !== false) return r as Entry;
      offset = r.offset;
      fails = 0;
    } catch (e) {
      if (e instanceof ApiError && e.status === -1) throw e;
      if (e instanceof ApiError && e.status === 409 && typeof e.data?.offset === 'number') {
        offset = e.data.offset;
        continue;
      }
      if (++fails > 5) throw e;
      await new Promise((res) => setTimeout(res, 1000 * fails));
    }
  }
}
