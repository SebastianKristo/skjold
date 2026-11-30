import { api } from './api';

/**
 * Admin: Immich-brukere, koblingen til Bilder-brukere, Skjold Cloud-medlemmer og filer som ikke finnes.
 * Ligger for seg (ikke i api.ts), så det ikke krasjer med endringer i resten av appen.
 */

export interface ImmichUserRow {
  immichId: string;
  email: string;
  name: string;
  isAdmin: boolean;
  avatarUrl: string | null;
  assetCount: number | null;
  /** Innholdet kan leses (databasen, eller API med nøkkel for brukeren). */
  readable: boolean;
  hasKey: boolean;
  userId: string | null;
  skip: boolean;
  lastImportAt: string | null;
  suggestion: { userId?: string; create?: { skjoldSub: string; email: string | null; name: string }; reason: 'email' | 'cloud' } | null;
}

export interface BilderUserLite { id: string; email: string; name: string; avatarUrl: string | null; skjold: boolean }
export interface CloudMember { sub: string; email: string | null; name: string; picture: string | null; userId?: string | null; linked?: boolean }

export interface ImmichTable {
  source: 'api' | 'db';
  users: ImmichUserRow[];
  bilderUsers: BilderUserLite[];
  cloudMembers: CloudMember[];
}

/** Ett valg i koblingstabellen. */
export type LinkChoice = { kind: 'user'; userId: string } | { kind: 'cloud'; sub: string } | { kind: 'skip' } | { kind: 'none' };

export interface UserImportProgress {
  immichId: string;
  name: string;
  email: string;
  userId: string;
  state: 'waiting' | 'running' | 'done' | 'failed';
  phase?: string | null;
  total: number | null;
  done: number;
  counts: Record<string, number>;
  error?: string | null;
  /** Album eller avlukket mappe (mangler: biblioteket). */
  dest?: { kind: 'album' | 'folder'; name?: string } | null;
}

export interface OfflineStatus {
  count: number;
  immich: number;
  examples: { id: string; original_name: string; original_path: string; immich_path: string | null; reason: string | null; owner_email: string }[];
  roots: { path: string; exists: boolean }[];
  rescan: { state: string; checked: number; found: number; missing: number; total: number };
}

const withToken = (path: string) => `${api.serverUrl}${path}${api.token ? `${path.includes('?') ? '&' : '?'}t=${encodeURIComponent(api.token)}` : ''}`;
const COUNTS = ['imported', 'linked', 'copied', 'existing', 'skipped', 'failed', 'missing', 'people', 'faces', 'thumbs', 'relocated', 'moved', 'kept'];

export async function immichSettings(): Promise<{ configured: boolean; url: string | null; api: boolean; db: boolean; source: 'api' | 'db' | null }> {
  return api.req('/api/admin/immich');
}

export async function saveImmichDb(dbUrl: string): Promise<{ users?: number }> {
  return api.req('/api/admin/immich', { method: 'POST', body: { db_url: dbUrl } });
}

export async function immichTable(): Promise<ImmichTable> {
  const r = await api.req<any>('/api/admin/immich/users');
  return {
    source: r.source,
    users: (r.users ?? []).map((u: any): ImmichUserRow => ({
      immichId: u.immich_id, email: u.email ?? '', name: u.name ?? '', isAdmin: Boolean(u.is_admin),
      avatarUrl: u.avatar_url ? withToken(u.avatar_url) : null, assetCount: u.asset_count ?? null, readable: Boolean(u.readable),
      hasKey: Boolean(u.has_key), userId: u.user_id ?? null, skip: Boolean(u.skip), lastImportAt: u.last_import_at ?? null,
      suggestion: u.suggestion
        ? { userId: u.suggestion.user_id, reason: u.suggestion.reason, create: u.suggestion.create ? { skjoldSub: u.suggestion.create.skjold_sub, email: u.suggestion.create.email, name: u.suggestion.create.name } : undefined }
        : null,
    })),
    bilderUsers: (r.bilder_users ?? []).map((u: any) => ({ id: u.id, email: u.email, name: u.name, avatarUrl: u.avatar_url ?? null, skjold: Boolean(u.skjold) })),
    cloudMembers: (r.cloud_members ?? []).map((m: any) => ({ sub: m.sub, email: m.email, name: m.name, picture: m.picture })),
  };
}

/** Valget som står i tabellen nå: lagret kobling, ellers forslaget. */
export function currentChoice(u: ImmichUserRow): LinkChoice {
  if (u.skip) return { kind: 'skip' };
  if (u.userId) return { kind: 'user', userId: u.userId };
  if (u.suggestion?.userId) return { kind: 'user', userId: u.suggestion.userId };
  if (u.suggestion?.create) return { kind: 'cloud', sub: u.suggestion.create.skjoldSub };
  return { kind: 'none' };
}

export async function saveLinks(links: { immichId: string; choice: LinkChoice; apiKey?: string }[]) {
  const body = links.map(({ immichId, choice, apiKey }) => ({
    immich_id: immichId,
    ...(choice.kind === 'user' ? { user_id: choice.userId } : choice.kind === 'cloud' ? { create: { skjold_sub: choice.sub } } : choice.kind === 'skip' ? { skip: true } : { user_id: null }),
    ...(apiKey !== undefined ? { api_key: apiKey } : {}),
  }));
  return api.req<{ ok: boolean; created: string[] }>('/api/admin/immich/users', { method: 'PUT', body: { links: body } });
}

export async function importAll(opts: object) {
  return api.req('/api/admin/immich/import', { method: 'POST', body: { ...opts, all: true } });
}

/** Fremdriften per bruker (fra GET /api/admin/immich/import). */
export async function userProgress(): Promise<{ users: UserImportProgress[]; partners: number; sharedAlbums: number; notes: string[] }> {
  const r = await api.req<any>('/api/admin/immich/import');
  return {
    users: (r.users ?? []).map((u: any) => ({
      immichId: u.immich_id, name: u.name, email: u.email, userId: u.user_id, state: u.state, phase: u.phase ?? null, total: u.total ?? null,
      done: u.done ?? 0, error: u.error ?? null, dest: u.dest ? { kind: u.dest.kind, name: u.dest.name } : null,
      counts: Object.fromEntries(COUNTS.filter((k) => typeof u[k] === 'number' && u[k] > 0).map((k) => [k, u[k]])),
    })),
    partners: r.partners ?? 0,
    sharedAlbums: r.shared_albums ?? 0,
    notes: r.notes ?? [],
  };
}

export async function offlineStatus(): Promise<OfflineStatus> {
  return api.req('/api/admin/offline');
}

export async function rescanOffline() {
  return api.req('/api/admin/offline/rescan', { method: 'POST', body: {} });
}

export async function cloudMembers(): Promise<{ paired: boolean; members: CloudMember[] }> {
  const r = await api.req<any>('/api/admin/cloud/members');
  return { paired: Boolean(r.paired), members: (r.members ?? []).map((m: any) => ({ sub: m.sub, email: m.email, name: m.name, picture: m.picture, userId: m.user_id, linked: m.linked })) };
}

export interface AdminUserLinks { id: string; immich: { immichId: string; name: string; email: string } | null; skjold: boolean }

export async function usersWithLinks(): Promise<AdminUserLinks[]> {
  const r = await api.req<any[]>('/api/admin/users');
  return (r ?? []).map((u) => ({ id: u.id, skjold: Boolean(u.skjold), immich: u.immich ? { immichId: u.immich.immich_id, name: u.immich.name, email: u.immich.email } : null }));
}

/** Ny bruker. Med Skjold Cloud-konto og/eller Immich-bruker (importen starter da av seg selv). */
export async function createUser(input: { email?: string; name?: string; password?: string; role?: string; skjoldSub?: string; immichId?: string }) {
  return api.req<any>('/api/admin/users', {
    method: 'POST',
    body: { email: input.email || undefined, name: input.name || undefined, password: input.password || undefined, role: input.role, skjold_sub: input.skjoldSub, immich_id: input.immichId },
  });
}

export async function linkUser(id: string, patch: { skjoldSub?: string | null; immichId?: string | null }) {
  return api.req<any>(`/api/admin/users/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { ...(patch.skjoldSub !== undefined ? { skjold_sub: patch.skjoldSub } : {}), ...(patch.immichId !== undefined ? { immich_id: patch.immichId } : {}) },
  });
}
