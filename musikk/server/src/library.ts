import type { Db } from './db.js';
import { HttpError } from './types.js';
import type { Album, Artist, MediaSource, Playlist, SearchResult, SourceConfig, Track } from './types.js';
import { NavidromeSource } from './sources/navidrome.js';
import { JellyfinSource } from './sources/jellyfin.js';
import { PlexSource } from './sources/plex.js';

export type DuplicatePreference = 'quality' | 'priority';

export interface SourceWarning {
  sourceId: string;
  message: string;
}

export function createSource(c: SourceConfig): MediaSource {
  switch (c.kind) {
    case 'navidrome':
      return new NavidromeSource(c);
    case 'jellyfin':
      return new JellyfinSource(c);
    case 'plex':
      return new PlexSource(c);
    default:
      throw new HttpError(400, `Ukjent kildetype: ${(c as SourceConfig).kind}`);
  }
}

/** Gjør «Åse Wentzel – Min Hemmelighet (Remastered)» og «ase wentzel min hemmelighet» like. */
export function normalize(s: string | undefined): string {
  return (s ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/æ/g, 'ae').replace(/ø/g, 'o').replace(/å/g, 'a').replace(/ß/g, 'ss')
    .replace(/\s*[([][^)\]]*(remaster|live|edit|version|mono|stereo|deluxe|bonus)[^)\]]*[)\]]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function qualityScore(t: Track): number {
  const q = t.quality ?? {};
  return (q.lossless ? 10_000 : 0) + (q.bitDepth ?? 0) * 100 + (q.sampleRate ?? 0) / 1000 + (q.bitrate ?? 0);
}

export class Library {
  private owners = new Map<string, number>();
  private sources = new Map<string, MediaSource>();

  constructor(private db: Db) {
    this.reload();
  }

  reload(): void {
    this.sources.clear();
    this.owners.clear();
    for (const c of this.db.listSources()) {
      this.sources.set(c.id, createSource(c));
      const owner = this.db.getSetting('musicOwner.' + c.id);
      if (owner) this.owners.set(c.id, Number(owner));
    }
  }

  get preference(): DuplicatePreference {
    return (this.db.getSetting('duplicatePreference') as DuplicatePreference) ?? 'quality';
  }

  enabled(): MediaSource[] {
    // Felles søk og bakgrunnsjobber (bl.a. synk av spillelister) bruker aldri private kontoer.
    return [...this.sources.values()].filter((s) => s.config.enabled && !this.owners.has(s.config.id));
  }

  /** Hvilke brukere som har tilgang til hver kilde (tom/mangler = alle). Lagres i innstillingene. */
  sourceUsers(): Record<string, number[]> {
    let access: Record<string, number[]> = {};
    try { access = JSON.parse(this.db.getSetting('sourceUsers') ?? '{}') ?? {}; } catch { /* behold private eiere */ }
    for (const [id, owner] of this.owners) access[id] = [owner];
    return access;
  }

  /**
   * Biblioteket slik én bruker ser det: bare kildene brukeren har tilgang til (flere Navidrome-biblioteker
   * kan deles ut til forskjellige brukere). Samme objekt ellers, så mellomlagring og innstillinger deles.
   */
  forUser(userId: number): Library {
    const access = this.sourceUsers();
    const allowed = (id: string) => !access[id]?.length || access[id].includes(userId);
    const choice = this.db.getSetting('musicChoice.' + userId);
    const standard = choice === 'new' || choice === 'standard';
    const preferred = standard ? this.db.getSetting('musicDefault') : choice;
    const focus = preferred && allowed(preferred) && this.sources.get(preferred)?.config.enabled ? preferred : undefined;
    if (!focus && !this.owners.size && [...this.sources.keys()].every(allowed)) return this;
    const view = Object.create(this) as Library;
    view.enabled = () => [...this.sources.values()].filter((s) => s.config.enabled && allowed(s.config.id) && (!focus || s.config.id === focus));
    // Også direkte oppslag (album, artist, strøm …) med en id fra en kilde brukeren ikke har tilgang til: 404.
    view.source = (sourceId: string) => {
      if (!allowed(sourceId)) throw new HttpError(404, `Kilden «${sourceId}» finnes ikke`);
      return this.source(sourceId);
    };
    return view;
  }

  source(sourceId: string): MediaSource {
    const s = this.sources.get(sourceId);
    if (!s) throw new HttpError(404, `Kilden «${sourceId}» finnes ikke`);
    return s;
  }

  /** Kjør samme kall mot alle aktive kilder. Én kilde som feiler stopper ikke resten. */
  async fanOut<T>(fn: (s: MediaSource) => Promise<T>, timeoutMs = 8000): Promise<{ results: { source: MediaSource; value: T }[]; warnings: SourceWarning[] }> {
    const sources = this.enabled();
    const settled = await Promise.allSettled(
      sources.map((s) =>
        Promise.race([
          fn(s),
          new Promise<never>((_, rej) => setTimeout(() => rej(new Error('svarte ikke i tide')), timeoutMs)),
        ]),
      ),
    );
    const results: { source: MediaSource; value: T }[] = [];
    const warnings: SourceWarning[] = [];
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') results.push({ source: sources[i], value: r.value });
      else warnings.push({ sourceId: sources[i].config.id, message: (r.reason as Error)?.message ?? 'ukjent feil' });
    });
    return { results, warnings };
  }

  private priorityOf(sourceId: string): number {
    return this.sources.get(sourceId)?.config.priority ?? 0;
  }

  /** Slå sammen like sanger fra flere kilder. Den beste beholdes, de andre blir «alternatives». */
  dedupeTracks(tracks: Track[]): Track[] {
    const byKey = new Map<string, Track>();
    const order: string[] = [];
    for (const t of tracks) {
      const key = `${normalize(t.artist)}|${normalize(t.title)}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ...t, alternatives: [] });
        order.push(key);
        continue;
      }
      const better =
        this.preference === 'quality'
          ? qualityScore(t) > qualityScore(existing) || (qualityScore(t) === qualityScore(existing) && this.priorityOf(t.sourceId) > this.priorityOf(existing.sourceId))
          : this.priorityOf(t.sourceId) > this.priorityOf(existing.sourceId);
      if (better) {
        byKey.set(key, { ...t, alternatives: [existing.id, ...(existing.alternatives ?? [])] });
      } else {
        existing.alternatives = [...(existing.alternatives ?? []), t.id];
      }
    }
    return order.map((k) => byKey.get(k)!);
  }

  dedupeAlbums(albums: Album[]): Album[] {
    const byKey = new Map<string, Album>();
    const order: string[] = [];
    for (const a of albums) {
      const key = `${normalize(a.artist)}|${normalize(a.title)}`;
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ...a, alternatives: [] });
        order.push(key);
      } else if (this.priorityOf(a.sourceId) > this.priorityOf(existing.sourceId)) {
        byKey.set(key, { ...a, alternatives: [existing.id, ...(existing.alternatives ?? [])] });
      } else {
        existing.alternatives = [...(existing.alternatives ?? []), a.id];
      }
    }
    return order.map((k) => byKey.get(k)!);
  }

  async search(query: string, limit = 20): Promise<SearchResult & { warnings: SourceWarning[] }> {
    const { results, warnings } = await this.fanOut((s) => s.search(query, limit));
    const q = normalize(query);
    const rank = (text: string) => {
      const n = normalize(text);
      return n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3;
    };
    const tracks = this.dedupeTracks(results.flatMap((r) => r.value.tracks)).sort((a, b) => rank(a.title) - rank(b.title));
    const albums = this.dedupeAlbums(results.flatMap((r) => r.value.albums)).sort((a, b) => rank(a.title) - rank(b.title));
    const seenArtists = new Set<string>();
    const artists = results
      .flatMap((r) => r.value.artists)
      .filter((a) => {
        const k = normalize(a.name);
        if (seenArtists.has(k)) return false;
        seenArtists.add(k);
        return true;
      })
      .sort((a, b) => rank(a.name) - rank(b.name));
    return { tracks: tracks.slice(0, limit), albums: albums.slice(0, limit), artists: artists.slice(0, 10), warnings };
  }

  async recentAlbums(limit = 16) {
    const { results, warnings } = await this.fanOut((s) => s.recentAlbums(limit));
    const albums = this.dedupeAlbums(results.flatMap((r) => r.value)).sort((a, b) => (b.addedAt ?? '').localeCompare(a.addedAt ?? ''));
    return { albums: albums.slice(0, limit), warnings };
  }

  /** Hele biblioteket (Bibliotek → Album), sortert A–Å. */
  async allAlbums() {
    const { results, warnings } = await this.fanOut((s) => (s.allAlbums ? s.allAlbums() : Promise.resolve([] as Album[])), 60_000);
    const albums = this.dedupeAlbums(results.flatMap((r) => r.value)).sort((a, b) => a.title.localeCompare(b.title, 'nb'));
    return { albums, warnings };
  }

  /** Alle artister (Bibliotek → Artister): fra kilden, eller samlet fra albumene når kilden ikke har en liste. */
  async allArtists() {
    const { results, warnings } = await this.fanOut(async (s) => {
      if (s.allArtists) return s.allArtists();
      const albums = s.allAlbums ? await s.allAlbums() : [];
      const by = new Map<string, Artist>();
      for (const a of albums) {
        const k = a.artistId ?? `name:${a.artist}`;
        const cur = by.get(k);
        if (cur) cur.albumCount = (cur.albumCount ?? 0) + 1;
        else if (a.artistId) by.set(k, { id: a.artistId, sourceId: s.config.id, name: a.artist, coverId: a.coverId, albumCount: 1 });
      }
      return [...by.values()];
    }, 60_000);
    const norm = (n: string) => n.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
    const merged = new Map<string, Artist>();
    for (const a of results.flatMap((r) => r.value).sort((x, y) => this.priorityOf(y.sourceId) - this.priorityOf(x.sourceId))) {
      const k = norm(a.name) || a.id;
      const cur = merged.get(k);
      if (!cur) merged.set(k, { ...a });
      else cur.albumCount = Math.max(cur.albumCount ?? 0, a.albumCount ?? 0);
    }
    const artists = [...merged.values()].sort((a, b) => a.name.localeCompare(b.name, 'nb', { sensitivity: 'base' }));
    return { artists, warnings };
  }

  async randomAlbums(limit = 16) {
    const { results, warnings } = await this.fanOut((s) => s.randomAlbums(Math.ceil(limit / Math.max(1, this.enabled().length)) + 2));
    const albums = this.dedupeAlbums(results.flatMap((r) => r.value));
    for (let i = albums.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [albums[i], albums[j]] = [albums[j], albums[i]];
    }
    return { albums: albums.slice(0, limit), warnings };
  }

  async playlists(): Promise<{ playlists: Playlist[]; warnings: SourceWarning[] }> {
    const { results, warnings } = await this.fanOut((s) => s.playlists());
    return { playlists: results.flatMap((r) => r.value), warnings };
  }

  async starred(): Promise<{ tracks: Track[]; warnings: SourceWarning[] }> {
    const { results, warnings } = await this.fanOut((s) => s.starred());
    return { tracks: this.dedupeTracks(results.flatMap((r) => r.value)), warnings };
  }
}
