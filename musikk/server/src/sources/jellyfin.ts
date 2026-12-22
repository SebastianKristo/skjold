import type {
  Album, AlbumWithTracks, Artist, ArtistWithAlbums, MediaSource, Playlist, PlaylistWithTracks,
  SearchResult, SourceConfig, Track, UpstreamRequest,
} from '../types.js';
import { HttpError, prefixed, type Lyrics } from '../types.js';
import { fetchJson, joinUrl, qs } from './http.js';

// Jellyfin. Innlogging med brukernavn/passord (AuthenticateByName) gir et tilgangstoken
// og en bruker-ID, som caches i minnet. Alternativt kan et API-nøkkel-token oppgis.

/* eslint-disable @typescript-eslint/no-explicit-any */
type J = any;

const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'ape', 'wv']);
const TICKS_PER_MS = 10_000;
const FIELDS = 'Genres,DateCreated,ChildCount,MediaSources,UserData';

export class JellyfinSource implements MediaSource {
  private session?: { token: string; userId: string };

  constructor(readonly config: SourceConfig) {}

  private authHeader(token?: string): string {
    const parts = ['Client="Skjold Klang"', 'Device="Skjold Klang Server"', 'DeviceId="skjold-klang-server"', 'Version="0.1.0"'];
    if (token) parts.push(`Token="${token}"`);
    return `MediaBrowser ${parts.join(', ')}`;
  }

  private loggingIn?: Promise<{ token: string; userId: string }>;

  /** Samtidige forespørsler deler én innlogging; mislykkes den, prøves det på nytt neste gang. */
  private login(): Promise<{ token: string; userId: string }> {
    if (this.session) return Promise.resolve(this.session);
    this.loggingIn ??= this.doLogin().finally(() => (this.loggingIn = undefined));
    return this.loggingIn;
  }

  private async doLogin(): Promise<{ token: string; userId: string }> {
    const base = this.config.url;
    if (this.config.token && !this.config.password) {
      // API-nøkkel: må også vite hvilken bruker. Bruk første admin-bruker, eller brukernavnet hvis oppgitt.
      const users = await fetchJson<J[]>(joinUrl(base, '/Users'), { headers: { Authorization: this.authHeader(this.config.token) } });
      const user = users.find((u: J) => !this.config.username || u.Name === this.config.username) ?? users[0];
      if (!user) throw new HttpError(502, 'Jellyfin: fant ingen bruker for API-nøkkelen');
      this.session = { token: this.config.token, userId: user.Id };
      return this.session;
    }
    if (!this.config.username) throw new HttpError(400, 'Jellyfin: brukernavn mangler (eller bruk en API-nøkkel)');
    const r = await fetchJson<J>(joinUrl(base, '/Users/AuthenticateByName'), {
      method: 'POST',
      headers: { Authorization: this.authHeader() },
      body: { Username: this.config.username, Pw: this.config.password ?? '' },
    }).catch((err: Error) => {
      throw new HttpError(502, `Jellyfin: innlogging feilet – sjekk brukernavn og passord under Kilder (${err.message})`);
    });
    if (!r?.AccessToken) throw new HttpError(401, 'Jellyfin: innlogging feilet');
    this.session = { token: r.AccessToken, userId: r.User.Id };
    return this.session;
  }

  private async get<T = J>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const s = await this.login();
    const url = joinUrl(this.config.url, path.replace('{userId}', s.userId)) + (Object.keys(params).length ? `?${qs(params)}` : '');
    try {
      return await fetchJson<T>(url, { headers: { Authorization: this.authHeader(s.token) } });
    } catch (err) {
      // Utløpt token: logg inn på nytt én gang.
      if (err instanceof HttpError && err.statusCode === 502 && this.config.password) {
        this.session = undefined;
        const s2 = await this.login();
        return fetchJson<T>(url.replace(s.userId, s2.userId), { headers: { Authorization: this.authHeader(s2.token) } });
      }
      throw err;
    }
  }

  private p(id: string | undefined) {
    return prefixed(this.config.id, id);
  }

  track(i: J): Track {
    const ms = i.MediaSources?.[0];
    const stream = ms?.MediaStreams?.find((s: J) => s.Type === 'Audio');
    const codec = String(stream?.Codec ?? ms?.Container ?? '').toLowerCase();
    return {
      id: this.p(i.Id)!,
      sourceId: this.config.id,
      title: i.Name ?? 'Uten tittel',
      artist: i.AlbumArtist ?? i.Artists?.[0] ?? 'Ukjent artist',
      artistId: this.p(i.AlbumArtists?.[0]?.Id ?? i.ArtistItems?.[0]?.Id),
      album: i.Album,
      albumId: this.p(i.AlbumId),
      track: i.IndexNumber,
      disc: i.ParentIndexNumber,
      durationMs: i.RunTimeTicks ? Math.round(i.RunTimeTicks / TICKS_PER_MS) : undefined,
      coverId: this.p(i.AlbumId ?? i.Id),
      genre: i.Genres?.[0],
      year: i.ProductionYear || undefined,
      starred: Boolean(i.UserData?.IsFavorite),
      quality: {
        codec: codec || undefined,
        bitrate: stream?.BitRate ? Math.round(stream.BitRate / 1000) : undefined,
        bitDepth: stream?.BitDepth,
        sampleRate: stream?.SampleRate,
        lossless: LOSSLESS.has(codec),
      },
    };
  }

  albumOf(i: J): Album {
    return {
      id: this.p(i.Id)!,
      sourceId: this.config.id,
      title: i.Name ?? 'Uten tittel',
      artist: i.AlbumArtist ?? i.Artists?.[0] ?? 'Ukjent artist',
      artistId: this.p(i.AlbumArtists?.[0]?.Id),
      year: i.ProductionYear,
      coverId: this.p(i.Id),
      trackCount: i.ChildCount,
      durationMs: i.RunTimeTicks ? Math.round(i.RunTimeTicks / TICKS_PER_MS) : undefined,
      genre: i.Genres?.[0],
      addedAt: i.DateCreated,
      starred: Boolean(i.UserData?.IsFavorite),
    };
  }

  private artistOf(i: J): Artist {
    return { id: this.p(i.Id)!, sourceId: this.config.id, name: i.Name ?? 'Ukjent artist', coverId: this.p(i.Id), albumCount: i.AlbumCount };
  }

  async ping() {
    const info = await fetchJson<J>(joinUrl(this.config.url, '/System/Info/Public'));
    await this.login();
    return { ok: true, version: info?.Version, message: info?.ServerName ? `Jellyfin ${info.Version} · ${info.ServerName}` : undefined };
  }

  private items(params: Record<string, string | number | boolean | undefined>) {
    return this.get<J>('/Users/{userId}/Items', { Recursive: true, Fields: FIELDS, ...params });
  }

  async search(query: string, limit: number): Promise<SearchResult> {
    // Logg inn først: startes forespørslene før innloggingen er sjekket, blir feilen deres ikke fanget.
    const { userId } = await this.login();
    const [songs, albums, artists] = await Promise.all([
      this.items({ searchTerm: query, IncludeItemTypes: 'Audio', Limit: limit }),
      this.items({ searchTerm: query, IncludeItemTypes: 'MusicAlbum', Limit: limit }),
      this.get<J>('/Artists', { searchTerm: query, Limit: Math.min(limit, 10), UserId: userId }),
    ]);
    return {
      tracks: (songs.Items ?? []).map((x: J) => this.track(x)),
      albums: (albums.Items ?? []).map((x: J) => this.albumOf(x)),
      artists: (artists.Items ?? []).map((x: J) => this.artistOf(x)),
    };
  }

  async recentAlbums(limit: number) {
    const r = await this.items({ IncludeItemTypes: 'MusicAlbum', SortBy: 'DateCreated', SortOrder: 'Descending', Limit: limit });
    return (r.Items ?? []).map((x: J) => this.albumOf(x));
  }

  /** Jellyfins «Instant Mix»: sanger som ligner, ut fra sjanger og artist. */
  async similar(id: string, count: number) {
    const { userId } = await this.login();
    const r = await this.get<J>(`/Items/${encodeURIComponent(id)}/InstantMix`, { UserId: userId, Limit: count, Fields: FIELDS });
    return (r.Items ?? []).map((x: J) => this.track(x));
  }

  async allAlbums() {
    const r = await this.items({ IncludeItemTypes: 'MusicAlbum', SortBy: 'SortName' });
    return (r.Items ?? []).map((x: J) => this.albumOf(x));
  }

  async randomAlbums(limit: number) {
    const r = await this.items({ IncludeItemTypes: 'MusicAlbum', SortBy: 'Random', Limit: limit });
    return (r.Items ?? []).map((x: J) => this.albumOf(x));
  }

  async album(id: string): Promise<AlbumWithTracks> {
    const [a, t] = await Promise.all([
      this.get<J>(`/Users/{userId}/Items/${encodeURIComponent(id)}`),
      this.items({ ParentId: id, IncludeItemTypes: 'Audio', SortBy: 'ParentIndexNumber,IndexNumber' }),
    ]);
    return { ...this.albumOf(a), tracks: (t.Items ?? []).map((x: J) => this.track(x)) };
  }

  async artist(id: string): Promise<ArtistWithAlbums> {
    const [a, albums] = await Promise.all([
      this.get<J>(`/Users/{userId}/Items/${encodeURIComponent(id)}`),
      this.items({ AlbumArtistIds: id, IncludeItemTypes: 'MusicAlbum', SortBy: 'ProductionYear,SortName', SortOrder: 'Descending' }),
    ]);
    return { ...this.artistOf(a), albums: (albums.Items ?? []).map((x: J) => this.albumOf(x)) };
  }

  async playlists(): Promise<Playlist[]> {
    const r = await this.items({ IncludeItemTypes: 'Playlist', MediaTypes: 'Audio' });
    return (r.Items ?? []).map((p: J) => ({
      id: this.p(p.Id)!,
      sourceId: this.config.id,
      name: p.Name,
      trackCount: p.ChildCount,
      durationMs: p.RunTimeTicks ? Math.round(p.RunTimeTicks / TICKS_PER_MS) : undefined,
      coverId: this.p(p.Id),
    }));
  }

  async playlist(id: string): Promise<PlaylistWithTracks> {
    const s = await this.login();
    const [p, items] = await Promise.all([
      this.get<J>(`/Users/{userId}/Items/${encodeURIComponent(id)}`),
      this.get<J>(`/Playlists/${encodeURIComponent(id)}/Items`, { UserId: s.userId, Fields: FIELDS }),
    ]);
    return {
      id: this.p(p.Id)!,
      sourceId: this.config.id,
      name: p.Name,
      trackCount: p.ChildCount,
      coverId: this.p(p.Id),
      tracks: (items.Items ?? []).map((x: J) => this.track(x)),
    };
  }

  async starred(): Promise<Track[]> {
    const r = await this.items({ IncludeItemTypes: 'Audio', Filters: 'IsFavorite', SortBy: 'DatePlayed', SortOrder: 'Descending' });
    return (r.Items ?? []).map((x: J) => this.track(x));
  }

  async setStar(id: string, on: boolean) {
    const s = await this.login();
    await fetchJson(joinUrl(this.config.url, `/Users/${s.userId}/FavoriteItems/${encodeURIComponent(id)}`), {
      method: on ? 'POST' : 'DELETE',
      headers: { Authorization: this.authHeader(s.token) },
    });
  }

  async stream(id: string): Promise<UpstreamRequest> {
    const s = await this.login();
    return { url: joinUrl(this.config.url, `/Audio/${encodeURIComponent(id)}/stream?${qs({ static: true, api_key: s.token })}`) };
  }

  async streamTranscoded(id: string, maxBitRate: number, format = 'mp3'): Promise<UpstreamRequest> {
    const s = await this.login();
    const container = format === 'opus' ? 'ogg' : format;
    return { url: joinUrl(this.config.url, `/Audio/${encodeURIComponent(id)}/stream.${container}?${qs({ audioBitRate: maxBitRate * 1000, audioCodec: format === 'opus' ? 'opus' : format, static: false, api_key: s.token })}`) };
  }

  async cover(id: string, size: number): Promise<UpstreamRequest> {
    const s = await this.login();
    return { url: joinUrl(this.config.url, `/Items/${encodeURIComponent(id)}/Images/Primary?${qs({ maxWidth: size, maxHeight: size, quality: 90, api_key: s.token })}`) };
  }

  async reportPlay(id: string) {
    const s = await this.login();
    await fetchJson(joinUrl(this.config.url, `/Users/${s.userId}/PlayedItems/${encodeURIComponent(id)}`), {
      method: 'POST',
      headers: { Authorization: this.authHeader(s.token) },
    });
  }

  async lyrics(id: string): Promise<Lyrics | null> {
    // Jellyfin 10.9+: /Audio/{id}/Lyrics, Start i «ticks» (10 000 per millisekund).
    const r = await this.get<{ Lyrics?: { Text: string; Start?: number }[] }>(`/Audio/${id}/Lyrics`).catch(() => null);
    const lines = r?.Lyrics ?? [];
    if (!lines.length) return null;
    const synced = lines.some((l) => typeof l.Start === 'number' && l.Start > 0);
    return { synced, lines: lines.map((l) => ({ startMs: synced && l.Start != null ? Math.round(l.Start / 10_000) : undefined, text: l.Text })) };
  }

  private async send(method: string, path: string, params: Record<string, string | undefined>, body?: unknown) {
    const s = await this.login();
    const url = joinUrl(this.config.url, path) + `?${qs({ ...params, UserId: s.userId })}`;
    return fetchJson<J>(url, { method, headers: { Authorization: this.authHeader(s.token) }, body });
  }

  async createPlaylist(name: string, trackIds: string[]): Promise<Playlist> {
    const s = await this.login();
    const r = await this.send('POST', '/Playlists', {}, { Name: name, Ids: trackIds, UserId: s.userId, MediaType: 'Audio' });
    return { id: this.p(r.Id)!, sourceId: this.config.id, name, trackCount: trackIds.length, coverId: this.p(r.Id) };
  }

  async deletePlaylist(id: string) {
    if (!/^[a-f0-9-]{32,36}$/i.test(id)) throw new HttpError(400, 'Ugyldig spilleliste');
    await this.send('DELETE', `/Items/${id}`, {});
  }

  async addToPlaylist(playlistId: string, trackIds: string[]) {
    await this.send('POST', `/Playlists/${encodeURIComponent(playlistId)}/Items`, { Ids: trackIds.join(',') });
  }

  async removeFromPlaylist(playlistId: string, trackIds: string[]) {
    // Jellyfin fjerner etter oppføring (PlaylistItemId), ikke etter sang-id.
    const s = await this.login();
    const items = await this.get<J>(`/Playlists/${encodeURIComponent(playlistId)}/Items`, { UserId: s.userId });
    const entries = (items.Items ?? []).filter((x: J) => trackIds.includes(x.Id)).map((x: J) => x.PlaylistItemId).filter(Boolean);
    if (!entries.length) return;
    await this.send('DELETE', `/Playlists/${encodeURIComponent(playlistId)}/Items`, { EntryIds: entries.join(',') });
  }
}
