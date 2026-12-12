import { api } from './api';
import * as N from './normalize';
import { adminBrukerFra, oversiktFra, type AdminBruker, type Fremdrift, type Oversikt } from './adminLogikk';
import type { JobQueue } from './types';

// API-kallene som bare Administrasjon bruker (resten ligger i api.ts og adminImmich.ts).

/** Oversikten øverst: server, disk, bilder, brukere, jobber, maskinlæring og Skjold Cloud. */
export async function hentOversikt(): Promise<Oversikt> {
  return oversiktFra(await api.req('/api/admin/oversikt'));
}

/** Alle brukerne, med lagring, kilde og om de er sperret. */
export async function hentBrukere(): Promise<AdminBruker[]> {
  const r = await api.req<any>('/api/admin/users');
  return N.list(r, 'users').map(adminBrukerFra);
}

/** Endre en bruker: rolle, lagringsgrense (byte, null = ingen), nytt passord eller sperret. */
export async function endreBruker(id: string, patch: { role?: 'admin' | 'user'; quota_bytes?: number | null; password?: string; is_disabled?: boolean; two_factor?: false }) {
  return api.req(`/api/admin/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: patch });
}

export interface FeiletJobb { id: string; type: string; error: string; attempts: number; updatedAt: string | null }

/** Jobbene med kø, feil, fremdrift og helsen til maskinlæringen. */
export async function hentJobber(): Promise<{ jobs: JobQueue[]; failed: FeiletJobb[]; progress: Record<string, Fremdrift>; ml: { ok: boolean } | null }> {
  const r = await api.req<any>('/api/admin/jobs');
  const progress: Record<string, Fremdrift> = {};
  for (const [k, v] of Object.entries(r?.progress ?? {})) progress[k] = { done: Number((v as any)?.done) || 0, total: Number((v as any)?.total) || 0 };
  return {
    jobs: N.jobs(r),
    failed: (Array.isArray(r?.failed) ? r.failed : []).map((f: any) => ({ id: String(f.id), type: String(f.type), error: String(f.error ?? ''), attempts: Number(f.attempts) || 0, updatedAt: f.updated_at ?? null })),
    progress,
    ml: r?.ml === undefined ? null : r.ml ? { ok: Boolean(r.ml.ok) } : null,
  };
}
