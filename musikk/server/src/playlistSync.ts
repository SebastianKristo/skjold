/**
 * Synkroniserte spillelister: en spilleliste med samme navn i Navidrome, Jellyfin og Plex holdes lik i alle.
 *
 * Tre-veis-fletting mot forrige synk (lagret i databasen), så både nye og fjernede sanger følger med:
 *   ny liste  = (forrige − fjernet et sted) ∪ lagt til et sted
 * Første gang slås alle versjonene sammen (ingenting fjernes). Finnes ikke lista i en tjeneste, lages den der.
 * Sanger kjennes igjen på artist + tittel, siden hver tjeneste har egne id-er.
 */
import type { Db } from './db.js';
import { normalize, type Library } from './library.js';
import type { MediaSource, Track } from './types.js';

export interface SyncReportItem {
  name: string;
  added: number;
  removed: number;
  created: string[];
  notFound: number;
}

export interface SyncState {
  running: boolean;
  startedAt?: string;
  finishedAt?: string;
  error?: string;
  report: SyncReportItem[];
}

type Writable = MediaSource & Required<Pick<MediaSource, 'createPlaylist' | 'addToPlaylist' | 'removeFromPlaylist'>>;
const writable = (s: MediaSource): s is Writable => Boolean(s.createPlaylist && s.addToPlaylist && s.removeFromPlaylist);

/** Samme sang i alle tjenestene: artist (første navn) + tittel, uten støy. */
export function songKey(t: { artist: string; title: string }) {
  const artist = normalize(t.artist.split(/,|&| feat\.? | ft\.? |\//i)[0] ?? t.artist);
  const title = normalize(t.title.replace(/\s*[([].*?(remaster|live|version|edit|mono|stereo).*?[)\]]/gi, ''));
  return `${artist}|${title}`;
}

const raw = (id: string) => id.slice(id.indexOf(':') + 1);

export class PlaylistSync {
  state: SyncState = { running: false, report: [] };

  constructor(private db: Db, private library: Library) {}

  start(): SyncState {
    if (this.state.running) return this.state;
    this.state = { running: true, startedAt: new Date().toISOString(), report: [] };
    void this.run()
      .catch((err: Error) => {
        this.state.error = err.message;
      })
      .finally(() => {
        this.state.running = false;
        this.state.finishedAt = new Date().toISOString();
        this.db.setSetting('playlistSyncLast', JSON.stringify({ finishedAt: this.state.finishedAt, report: this.state.report, error: this.state.error }));
      });
    return this.state;
  }

  private async run() {
    this.cache.clear();
    const sources = this.library.enabled().filter(writable);
    if (sources.length < 2) throw new Error('Trenger minst to tjenester som kan endre spillelister');

    // Alle vanlige (ikke smarte) spillelister, gruppert på navn.
    const groups = new Map<string, { name: string; lists: { src: Writable; id: string }[] }>();
    for (const src of sources) {
      const lists = await src.playlists().catch(() => []);
      for (const p of lists) {
        if (p.smart) continue;
        const k = normalize(p.name);
        if (!k) continue;
        const g = groups.get(k) ?? { name: p.name, lists: [] };
        if (!g.lists.some((l) => l.src.config.id === src.config.id)) g.lists.push({ src, id: raw(p.id) });
        groups.set(k, g);
      }
    }

    for (const [gkey, g] of groups) {
      const item: SyncReportItem = { name: g.name, added: 0, removed: 0, created: [], notFound: 0 };
      // Sangene i hver versjon.
      const present = new Map<string, { id: string; tracks: Map<string, Track> }>();
      const meta = new Map<string, Track>(); // nøkkel → en sang med tittel/artist (for å finne den i de andre)
      for (const l of g.lists) {
        const pl = await l.src.playlist(l.id).catch(() => null);
        if (!pl) continue;
        const tracks = new Map<string, Track>();
        for (const t of pl.tracks) {
          const k = songKey(t);
          tracks.set(k, t);
          if (!meta.has(k)) meta.set(k, t);
        }
        present.set(l.src.config.id, { id: l.id, tracks });
      }

      const last = this.db.getPlaylistSync(gkey);
      let target: Set<string>;
      if (!last) {
        target = new Set([...present.values()].flatMap((p) => [...p.tracks.keys()]));
      } else {
        const before = new Set(last.keys);
        const added = new Set<string>();
        const removed = new Set<string>();
        for (const [sid, p] of present) {
          for (const k of p.tracks.keys()) if (!before.has(k)) added.add(k);
          // Fjernet: lå i akkurat denne tjenestens liste etter forrige synk, men er borte nå.
          // (Sanger tjenesten ikke har i biblioteket, telles ikke som fjernet.)
          for (const k of last.perSource[sid] ?? []) if (!p.tracks.has(k)) removed.add(k);
        }
        target = new Set([...before].filter((k) => !removed.has(k)));
        for (const k of added) target.add(k);
      }

      // Gjør hver tjeneste lik målet.
      const perSource: Record<string, string[]> = {};
      for (const src of sources) {
        const p = present.get(src.config.id);
        const have = p?.tracks ?? new Map<string, Track>();
        const missing = [...target].filter((k) => !have.has(k));
        const extra = [...have.keys()].filter((k) => !target.has(k));
        const ids: string[] = [];
        const found: string[] = [];
        for (const k of missing) {
          const id = await this.find(src, k, meta.get(k));
          if (id) { ids.push(id); found.push(k); } else item.notFound++;
        }
        try {
          if (!p) {
            if (!ids.length) continue;
            await src.createPlaylist(g.name, ids);
            item.created.push(src.config.name);
          } else {
            if (ids.length) await src.addToPlaylist(p.id, ids);
            if (extra.length) await src.removeFromPlaylist(p.id, extra.map((k) => raw(have.get(k)!.id)));
          }
          item.added += ids.length;
          item.removed += p ? extra.length : 0;
          perSource[src.config.id] = [...[...have.keys()].filter((k) => target.has(k)), ...found];
        } catch (err) {
          this.state.error = `${src.config.name}: ${(err as Error).message}`;
        }
      }
      this.db.savePlaylistSync(gkey, [...target], perSource);
      this.state.report.push(item);
    }
  }

  private cache = new Map<string, string | null>();

  /** Finn sangen i en tjeneste ut fra artist og tittel. Gir rå id (uten kildeprefiks). */
  private async find(src: MediaSource, key: string, t?: Track): Promise<string | null> {
    const ck = `${src.config.id}|${key}`;
    if (this.cache.has(ck)) return this.cache.get(ck)!;
    if (!t) return null;
    let id: string | null = null;
    try {
      const r = await src.search(t.title, 25);
      const hit = r.tracks.find((x) => songKey(x) === key) ?? (await src.search(`${t.artist} ${t.title}`, 25)).tracks.find((x) => songKey(x) === key);
      id = hit ? raw(hit.id) : null;
    } catch {
      id = null;
    }
    this.cache.set(ck, id);
    return id;
  }
}
