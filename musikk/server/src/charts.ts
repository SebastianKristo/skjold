import { yt, bestThumb, type RemoteItem } from './ytmusic.js';

// Topplister fra YouTube Music (de offisielle «Top 100 Songs»-spillelistene, oppdateres ukentlig).
// Hentes uten innlogging og mellomlagres, så Hjem ikke venter på YouTube hver gang.

export interface ChartDef {
  id: string;
  name: string;
  /** Søk som finner den offisielle spillelisten. */
  query: string;
  color: string;
}

export const CHARTS: ChartDef[] = [
  { id: 'verden', name: 'Topp 100 Verden', query: 'Top 100 Songs Global', color: '#FFC247' },
  { id: 'norge', name: 'Topp 100 Norge', query: 'Top 100 Songs Norway', color: '#FF6B5A' },
  { id: 'trender-norge', name: 'Trender i Norge', query: 'Trending 20 Norway', color: '#E8457C' },
  { id: 'sverige', name: 'Topp 100 Sverige', query: 'Top 100 Songs Sweden', color: '#2B8FBF' },
  { id: 'usa', name: 'Topp 100 USA', query: 'Top 100 Songs United States', color: '#9B5CF6' },
  { id: 'uk', name: 'Topp 100 Storbritannia', query: 'Top 100 Songs United Kingdom', color: '#2E9E6E' },
];

export interface Chart extends ChartDef {
  items: (RemoteItem & { rank: number })[];
  fetchedAt: number;
}

const TTL = 6 * 3600_000;
const cache = new Map<string, Chart>();
const pending = new Map<string, Promise<Chart>>();

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function fetchChart(def: ChartDef): Promise<Chart> {
  const c = await yt();
  const lists = await c.searchPlaylists(def.query);
  // Den offisielle lista har nøyaktig det navnet og ligger hos «YouTube Music».
  const want = clean(def.query);
  const pick = lists.find((p) => clean(p.name) === want && /youtube music/i.test(p.artist?.name ?? '')) ?? lists.find((p) => clean(p.name) === want) ?? lists[0];
  if (!pick) throw new Error(`Fant ikke «${def.query}» på YouTube Music`);
  const videos = await c.getPlaylistVideos(pick.playlistId);
  return {
    ...def,
    fetchedAt: Date.now(),
    items: videos.slice(0, 100).map((v, i) => ({
      rank: i + 1,
      kind: 'song' as const,
      title: v.name,
      artist: v.artist?.name ?? '',
      durationMs: v.duration ? v.duration * 1000 : null,
      thumbnail: bestThumb(v.thumbnails),
      url: `https://music.youtube.com/watch?v=${v.videoId}`,
    })),
  };
}

export async function getChart(id: string): Promise<Chart> {
  const def = CHARTS.find((c) => c.id === id);
  if (!def) throw new Error('Ukjent toppliste');
  const hit = cache.get(id);
  if (hit && Date.now() - hit.fetchedAt < TTL) return hit;
  let p = pending.get(id);
  if (!p) {
    p = fetchChart(def)
      .then((chart) => {
        cache.set(id, chart);
        return chart;
      })
      .catch((err) => {
        // Gammel liste er bedre enn ingen liste.
        if (hit) return hit;
        throw err;
      })
      .finally(() => pending.delete(id));
    pending.set(id, p);
  }
  return p;
}
