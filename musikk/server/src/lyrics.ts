/**
 * Sangtekster fra LRCLIB (lrclib.net): gratis, åpen database med synkroniserte tekster, uten API-nøkkel.
 *
 * Rekkefølge for en sang: teksten i kilden (innebygd/.lrc i Navidrome/Jellyfin) → lagret fra før → LRCLIB.
 * Alt som hentes lagres i databasen, så hver sang bare slås opp én gang. «Ingen tekst» lagres også,
 * og prøves igjen etter 30 dager (LRCLIB får nye tekster hele tiden).
 *
 * LyricsScanner går gjennom hele biblioteket i bakgrunnen og henter tekster til alt som mangler.
 */
import type { Db } from './db.js';
import type { Library } from './library.js';
import type { Lyrics, Track } from './types.js';

const UA = 'Skjold Klang (https://github.com/SebastianKristo/skjold-klang)';
const RETRY_NONE_MS = 30 * 86400_000;

export type LyricsProvider = 'kilde' | 'lrclib';
export interface StoredLyrics extends Lyrics {
  provider: LyricsProvider;
}

export interface LyricsQuery {
  artist: string;
  title: string;
  album?: string;
  durationMs?: number;
}

/** Samme sang i flere kilder deler tekst: nøkkelen er artist + tittel uten støy. */
export function lyricsKey(artist: string, title: string) {
  const norm = (s: string) =>
    s.toLowerCase()
      .normalize('NFKD').replace(/[̀-ͯ]/g, '')
      .replace(/\s*[([].*?(remaster|live|version|edit|mono|stereo|deluxe).*?[)\]]/g, '')
      .replace(/[^a-z0-9æøå]+/g, ' ')
      .trim();
  return `${norm(artist.split(/,|&| feat\.? | ft\.? /i)[0])}|${norm(title)}`;
}

/** LRC → linjer med starttid. Tåler flere tidsstempler per linje og metadata-tagger. */
export function parseLrc(lrc: string): Lyrics['lines'] {
  const out: Lyrics['lines'] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) {
      const frac = m[3] ? Number(m[3].padEnd(3, '0').slice(0, 3)) : 0;
      out.push({ startMs: Number(m[1]) * 60_000 + Number(m[2]) * 1000 + frac, text });
    }
  }
  return out.sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
}

interface LrclibHit {
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

function toLyrics(h: LrclibHit): Lyrics | null {
  if (h.syncedLyrics?.trim()) {
    const lines = parseLrc(h.syncedLyrics);
    if (lines.length) return { synced: true, lines };
  }
  if (h.plainLyrics?.trim()) return { synced: false, lines: h.plainLyrics.split(/\r?\n/).map((text) => ({ text })) };
  return null;
}

/** Slå opp i LRCLIB. null = fant ingenting; kaster ved nettverksfeil (så vi ikke lagrer «ingen tekst» feilaktig). */
export async function fetchLrclib(q: LyricsQuery, fetchImpl: typeof fetch = fetch): Promise<Lyrics | null> {
  const get = async (path: string, params: Record<string, string>) => {
    const res = await fetchImpl(`https://lrclib.net${path}?${new URLSearchParams(params)}`, {
      headers: { 'User-Agent': UA, 'Lrclib-Client': UA },
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`LRCLIB svarte ${res.status}`);
    return res.json() as Promise<unknown>;
  };
  const durationS = q.durationMs ? Math.round(q.durationMs / 1000) : undefined;

  // Nøyaktig treff på artist, tittel, album og lengde.
  if (q.album && durationS) {
    const hit = (await get('/api/get', { artist_name: q.artist, track_name: q.title, album_name: q.album, duration: String(durationS) })) as LrclibHit | null;
    const l = hit && toLyrics(hit);
    if (l) return l;
  }
  // Ellers søk, og velg den som passer best på lengde (synkronisert foretrekkes).
  const list = ((await get('/api/search', { artist_name: q.artist, track_name: q.title })) ?? []) as LrclibHit[];
  const scored = list
    .filter((h) => h.syncedLyrics || h.plainLyrics)
    .map((h) => {
      const diff = durationS && h.duration ? Math.abs(h.duration - durationS) : 0;
      return { h, score: (h.syncedLyrics ? 0 : 5) + diff };
    })
    .filter((x) => !durationS || !x.h.duration || Math.abs(x.h.duration - durationS) <= 8)
    .sort((a, b) => a.score - b.score);
  return scored.length ? toLyrics(scored[0].h) : null;
}

export class LyricsService {
  constructor(
    private db: Db,
    private library: Library,
    private fetchLyrics: (q: LyricsQuery) => Promise<Lyrics | null> = (q) => fetchLrclib(q),
  ) {}

  /** Tekst for én sang. Brukes av spilleren. */
  async forTrack(trackId: string, q: LyricsQuery): Promise<StoredLyrics | null> {
    const [sourceId, ...rest] = trackId.split(':');
    const src = this.library.enabled().find((s) => s.config.id === sourceId);
    let fromSource: Lyrics | null = null;
    if (src?.lyrics) fromSource = await src.lyrics(rest.join(':'), q.artist, q.title).catch(() => null);
    if (fromSource?.synced) return { ...fromSource, provider: 'kilde' };

    const key = lyricsKey(q.artist, q.title);
    const cached = this.db.getLyrics(key);
    if (cached?.lyrics && (cached.lyrics.synced || !fromSource)) return cached.lyrics;
    // Kilden har bare usynkronisert tekst: prøv å få en synkronisert, men bruk kilden om LRCLIB ikke har noe.
    const fresh = cached && !cached.lyrics && Date.now() - cached.fetchedAt < RETRY_NONE_MS
      ? null
      : await this.lookup(key, q).catch(() => undefined);
    if (fresh) return fresh;
    return fromSource ? { ...fromSource, provider: 'kilde' } : null;
  }

  /** Slå opp i LRCLIB og lagre svaret (også «ingenting»). undefined = nettverksfeil. */
  async lookup(key: string, q: LyricsQuery): Promise<StoredLyrics | null> {
    const l = await this.fetchLyrics(q);
    const stored = l ? { ...l, provider: 'lrclib' as const } : null;
    this.db.saveLyrics(key, stored);
    return stored;
  }
}

export interface ScanState {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  albums: number;
  albumsDone: number;
  tracks: number;
  found: number;
  fromSource: number;
  missing: number;
  skipped: number;
  current?: string;
  error?: string;
}

/** Henter sangtekster til hele biblioteket, rolig (én forespørsel om gangen mot LRCLIB). */
export class LyricsScanner {
  state: ScanState = { running: false, albums: 0, albumsDone: 0, tracks: 0, found: 0, fromSource: 0, missing: 0, skipped: 0 };
  private stopRequested = false;

  constructor(private db: Db, private library: Library, private service: LyricsService, private pauseMs = 350) {}

  stop() {
    this.stopRequested = true;
  }

  start(): ScanState {
    if (this.state.running) return this.state;
    this.stopRequested = false;
    this.state = { running: true, startedAt: new Date().toISOString(), albums: 0, albumsDone: 0, tracks: 0, found: 0, fromSource: 0, missing: 0, skipped: 0 };
    void this.run().catch((err: Error) => {
      this.state.error = err.message;
    }).finally(() => {
      this.state.running = false;
      this.state.current = undefined;
      this.state.finishedAt = new Date().toISOString();
      this.db.setSetting('lyricsLastScan', this.state.finishedAt);
    });
    return this.state;
  }

  private async run() {
    const sources = this.library.enabled();
    const perSource = await Promise.all(
      sources.map(async (s) => ({ s, albums: s.allAlbums ? await s.allAlbums().catch(() => []) : await s.recentAlbums(500).catch(() => []) })),
    );
    this.state.albums = perSource.reduce((n, x) => n + x.albums.length, 0);
    const seen = new Set<string>();
    for (const { s, albums } of perSource) {
      for (const a of albums) {
        if (this.stopRequested) return;
        this.state.current = `${a.artist} – ${a.title}`;
        let tracks: Track[] = [];
        try {
          tracks = (await s.album(a.id.split(':').slice(1).join(':') || a.id)).tracks;
        } catch {
          // albumet forsvant eller kilden svarer ikke: hopp over
        }
        for (const t of tracks) {
          if (this.stopRequested) return;
          this.state.tracks++;
          const key = lyricsKey(t.artist, t.title);
          if (seen.has(key)) { this.state.skipped++; continue; }
          seen.add(key);
          const cached = this.db.getLyrics(key);
          if (cached && (cached.lyrics || Date.now() - cached.fetchedAt < RETRY_NONE_MS)) {
            this.state.skipped++;
            if (cached.lyrics) this.state.found++;
            continue;
          }
          // Har kilden synkronisert tekst, lagres den, ellers LRCLIB.
          const raw = t.id.split(':').slice(1).join(':');
          const own = s.lyrics ? await s.lyrics(raw, t.artist, t.title).catch(() => null) : null;
          if (own?.synced) {
            this.db.saveLyrics(key, { ...own, provider: 'kilde' });
            this.state.fromSource++;
            this.state.found++;
            continue;
          }
          const got = await this.service.lookup(key, { artist: t.artist, title: t.title, album: t.album, durationMs: t.durationMs }).catch(() => undefined);
          if (got === undefined && own) this.db.saveLyrics(key, { ...own, provider: 'kilde' });
          if (got || own) this.state.found++;
          else this.state.missing++;
          await new Promise((r) => setTimeout(r, this.pauseMs));
        }
        this.state.albumsDone++;
      }
    }
  }
}
