import { createHash, randomBytes } from 'node:crypto';

/**
 * Speiler spillelister og favoritter mellom Navidrome på de ulike stedene.
 * Lederen eksporterer tilstanden sin; reservene legger den inn i sin egen Navidrome (samme musikkfiler).
 * Sanger kjennes igjen på id først (lik når filene og taggene er like), ellers på artist + tittel.
 */
export interface NdConn { url: string; username: string; password: string }

export interface NdSong { id: string; title: string; artist: string; album?: string; duration?: number; albumId?: string; artistId?: string; albumArtist?: string; path?: string }
/** Kompakt liste over alle sangene på et sted: [id, albumId, artistId, sti, artist, tittel]. */
export type NdCatalog = [string, string, string, string, string, string][];
export interface NdState {
  at: number;
  playlists: { name: string; comment?: string; public?: boolean; songs: NdSong[] }[];
  starred: { songs: NdSong[]; albums: { id: string; name: string; artist: string }[]; artists: { id: string; name: string }[] };
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Sub = any;

const norm = (s: string | undefined) => (s ?? '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').trim();

export class NdClient {
  constructor(private c: NdConn, private fetchFn: typeof fetch = fetch) {}

  private auth(): URLSearchParams {
    const s = randomBytes(6).toString('hex');
    const t = createHash('md5').update(this.c.password + s).digest('hex');
    return new URLSearchParams({ u: this.c.username, t, s, v: '1.16.1', c: 'skjold-cluster', f: 'json' });
  }

  /** POST med skjema, så lange lister (mange sanger) ikke sprenger adresselengden. */
  async call(method: string, params: [string, string][] = []): Promise<Sub> {
    const body = this.auth();
    for (const [k, v] of params) body.append(k, v);
    const res = await this.fetchFn(`${this.c.url.replace(/\/+$/, '')}/rest/${method}`, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(60_000),
    });
    const j = (await res.json()) as Sub;
    const r = j?.['subsonic-response'];
    if (!r || r.status !== 'ok') throw new Error(`Navidrome (${method}): ${r?.error?.message ?? res.status}`);
    return r;
  }

  async export(): Promise<NdState> {
    const lists = ((await this.call('getPlaylists')).playlists?.playlist ?? []) as Sub[];
    const own = lists.filter((p) => !p.owner || p.owner === this.c.username);
    const playlists: NdState['playlists'] = [];
    for (const p of own) {
      const full = (await this.call('getPlaylist', [['id', p.id]])).playlist ?? {};
      playlists.push({ name: p.name, comment: p.comment || undefined, public: Boolean(p.public), songs: ((full.entry ?? []) as Sub[]).map(song) });
    }
    const st = (await this.call('getStarred2')).starred2 ?? {};
    return {
      at: Date.now(),
      playlists,
      starred: {
        songs: ((st.song ?? []) as Sub[]).map(song),
        albums: ((st.album ?? []) as Sub[]).map((a) => ({ id: String(a.id), name: String(a.name ?? a.title ?? ''), artist: String(a.artist ?? '') })),
        artists: ((st.artist ?? []) as Sub[]).map((a) => ({ id: String(a.id), name: String(a.name ?? '') })),
      },
    };
  }

  /** Alle sanger (for å finne igjen sanger som har fått ny id). */
  async allSongs(): Promise<NdSong[]> {
    const out: NdSong[] = [];
    for (let off = 0; off < 500_000; off += 500) {
      const r = (await this.call('search3', [['query', ''], ['songCount', '500'], ['songOffset', String(off)], ['albumCount', '0'], ['artistCount', '0']])).searchResult3 ?? {};
      const page = ((r.song ?? []) as Sub[]).map(song);
      out.push(...page);
      if (page.length < 500) break;
    }
    return out;
  }

  /** Katalogen som sendes med pakken, så de andre stedene kan oversette id-er. */
  async catalog(): Promise<NdCatalog> {
    return (await this.allSongs()).map((x) => [x.id, x.albumId ?? '', x.artistId ?? '', x.path ?? '', x.artist, x.title]);
  }

  /** Gjør Navidrome her lik tilstanden fra lederen. Returnerer hva som ble endret. */
  async apply(want: NdState): Promise<{ playlists: number; stars: number; missing: number; skipped: number }> {
    // Lister Navidrome har hentet fra .m3u-filer i musikkmappa kan ikke endres via API-et (Navidrome holder dem
    // like fila selv). Hopp over dem i stedet for å stoppe hele speilingen.
    let skipped = 0;
    const safe = async (f: () => Promise<unknown>) => { try { await f(); return true; } catch { skipped++; return false; } };
    const songs = await this.allSongs();
    const byId = new Map(songs.map((s) => [s.id, s]));
    const byKey = new Map(songs.map((s) => [`${norm(s.artist)}|${norm(s.title)}`, s.id]));
    let missing = 0;
    const resolve = (s: NdSong) => {
      if (byId.has(s.id)) return s.id;
      const id = byKey.get(`${norm(s.artist)}|${norm(s.title)}`);
      if (!id) missing++;
      return id;
    };

    let changedLists = 0;
    const have = ((await this.call('getPlaylists')).playlists?.playlist ?? []) as Sub[];
    const mine = have.filter((p) => !p.owner || p.owner === this.c.username);
    for (const p of want.playlists) {
      const ids = p.songs.map(resolve).filter((x): x is string => Boolean(x));
      const cur = mine.find((x) => x.name === p.name);
      if (cur?.readonly) continue;
      let ok: boolean;
      if (cur) {
        const now = (((await this.call('getPlaylist', [['id', cur.id]])).playlist?.entry ?? []) as Sub[]).map((e) => String(e.id));
        if (now.join(',') === ids.join(',')) continue;
        ok = await safe(() => this.call('createPlaylist', [['playlistId', cur.id], ...ids.map((id): [string, string] => ['songId', id])]));
      } else {
        ok = await safe(() => this.call('createPlaylist', [['name', p.name], ...ids.map((id): [string, string] => ['songId', id])]));
      }
      if (ok) changedLists++;
    }
    // Slettet hos lederen: slett her også (men aldri alt på en gang fra en tom eksport).
    if (want.playlists.length || mine.length <= 1) {
      for (const cur of mine) {
        if (cur.readonly || want.playlists.some((p) => p.name === cur.name)) continue;
        if (await safe(() => this.call('deletePlaylist', [['id', cur.id]]))) changedLists++;
      }
    }

    // Favoritter: legg til og fjern så settene blir like.
    const st = (await this.call('getStarred2')).starred2 ?? {};
    const diff = async (kind: 'id' | 'albumId' | 'artistId', wantIds: string[], haveIds: string[]) => {
      const w = new Set(wantIds), h = new Set(haveIds);
      const add = [...w].filter((x) => !h.has(x)), del = [...h].filter((x) => !w.has(x));
      if (add.length) await safe(() => this.call('star', add.map((x): [string, string] => [kind, x])));
      if (del.length) await safe(() => this.call('unstar', del.map((x): [string, string] => [kind, x])));
      return add.length + del.length;
    };
    // Album og artister: id hvis den finnes her, ellers navnet.
    const albumIds = new Set(songs.map((s) => s.albumId).filter(Boolean) as string[]);
    const artistIds = new Set(songs.map((s) => s.artistId).filter(Boolean) as string[]);
    const albumByKey = new Map<string, string>();
    const artistByName = new Map<string, string>();
    for (const s of songs) {
      if (s.albumId) { albumByKey.set(`${norm(s.albumArtist ?? s.artist)}|${norm(s.album)}`, s.albumId); albumByKey.set(`*|${norm(s.album)}`, s.albumId); }
      if (s.artistId) artistByName.set(norm(s.artist), s.artistId);
    }
    const album = (a: { id: string; name: string; artist: string }) => (albumIds.has(a.id) ? a.id : albumByKey.get(`${norm(a.artist)}|${norm(a.name)}`) ?? albumByKey.get(`*|${norm(a.name)}`));
    const artist = (a: { id: string; name: string }) => (artistIds.has(a.id) ? a.id : artistByName.get(norm(a.name)));
    const some = (x: (string | undefined)[]) => x.filter((v): v is string => Boolean(v));
    let stars = 0;
    stars += await diff('id', some(want.starred.songs.map(resolve)), ((st.song ?? []) as Sub[]).map((s) => String(s.id)));
    stars += await diff('albumId', some(want.starred.albums.map(album)), ((st.album ?? []) as Sub[]).map((a) => String(a.id)));
    stars += await diff('artistId', some(want.starred.artists.map(artist)), ((st.artist ?? []) as Sub[]).map((a) => String(a.id)));
    return { playlists: changedLists, stars, missing, skipped };
  }
}

function song(s: Sub): NdSong {
  return {
    id: String(s.id), title: String(s.title ?? ''), artist: String(s.artist ?? ''), album: s.album ? String(s.album) : undefined, duration: s.duration,
    albumId: s.albumId ? String(s.albumId) : undefined, artistId: s.artistId ? String(s.artistId) : undefined, albumArtist: s.albumArtist ? String(s.albumArtist) : s.displayAlbumArtist ? String(s.displayAlbumArtist) : undefined,
    path: s.path ? String(s.path) : undefined,
  };
}

/**
 * Id fra et annet sted → id her, for sanger, album og artister. Samme fil (sti) først, ellers artist + tittel
 * når det bare finnes én slik sang. Bare id-er som faktisk er forskjellige tas med.
 */
export function buildAliases(foreign: NdCatalog, local: NdSong[]): Record<string, string> {
  const byPath = new Map<string, NdSong>();
  const byKey = new Map<string, NdSong | null>();
  for (const s of local) {
    if (s.path) byPath.set(s.path, s);
    const k = `${norm(s.artist)}|${norm(s.title)}`;
    byKey.set(k, byKey.has(k) ? null : s);
  }
  const out: Record<string, string> = {};
  const add = (a: string, b: string | undefined) => { if (a && b && a !== b) out[a] = b; };
  for (const [id, albumId, artistId, path, artist, title] of foreign) {
    const here = (path && byPath.get(path)) || byKey.get(`${norm(artist)}|${norm(title)}`);
    if (!here) continue;
    add(id, here.id);
    add(albumId, here.albumId);
    add(artistId, here.artistId);
  }
  return out;
}
