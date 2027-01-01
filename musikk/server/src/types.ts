// Felles datamodell som alle kilder (Navidrome, Jellyfin, Plex) oversettes til.
// ID-er er alltid "<kildeId>:<id i kilden>", f.eks. "navidrome:al-123".

export type SourceKind = 'navidrome' | 'jellyfin' | 'plex';

export interface Quality {
  codec?: string; // flac, mp3, opus, aac …
  bitrate?: number; // kbps
  bitDepth?: number;
  sampleRate?: number; // Hz
  lossless?: boolean;
}

export interface Track {
  id: string;
  sourceId: string;
  title: string;
  artist: string;
  artistId?: string;
  album?: string;
  albumId?: string;
  track?: number;
  disc?: number;
  durationMs?: number;
  coverId?: string;
  genre?: string;
  /** Utgivelsesåret (albumets år når sangen ikke har eget). */
  year?: number;
  /** Tempo i slag per minutt, når kilden har det (OpenSubsonic). */
  bpm?: number;
  starred?: boolean;
  quality?: Quality;
  /** Andre kilder som har samme sang (etter duplikatfjerning). */
  alternatives?: string[];
  /** Sanger fra YouTube Music (id «youtube:<video>»): lydadressen på serveren, relativ («/api/yt/stream/<video>»). */
  url?: string;
}

export interface Album {
  id: string;
  sourceId: string;
  title: string;
  artist: string;
  artistId?: string;
  year?: number;
  coverId?: string;
  trackCount?: number;
  durationMs?: number;
  genre?: string;
  addedAt?: string;
  starred?: boolean;
  alternatives?: string[];
}

export interface AlbumWithTracks extends Album {
  tracks: Track[];
}

export interface Artist {
  id: string;
  sourceId: string;
  name: string;
  coverId?: string;
  albumCount?: number;
}

export interface ArtistWithAlbums extends Artist {
  albums: Album[];
}

export interface Playlist {
  id: string;
  sourceId: string;
  name: string;
  trackCount?: number;
  durationMs?: number;
  coverId?: string;
  smart?: boolean;
}

export interface PlaylistWithTracks extends Playlist {
  tracks: Track[];
}

export interface SearchResult {
  tracks: Track[];
  albums: Album[];
  artists: Artist[];
}

/** Hvordan serveren skal hente lyd/bilde fra kilden. Brukes av proxy-rutene. */
export interface UpstreamRequest {
  url: string;
  headers?: Record<string, string>;
}

export interface SourceConfig {
  id: string;
  kind: SourceKind;
  name: string;
  url: string;
  username?: string;
  password?: string;
  token?: string;
  enabled: boolean;
  priority: number;
}

/** Alt en kilde må kunne. ID-ene inn og ut her er kildens egne (uten prefiks). */
export interface MediaSource {
  readonly config: SourceConfig;
  ping(): Promise<{ ok: boolean; message?: string; version?: string }>;
  search(query: string, limit: number): Promise<SearchResult>;
  recentAlbums(limit: number): Promise<Album[]>;
  randomAlbums(limit: number): Promise<Album[]>;
  album(id: string): Promise<AlbumWithTracks>;
  artist(id: string): Promise<ArtistWithAlbums>;
  playlists(): Promise<Playlist[]>;
  playlist(id: string): Promise<PlaylistWithTracks>;
  starred(): Promise<Track[]>;
  setStar(id: string, on: boolean): Promise<void>;
  stream(id: string): Promise<UpstreamRequest>;
  /** Mindre fil: transkodet til f.eks. mp3 i valgt bitrate (for nedlasting og mobilnett). */
  streamTranscoded?(id: string, maxBitRate: number, format?: string): Promise<UpstreamRequest>;
  cover(id: string, size: number): Promise<UpstreamRequest>;
  reportPlay?(id: string): Promise<void>;
  /** Sanger som ligner (radio/miks), når kilden kan det. */
  similar?(id: string, count: number): Promise<Track[]>;
  /** Alle album i kilden (for å gå gjennom hele biblioteket, f.eks. etter sangtekster). */
  allAlbums?(): Promise<Album[]>;
  /** Lignende artister som finnes i kilden. */
  similarArtists?(id: string, count: number): Promise<Artist[]>;
  /** Alle artister i kilden (Bibliotek → Artister). */
  allArtists?(): Promise<Artist[]>;
  /** Sangtekst, helst synkronisert (start i millisekunder). */
  lyrics?(id: string, artist: string, title: string): Promise<Lyrics | null>;
  /** Spillelister man kan endre (Navidrome og Jellyfin). */
  createPlaylist?(name: string, trackIds: string[]): Promise<Playlist>;
  deletePlaylist?(playlistId: string): Promise<void>;
  addToPlaylist?(playlistId: string, trackIds: string[]): Promise<void>;
  removeFromPlaylist?(playlistId: string, trackIds: string[]): Promise<void>;
}

export interface Lyrics {
  synced: boolean;
  lines: { startMs?: number; text: string; backing?: string; words?: { startMs: number; endMs: number; text: string; parts?: { startMs: number; endMs: number; length: number }[] }[] }[];
  unison?: { videoId: string; keyId: string; displayName: string };
}

export function prefixed(sourceId: string, id: string | undefined | null): string | undefined {
  return id ? `${sourceId}:${id}` : undefined;
}

export function splitId(full: string): { sourceId: string; id: string } {
  const i = full.indexOf(':');
  if (i <= 0) throw new HttpError(400, `Ugyldig id: ${full}`);
  return { sourceId: full.slice(0, i), id: full.slice(i + 1) };
}

export class HttpError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}
