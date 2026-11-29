import type { Library } from './library.js';
import type { Album } from './types.js';

export interface GenreSummary { name: string; albums: number; coverIds: string[] }

const TTL = 30 * 60_000;

/** Fin visningsform: «hip hop» → «Hip Hop», men «R&B» og «EDM» får stå. */
const pretty = (g: string) => (g === g.toLowerCase() ? g.replace(/(^|[\s/-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toUpperCase()) : g);
const key = (g: string) => g.toLowerCase().replace(/[^\p{L}\p{N}&]+/gu, ' ').trim();

/**
 * Sjangre på tvers av Navidrome, Jellyfin og Plex, bygd fra albumenes sjanger.
 * Holdes i minnet en halvtime, så Søk-siden åpner raskt.
 */
export class GenreIndex {
  private cache: { at: number; byKey: Map<string, { name: string; albums: Album[] }> } | null = null;
  private building: Promise<void> | null = null;

  constructor(private library: Library) {}

  private async build() {
    const { results } = await this.library.fanOut((s) => (s.allAlbums ? s.allAlbums() : s.recentAlbums(500)), 60_000);
    const byKey = new Map<string, { name: string; albums: Album[] }>();
    for (const { value } of results) {
      for (const a of value) {
        // Noen kilder har flere sjangre i ett felt: «Rock; Pop», «Jazz/Blues».
        for (const raw of (a.genre ?? '').split(/\s*[;,|]\s*|\s+\/\s+/)) {
          const g = raw.trim();
          if (!g || g.length > 40 || /^unknown|^ukjent|^other$/i.test(g)) continue;
          const k = key(g);
          if (!k) continue;
          const e = byKey.get(k) ?? { name: pretty(g), albums: [] };
          e.albums.push(a);
          byKey.set(k, e);
        }
      }
    }
    for (const e of byKey.values()) e.albums = this.library.dedupeAlbums(e.albums);
    this.cache = { at: Date.now(), byKey };
  }

  private async ready() {
    if (this.cache && Date.now() - this.cache.at < TTL) return this.cache;
    if (!this.building) this.building = this.build().finally(() => (this.building = null));
    // Har vi en gammel liste, bruk den mens den nye bygges.
    if (this.cache) return this.cache;
    await this.building;
    return this.cache!;
  }

  async list(limit = 60): Promise<GenreSummary[]> {
    const c = await this.ready();
    return [...c.byKey.values()]
      .sort((a, b) => b.albums.length - a.albums.length)
      .slice(0, limit)
      .map((e) => ({ name: e.name, albums: e.albums.length, coverIds: e.albums.map((a) => a.coverId).filter((x): x is string => Boolean(x)).slice(0, 4) }));
  }

  async get(name: string): Promise<{ name: string; albums: Album[] } | null> {
    const c = await this.ready();
    const e = c.byKey.get(key(name));
    if (!e) return null;
    const albums = [...e.albums].sort((a, b) => (b.year ?? 0) - (a.year ?? 0));
    return { name: e.name, albums };
  }

  invalidate() { this.cache = null; }
}
