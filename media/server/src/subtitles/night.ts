import type { FastifyInstance } from 'fastify';
import { all, get, run } from '../db.js';
import { engineActive, engineState } from '../engine/state.js';
import { normalizeLang } from '../util/lang.js';
import { badRequest } from '../util/misc.js';
import { requireAdmin } from '../auth.js';
import type { SubtitleSearchResult } from './opensubtitles.js';

interface Plan {
  enabled: boolean;
  language: string;
  owner: string;
  offset: number;
  last: number;
  checked: number;
  added: number;
  errors: number;
}
const key = 'subtitleNightV1';
function read(): Plan {
  const v = get<{ value: string }>('SELECT value FROM settings WHERE key=?', key);
  return v
    ? JSON.parse(v.value)
    : { enabled: false, language: 'nor', owner: '', offset: 0, last: 0, checked: 0, added: 0, errors: 0 };
}
function write(p: Plan) {
  run('INSERT OR REPLACE INTO settings(key,value) VALUES(?,?)', key, JSON.stringify(p));
}
let busy = false;
export const nightRunning = () => busy;
function report() {
  const { owner, offset, ...status } = read();
  return { ...status, busy };
}
export function nightRoutes(app: FastifyInstance) {
  app.get('/api/admin/subtitle-night', async (req) => {
    requireAdmin(req);
    return report();
  });
  app.put<{ Body: { enabled: boolean; language: string } }>('/api/admin/subtitle-night', async (req) => {
    requireAdmin(req);
    const b = req.body;
    if (typeof b?.enabled !== 'boolean' || !['nor', 'eng', 'swe', 'dan', 'fin'].includes(b.language))
      throw badRequest('Velg et gyldig språk');
    const p = read();
    if (p.language !== b.language || p.owner !== req.user.id) p.offset = 0;
    write({ ...p, enabled: b.enabled, language: b.language, owner: req.user.id });
    return report();
  });
}

export function exact(hits: SubtitleSearchResult[], lang: string) {
  return hits
    .filter((h) => h.hashMatch === true && !h.forced && normalizeLang(h.language) === lang)
    .sort((a, b) => b.rating - a.rating || b.downloads - a.downloads)[0];
}

export async function missing(jelly: boolean, uid: string, id: string, lang: string) {
  if (!jelly) {
    const rows = all<{ language: string | null }>('SELECT language FROM subtitles WHERE item_id=? AND forced=0', id);
    return !rows.some((t) => normalizeLang(t.language) === lang);
  }
  const { getDto } = await import('../engine/jellyfin/items.js');
  const { subtitleTracks } = await import('../engine/jellyfin/map.js');
  const dto = await getDto(uid, id, { fresh: true });
  if (!dto.MediaSources?.length) return false;
  return !dto.MediaSources.some((m: Record<string, any>) =>
    subtitleTracks(id, m).some((t) => !t.forced && normalizeLang(t.language) === lang),
  );
}
export async function nightTick(inWindow: () => boolean, at = Date.now()) {
  if (busy || !inWindow()) return;
  const p = read(),
    uid = p.owner,
    lang = p.language,
    jelly = engineActive();
  if (!p.enabled || at - p.last < 20 * 3600000 || (jelly && !engineState.ready)) return;
  const valid = () => {
    const v = read();
    return (
      v.owner === uid &&
      v.enabled &&
      lang === v.language &&
      jelly === engineActive() &&
      inWindow() &&
      !!get('SELECT id FROM users WHERE id=? AND is_admin=1', uid)
    );
  };
  if (!valid()) return;
  busy = true;
  try {
    const limit = 50;
    const ids: string[] = jelly
      ? (
          await (
            await import('../engine/jellyfin/items.js')
          ).queryItems(uid, { includeItemTypes: 'Movie,Episode', sortBy: 'SortName', startIndex: p.offset, limit })
        ).Items.map((i) => i.Id)
      : all<{ id: string }>(
          "SELECT id FROM items WHERE type IN ('movie','episode') ORDER BY id LIMIT ? OFFSET ?",
          limit,
          p.offset,
        ).map((i) => i.id);
    p.last = at;
    p.checked = p.errors = p.added = 0;
    if (ids.length < limit) p.offset = 0;
    else p.offset += ids.length;
    if (!valid()) return;
    write(p);
    for (const id of ids) {
      if (!valid()) break;
      try {
        p.checked++;
        if (!(await missing(jelly, uid, id, lang))) continue;
        const hits = jelly
          ? await (await import('../engine/jellyfin/subtitles.js')).findJelly(uid, id, lang)
          : await (await import('../routes/subtitles.js')).findLocal(id, lang);
        const best = exact(hits, lang);
        if (!best || !(await missing(jelly, uid, id, lang)) || !valid()) continue;
        if (jelly) await (await import('../engine/jellyfin/subtitles.js')).saveJelly(uid, id, best);
        else await (await import('../routes/subtitles.js')).saveLocal(id, best);
        p.added++;
      } catch {
        p.errors++;
        if (p.errors >= 3) break;
      }
    }
    if (valid()) write(p);
  } finally {
    busy = false;
  }
}
