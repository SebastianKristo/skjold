import type { Asset } from './types';

export type GlimtType = 'image' | 'video' | undefined;
export type GlimtTreff = Asset & { sub: string; hvorfor: string; utdrag?: string };
type Rad = {
  id: string; type: 'image' | 'video'; title?: string; sub?: string; why?: string;
  taken_at?: string; at?: number; duration_ms?: number; is_favorite?: boolean; excerpt?: string;
};

export function glimtTreff(rows: Rad[]): GlimtTreff[] {
  return rows.filter(r => r && typeof r.id === 'string' && /^[\w-]+$/.test(r.id) &&
    (r.type === 'image' || r.type === 'video')).map(r => ({
    id: r.id, type: r.type, takenAt: r.taken_at ?? '', fileName: r.title,
    isFavorite: !!r.is_favorite, isTrashed: false, isArchived: false, durationMs: r.duration_ms,
    treffMs: r.type === 'video' && r.at != null && Number.isFinite(r.at) && r.at >= 0 ? Math.round(r.at * 1000) : undefined,
    sub: r.sub ?? '', hvorfor: r.why ?? '', utdrag: r.excerpt,
  }));
}

export function glimtSti(a: GlimtTreff) {
  return '/bilde/' + encodeURIComponent(a.id) + (a.treffMs == null ? '' : '?t=' + a.treffMs / 1000);
}

const GRUNN: Record<string, string> = {
  'ikke-koblet': 'Glimt er ikke koblet til', 'svarte-ikke': 'Glimt svarte ikke', pause: 'analysen står på pause',
  'egne-ord': 'dine egne ord',
};
/** Hvem som tolket søket. Et lokalt søk skal aldri se ut som et svar fra Glimt. */
export function glimtKilde(svar: { tolket?: string | null; glimt?: string }) {
  if (svar.tolket) return 'Glimt · ' + svar.tolket;
  const grunn = svar.glimt ? GRUNN[svar.glimt] : undefined;
  return 'Lokalt søk' + (grunn ? ' · ' + grunn : '');
}
