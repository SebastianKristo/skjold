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
  owner?: { id: string; username: string; name: string };
  trashed_at?: number;
  purge_at?: number;
  role?: 'owner' | 'viewer' | 'editor';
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
}

export interface Share {
  id: string;
  file_id: string;
  kind: 'link' | 'user';
  role: 'viewer' | 'editor';
  token: string | null;
  url: string | null;
  user: User | null;
  has_password: boolean;
  expires_at: number | null;
  allow_upload: boolean;
  created_at: number;
}

export interface Info extends Entry {
  versions: number;
  shares: Share[];
  role: 'owner' | 'editor' | 'viewer';
  ancestors: { id: string; name: string; path: string }[];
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

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method,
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
  patch: <T>(url: string, body?: unknown) => call<T>('PATCH', url, body ?? {}),
  put: <T>(url: string, body?: unknown) => call<T>('PUT', url, body ?? {}),
  del: <T>(url: string, body?: unknown) => call<T>('DELETE', url, body),

  info: () => call<{ name: string; version: string; setup: boolean; skjold: { login: boolean }; webdav: string; chunk_size: number }>('GET', '/api/system/info'),
  me: () => call<Me>('GET', '/api/me'),
  list: (id: string, sort = 'name', order = 'asc') => call<{ folder: Entry; entries: Entry[] }>('GET', `/api/files?${q({ id, sort, order })}`),
  fileInfo: (id: string) => call<Info>('GET', `/api/files/info?${q({ id })}`),
  mkdir: (parentId: string, name: string) => call<Entry>('POST', '/api/files/folder', { parent_id: parentId, name }),
  rename: (id: string, name: string) => call<Entry>('POST', '/api/files/rename', { id, name }),
  move: (id: string, parentId: string) => call<Entry>('POST', '/api/files/move', { id, parent_id: parentId }),
  copy: (id: string, parentId: string, name?: string) => call<Entry>('POST', '/api/files/copy', { id, parent_id: parentId, name }),
  trash: (ids: string[]) => call('DELETE', `/api/files?${q({ ids: ids.join(',') })}`),
  star: (id: string, starred: boolean) => call<Entry>('POST', '/api/files/star', { id, starred }),
  versions: (id: string) => call<{ versions: Version[] }>('GET', `/api/files/versions?${q({ id })}`),
  restoreVersion: (vid: string) => call<Entry>('POST', `/api/files/versions/${vid}/restore`),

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
