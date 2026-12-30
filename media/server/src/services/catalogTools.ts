import type { FastifyInstance } from 'fastify';
import { stat } from 'node:fs/promises';
import { all, get, run, db, tx } from '../db.js';
import { engineActive } from '../engine/state.js';
import { badRequest, now } from '../util/misc.js';
import { enqueue } from '../tasks.js';
import { probe } from '../library/probe.js';
import { resolveItems, createCollection } from '../collections.js';
import { getSettings } from '../settings.js';
import { markHomeStale } from '../homeCache.js';
import { admin, adult, clean } from './plusAccess.js';
import { generate } from './ai.js';

type Row = {
  id: string;
  title: string;
  type: string;
  show: string;
  season: number;
  ep: number;
  end: number;
  tmdb: string;
  path: string;
  size: number;
  duration: number;
  video: boolean;
  audio: boolean;
};
type Finding = { id: string; title: string; issue: string };
const base = '/api/media-plus/';
async function* catalog(uid: string) {
  if (!engineActive()) {
    let after = '';
    for (;;) {
      const rows = all<Row>(
        `SELECT i.id,i.title,i.type,i.show_id AS show,i.season_number AS season,i.episode_number AS ep,coalesce(i.episode_end,i.episode_number) AS end,i.tmdb_id AS tmdb,m.path,m.size,m.duration,m.video is not null as video,m.audio!='[]' AS audio,m.id AS cursor
 FROM media_sources m JOIN items i ON i.id=m.item_id WHERE m.id>? ORDER BY m.id LIMIT 250`,
        after
      );
      if (!rows.length) return;
      yield rows;
      after = (rows.at(-1) as Row & { cursor: string }).cursor;
    }
  }
  const { queryItems } = await import('../engine/jellyfin/items.js');
  for (let startIndex = 0; ; ) {
    const result = await queryItems(uid, {
      includeItemTypes: 'Movie,Episode',
      sortBy: 'SortName',
      fields: 'ProviderIds,MediaSources,Path',
      limit: 200,
      startIndex,
    });
    if (!result.Items.length) return;
    yield result.Items.flatMap((d) =>
      (d.MediaSources ?? []).map(
        (s: any): Row => ({
          id: d.Id,
          title: d.SeriesName ? d.SeriesName + ' – ' + d.Name : d.Name,
          type: d.Type.toLowerCase(),
          show: d.SeriesId,
          season: d.ParentIndexNumber,
          ep: d.IndexNumber,
          end: d.IndexNumberEnd ?? d.IndexNumber,
          tmdb: d.ProviderIds?.Tmdb,
          path: s.Path ?? '',
          size: s.Size,
          duration: s.RunTimeTicks / 1e7,
          video: s.MediaStreams?.some((m: any) => m.Type === 'Video') ?? true,
          audio: s.MediaStreams?.some((m: any) => m.Type === 'Audio') ?? true,
        })
      )
    ) as Row[];
    startIndex += result.Items.length;
    if (startIndex >= result.TotalRecordCount) return;
  }
}

export async function audit(uid: string, deep: boolean) {
  const seen = new Map<string, string>(),
    seasons = new Map<string, Map<number, Row>>(),
    issues: Finding[] = [];
  let count = 0,
    total = 0;
  const flag = (r: Row, issue: string) => {
    total++;
    if (issues.length < 500) issues.push({ id: r.id, title: r.title, issue });
  };
  for await (const rows of catalog(uid)) {
    for (const r of rows) {
      count++;
      const key =
        r.type === 'movie' && r.tmdb
          ? 'm' + r.tmdb
          : r.show && r.season > 0 && r.ep > 0
          ? [r.show, r.season, r.ep].join(':')
          : '';
      if (key) {
        if (seen.has(key) && seen.get(key) !== r.id) flag(r, 'Mulig duplikat');
        seen.set(key, r.id);
        if (r.show) {
          const k = r.show + ':' + r.season;
          if (!seasons.has(k)) seasons.set(k, new Map());
          seasons.get(k)!.set(r.ep, r);
        }
      }
      if (!r.path.startsWith('/')) {
        flag(r, 'Ikke lokal fil');
        continue;
      }
      try {
        const info = await stat(r.path);
        if (info.isDirectory() || /\.iso$|\/VIDEO_TS\.IFO$/i.test(r.path)) continue;
        if (!info.isFile() || !info.size) {
          flag(r, 'Tom eller ugyldig fil');
          continue;
        }
        if (r.size > 0 && info.size !== r.size) flag(r, 'Endret filstørrelse');
        if (deep) {
          const m = await probe(r.path);
          if (!m.video) flag(r, 'Mangler video');
          if (!m.audio.length) flag(r, 'Mangler lyd');
          if (!m.duration) flag(r, 'Ukjent varighet');
        } else if (!r.video || !r.audio || !(r.duration > 0)) flag(r, 'Kontroller lyd, bilde og varighet');
      } catch {
        flag(r, 'Kan ikke lese filen');
      }
    }
  }
  for (const episodes of seasons.values()) {
    let next = 1;
    for (const r of [...episodes.values()].sort((a, b) => a.ep - b.ep)) {
      if (r.ep > next)
        flag(r, 'Sesong ' + r.season + ' mangler episode ' + next + (r.ep > next + 1 ? '–' + (r.ep - 1) : ''));
      next = Math.max(next, r.end + 1);
    }
  }
  return { at: now(), count, total, deep, issues };
}

type State = { id: string; played: number; favorite: number; position: number; plays: number; last: string | null };
async function backup(uid: string) {
  const records: State[] = [];
  if (!engineActive())
    records.push(
      ...all<State>(
        'SELECT item_id AS id,played,favorite,position,play_count AS plays,last_played_at AS last FROM user_data WHERE user_id=? LIMIT 50001',
        uid
      )
    );
  else {
    const { queryItems } = await import('../engine/jellyfin/items.js');
    for (const filters of ['IsPlayed', 'IsFavorite', 'IsResumable']) {
      for (let startIndex = 0; ; ) {
        const result = await queryItems(uid, {
          filters,
          fields: '',
          startIndex,
          limit: 300,
          includeItemTypes: 'Movie,Episode,Series,Season',
        });
        for (const d of result.Items) {
          const u = d.UserData ?? {};
          records.push({
            id: d.Id,
            played: +!!u.Played,
            favorite: +!!u.IsFavorite,
            position: (u.PlaybackPositionTicks ?? 0) / 1e7,
            plays: u.PlayCount ?? 0,
            last: u.LastPlayedDate ?? null,
          });
        }
        startIndex += result.Items.length;
        if (records.length > 50000 || !result.Items.length || startIndex >= result.TotalRecordCount) break;
      }
    }
  }
  if (records.length > 50000) throw badRequest('Profilen er for stor for netteksport');
  return {
    version: 1,
    engine: engineActive() ? 'jellyfin' : 'builtin',
    records: [...new Map(records.map((r) => [r.id, r])).values()],
  };
}

async function restore(uid: string, data: Awaited<ReturnType<typeof backup>>) {
  if (
    data?.version !== 1 ||
    data.engine !== (engineActive() ? 'jellyfin' : 'builtin') ||
    !Array.isArray(data.records) ||
    data.records.length > 50000
  )
    throw badRequest('Velg en eksport fra samme motor');
  for (const r of data.records)
    if (
      !r ||
      typeof r.id !== 'string' ||
      !/^[a-z0-9_-]{1,80}$/i.test(r.id) ||
      ![0, 1].includes(r.favorite) ||
      ![0, 1].includes(r.played) ||
      !Number.isInteger(r.plays) ||
      r.plays < 0 ||
      r.plays > 1000000 ||
      !Number.isFinite(r.position) ||
      r.position < 0 ||
      r.position > 1e7 ||
      (r.last !== null && (typeof r.last !== 'string' || r.last.length > 40 || isNaN(Date.parse(r.last))))
    )
      throw badRequest('Ugyldig historikk');
  let restored = 0;
  if (!engineActive())
    tx(() => {
      for (const r of data.records)
        restored += Number(
          run(
            'INSERT INTO user_data(user_id,item_id,played,position,play_count,last_played_at,favorite) SELECT ?,id,?,?,?,?,? FROM items WHERE id=? ON CONFLICT(user_id,item_id) DO UPDATE SET played=excluded.played,position=excluded.position,play_count=excluded.play_count,last_played_at=excluded.last_played_at,favorite=excluded.favorite',
            uid,
            r.played,
            r.position,
            r.plays,
            r.last,
            r.favorite,
            r.id
          ).changes
        );
    });
  else {
    const { jf } = await import('../engine/jellyfin/client.js'),
      { jfUser } = await import('../engine/jellyfin/users.js');
    const userId = await jfUser(uid);
    const visible = new Set(
      (
        await resolveItems(
          uid,
          data.records.map((r) => r.id)
        )
      ).map((r) => r.id)
    );
    for (const r of data.records)
      if (visible.has(r.id)) {
        try {
          await jf('POST', '/UserItems/' + r.id + '/UserData', {
            query: { userId },
            body: {
              Played: !!r.played,
              IsFavorite: !!r.favorite,
              PlayCount: r.plays,
              PlaybackPositionTicks: Math.round(r.position * 1e7),
              LastPlayedDate: r.last ?? undefined,
            },
          });
          restored++;
        } catch {
          /* report skipped items */
        }
      }
  }
  markHomeStale(uid);
  return { restored, skipped: data.records.length - restored };
}

async function picks(uid: string, mood: string) {
  let history: string[], candidates: { id: string; title: string; overview: string }[];
  if (engineActive()) {
    const { queryItems } = await import('../engine/jellyfin/items.js');
    const [past, next] = await Promise.all([
      queryItems(uid, { filters: 'IsPlayed', sortBy: 'DatePlayed', sortOrder: 'Descending', limit: 12 }),
      queryItems(uid, {
        filters: 'IsUnplayed',
        includeItemTypes: 'Movie,Series',
        sortBy: 'CommunityRating',
        sortOrder: 'Descending',
        fields: 'Overview',
        limit: 36,
      }),
    ]);
    history = past.Items.map((d) => d.SeriesName || d.Name);
    candidates = next.Items.map((d) => ({ id: d.Id, title: d.Name, overview: d.Overview }));
  } else {
    history = all(
      'SELECT i.title FROM user_data u JOIN items i ON i.id=u.item_id WHERE u.user_id=? AND last_played_at IS NOT NULL ORDER BY last_played_at DESC LIMIT 12',
      uid
    ).map((r) => r.title);
    candidates = all(
      "SELECT id,title,overview FROM items i WHERE type IN ('movie','show') AND NOT EXISTS(SELECT 1 FROM user_data u WHERE user_id=? AND item_id=i.id AND played=1) ORDER BY rating DESC LIMIT 36",
      uid
    );
  }
  if (!candidates.length) return [];
  const input = {
    mood,
    history: history.map((s) => s.slice(0, 80)),
    candidates: candidates.map((c, i) => [i, c.title.slice(0, 70), c.overview?.slice(0, 170)]),
  };
  const response = await generate(uid, 'suggestions', JSON.stringify(input));
  let ids: number[];
  try {
    ids = JSON.parse(response.replace(/^```(?:json)?|\s*```$/g, ''));
  } catch {
    throw badRequest('Modellen svarte i ukjent format');
  }
  if (!Array.isArray(ids) || !ids.length || !ids.every((i) => Number.isInteger(i) && i >= 0 && i < candidates.length))
    throw badRequest('Modellen returnerte ukjente titler');
  return [...new Set(ids)].slice(0, 8).map((i) => ({ id: candidates[i]!.id, title: candidates[i]!.title }));
}
async function importList(user: { id: string; isAdmin: boolean }, source: string, list: string, name: string) {
  const tmdb = source === 'tmdb';
  if (!['tmdb', 'mdb'].includes(source) || !/^\d{1,14}$/.test(list)) throw badRequest('Bruk numerisk liste-ID');
  const key = tmdb ? getSettings().tmdbApiKey : process.env.SKJOLD_MDBLIST_KEY;
  if (!key) throw badRequest('Mangler API-nøkkel for listetjenesten');
  const refs = new Set<string>();
  for (let page = 1; page <= 10; page++) {
    const url = tmdb
      ? 'https://api.themoviedb.org/3/list/' + list + '?page=' + page + '&api_key='
      : 'https://api.mdblist.com/lists/' + list + '/items?apikey=';
    const resp = await fetch(url + encodeURIComponent(key), { redirect: 'error', signal: AbortSignal.timeout(9000) }).catch(
      () => null
    );
    if (!resp?.ok) throw badRequest('Kunne ikke hente listen');
    const data: any = await resp.json();
    for (const [type, items] of tmdb
      ? [['movie', data.items]]
      : [
          ['movie', data.movies],
          ['tv', data.shows],
        ]) {
      for (const x of (items ?? []).slice(0, 2000))
        refs.add((x.media_type ?? type) + ':' + (tmdb ? x.id : x.ids?.tmdb ?? x.tmdb_id ?? x.id));
    }
    if (!tmdb || !(data.total_pages > page)) break;
  }
  const ids: string[] = [];
  if (!engineActive()) {
    for (const r of all(
      "SELECT id,tmdb_id,type FROM items WHERE tmdb_id IN (SELECT value FROM json_each(?)) AND type IN ('movie','show')",
      JSON.stringify([...refs].map((ref) => Number(ref.split(':')[1])))
    ))
      if (refs.has((r.type === 'show' ? 'tv' : 'movie') + ':' + r.tmdb_id)) ids.push(r.id);
  } else {
    const { queryItems } = await import('../engine/jellyfin/items.js');
    for (let startIndex = 0; ; ) {
      const result = await queryItems(user.id, {
        includeItemTypes: 'Movie,Series',
        fields: 'ProviderIds',
        limit: 500,
        startIndex,
      });
      for (const d of result.Items)
        if (refs.has((d.Type === 'Series' ? 'tv' : 'movie') + ':' + d.ProviderIds?.Tmdb)) ids.push(d.Id);
      startIndex += result.Items.length;
      if (!result.Items.length || startIndex >= result.TotalRecordCount) break;
    }
  }
  if (!ids.length) throw badRequest('Ingen treff i biblioteket');
  return createCollection(user, { name, itemIds: ids.slice(0, 2000) });
}
export function installCatalog(app: FastifyInstance) {
  db.exec('CREATE TABLE IF NOT EXISTS media_check(id INTEGER PRIMARY KEY,data TEXT NOT NULL)');
  app.get(
    base + 'audit',
    admin,
    async () => JSON.parse(get('SELECT data FROM media_check WHERE id=1')?.data ?? 'null') ?? { count: 0, issues: [] }
  );
  app.post<{ Body: { deep: boolean } }>(base + 'audit', admin, async (r) => {
    const task = enqueue(
      'media-check',
      'media-check',
      'Kontrollerer biblioteket',
      async () => {
        const data = await audit(r.user.id, r.body?.deep === true);
        run('INSERT OR REPLACE INTO media_check VALUES(1,?)', JSON.stringify(data));
      },
      'media-check'
    );
    return { id: task.id };
  });
  app.get(base + 'backup', async (r) => {
    adult(r);
    return backup(r.user.id);
  });
  app.post<{ Body: Awaited<ReturnType<typeof backup>> }>(base + 'restore', { bodyLimit: 10000000 }, async (r) => {
    adult(r);
    return restore(r.user.id, r.body);
  });
  app.post<{ Body: { mood: string } }>(base + 'suggest', async (r) => {
    adult(r);
    return picks(r.user.id, clean(r.body?.mood, 140));
  });
  app.post<{ Body: { source: string; list: string; name: string } }>(base + 'import', async (r) => {
    adult(r);
    return importList(r.user, r.body?.source, clean(r.body?.list, 14), clean(r.body?.name, 100));
  });
}
