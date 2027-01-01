/**
 * Sangtekster fra LRCLIB (lrclib.net): gratis, åpen database med synkroniserte tekster, uten API-nøkkel.
 *
 * Spilleren prioriterer ordtider fra Unison, så lokale ord- og linjetider. Skanneren bruker: teksten i kilden (innebygd/.lrc i Navidrome/Jellyfin) → lagret fra før → LRCLIB.
 * LRCLIB-svar lagres i databasen, så hver sang bare slås opp én gang. «Ingen tekst» lagres også,
 * og prøves igjen etter 30 dager (LRCLIB får nye tekster hele tiden).
 *
 * LyricsScanner går gjennom hele biblioteket i bakgrunnen og henter tekster til alt som mangler.
 */
import { lagUnison } from './unison.js';
import type { Db } from './db.js';
import type { Library } from './library.js';
import type { Lyrics, Track } from './types.js';

const UA = 'Skjold Musikk (https://github.com/SebastianKristo/skjold)';
const RETRY_NONE_MS = 30 * 86400_000;

export type LyricsProvider = 'egen' | 'kilde' | 'lrclib' | 'unison';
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
    if (lines.length) return medOrdtider({ synced: true, lines });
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

// Utvidet LRC kan ha ordtider inne i linjene fra Navidrome og Jellyfin.
// Bruk bare faktiske grenser. Ufullstendige tidskoder gir lesbar linjetekst.
function medOrdtider(tekst: Lyrics): Lyrics {
  if (!tekst.lines.some(l => l.text.includes('<'))) return tekst;
  const lines = tekst.lines.map((l, i) => {
    if (l.words?.length) return l;
    const merke = /<(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?>/g;
    const treff = [...l.text.matchAll(merke)];
    if (!treff.length) return l;
    const ren = { ...l, text: l.text.replace(merke, '') };
    const tider = treff.map(m => Number(m[1]) * 60000 + Number(m[2]) * 1000 + Number((m[3] ?? '').padEnd(3, '0')));
    const deler = treff.map((m, j) => l.text.slice(m.index! + m[0].length, treff[j + 1]?.index));
    const før = l.text.slice(0, treff[0].index);
    if (før.trim()) {
      if (l.startMs == null) return ren;
      tider.unshift(l.startMs);
      deler.unshift(før);
    }
    const words: NonNullable<typeof l.words> = [];
    for (const [j, text] of deler.entries()) {
      if (!text.trim()) continue;
      const startMs = tider[j];
      const endMs = tider[j + 1] ?? tekst.lines[i + 1]?.startMs;
      if (endMs == null || endMs <= startMs || startMs < (words.at(-1)?.endMs ?? 0)) return ren;
      words.push({ startMs, endMs, text });
    }
    return words.length ? { ...ren, startMs: words[0].startMs, words } : ren;
  });
  return { ...tekst, synced: tekst.synced || lines.some(l => l.words?.length), lines };
}

export function egenTekst(raw:string): StoredLyrics | null {
  if (!raw.trim() || raw.length > 128000) return null;
  const lines = parseLrc(raw);
  if (lines.length) return {...medOrdtider({synced:true,lines}),provider:'egen'};
  return {provider:'egen',synced:false,lines:raw.trim().split(/\r?\n/).map(text=>({text}))};
}

export class LyricsService {
  constructor(
    private db: Db,
    private library: Library,
    private fetchLyrics: (q: LyricsQuery) => Promise<Lyrics | null> = fetchLrclib,
    private unison = lagUnison(),
  ) {}

  /** Tekst for én sang. Brukes av spilleren. */
  async forTrack(trackId: string, q: LyricsQuery, visUnison = false, provider = "auto"): Promise<StoredLyrics | null> {
    const [sourceId, ...rest] = trackId.split(':');
    const src = this.library.enabled().find((s) => s.config.id === sourceId);
    if (provider === 'unison') return visUnison ? this.unison(trackId,q) : null;
    if (provider === 'lrclib') {
      const key = 'lrclib:' + lyricsKey(q.artist,q.title) + ':' + (q.durationMs ?? '');
      return this.db.getLyrics(key)?.lyrics ?? this.lookup(key,q);
    }
    // Start begge samtidig. Et treff med ord fra Unison kan brukes straks.
    const lokal = src?.lyrics?.(rest.join(':'), q.artist, q.title).catch(() => null);
    if (provider === 'kilde') {
      const data = await lokal;
      return data ? { ...medOrdtider(data), provider:'kilde' } : null;
    }
    const treff = visUnison ? await this.unison(trackId, q).catch(() => null) : null;
    if (treff?.lines.some(l => l.words?.length)) return treff;

    const rå = await lokal;
    const fromSource = rå && medOrdtider(rå);
    if (fromSource?.synced && fromSource.lines.some(l => l.startMs != null && l.text.trim())) {
      return { ...fromSource, provider: 'kilde' };
    }
    const key = lyricsKey(q.artist, q.title);
    const cached = this.db.getLyrics(key);
    // Artist og tittel kan være felles for flere innspillinger. Ikke gjenbruk
    // ordtider fra en annen utgave via denne nøkkelen.
    if (cached?.lyrics?.synced && cached.lyrics.provider === 'kilde') {
      return { ...cached.lyrics, lines: cached.lyrics.lines.map(({ startMs, text }) =>
        ({ startMs, text: text.replace(/<\d{1,3}:[0-5]\d(?:[.:]\d{1,3})?>/g, '') })) };
    }
    const lagret = cached?.lyrics?.provider === 'lrclib' ? cached.lyrics : null;
    const mangler = cached && !cached.lyrics && Date.now() - cached.fetchedAt < RETRY_NONE_MS;
    const reserve = lagret ?? (mangler ? null : await this.lookup(key, q).catch(() => null));
    if (reserve?.synced) return reserve;
    if (treff?.synced) return treff;
    return reserve ?? (fromSource ? { ...fromSource, provider: 'kilde' } : cached?.lyrics ?? null);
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
