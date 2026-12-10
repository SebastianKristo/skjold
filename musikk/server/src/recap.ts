import type { Db } from './db.js';
import { byggLyttekart } from './lyttekart.js';
import { beregnMusikkalder, type MusikkalderSvar } from './musikkalder.js';

export interface Recap {
  /** 1–12 for månedlig Recap, ellers null (hele året). */
  month: number | null;
  year: number;
  minutes: number;
  plays: number;
  bySource: { sourceId: string; minutes: number }[];
  topArtists: { name: string; minutes: number; plays: number; coverId: string | null }[];
  topTracks: { trackId: string; title: string; artist: string; coverId: string | null; plays: number }[];
  topAlbums: { albumId: string | null; title: string; artist: string; coverId: string | null; plays: number }[];
  topGenre: string | null;
  yubal: { albums: number; first: { title: string | null; artist: string | null } | null };
  firstPlay: { title: string; artist: string; playedAt: string } | null;
  /** Dagen med mest lytting (YYYY-MM-DD). */
  biggestDay: { date: string; minutes: number } | null;
  /** Andel av de andre lytterne på serveren du hørte mer enn (0–100), eller null når du er alene. */
  topPercent: number | null;
  /** Første og andre halvår: hvem som preget dem. */
  halves: { label: string; minutes: number; artist: string | null; track: { title: string; artist: string; coverId: string | null } | null; genre: string | null }[];
  /** Musikkalder (som Spotify): null uten lytting, `forLiteData` når de fleste sangene mangler år. */
  musicAge: MusikkalderSvar | null;
  /** Hva du hørte hvor (lyttekartet, bare når det er slått på og har steder): de tre største stedene. */
  places: { name: string; minutes: number; artist: string | null }[];
}

/** Klang Recap: et års lytting, regnet ut fra avspillingsloggen. */
export function buildRecap(db: Db, year: number, userId: number, month?: number): Recap {
  // Med måned (1–12): bare den måneden (månedlig Recap, som Spotify og YouTube Music).
  const pad = (n: number) => String(n).padStart(2, '0');
  const from = month ? `${year}-${pad(month)}-01T00:00:00.000Z` : `${year}-01-01T00:00:00.000Z`;
  const to = month ? (month === 12 ? `${year + 1}-01-01T00:00:00.000Z` : `${year}-${pad(month + 1)}-01T00:00:00.000Z`) : `${year + 1}-01-01T00:00:00.000Z`;
  const q = <T>(sql: string) => db.sql.prepare(sql).all(userId, from, to) as T[];
  const one = <T>(sql: string) => db.sql.prepare(sql).get(userId, from, to) as T | undefined;
  const range = 'user_id = ? AND played_at >= ? AND played_at < ?';

  const totals = one<{ ms: number | null; n: number }>(`SELECT SUM(played_ms) ms, COUNT(*) n FROM plays WHERE ${range}`);
  const bySource = q<{ source_id: string; ms: number }>(`SELECT source_id, SUM(played_ms) ms FROM plays WHERE ${range} GROUP BY source_id ORDER BY ms DESC`);
  const topArtists = q<{ artist: string; ms: number; n: number; cover_id: string | null }>(
    `SELECT artist, SUM(played_ms) ms, COUNT(*) n, MAX(cover_id) cover_id FROM plays WHERE ${range} GROUP BY lower(artist) ORDER BY ms DESC LIMIT 5`,
  );
  const topTracks = q<{ track_id: string; title: string; artist: string; cover_id: string | null; n: number }>(
    `SELECT track_id, title, artist, cover_id, COUNT(*) n FROM plays WHERE ${range} GROUP BY lower(artist), lower(title) ORDER BY n DESC, MAX(played_at) DESC LIMIT 50`,
  );
  const topAlbums = q<{ album_id: string | null; album: string; artist: string; cover_id: string | null; n: number }>(
    `SELECT album_id, album, artist, cover_id, COUNT(*) n FROM plays WHERE ${range} AND album IS NOT NULL GROUP BY lower(artist), lower(album) ORDER BY n DESC LIMIT 5`,
  );
  const genre = one<{ genre: string }>(`SELECT genre FROM plays WHERE ${range} AND genre IS NOT NULL GROUP BY lower(genre) ORDER BY SUM(played_ms) DESC LIMIT 1`);
  const first = one<{ title: string; artist: string; played_at: string }>(`SELECT title, artist, played_at FROM plays WHERE ${range} ORDER BY played_at ASC LIMIT 1`);
  const yubalCount = db.sql.prepare('SELECT COUNT(*) n FROM yubal_jobs WHERE user_id = ? AND created_at >= ? AND created_at < ?').get(userId, from, to) as { n: number };
  const yubalFirst = db.sql
    .prepare('SELECT title, artist FROM yubal_jobs WHERE user_id = ? AND created_at >= ? AND created_at < ? ORDER BY created_at ASC LIMIT 1')
    .get(userId, from, to) as { title: string | null; artist: string | null } | undefined;

  const min = (ms: number | null | undefined) => Math.round((ms ?? 0) / 60_000);

  const day = one<{ d: string; ms: number }>(`SELECT substr(played_at, 1, 10) d, SUM(played_ms) ms FROM plays WHERE ${range} GROUP BY d ORDER BY ms DESC LIMIT 1`);

  // Sammenlignet med de andre på serveren som har lyttet dette året.
  const everyone = db.sql
    .prepare('SELECT user_id, SUM(played_ms) ms FROM plays WHERE played_at >= ? AND played_at < ? GROUP BY user_id')
    .all(from, to) as { user_id: number; ms: number }[];
  const mine = everyone.find((e) => e.user_id === userId)?.ms ?? 0;
  const others = everyone.filter((e) => e.user_id !== userId);
  const topPercent = others.length ? Math.max(1, Math.round(((others.filter((e) => e.ms >= mine).length + 1) / everyone.length) * 100)) : null;

  const half = (label: string, a: string, b: string) => {
    const args = [userId, a, b];
    const g = <T>(sql: string) => db.sql.prepare(sql).get(...args) as T | undefined;
    const t = g<{ ms: number | null }>(`SELECT SUM(played_ms) ms FROM plays WHERE ${range}`);
    const ar = g<{ artist: string }>(`SELECT artist FROM plays WHERE ${range} GROUP BY lower(artist) ORDER BY SUM(played_ms) DESC LIMIT 1`);
    const tr = g<{ title: string; artist: string; cover_id: string | null }>(`SELECT title, artist, cover_id FROM plays WHERE ${range} GROUP BY lower(artist), lower(title) ORDER BY COUNT(*) DESC LIMIT 1`);
    const ge = g<{ genre: string }>(`SELECT genre FROM plays WHERE ${range} AND genre IS NOT NULL GROUP BY lower(genre) ORDER BY SUM(played_ms) DESC LIMIT 1`);
    return { label, minutes: min(t?.ms), artist: ar?.artist ?? null, track: tr ? { title: tr.title, artist: tr.artist, coverId: tr.cover_id } : null, genre: ge?.genre ?? null };
  };
  // Musikkalder: utgivelsesårene til det du hørte på, vektet etter lyttetid.
  const aarRader = q<{ title: string; artist: string; year: number | null; ms: number; cover_id: string | null; track_id: string }>(
    `SELECT title, artist, MAX(year) year, SUM(played_ms) ms, MAX(cover_id) cover_id, MAX(track_id) track_id FROM plays
     WHERE ${range} AND source_id != 'podcast' GROUP BY lower(artist), lower(title)`,
  );
  const musicAge = beregnMusikkalder(aarRader.map((r) => ({ title: r.title, artist: r.artist, year: r.year, ms: r.ms, coverId: r.cover_id, trackId: r.track_id })), year);

  const mid = `${year}-07-01T00:00:00.000Z`;
  const halves = month ? [] : [half('Januar–juni', from, mid), half('Juli–desember', mid, to)].filter((h) => h.minutes > 0);
  return {
    year,
    month: month ?? null,
    minutes: min(totals?.ms),
    plays: totals?.n ?? 0,
    bySource: bySource.map((r) => ({ sourceId: r.source_id, minutes: min(r.ms) })),
    topArtists: topArtists.map((r) => ({ name: r.artist, minutes: min(r.ms), plays: r.n, coverId: r.cover_id })),
    topTracks: topTracks.map((r) => ({ trackId: r.track_id, title: r.title, artist: r.artist, coverId: r.cover_id, plays: r.n })),
    topAlbums: topAlbums.map((r) => ({ albumId: r.album_id, title: r.album, artist: r.artist, coverId: r.cover_id, plays: r.n })),
    topGenre: genre?.genre ?? null,
    yubal: { albums: yubalCount?.n ?? 0, first: yubalFirst ?? null },
    firstPlay: first ? { title: first.title, artist: first.artist, playedAt: first.played_at } : null,
    biggestDay: day ? { date: day.d, minutes: min(day.ms) } : null,
    topPercent,
    halves,
    musicAge,
    places: byggLyttekart(db, userId, from, to).steder.slice(0, 3).map((p) => ({ name: p.navn, minutes: p.minutter, artist: p.toppArtister[0]?.navn ?? null })),
  };
}

/** Mest spilte album siste 90 dager, til «Mest spilt» på Hjem. */
export function mostPlayedAlbums(db: Db, userId: number, limit = 12) {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  return db.sql
    .prepare(
      `SELECT album_id, album, artist, cover_id, source_id, COUNT(*) n FROM plays
       WHERE user_id = ? AND played_at >= ? AND album_id IS NOT NULL GROUP BY album_id ORDER BY n DESC LIMIT ?`,
    )
    .all(userId, since, limit) as { album_id: string; album: string; artist: string; cover_id: string | null; source_id: string; n: number }[];
}

/** Sangene du har spilt mest de siste 90 dagene (til snarveiene på Hjem). */
export function mostPlayedTracks(db: Db, userId: number, limit = 18) {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  return db.sql
    .prepare(
      `SELECT track_id, source_id, title, artist, album, album_id, cover_id, MAX(duration_ms) duration_ms, COUNT(*) n FROM plays
       WHERE user_id = ? AND played_at >= ? GROUP BY track_id ORDER BY n DESC, MAX(played_at) DESC LIMIT ?`,
    )
    .all(userId, since, limit) as {
    track_id: string; source_id: string; title: string; artist: string; album: string | null; album_id: string | null; cover_id: string | null; duration_ms: number | null; n: number;
  }[];
}

/** Album du har spilt nylig, sist spilte først («Hopp inn igjen»). */
export function recentlyPlayedAlbums(db: Db, userId: number, limit = 12) {
  return db.sql
    .prepare(
      `SELECT album_id, album, artist, cover_id, source_id, MAX(played_at) last FROM plays
       WHERE user_id = ? AND album_id IS NOT NULL GROUP BY album_id ORDER BY last DESC LIMIT ?`,
    )
    .all(userId, limit) as { album_id: string; album: string; artist: string; cover_id: string | null; source_id: string }[];
}

/** Artistene du hører mest på de siste 90 dagene. */
export function topArtists(db: Db, userId: number, limit = 8) {
  const since = new Date(Date.now() - 90 * 86400_000).toISOString();
  return db.sql
    .prepare(
      `SELECT artist, COUNT(*) n, MAX(cover_id) cover_id FROM plays
       WHERE user_id = ? AND played_at >= ? GROUP BY artist ORDER BY n DESC LIMIT ?`,
    )
    .all(userId, since, limit) as { artist: string; n: number; cover_id: string | null }[];
}
