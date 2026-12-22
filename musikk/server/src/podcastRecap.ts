import type { Db } from './db.js';

type Show = { feedUrl: string; title: string; image?: string | null; categories?: string[] };

// Fremdrift er ett øyeblikksbilde per episode. Tell den én gang, i året for siste oppdatering.
export function podcastRecap(db: Db, userId: number, shows: Show[], now = new Date()) {
  const month = now.getUTCMonth();
  if (month !== 11 && month !== 0) return null;
  const year = now.getUTCFullYear() - (month === 0 ? 1 : 0);
  const rows = db.sql.prepare(`
    SELECT feed_url, substr(updated_at, 1, 10) AS day, count(*) AS episodes,
           sum(CASE WHEN duration_sec > 0 THEN min(position_sec, duration_sec) ELSE position_sec END) AS seconds,
           max(completed) AS finished
    FROM podcast_progress WHERE user_id = ? AND position_sec > 0 AND updated_at >= ? AND updated_at < ? AND updated_at <= ?
    GROUP BY feed_url, day ORDER BY day DESC
  `).all(userId, year + '-01-01', (year + 1) + '-01-01', now.toISOString()) as { feed_url: string; day: string; episodes: number; seconds: number; finished: number }[];
  if (!rows.length) return null;
  const lookup = new Map(shows.map(s => [s.feedUrl, s]));
  const days = new Set<string>();
  const totals = new Map<string, { title: string; image?: string | null; episodes: number; seconds: number; months: number[] }>();
  const categories = new Map<string, number>();
  let seconds = 0, episodes = 0;
  for (const row of rows) {
    let show = totals.get(row.feed_url);
    if (!show) {
      const info = lookup.get(row.feed_url);
      show = { title: info?.title || 'Ukjent podkast', image: info?.image, episodes: 0, seconds: 0, months: Array(12).fill(0) };
      totals.set(row.feed_url, show);
      for (const name of new Set(info?.categories?.filter(Boolean))) categories.set(name, (categories.get(name) ?? 0) + 1);
    }
    if (row.finished) days.add(row.day);
    show.months[Number(row.day.slice(5, 7)) - 1] += row.seconds;
    show.seconds += row.seconds;
    show.episodes += row.episodes;
    seconds += row.seconds;
    episodes += row.episodes;
  }
  return {
    year, episodes, seconds: Math.round(seconds), finishedDays: days.size, showCount: totals.size,
    top: [...totals.values()].sort((a,b) => b.seconds - a.seconds).slice(0, 4).map(({months, ...s}) => ({
      ...s, seconds: Math.round(s.seconds), peakMonth: months.indexOf(Math.max(...months)) + 1,
    })),
    categories: [...categories].sort((a,b) => b[1] - a[1]).slice(0, 3).map(([name, count]) => ({name, count})),
  };
}
