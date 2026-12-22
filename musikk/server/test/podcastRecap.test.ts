import { expect, it } from 'vitest';
import { Db } from '../src/db.js';
import { podcastRecap } from '../src/podcastRecap.js';

it('skiller kontoer og år, og bruker siste posisjon én gang per episode', () => {
  const db = new Db(':memory:');
  const now = new Date('2026-12-20T14:00:00Z');
  const add = (id: number, guid: string, feed: string, day: string, seconds: number) => {
    db.savePodcastProgress(id, { guid, feedUrl: feed, positionSec: seconds, durationSec: 600 });
    db.sql.prepare('UPDATE podcast_progress SET updated_at = ? WHERE user_id = ? AND guid = ?').run(day + 'T10:00:00Z', id, guid);
  };
  add(1, 'a', 'rss', '2026-01-01', 120);
  add(1, 'a', 'rss', '2026-05-01', 620);
  add(1, 'b', 'rss', '2026-05-01', 590);
  add(1, 'c', 'podme:7', '2026-11-02', 100);
  add(1, 'old', 'rss', '2025-10-01', 600);
  add(1, 'future', 'rss', '2027-01-01', 600);
  add(2, 'a', 'rss', '2026-05-01', 120);
  add(3, 'empty', 'rss', '2026-05-01', 0);
  const data = podcastRecap(db, 1, [
    { feedUrl: 'rss', title: 'A', categories: ['Humor', 'Humor'] },
    { feedUrl: 'podme:7', title: 'B', categories: ['Humor'] },
  ], now);
  expect(data).toMatchObject({ year: 2026, episodes: 3, seconds: 1290, finishedDays: 1, showCount: 2,
    top: [{title: 'A', seconds: 1190, peakMonth: 5}, {title: 'B', seconds: 100, peakMonth: 11}],
    categories: [{name: 'Humor', count: 2}] });
  expect(podcastRecap(db, 2, [], now)?.seconds).toBe(120);
  expect(podcastRecap(db, 3, [], now)).toBeNull();
  expect(podcastRecap(db, 1, [], new Date('2027-01-31'))).toMatchObject({ year: 2026, episodes: 3 });
  for (const date of ['2026-02-01', '2026-11-30', '2028-12-01']) {
    expect(podcastRecap(db, 1, [], new Date(date))).toBeNull();
  }
  db.sql.close();
});
