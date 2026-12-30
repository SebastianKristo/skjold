import { all, get, run } from '../db.js';
import { markHomeStale } from '../homeCache.js';
import type { JfItem } from './match.js';
import type { WatchState } from './store.js';

export function builtinItems(opts: { userId?: string; types: string; ids?: string[]; since?: number }): JfItem[] {
  if (opts.ids?.length === 0) return [];
  const kinds = opts.types
    .toLowerCase()
    .split(',')
    .map((k) => (k === 'series' ? 'show' : k));
  const rows = all(
    `SELECT i.id,i.type,i.title,i.show_id,i.season_number,i.episode_number,
    i.tmdb_id,i.imdb_id,i.tvdb_id,COALESCE((SELECT path FROM media_sources WHERE item_id=i.id LIMIT 1), i.path) AS path,
    u.played,u.position,u.play_count,u.last_played_at
    FROM items i LEFT JOIN user_data u ON u.item_id=i.id AND u.user_id=?
    WHERE i.type IN (SELECT value FROM json_each(?))
    AND (? IS NULL OR i.id IN (SELECT value FROM json_each(?)))
    AND (? IS NULL OR u.last_played_at >= ?)`,
    opts.userId ?? null,
    JSON.stringify(kinds),
    opts.ids ? 1 : null,
    JSON.stringify(opts.ids ?? []),
    opts.since ?? null,
    opts.since ? new Date(opts.since).toISOString() : '',
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.type === 'show' ? 'series' : r.type,
    title: r.title,
    ids: { imdb: r.imdb_id || undefined, tmdb: r.tmdb_id ? String(r.tmdb_id) : undefined, tvdb: r.tvdb_id ? String(r.tvdb_id) : undefined },
    seriesId: r.show_id ?? undefined,
    season: r.season_number ?? undefined,
    episode: r.episode_number ?? undefined,
    path: r.path ?? undefined,
    state: opts.userId ? state(r) : undefined,
  }));
}

function state(r: any): WatchState {
  return {
    played: !!r?.played,
    posMs: Math.round((r?.position ?? 0) * 1000),
    count: r?.play_count ?? 0,
    at: Date.parse(r?.last_played_at ?? '') || 0,
  };
}

export function localState(user: string, id: string) {
  return state(get('SELECT * FROM user_data WHERE user_id=? AND item_id=?', user, id));
}

export function saveLocal(user: string, id: string, target: WatchState) {
  const date = target.at || (target.played || target.posMs > 0 ? Date.now() : 0);
  run(
    `INSERT INTO user_data(user_id,item_id,played,position,play_count,last_played_at) VALUES(?,?,?,?,?,?)
       ON CONFLICT(user_id,item_id) DO UPDATE SET played=excluded.played,position=excluded.position,
       play_count=excluded.play_count,last_played_at=excluded.last_played_at`,
    user,
    id,
    Number(target.played),
    target.posMs / 1000,
    target.count,
    date ? new Date(date).toISOString() : null,
  );
  markHomeStale(user);
}
