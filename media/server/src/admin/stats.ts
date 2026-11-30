/**
 * Status › Statistikk: hva folk har sett, hvor lenge og når. Summerer `playback_history` (admin/history.ts) i SQL –
 * én spørring per tall over perioden, med indeksene på started_at og (user_id, started_at).
 *
 * Tidssone: dager/uker/måneder, ukedag og time regnes i serverens lokale sone (SQLite 'localtime' og JS Date leser
 * samme TZ), og «from»/«to» som YYYY-MM-DD er lokale dager. En økt teller på dagen og timen den startet.
 * En «avspilling» er en historikkrad som ikke er en omstart (bytte av kvalitet/lyd, end_reason 'restart').
 */
import { db, all, get, run } from '../db.js';
import { badRequest } from '../util/misc.js';
import { engineActive, engineState } from '../engine/state.js';
import { avatarUrlFor } from '../avatars.js';
import { parseAvatar } from '../profiles/schema.js';
import { bumpHistoryVersion, historyVersion, type ItemMeta } from './history.js'; // lager også playback_history

// ───────────── fakta om elementet (film / episode / serie) – begge motorer, i bolker

export interface ResolvedItem extends ItemMeta {
  /** Tittelen slik historikken lagrer den: «Serie – S1E3 Navn» for episoder. */
  title: string | null;
}

const EP_TITLE = /^(.+?) – S(\d+)E(\d+)(?: (.*))?$/;

const episodeTitle = (show: string | null, season: number | null, ep: number | null, name: string | null) =>
  `${show ?? ''} – S${season ?? 0}E${ep ?? 0} ${name ?? ''}`.trim();

/**
 * Slår opp elementer i motoren som er i bruk. Jellyfin: én /Items?ids=-forespørsel per 100 id-er. Id-er som ikke finnes
 * (slettet) utelates. Kaster en feil når motoren ikke svarer.
 */
export async function resolveItems(ids: string[]): Promise<Map<string, ResolvedItem>> {
  const out = new Map<string, ResolvedItem>();
  const uniq = [...new Set(ids)].filter(Boolean);
  if (!uniq.length) return out;
  if (engineActive()) {
    const { jf } = await import('../engine/jellyfin/client.js');
    for (let i = 0; i < uniq.length; i += 100) {
      const chunk = uniq.slice(i, i + 100);
      const r = await jf<{ Items?: any[] }>('GET', '/Items', { query: { ids: chunk.join(','), enableImages: false, enableUserData: false } });
      for (const d of r.Items ?? []) {
        if (d.Type === 'Episode') {
          const season = d.ParentIndexNumber ?? null;
          const episode = d.IndexNumber ?? null;
          out.set(d.Id, { type: 'episode', showId: d.SeriesId ?? null, showTitle: d.SeriesName ?? null, season, episode, title: episodeTitle(d.SeriesName ?? '', season ?? 0, episode ?? 0, d.Name ?? '') });
        } else {
          out.set(d.Id, { type: d.Type === 'Movie' ? 'movie' : 'other', showId: null, showTitle: null, season: null, episode: null, title: d.Name ?? null });
        }
      }
    }
    return out;
  }
  for (let i = 0; i < uniq.length; i += 500) {
    const chunk = uniq.slice(i, i + 500);
    const rows = all<{ id: string; type: string; title: string; show_id: string | null; season_number: number | null; episode_number: number | null; show_title: string | null }>(
      `SELECT i.id, i.type, i.title, i.show_id, i.season_number, i.episode_number, s.title AS show_title
       FROM items i LEFT JOIN items s ON s.id = i.show_id WHERE i.id IN (${chunk.map(() => '?').join(',')})`,
      ...chunk,
    );
    for (const r of rows) {
      if (r.type === 'episode') {
        out.set(r.id, { type: 'episode', showId: r.show_id, showTitle: r.show_title, season: r.season_number, episode: r.episode_number, title: episodeTitle(r.show_title ?? '', r.season_number, r.episode_number, r.title) });
      } else {
        out.set(r.id, { type: r.type === 'movie' ? 'movie' : 'other', showId: null, showTitle: null, season: null, episode: null, title: r.title });
      }
    }
  }
  return out;
}

/** For elementer som ikke finnes lenger: les faktaene ut av den lagrede tittelen («Serie – S1E3 Navn» → episode). */
export function metaFromTitle(title: string | null): ItemMeta {
  const m = title ? EP_TITLE.exec(title) : null;
  if (m) return { type: 'episode', showId: null, showTitle: m[1]!.trim() || null, season: Number(m[2]), episode: Number(m[3]) };
  return { type: 'movie', showId: null, showTitle: null, season: null, episode: null };
}

let backfilling: Promise<number> | null = null;

/**
 * Fyller item_type/show_* på eldre rader (fra før kolonnene fantes, eller når oppslaget ved start feilet).
 * Høyst `max` ulike elementer per kall; hoppes over mens Jellyfin ikke er klar (prøves igjen neste gang).
 */
export function backfillHistory(max = 500): Promise<number> {
  backfilling ??= (async () => {
    const rows = all<{ item_id: string; title: string | null }>(
      'SELECT item_id, MAX(title) AS title FROM playback_history WHERE item_type IS NULL GROUP BY item_id LIMIT ?',
      max,
    );
    if (!rows.length) return 0;
    if (engineActive() && !engineState.ready) return 0;
    let found: Map<string, ResolvedItem>;
    try {
      found = await resolveItems(rows.map((r) => r.item_id));
    } catch {
      return 0;
    }
    db.exec('BEGIN');
    try {
      for (const r of rows) {
        const m = found.get(r.item_id) ?? metaFromTitle(r.title);
        run(
          'UPDATE playback_history SET item_type = ?, show_id = ?, show_title = ?, season_number = ?, episode_number = ? WHERE item_id = ? AND item_type IS NULL',
          m.type, m.showId, m.showTitle, m.season, m.episode, r.item_id,
        );
      }
      db.exec('COMMIT');
      bumpHistoryVersion();
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return rows.length;
  })().finally(() => (backfilling = null));
  return backfilling;
}

// ───────────── periode

export type Bucket = 'day' | 'week' | 'month';

const pad = (n: number) => String(n).padStart(2, '0');
/** Lokal dato YYYY-MM-DD. */
export const localDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const startOfLocalDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Hele kalenderdager fra a til b (lokale midnatter; tåler sommertid). */
const daysBetween = (a: Date, b: Date) => Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86_400_000);

/** «2026-11-24» = lokal midnatt (som slutt: dagen er med), ellers et ISO-tidspunkt. */
function parseBound(s: string | undefined, end: boolean): Date | null {
  if (!s) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (end) d.setDate(d.getDate() + 1);
    return d;
  }
  const t = Date.parse(s);
  if (!Number.isFinite(t)) throw badRequest(`Ugyldig tidspunkt: ${s}`);
  return new Date(t);
}

/** Dag/uke/måned for et tidspunkt-uttrykk i lokal tid. */
const bucketSql = (t: string): Record<Bucket, string> => ({
  day: `date(${t}, 'localtime')`,
  week: `date(${t}, 'localtime', 'weekday 0', '-6 days')`, // mandag i uka
  month: `strftime('%Y-%m-01', ${t}, 'localtime')`,
});

/**
 * Omregning til lokal tid koster per rad. Har sonen hele timer som forskjøvet fra UTC (gjelder de fleste, også med
 * sommertid), summeres først per UTC-time og bare de timene regnes om. Ellers (f.eks. +5:30) regnes hver rad om.
 */
const wholeHourZone = () => [0, 6].every((m) => new Date(new Date().getFullYear(), m, 1).getTimezoneOffset() % 60 === 0);


function bucketStart(d: Date, b: Bucket): Date {
  const x = startOfLocalDay(d);
  if (b === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  if (b === 'month') x.setDate(1);
  return x;
}
function nextBucket(d: Date, b: Bucket): Date {
  const x = new Date(d);
  if (b === 'day') x.setDate(x.getDate() + 1);
  else if (b === 'week') x.setDate(x.getDate() + 7);
  else x.setMonth(x.getMonth() + 1);
  return x;
}

// ───────────── statistikken

export interface StatsQuery {
  from?: string;
  to?: string;
  userId?: string;
  /** Tester: «nå» som standard slutt på perioden. */
  now?: Date;
}

const PLAY = "(CASE WHEN end_reason = 'restart' THEN 0 ELSE 1 END)";
const SHOW_OK = "item_type = 'episode' AND show_title IS NOT NULL";

interface UserRow {
  id: string;
  username: string;
  display_name?: string | null;
  avatar_etag?: string | null;
  profile_avatar?: string | null;
}
const userView = (u: UserRow | undefined, id: string, fallbackName: string | null) => ({
  id,
  username: u?.username ?? fallbackName ?? 'Slettet bruker',
  displayName: u?.display_name ?? null,
  avatarUrl: u ? avatarUrlFor(u) : null,
  avatar: u ? parseAvatar(u.profile_avatar) : null,
  deleted: !u,
});

// Mellomlager: samme spørring innen 60 s og uten nye avspillinger gir samme svar (siden spør hvert minutt, og filtrene byttes ofte)
const cache = new Map<string, { at: number; version: number; data: HistoryStats }>();

export function historyStats(q: StatsQuery = {}): HistoryStats {
  if (q.now) return computeStats(q);
  const key = JSON.stringify([q.from ?? '', q.to ?? '', q.userId ?? '']);
  const hit = cache.get(key);
  if (hit && hit.version === historyVersion && Date.now() - hit.at < 60_000) return hit.data;
  const data = computeStats(q);
  if (cache.size > 30) cache.clear();
  cache.set(key, { at: Date.now(), version: historyVersion, data });
  return data;
}

function computeStats(q: StatsQuery) {
  const now = q.now ?? new Date();
  const to = parseBound(q.to, true) ?? now;
  let from = parseBound(q.from, false);
  if (!from) {
    // «Alt»: fra første avspilling (for denne brukeren)
    const first = get<{ s: string | null }>(`SELECT MIN(started_at) AS s FROM playback_history ${q.userId ? 'WHERE user_id = ?' : ''}`, ...(q.userId ? [q.userId] : []))?.s;
    from = startOfLocalDay(first ? new Date(first) : to);
  }
  if (from.getTime() > to.getTime()) throw badRequest('«from» er etter «to»');

  const lastDay = startOfLocalDay(new Date(Math.max(from.getTime(), to.getTime() - 1)));
  const days = daysBetween(startOfLocalDay(from), lastDay) + 1;
  const bucket: Bucket = days <= 92 ? 'day' : days <= 731 ? 'week' : 'month';

  // Dekker perioden mesteparten av historikken, er en vanlig gjennomlesing raskere enn oppslag via started_at-indeksen
  // («+started_at» slår av indeksen for akkurat den betingelsen; brukerindeksen kan fortsatt brukes).
  const all_ = get<{ c: number }>('SELECT COUNT(*) AS c FROM playback_history')!.c;
  const inRange = get<{ c: number }>('SELECT COUNT(*) AS c FROM playback_history WHERE started_at >= ? AND started_at < ?', from.toISOString(), to.toISOString())!.c;
  const col = inRange > all_ * 0.25 ? '+started_at' : 'started_at';
  const where = [`${col} >= ?`, `${col} < ?`];
  const args: string[] = [from.toISOString(), to.toISOString()];
  if (q.userId) {
    where.push('user_id = ?');
    args.push(q.userId);
  }
  const W = `WHERE ${where.join(' AND ')}`;

  // Totaler
  const t = get<{ watch: number; plays: number; completed: number; users: number; items: number; titles: number; movies: number; episodes: number; remote: number }>(
    `SELECT COALESCE(SUM(watch_sec), 0) AS watch, COALESCE(SUM(${PLAY}), 0) AS plays,
       COALESCE(SUM(CASE WHEN status = 'completed' THEN ${PLAY} ELSE 0 END), 0) AS completed,
       COUNT(DISTINCT user_id) AS users, COUNT(DISTINCT item_id) AS items,
       COUNT(DISTINCT CASE WHEN ${SHOW_OK} THEN 's:' || show_title ELSE 'i:' || item_id END) AS titles,
       COUNT(DISTINCT CASE WHEN item_type = 'movie' THEN item_id END) AS movies,
       COUNT(DISTINCT CASE WHEN item_type = 'episode' THEN item_id END) AS episodes,
       COALESCE(SUM(CASE WHEN remote = 1 THEN ${PLAY} ELSE 0 END), 0) AS remote
     FROM playback_history ${W}`,
    ...args,
  )!;

  // Sett tid per dag/uke/måned og bruker (tomme perioder fylles inn så grafen får en sammenhengende akse)
  const hourly = wholeHourZone();
  const perBucket = all<{ b: string; user_id: string; watch: number; plays: number }>(
    hourly
      ? `SELECT ${bucketSql('h')[bucket]} AS b, user_id, SUM(w) AS watch, SUM(p) AS plays FROM (
           SELECT substr(started_at, 1, 13) || ':00:00Z' AS h, user_id, SUM(watch_sec) AS w, SUM(${PLAY}) AS p FROM playback_history ${W} GROUP BY h, user_id
         ) GROUP BY b, user_id`
      : `SELECT ${bucketSql('started_at')[bucket]} AS b, user_id, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays FROM playback_history ${W} GROUP BY b, user_id`,
    ...args,
  );
  const byKey = new Map<string, { start: string; watchSec: number; plays: number; users: Record<string, number> }>();
  for (let d = bucketStart(from, bucket); d.getTime() <= lastDay.getTime(); d = nextBucket(d, bucket)) {
    const k = localDay(d);
    byKey.set(k, { start: k, watchSec: 0, plays: 0, users: {} });
  }
  for (const r of perBucket) {
    let e = byKey.get(r.b);
    if (!e) byKey.set(r.b, (e = { start: r.b, watchSec: 0, plays: 0, users: {} }));
    e.watchSec += r.watch;
    e.plays += r.plays;
    e.users[r.user_id ?? ''] = (e.users[r.user_id ?? ''] ?? 0) + r.watch;
  }
  const series = [...byKey.values()].sort((a, b) => a.start.localeCompare(b.start));

  // Per bruker
  const userAgg = all<{ user_id: string; username: string | null; watch: number; plays: number; completed: number; last_at: string }>(
    `SELECT user_id, MAX(username) AS username, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays,
       SUM(CASE WHEN status = 'completed' THEN ${PLAY} ELSE 0 END) AS completed, MAX(ended_at) AS last_at
     FROM playback_history ${W} GROUP BY +user_id ORDER BY watch DESC`,
    ...args,
  );
  // Sist sett: ett indeksoppslag per bruker (user_id, started_at)
  const lastRows = userAgg
    .map((u) =>
      get<{ user_id: string; item_id: string; title: string | null; ended_at: string; device: string | null; item_type: string | null; show_id: string | null }>(
        `SELECT user_id, item_id, title, ended_at, device, item_type, show_id FROM playback_history
         WHERE user_id = ? AND started_at >= ? AND started_at < ? ORDER BY started_at DESC LIMIT 1`,
        u.user_id, args[0]!, args[1]!,
      ),
    )
    .filter((r) => !!r);
  const showRows = all<{ user_id: string; show_title: string; show_id: string | null; watch: number }>(
    `SELECT user_id, show_title, MAX(show_id) AS show_id, SUM(watch_sec) AS watch FROM playback_history ${W} AND ${SHOW_OK} GROUP BY +user_id, show_title`,
    ...args,
  );
  const deviceRows = all<{ user_id: string; device: string | null; plays: number; watch: number }>(
    `SELECT user_id, device, SUM(${PLAY}) AS plays, SUM(watch_sec) AS watch FROM playback_history ${W} GROUP BY +user_id, device ORDER BY watch DESC`,
    ...args,
  );
  const userRows = new Map(all<UserRow>('SELECT id, username, display_name, avatar_etag, profile_avatar FROM users').map((u) => [u.id, u]));
  const users = userAgg.map((u) => {
    const last = lastRows.find((l) => l.user_id === u.user_id);
    const top = showRows.filter((s) => s.user_id === u.user_id).sort((a, b) => b.watch - a.watch)[0];
    return {
      ...userView(userRows.get(u.user_id), u.user_id, u.username),
      watchSec: u.watch,
      plays: u.plays,
      completed: u.completed,
      lastAt: u.last_at,
      last: last ? { itemId: last.item_id, title: last.title, at: last.ended_at, device: last.device, type: last.item_type, showId: last.show_id } : null,
      topShow: top ? { title: top.show_title, showId: top.show_id, watchSec: top.watch } : null,
      devices: deviceRows.filter((d) => d.user_id === u.user_id).map((d) => ({ device: d.device ?? 'ukjent', plays: d.plays, watchSec: d.watch })),
    };
  });

  // Topplister
  const topMovies = all<{ item_id: string; title: string | null; watch: number; plays: number; users: number; last_at: string }>(
    `SELECT item_id, MAX(title) AS title, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays, COUNT(DISTINCT user_id) AS users, MAX(ended_at) AS last_at
     FROM playback_history ${W} AND item_type = 'movie' GROUP BY item_id ORDER BY watch DESC, plays DESC LIMIT 10`,
    ...args,
  ).map((r) => ({ itemId: r.item_id, title: r.title, watchSec: r.watch, plays: r.plays, users: r.users, lastAt: r.last_at }));
  const topShows = all<{ show_title: string; show_id: string | null; watch: number; plays: number; users: number; episodes: number; last_at: string }>(
    `SELECT show_title, MAX(show_id) AS show_id, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays, COUNT(DISTINCT user_id) AS users,
       COUNT(DISTINCT item_id) AS episodes, MAX(ended_at) AS last_at
     FROM playback_history ${W} AND ${SHOW_OK} GROUP BY show_title ORDER BY watch DESC, plays DESC LIMIT 10`,
    ...args,
  ).map((r) => ({ showId: r.show_id, title: r.show_title, watchSec: r.watch, plays: r.plays, users: r.users, episodes: r.episodes, lastAt: r.last_at }));

  // Ukedag × time (lokal tid). ukedag 0 = mandag … 6 = søndag
  const heatRows = all<{ wd: string; h: string; watch: number; plays: number }>(
    hourly
      ? `SELECT strftime('%w', t, 'localtime') AS wd, strftime('%H', t, 'localtime') AS h, SUM(w) AS watch, SUM(p) AS plays FROM (
           SELECT substr(started_at, 1, 13) || ':00:00Z' AS t, SUM(watch_sec) AS w, SUM(${PLAY}) AS p FROM playback_history ${W} GROUP BY t
         ) GROUP BY wd, h`
      : `SELECT strftime('%w', started_at, 'localtime') AS wd, strftime('%H', started_at, 'localtime') AS h, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays
         FROM playback_history ${W} GROUP BY wd, h`,
    ...args,
  );
  const heatmap = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  const heatPlays = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const r of heatRows) {
    const wd = (Number(r.wd) + 6) % 7;
    heatmap[wd]![Number(r.h)] = r.watch;
    heatPlays[wd]![Number(r.h)] = r.plays;
  }

  const devices = all<{ device: string | null; watch: number; plays: number; users: number }>(
    `SELECT device, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays, COUNT(DISTINCT user_id) AS users FROM playback_history ${W}
     GROUP BY device ORDER BY watch DESC LIMIT 10`,
    ...args,
  ).map((r) => ({ device: r.device ?? 'ukjent', watchSec: r.watch, plays: r.plays, users: r.users }));

  const methodRows = all<{ method: string; watch: number; plays: number }>(
    `SELECT method, SUM(watch_sec) AS watch, SUM(${PLAY}) AS plays FROM playback_history ${W} GROUP BY method`,
    ...args,
  );
  const methods = Object.fromEntries(
    (['direct', 'remux', 'transcode'] as const).map((m) => {
      const r = methodRows.find((x) => x.method === m);
      return [m, { plays: r?.plays ?? 0, watchSec: r?.watch ?? 0 }];
    }),
  ) as Record<'direct' | 'remux' | 'transcode', { plays: number; watchSec: number }>;

  const recent = all<any>(`SELECT * FROM playback_history ${W} ORDER BY started_at DESC LIMIT 30`, ...args).map((r) => ({
    id: r.id, userId: r.user_id, username: userRows.get(r.user_id)?.username ?? r.username, itemId: r.item_id, title: r.title,
    type: r.item_type, showId: r.show_id, showTitle: r.show_title, season: r.season_number, episode: r.episode_number,
    watchSec: r.watch_sec, duration: r.duration, position: r.position, status: r.status, method: r.method, device: r.device,
    remote: !!r.remote, startedAt: r.started_at, endedAt: r.ended_at,
  }));

  // Alle brukere til filteret, mest sett (totalt) først – fargene i grafen følger denne rekkefølgen
  const allTime = new Map(all<{ user_id: string; watch: number }>('SELECT user_id, SUM(watch_sec) AS watch FROM playback_history GROUP BY +user_id').map((r) => [r.user_id, r.watch]));
  const allUsers = [...userRows.values()]
    .map((u) => ({ ...userView(u, u.id, null), watchSec: allTime.get(u.id) ?? 0 }))
    .sort((a, b) => b.watchSec - a.watchSec || a.username.localeCompare(b.username, 'nb'));

  return {
    range: {
      from: from.toISOString(),
      to: to.toISOString(),
      fromDay: localDay(from),
      toDay: localDay(lastDay),
      days,
      bucket,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    },
    userId: q.userId ?? null,
    totals: {
      watchSec: t.watch,
      plays: t.plays,
      completed: t.completed,
      remotePlays: t.remote,
      users: t.users,
      titles: t.titles,
      items: t.items,
      movies: t.movies,
      episodes: t.episodes,
      avgPerDaySec: Math.round(t.watch / Math.max(1, days)),
    },
    series,
    users,
    topMovies,
    topShows,
    heatmap,
    heatPlays,
    devices,
    methods,
    recent,
    allUsers,
  };
}

export type HistoryStats = ReturnType<typeof computeStats>;
