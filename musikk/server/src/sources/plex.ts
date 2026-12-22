import type {
  Album, AlbumWithTracks, Artist, ArtistWithAlbums, MediaSource, Playlist, PlaylistWithTracks,
  SearchResult, SourceConfig, Track, UpstreamRequest,
} from '../types.js';
import { HttpError, prefixed } from '../types.js';
import { fetchJson, joinUrl, qs } from './http.js';

// Plex Media Server. Krever adresse + X-Plex-Token (finnes under «Vis XML» i Plex Web,
// eller via plex.tv-innlogging). Bruker første (eller navngitte) musikkbibliotek.

/* eslint-disable @typescript-eslint/no-explicit-any */
type P = any;

/**
 * Plex-id-er (ratingKey) er tall. Id-en kommer fra adressen appen ber om og settes rett inn i stien mot Plex (med
 * admin sin X-Plex-Token), så «../» eller «?» skal aldri slippe gjennom.
 */
function rk(id: string): string {
  if (!/^\d{1,12}$/.test(String(id))) throw new HttpError(404, 'Fant ikke dette i Plex');
  return id;
}

const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'ape', 'wv']);

export class PlexSource implements MediaSource {
  private sectionKey?: string;

  constructor(readonly config: SourceConfig) {}

  private headers() {
    return {
      'X-Plex-Token': this.config.token ?? '',
      'X-Plex-Client-Identifier': 'skjold-klang-server',
      'X-Plex-Product': 'Skjold Klang',
    };
  }

  private get<T = P>(path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const q = qs(params);
    return fetchJson<T>(joinUrl(this.config.url, path) + (q ? `${path.includes('?') ? '&' : '?'}${q}` : ''), { headers: this.headers() });
  }

  private send<T = P>(method: string, path: string, params: Record<string, string | number | boolean | undefined> = {}): Promise<T> {
    const q = qs(params);
    return fetchJson<T>(joinUrl(this.config.url, path) + (q ? `?${q}` : ''), { method, headers: this.headers() });
  }

  private machineId?: string;
  /** Plex-serverens id, som trengs for å peke på sanger når en spilleliste endres. */
  private async machine(): Promise<string> {
    if (this.machineId) return this.machineId;
    const r = await this.get('/identity');
    this.machineId = String(r?.MediaContainer?.machineIdentifier ?? '');
    if (!this.machineId) throw new HttpError(502, 'Plex: fant ikke server-id');
    return this.machineId;
  }

  private async itemsUri(trackIds: string[]) {
    return `server://${await this.machine()}/com.plexapp.plugins.library/library/metadata/${trackIds.map(rk).join(',')}`;
  }

  async createPlaylist(name: string, trackIds: string[]): Promise<Playlist> {
    const r = await this.send('POST', '/playlists', { type: 'audio', title: name, smart: 0, uri: await this.itemsUri(trackIds) });
    const p = r?.MediaContainer?.Metadata?.[0] ?? {};
    return { id: this.p(String(p.ratingKey))!, sourceId: this.config.id, name: p.title ?? name, trackCount: trackIds.length };
  }

  async deletePlaylist(id: string) {
    await this.send('DELETE', `/playlists/${rk(id)}`);
  }

  async addToPlaylist(playlistId: string, trackIds: string[]) {
    if (!trackIds.length) return;
    await this.send('PUT', `/playlists/${rk(playlistId)}/items`, { uri: await this.itemsUri(trackIds) });
  }

  async removeFromPlaylist(playlistId: string, trackIds: string[]) {
    // Plex fjerner etter oppføring (playlistItemID), ikke etter sang-id.
    const r = await this.get(`/playlists/${rk(playlistId)}/items`);
    const entries = (r?.MediaContainer?.Metadata ?? []).filter((m: P) => trackIds.includes(String(m.ratingKey))).map((m: P) => m.playlistItemID).filter(Boolean);
    for (const e of entries) await this.send('DELETE', `/playlists/${rk(playlistId)}/items/${encodeURIComponent(String(e))}`);
  }

  private async section(): Promise<string> {
    if (this.sectionKey) return this.sectionKey;
    const r = await this.get('/library/sections');
    const dirs: P[] = r?.MediaContainer?.Directory ?? [];
    const music = dirs.filter((d) => d.type === 'artist');
    const pick = music.find((d) => this.config.username && d.title === this.config.username) ?? music[0];
    if (!pick) throw new HttpError(502, 'Plex: fant ikke noe musikkbibliotek');
    this.sectionKey = String(pick.key);
    return this.sectionKey;
  }

  private p(id: string | number | undefined) {
    return prefixed(this.config.id, id === undefined ? undefined : String(id));
  }

  track(m: P): Track {
    const media = m.Media?.[0];
    const codec = String(media?.audioCodec ?? media?.container ?? '').toLowerCase();
    return {
      id: this.p(m.ratingKey)!,
      sourceId: this.config.id,
      title: m.title ?? 'Uten tittel',
      artist: m.originalTitle ?? m.grandparentTitle ?? 'Ukjent artist',
      artistId: this.p(m.grandparentRatingKey),
      album: m.parentTitle,
      albumId: this.p(m.parentRatingKey),
      track: m.index,
      disc: m.parentIndex,
      durationMs: m.duration,
      coverId: m.parentThumb || m.thumb ? this.p(encodeThumb(m.parentThumb ?? m.thumb)) : undefined,
      genre: m.Genre?.[0]?.tag,
      year: m.parentYear || m.year || undefined,
      starred: (m.userRating ?? 0) >= 10,
      quality: {
        codec: codec || undefined,
        bitrate: media?.bitrate,
        bitDepth: media?.Part?.[0]?.Stream?.[0]?.bitDepth,
        sampleRate: media?.Part?.[0]?.Stream?.[0]?.samplingRate,
        lossless: LOSSLESS.has(codec),
      },
    };
  }

  albumOf(m: P): Album {
    return {
      id: this.p(m.ratingKey)!,
      sourceId: this.config.id,
      title: m.title ?? 'Uten tittel',
      artist: m.parentTitle ?? 'Ukjent artist',
      artistId: this.p(m.parentRatingKey),
      year: m.year,
      coverId: m.thumb ? this.p(encodeThumb(m.thumb)) : undefined,
      trackCount: m.leafCount,
      genre: m.Genre?.[0]?.tag,
      addedAt: m.addedAt ? new Date(m.addedAt * 1000).toISOString() : undefined,
      starred: (m.userRating ?? 0) >= 10,
    };
  }

  private artistOf(m: P): Artist {
    return { id: this.p(m.ratingKey)!, sourceId: this.config.id, name: m.title ?? 'Ukjent artist', coverId: m.thumb ? this.p(encodeThumb(m.thumb)) : undefined, albumCount: m.childCount };
  }

  async ping() {
    const r = await this.get('/identity');
    await this.section();
    return { ok: true, version: r?.MediaContainer?.version, message: `Plex ${r?.MediaContainer?.version ?? ''}`.trim() };
  }

  async search(query: string, limit: number): Promise<SearchResult> {
    const key = await this.section();
    const r = await this.get('/hubs/search', { query, limit, sectionId: key });
    const hubs: P[] = r?.MediaContainer?.Hub ?? [];
    const hub = (t: string) => hubs.find((h) => h.type === t)?.Metadata ?? [];
    return {
      tracks: hub('track').map((m: P) => this.track(m)),
      albums: hub('album').map((m: P) => this.albumOf(m)),
      artists: hub('artist').map((m: P) => this.artistOf(m)),
    };
  }

  async recentAlbums(limit: number) {
    const key = await this.section();
    const r = await this.get(`/library/sections/${key}/all`, { type: 9, sort: 'addedAt:desc', 'X-Plex-Container-Start': 0, 'X-Plex-Container-Size': limit });
    return (r?.MediaContainer?.Metadata ?? []).map((m: P) => this.albumOf(m));
  }

  async allAlbums() {
    const key = await this.section();
    const r = await this.get(`/library/sections/${key}/all`, { type: 9, sort: 'titleSort' });
    return (r?.MediaContainer?.Metadata ?? []).map((m: P) => this.albumOf(m));
  }

  async randomAlbums(limit: number) {
    const key = await this.section();
    const r = await this.get(`/library/sections/${key}/all`, { type: 9, sort: 'random', 'X-Plex-Container-Start': 0, 'X-Plex-Container-Size': limit });
    return (r?.MediaContainer?.Metadata ?? []).map((m: P) => this.albumOf(m));
  }

  async album(id: string): Promise<AlbumWithTracks> {
    const [meta, kids] = await Promise.all([this.get(`/library/metadata/${rk(id)}`), this.get(`/library/metadata/${rk(id)}/children`)]);
    const a = meta?.MediaContainer?.Metadata?.[0];
    if (!a) throw new HttpError(404, 'Fant ikke albumet i Plex');
    return { ...this.albumOf(a), tracks: (kids?.MediaContainer?.Metadata ?? []).map((m: P) => this.track(m)) };
  }

  async artist(id: string): Promise<ArtistWithAlbums> {
    const [meta, kids] = await Promise.all([this.get(`/library/metadata/${rk(id)}`), this.get(`/library/metadata/${rk(id)}/children`)]);
    const a = meta?.MediaContainer?.Metadata?.[0];
    if (!a) throw new HttpError(404, 'Fant ikke artisten i Plex');
    return { ...this.artistOf(a), albums: (kids?.MediaContainer?.Metadata ?? []).map((m: P) => this.albumOf(m)) };
  }

  async playlists(): Promise<Playlist[]> {
    const r = await this.get('/playlists', { playlistType: 'audio' });
    return (r?.MediaContainer?.Metadata ?? []).map((p: P) => ({
      id: this.p(p.ratingKey)!,
      sourceId: this.config.id,
      name: p.title,
      trackCount: p.leafCount,
      durationMs: p.duration,
      coverId: p.composite ? this.p(encodeThumb(p.composite)) : undefined,
      smart: Boolean(p.smart),
    }));
  }

  async playlist(id: string): Promise<PlaylistWithTracks> {
    const [meta, items] = await Promise.all([this.get(`/playlists/${rk(id)}`), this.get(`/playlists/${rk(id)}/items`)]);
    const p = meta?.MediaContainer?.Metadata?.[0] ?? {};
    return {
      id: this.p(id)!,
      sourceId: this.config.id,
      name: p.title ?? 'Spilleliste',
      trackCount: p.leafCount,
      smart: Boolean(p.smart),
      coverId: p.composite ? this.p(encodeThumb(p.composite)) : undefined,
      tracks: (items?.MediaContainer?.Metadata ?? []).map((m: P) => this.track(m)),
    };
  }

  async starred(): Promise<Track[]> {
    const key = await this.section();
    const r = await this.get(`/library/sections/${key}/all`, { type: 10, 'userRating>>': 9, sort: 'lastRatedAt:desc' });
    return (r?.MediaContainer?.Metadata ?? []).map((m: P) => this.track(m));
  }

  async setStar(id: string, on: boolean) {
    await fetchJson(joinUrl(this.config.url, `/:/rate?${qs({ key: id, identifier: 'com.plexapp.plugins.library', rating: on ? 10 : -1 })}`), {
      method: 'PUT',
      headers: this.headers(),
    });
  }

  async stream(id: string): Promise<UpstreamRequest> {
    const r = await this.get(`/library/metadata/${rk(id)}`);
    const part = r?.MediaContainer?.Metadata?.[0]?.Media?.[0]?.Part?.[0];
    if (!part?.key) throw new HttpError(404, 'Plex: fant ikke lydfilen');
    return { url: joinUrl(this.config.url, part.key), headers: { 'X-Plex-Token': this.config.token ?? '' } };
  }

  async streamTranscoded(id: string, maxBitRate: number, format = 'mp3'): Promise<UpstreamRequest> {
    const params = new URLSearchParams({
      path: `/library/metadata/${rk(id)}`, mediaIndex: '0', partIndex: '0', protocol: 'http',
      directPlay: '0', directStream: '0', musicBitrate: String(maxBitRate), maxAudioBitrate: String(maxBitRate),
      'X-Plex-Client-Identifier': 'skjold-klang-server', 'X-Plex-Product': 'Skjold Klang', 'X-Plex-Platform': 'Generic',
    });
    return {
      url: joinUrl(this.config.url, `/music/:/transcode/universal/start.${format === 'opus' ? 'mp3' : format}?${params}`),
      headers: { 'X-Plex-Token': this.config.token ?? '' },
    };
  }

  async cover(id: string, size: number): Promise<UpstreamRequest> {
    const thumb = decodeThumb(id);
    return {
      url: joinUrl(this.config.url, `/photo/:/transcode?${qs({ width: size, height: size, minSize: 1, upscale: 1, url: thumb })}`),
      headers: { 'X-Plex-Token': this.config.token ?? '' },
    };
  }

  async reportPlay(id: string) {
    await fetchJson(joinUrl(this.config.url, `/:/scrobble?${qs({ key: id, identifier: 'com.plexapp.plugins.library' })}`), { headers: this.headers() });
  }
}

// Plex-bilder adresseres med en sti (/library/metadata/123/thumb/1699999999). Vi pakker den i base64url
// så den kan brukes som en vanlig id i /api/cover/<kilde>:<id>.
function encodeThumb(path: string): string {
  return 't' + Buffer.from(path).toString('base64url');
}

function decodeThumb(id: string): string {
  if (!id.startsWith('t')) return `/library/metadata/${rk(id)}/thumb`;
  // Bare stier på Plex-serveren selv (/library/…, /playlists/…), ikke hele adresser som Plex ville hentet for oss.
  const sti = Buffer.from(id.slice(1), 'base64url').toString();
  if (!/^\/(?![/\\])[^\s]*$/.test(sti)) throw new HttpError(404, 'Fant ikke bildet i Plex');
  return sti;
}
