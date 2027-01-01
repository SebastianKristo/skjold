import { createHash, randomBytes } from 'node:crypto';
import type {
  Album, AlbumWithTracks, Artist, ArtistWithAlbums, MediaSource, Playlist, PlaylistWithTracks,
  SearchResult, SourceConfig, Track, UpstreamRequest,
} from '../types.js';
import { HttpError, prefixed, type Lyrics } from '../types.js';
import { fetchJson, joinUrl, qs } from './http.js';
import { aliasCover, aliasId } from '../aliases.js';

// Navidrome via Subsonic-API-et (https://www.subsonic.org/pages/api.jsp, versjon 1.16.1).
// Passordet sendes aldri; hvert kall får token = md5(passord + salt).

/* eslint-disable @typescript-eslint/no-explicit-any */
type Sub = any;

const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'ape', 'wv', 'dsf']);

export class NavidromeSource implements MediaSource {
  constructor(readonly config: SourceConfig) {}

  private authParams(): Record<string, string> {
    const salt = randomBytes(6).toString('hex');
    const token = createHash('md5').update((this.config.password ?? '') + salt).digest('hex');
    return { u: this.config.username ?? '', t: token, s: salt, v: '1.16.1', c: 'skjold-klang', f: 'json' };
  }

  private url(method: string, params: Record<string, string | number | boolean | undefined> = {}): string {
    // Id-er lagret mens et annet sted i klyngen ledet, oversettes til id-ene i Navidrome her (se aliases.ts).
    const p = { ...params };
    for (const k of ['id', 'songId', 'albumId', 'artistId'] as const) {
      if (typeof p[k] === 'string') p[k] = method === 'getCoverArt' && k === 'id' ? aliasCover(p[k] as string) : aliasId(p[k] as string);
    }
    return joinUrl(this.config.url, `/rest/${method}?${qs({ ...this.authParams(), ...p })}`);
  }

  private async call(method: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<Sub> {
    return this.callUrl(this.url(method, params));
  }

  /** Som call, men med ferdig adresse (for parametre som gjentas, f.eks. songIdToAdd). */
  private async callUrl(url: string): Promise<Sub> {
    const data = await fetchJson<Sub>(url);
    const r = data?.['subsonic-response'];
    if (!r) throw new HttpError(502, 'Uventet svar fra Navidrome');
    // Feil passord hos Navidrome (kode 40) er en feil ved kilden, ikke ved innloggingen i Skjold Musikk. Et 401 her
    // fikk appen til å logge ut midt i en sang (alle 401 betyr «tokenet ditt virker ikke» for appen). Derfor 502,
    // som for de andre kildene (sources/http.ts).
    if (r.status !== 'ok') throw new HttpError(502, `Navidrome: ${r.error?.message ?? 'ukjent feil'}`);
    return r;
  }

  // ---------- oversettelse til felles modell ----------
  private p(id: string | undefined) {
    return prefixed(this.config.id, id);
  }

  track(s: Sub): Track {
    const suffix = String(s.suffix ?? '').toLowerCase();
    return {
      id: this.p(s.id)!,
      sourceId: this.config.id,
      title: s.title ?? 'Uten tittel',
      artist: s.artist ?? s.displayArtist ?? 'Ukjent artist',
      artistId: this.p(s.artistId),
      album: s.album,
      albumId: this.p(s.albumId),
      track: s.track,
      disc: s.discNumber,
      durationMs: s.duration ? s.duration * 1000 : undefined,
      coverId: this.p(s.coverArt),
      genre: s.genre,
      year: s.year || undefined,
      bpm: s.bpm || undefined,
      starred: Boolean(s.starred),
      quality: {
        codec: suffix || undefined,
        bitrate: s.bitRate,
        bitDepth: s.bitDepth,
        sampleRate: s.samplingRate,
        lossless: LOSSLESS.has(suffix),
      },
    };
  }

  albumOf(a: Sub): Album {
    return {
      id: this.p(a.id)!,
      sourceId: this.config.id,
      title: a.name ?? a.title ?? 'Uten tittel',
      artist: a.artist ?? 'Ukjent artist',
      artistId: this.p(a.artistId),
      year: a.year,
      coverId: this.p(a.coverArt),
      trackCount: a.songCount,
      durationMs: a.duration ? a.duration * 1000 : undefined,
      genre: a.genre,
      addedAt: a.created,
      starred: Boolean(a.starred),
    };
  }

  private artistOf(a: Sub): Artist {
    return {
      id: this.p(a.id)!,
      sourceId: this.config.id,
      name: a.name ?? 'Ukjent artist',
      coverId: this.p(a.coverArt ?? a.id),
      albumCount: a.albumCount,
    };
  }

  // ---------- MediaSource ----------
  async ping() {
    const r = await this.call('ping');
    return { ok: true, version: r.serverVersion ?? r.version, message: r.type ? `${r.type} ${r.serverVersion ?? ''}`.trim() : undefined };
  }

  // Biblioteksøket og det utvidede søket kommer tett etter hverandre.
  // Del bare innenfor denne kildeinstansen. Ikke behold feil eller del mutable treff.
  private readonly sok = new Map<string, { til: number; jobb: Promise<SearchResult> }>();
  async search(query: string, limit: number): Promise<SearchResult> {
    const key = JSON.stringify([query, limit]);
    const hit = this.sok.get(key);
    if (hit && hit.til > Date.now()) return structuredClone(await hit.jobb);
    const post = { til: Infinity, jobb: this.search3(query, limit) };
    if (this.sok.size >= 64) this.sok.delete(this.sok.keys().next().value!);
    this.sok.set(key, post);
    try {
      const data = await post.jobb;
      post.til = Date.now() + 3000;
      return structuredClone(data);
    } catch (e) {
      if (this.sok.get(key) === post) this.sok.delete(key);
      throw e;
    }
  }

  private async search3(query: string, limit: number): Promise<SearchResult> {
    const r = await this.call('search3', { query, songCount: limit, albumCount: limit, artistCount: Math.min(limit, 10) });
    const s = r.searchResult3 ?? {};
    return {
      tracks: (s.song ?? []).map((x: Sub) => this.track(x)),
      albums: (s.album ?? []).map((x: Sub) => this.albumOf(x)),
      artists: (s.artist ?? []).map((x: Sub) => this.artistOf(x)),
    };
  }

  private async albumList(type: string, limit: number): Promise<Album[]> {
    const r = await this.call('getAlbumList2', { type, size: limit });
    return (r.albumList2?.album ?? []).map((x: Sub) => this.albumOf(x));
  }

  async allAlbums(): Promise<Album[]> {
    const out: Album[] = [];
    for (let offset = 0; offset < 200_000; offset += 500) {
      const r = await this.call('getAlbumList2', { type: 'alphabeticalByName', size: 500, offset });
      const page = (r.albumList2?.album ?? []).map((x: Sub) => this.albumOf(x));
      out.push(...page);
      if (page.length < 500) break;
    }
    return out;
  }

  async similarArtists(id: string, count: number): Promise<Artist[]> {
    const r = await this.call('getArtistInfo2', { id, count, includeNotPresent: 'false' });
    return ((r.artistInfo2?.similarArtist ?? []) as Sub[]).filter((x: Sub) => x.id).map((x: Sub) => this.artistOf(x));
  }

  async allArtists(): Promise<Artist[]> {
    const r = await this.call('getArtists');
    return ((r.artists?.index ?? []) as Sub[]).flatMap((ix: Sub) => (ix.artist ?? []).map((x: Sub) => this.artistOf(x)));
  }

  /** Lignende sanger (Navidrome bruker Last.fm/egen analyse når det er satt opp). */
  async similar(id: string, count: number): Promise<Track[]> {
    const r = await this.call('getSimilarSongs2', { id, count });
    return (r.similarSongs2?.song ?? []).map((x: Sub) => this.track(x));
  }

  recentAlbums(limit: number) {
    return this.albumList('newest', limit);
  }

  randomAlbums(limit: number) {
    return this.albumList('random', limit);
  }

  async album(id: string): Promise<AlbumWithTracks> {
    const r = await this.call('getAlbum', { id });
    const a = r.album;
    return { ...(this.albumOf(a)), tracks: (a.song ?? []).map((x: Sub) => this.track(x)) };
  }

  async artist(id: string): Promise<ArtistWithAlbums> {
    const r = await this.call('getArtist', { id });
    const a = r.artist;
    return { ...this.artistOf(a), albums: (a.album ?? []).map((x: Sub) => this.albumOf(x)) };
  }

  async playlists(): Promise<Playlist[]> {
    const r = await this.call('getPlaylists');
    return (r.playlists?.playlist ?? []).map((p: Sub) => ({
      id: this.p(p.id)!,
      sourceId: this.config.id,
      name: p.name,
      trackCount: p.songCount,
      durationMs: p.duration ? p.duration * 1000 : undefined,
      coverId: this.p(p.coverArt),
      // Navidrome markerer smarte spillelister (.nsp) med "readonly" + regler; vi bruker readonly som hint.
      smart: Boolean(p.readonly),
    }));
  }

  async playlist(id: string): Promise<PlaylistWithTracks> {
    const r = await this.call('getPlaylist', { id });
    const p = r.playlist;
    return {
      id: this.p(p.id)!,
      sourceId: this.config.id,
      name: p.name,
      trackCount: p.songCount,
      durationMs: p.duration ? p.duration * 1000 : undefined,
      coverId: this.p(p.coverArt),
      tracks: (p.entry ?? []).map((x: Sub) => this.track(x)),
    };
  }

  async starred(): Promise<Track[]> {
    const r = await this.call('getStarred2');
    return (r.starred2?.song ?? []).map((x: Sub) => this.track(x));
  }

  async setStar(id: string, on: boolean) {
    await this.call(on ? 'star' : 'unstar', { id });
    this.sok.clear();
  }

  async stream(id: string): Promise<UpstreamRequest> {
    // format=raw: originalfilen. Navidrome kan transkode, men det styrer appen via /api/stream?maxBitrate.
    return { url: this.url('stream', { id, format: 'raw' }) };
  }

  async streamTranscoded(id: string, maxBitRate: number, format = 'opus'): Promise<UpstreamRequest> {
    return { url: this.url('stream', { id, maxBitRate, format }) };
  }

  async cover(id: string, size: number): Promise<UpstreamRequest> {
    return { url: this.url('getCoverArt', { id, size }) };
  }

  async startScan() {
    await this.call('startScan');
    this.sok.clear();
  }

  /** Skanner Navidrome nå, og når ble forrige skanning ferdig? */
  async scanStatus(): Promise<{ scanning: boolean; lastScan?: string }> {
    const r = await this.call('getScanStatus');
    const st = r.scanStatus ?? {};
    return { scanning: Boolean(st.scanning), ...(st.lastScan ? { lastScan: String(st.lastScan) } : {}) };
  }

  async lyrics(id: string, artist: string, title: string): Promise<Lyrics | null> {
    // OpenSubsonic (Navidrome 0.53+): synkronisert tekst fra .lrc-filer eller innebygde tagger.
    try {
      const r = await this.call('getLyricsBySongId', { id });
      const list = (r.lyricsList?.structuredLyrics ?? []) as { synced?: boolean; line?: { start?: number; value: string }[] }[];
      const best = list.find((l) => l.synced && l.line?.length) ?? list.find((l) => l.line?.length);
      if (best?.line?.length) {
        return { synced: Boolean(best.synced), lines: best.line.map((l) => ({ startMs: best.synced ? l.start : undefined, text: l.value })) };
      }
    } catch {
      // Eldre servere: prøv det vanlige Subsonic-kallet under.
    }
    const r = await this.call('getLyrics', { artist, title }).catch(() => null);
    const text = (r?.lyrics?.value ?? '') as string;
    return text.trim() ? { synced: false, lines: text.split(/\r?\n/).map((t) => ({ text: t })) } : null;
  }

  async createPlaylist(name: string, trackIds: string[]): Promise<Playlist> {
    const url = this.url('createPlaylist', { name }) + trackIds.map((id) => `&songId=${encodeURIComponent(aliasId(id))}`).join('');
    const r = await this.callUrl(url);
    const p = r.playlist ?? {};
    return { id: this.p(p.id)!, sourceId: this.config.id, name: p.name ?? name, trackCount: p.songCount ?? trackIds.length, coverId: this.p(p.coverArt) };
  }

  async deletePlaylist(id: string) {
    await this.call('deletePlaylist', { id });
  }

  async addToPlaylist(playlistId: string, trackIds: string[]) {
    await this.callUrl(this.url('updatePlaylist', { playlistId }) + trackIds.map((id) => `&songIdToAdd=${encodeURIComponent(aliasId(id))}`).join(''));
  }

  async removeFromPlaylist(playlistId: string, trackIds: string[]) {
    // Subsonic fjerner etter plass i lista, ikke etter sang-id.
    const r = await this.call('getPlaylist', { id: playlistId });
    const entries = (r.playlist?.entry ?? []) as { id: string }[];
    const idx = entries.map((e, i) => (trackIds.includes(e.id) ? i : -1)).filter((i) => i >= 0);
    if (!idx.length) return;
    await this.callUrl(this.url('updatePlaylist', { playlistId }) + idx.map((i) => `&songIndexToRemove=${i}`).join(''));
  }

  async reportPlay(id: string) {
    await this.call('scrobble', { id, submission: true });
  }
}
