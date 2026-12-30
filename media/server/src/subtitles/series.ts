import { get, run, json } from '../db.js';
import { badRequest } from '../util/misc.js';
import { normalizeLang } from '../util/lang.js';
import type { FastifyInstance } from 'fastify';
type Selection = { series: string; language: string; forced: boolean; hearingImpaired: boolean };
function read(uid: string) {
  const u = get<{ preferences: string }>('SELECT preferences FROM users WHERE id=?', uid);
  return json<Record<string, unknown>>(u?.preferences ?? '{}', {});
}
function choices(p: Record<string, unknown>): Selection[] {
  return Array.isArray(p.seriesSubtitles) ? p.seriesSubtitles : [];
}
export function seriesTrack<
  T extends { language: string | null; forced: boolean | number; hearing_impaired?: number; hearingImpaired?: boolean },
>(uid: string, series: string | null | undefined, tracks: T[]) {
  if (!series) return null;
  const saved = choices(read(uid)).find((s) => s.series === series);
  if (!saved) return null;
  const candidates = tracks.filter((t) => normalizeLang(t.language) === saved.language && !!t.forced === saved.forced);
  return (
    candidates.find((t) => !!(t.hearingImpaired ?? t.hearing_impaired) === saved.hearingImpaired) ??
    candidates[0] ??
    null
  );
}
export function seriesRoutes(app: FastifyInstance) {
  app.put<{ Body: Selection }>('/api/me/series-subtitles', async (req) => {
    const b = req.body;
    if (
      !b ||
      typeof b.series !== 'string' ||
      !b.series ||
      b.series.length > 128 ||
      typeof b.language !== 'string' ||
      (b.language !== '' && !/^[a-z]{3}$/.test(b.language)) ||
      typeof b.forced !== 'boolean' ||
      typeof b.hearingImpaired !== 'boolean'
    )
      throw badRequest('Velg serie og tekstspor');
    const p = read(req.user.id),
      list = choices(p).filter((s) => s.series !== b.series);
    if (b.language)
      list.unshift({ series: b.series, language: b.language, forced: b.forced, hearingImpaired: b.hearingImpaired });
    run(
      'UPDATE users SET preferences=? WHERE id=?',
      JSON.stringify({ ...p, seriesSubtitles: list.slice(0, 200) }),
      req.user.id,
    );
    return { ok: true };
  });
}
