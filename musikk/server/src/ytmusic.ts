import YTMusic from 'ytmusic-api';
import { normalize } from './library.js';

// Søk i YouTube Music etter det som ikke finnes på serverne dine, så det kan hentes med Yubal.
// Bruker den uoffisielle «ytmusic-api»-pakken (ingen innlogging, bare offentlige søkeresultater).

export interface RemoteItem {
  kind: 'song' | 'album';
  title: string;
  artist: string;
  year?: number | null;
  durationMs?: number | null;
  thumbnail?: string;
  url: string;
  /** Offentlig spilletall fra YouTube Music, som tekst («1,2 mrd. avspillinger»). */
  plays?: string;
}

let client: YTMusic | undefined;
let initializing: Promise<YTMusic> | undefined;

export async function yt(): Promise<YTMusic> {
  if (client) return client;
  initializing ??= (async () => {
    const c = new YTMusic();
    await c.initialize({ GL: 'NO', HL: 'no' });
    client = c;
    return c;
  })();
  try {
    return await initializing;
  } catch (err) {
    initializing = undefined;
    throw err;
  }
}

export function bestThumb(thumbs: { url: string; width: number }[] | undefined): string | undefined {
  if (!thumbs?.length) return undefined;
  const u = [...thumbs].sort((a, b) => (b.width ?? 0) - (a.width ?? 0))[0]?.url;
  // iOS laster bare https: gjør «//…» og «http://…» om.
  return u ? u.replace(/^\/\//, 'https://').replace(/^http:\/\//, 'https://') : undefined;
}

/** Søk, og fjern treff som allerede finnes lokalt (samme artist + tittel). */
export async function searchYouTubeMusic(query: string, haveKeys: Set<string>, limit = 6): Promise<RemoteItem[]> {
  const c = await yt();
  const [songs, albums] = await Promise.all([
    c.searchSongs(query).catch(() => []),
    c.searchAlbums(query).catch(() => []),
  ]);
  const items: RemoteItem[] = [];
  for (const s of songs.slice(0, limit)) {
    items.push({
      kind: 'song',
      title: s.name,
      artist: s.artist?.name ?? '',
      durationMs: s.duration ? s.duration * 1000 : null,
      thumbnail: bestThumb(s.thumbnails) ?? `https://i.ytimg.com/vi/${s.videoId}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${s.videoId}`,
    });
  }
  for (const a of albums.slice(0, limit)) {
    items.push({
      kind: 'album',
      title: a.name,
      artist: a.artist?.name ?? '',
      year: a.year,
      thumbnail: bestThumb(a.thumbnails),
      url: `https://music.youtube.com/playlist?list=${a.playlistId}`,
    });
  }
  return items.filter((i) => !haveKeys.has(`${normalize(i.artist)}|${normalize(i.title)}`));
}

/** Offentlige spillelister på YouTube Music («Julelåter», «Christmas Hits» …), som i YT Music-appen. */
export interface RemotePlaylist { id: string; title: string; owner: string; thumbnail?: string; url: string }

export async function searchYouTubePlaylists(query: string, limit = 10): Promise<RemotePlaylist[]> {
  const c = await yt();
  const lists = await c.searchPlaylists(query).catch(() => []);
  return lists.slice(0, limit).map((p) => ({
    id: p.playlistId,
    title: p.name,
    owner: p.artist?.name ?? 'YouTube Music',
    thumbnail: bestThumb(p.thumbnails),
    url: `https://music.youtube.com/playlist?list=${p.playlistId}`,
  }));
}

const plCache = new Map<string, { at: number; v: { id: string; title: string; owner: string; thumbnail?: string; url: string; items: RemoteItem[] } }>();

/** Sangene i en offentlig YouTube Music-spilleliste (mellomlagret i en time). */
export async function youTubePlaylist(id: string) {
  const hit = plCache.get(id);
  if (hit && Date.now() - hit.at < 3600_000) return hit.v;
  const c = await yt();
  const [meta, videos] = await Promise.all([
    c.getPlaylist(id).catch(() => null),
    c.getPlaylistVideos(id),
  ]);
  const v = {
    id,
    title: meta?.name ?? 'Spilleliste',
    owner: meta?.artist?.name ?? 'YouTube Music',
    thumbnail: bestThumb(meta?.thumbnails) ?? bestThumb(videos[0]?.thumbnails),
    url: `https://music.youtube.com/playlist?list=${id}`,
    items: videos.slice(0, 200).map((x) => ({
      kind: 'song' as const,
      title: x.name,
      artist: x.artist?.name ?? '',
      durationMs: x.duration ? x.duration * 1000 : null,
      thumbnail: bestThumb(x.thumbnails) ?? `https://i.ytimg.com/vi/${x.videoId}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${x.videoId}`,
    })),
  };
  plCache.set(id, { at: Date.now(), v });
  return v;
}

export interface Discography {
  artist: { name: string; thumbnail?: string; url: string; audience?: string };
  albums: RemoteItem[];
  singles: RemoteItem[];
  songs: RemoteItem[];
}

/**
 * Tallene YouTube Music viser på artistsiden: månedlige lyttere og avspillinger per sang.
 * ytmusic-api leser dem ikke, så vi henter artistsiden rått og leter etter tekstene selv
 * (tåler at Google flytter litt på strukturen).
 */
export function parseArtistStats(raw: unknown): { audience?: string; plays: Map<string, string> } {
  const plays = new Map<string, string>();
  let audience: string | undefined;
  const textOf = (v: any): string => (typeof v?.simpleText === 'string' ? v.simpleText : Array.isArray(v?.runs) ? v.runs.map((r: any) => r?.text ?? '').join('') : '');
  const isPlays = (t: string) => /avspilling|plays\b|views\b|visninger/i.test(t);
  const findVideoId = (o: any): string | undefined => {
    if (!o || typeof o !== 'object') return undefined;
    if (typeof o.videoId === 'string') return o.videoId;
    for (const v of Object.values(o)) {
      const hit = findVideoId(v);
      if (hit) return hit;
    }
    return undefined;
  };
  const walk = (o: any) => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    if (!audience && o.monthlyListenerCount) audience = textOf(o.monthlyListenerCount) || undefined;
    if (!audience && o.subscriptionButton === undefined && typeof o.text === 'string' && /månedlige lyttere|monthly (listeners|audience)/i.test(o.text)) audience = o.text;
    const item = o.musicResponsiveListItemRenderer;
    if (item) {
      const id = item.playlistItemData?.videoId ?? findVideoId(item.overlay) ?? findVideoId(item.flexColumns);
      const texts = (item.flexColumns ?? []).map((c: any) => textOf(c?.musicResponsiveListItemFlexColumnRenderer?.text));
      const p = texts.find((t: string) => isPlays(t));
      if (id && p && !plays.has(id)) plays.set(id, p.trim());
    }
    for (const v of Object.values(o)) walk(v);
  };
  walk(raw);
  return { audience, plays };
}

/** Er søket et artistnavn? Da henter vi hele katalogen til artisten fra YouTube Music. */
export async function artistDiscography(query: string): Promise<Discography | null> {
  const q = normalize(query);
  if (q.length < 2) return null;
  const c = await yt();
  const artists = await c.searchArtists(query).catch(() => []);
  const hit = artists.find((a) => {
    const n = normalize(a.name);
    return n === q || (q.length >= 4 && (n.startsWith(q) || q.startsWith(n)));
  });
  if (!hit) return null;
  const raw = (c as unknown as { constructRequest(e: string, b: object): Promise<unknown> }).constructRequest('browse', { browseId: hit.artistId }).catch(() => null);
  const [full, albums, songs, stats] = await Promise.all([
    c.getArtist(hit.artistId).catch(() => null),
    c.getArtistAlbums(hit.artistId).catch(() => []),
    c.getArtistSongs(hit.artistId).catch(() => []),
    raw.then((r) => (r ? parseArtistStats(r) : { audience: undefined, plays: new Map<string, string>() })),
  ]);
  const album = (a: { name: string; playlistId: string; year?: number | null; thumbnails?: { url: string; width: number }[] }): RemoteItem => ({
    kind: 'album',
    title: a.name,
    artist: hit.name,
    year: a.year ?? null,
    thumbnail: bestThumb(a.thumbnails),
    url: `https://music.youtube.com/playlist?list=${a.playlistId}`,
  });
  const allAlbums = (albums.length ? albums : full?.topAlbums ?? []).map(album);
  const singles = (full?.topSingles ?? []).map(album).filter((s) => !allAlbums.some((a) => a.url === s.url));
  const songList = (songs.length ? songs : full?.topSongs ?? []).slice(0, 40);
  const byYear = (a: RemoteItem, b: RemoteItem) => (b.year ?? 0) - (a.year ?? 0);
  return {
    // Artistbildet i høy oppløsning (googleusercontent tar størrelsen i adressen), så det er skarpt over hele iPad-skjermen.
    artist: { name: hit.name, thumbnail: bestThumb(full?.thumbnails ?? hit.thumbnails)?.replace(/=w\d+-h\d+/, '=w2400-h1350'), url: `https://music.youtube.com/channel/${hit.artistId}`, audience: stats.audience },
    albums: allAlbums.sort(byYear),
    singles: singles.sort(byYear),
    songs: songList.map((s) => ({
      kind: 'song' as const,
      title: s.name,
      artist: s.artist?.name ?? hit.name,
      durationMs: s.duration ? s.duration * 1000 : null,
      thumbnail: bestThumb(s.thumbnails) ?? `https://i.ytimg.com/vi/${s.videoId}/hqdefault.jpg`,
      url: `https://music.youtube.com/watch?v=${s.videoId}`,
      plays: stats.plays.get(s.videoId),
    })),
  };
}

export interface ArtistRelated { name: string; songs: RemoteItem[]; albums: RemoteItem[]; similar: string[]; similarArtists?: { name: string; thumbnail?: string }[] }
const relatedCache = new Map<string, { at: number; v: ArtistRelated | null }>();

/** Toppsangene, albumene og «Fans liker også»-artistene til en artist (huskes en uke). */
export async function artistRelated(name: string): Promise<ArtistRelated | null> {
  const key = normalize(name);
  const hit = relatedCache.get(key);
  if (hit && Date.now() - hit.at < 7 * 86400_000) return hit.v;
  const c = await yt();
  const found = (await c.searchArtists(name).catch(() => [])).find((a) => normalize(a.name) === key) ?? null;
  let v: ArtistRelated | null = null;
  if (found) {
    const full = await c.getArtist(found.artistId).catch(() => null);
    if (full) {
      v = {
        name: found.name,
        songs: (full.topSongs ?? []).map((s) => ({
          kind: 'song' as const,
          title: s.name,
          artist: s.artist?.name ?? found.name,
          durationMs: s.duration ? s.duration * 1000 : null,
          thumbnail: bestThumb(s.thumbnails) ?? `https://i.ytimg.com/vi/${s.videoId}/hqdefault.jpg`,
          url: `https://music.youtube.com/watch?v=${s.videoId}`,
        })),
        albums: (full.topAlbums ?? []).map((a) => ({
          kind: 'album' as const,
          title: a.name,
          artist: found.name,
          year: a.year ?? null,
          thumbnail: bestThumb(a.thumbnails),
          url: `https://music.youtube.com/playlist?list=${a.playlistId}`,
        })),
        similar: (full.similarArtists ?? []).map((a) => a.name),
        similarArtists: (full.similarArtists ?? []).map((a) => ({ name: a.name, thumbnail: bestThumb(a.thumbnails) })),
      };
    }
  }
  relatedCache.set(key, { at: Date.now(), v });
  return v;
}

/** YouTube Music-lenken til en sang, et album eller en artist (til deling), eller null. */
export async function ytMusicLink(kind: 'track' | 'album' | 'artist', title: string, artist = ''): Promise<string | null> {
  const c = await yt();
  const t = normalize(title);
  const a = normalize(artist);
  const artistOk = (n?: string) => !a || (n ? normalize(n).includes(a.split(' ')[0]) || a.includes(normalize(n)) : false);
  if (kind === 'track') {
    const songs = await c.searchSongs(`${title} ${artist}`).catch(() => []);
    const hit = songs.find((s) => normalize(s.name) === t && artistOk(s.artist?.name)) ?? songs.find((s) => normalize(s.name).includes(t) && artistOk(s.artist?.name)) ?? null;
    return hit ? `https://music.youtube.com/watch?v=${hit.videoId}` : null;
  }
  if (kind === 'album') {
    const albums = await c.searchAlbums(`${title} ${artist}`).catch(() => []);
    const hit = albums.find((x) => normalize(x.name) === t && artistOk(x.artist?.name)) ?? albums.find((x) => normalize(x.name).includes(t)) ?? null;
    return hit ? `https://music.youtube.com/playlist?list=${hit.playlistId}` : null;
  }
  const artists = await c.searchArtists(title).catch(() => []);
  const hit = artists.find((x) => normalize(x.name) === t) ?? null;
  return hit ? `https://music.youtube.com/channel/${hit.artistId}` : null;
}
