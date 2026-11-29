import { describe, expect, it } from 'vitest';
import { Db } from '../src/db.js';
import { PlaylistSync } from '../src/playlistSync.js';
import type { Library } from '../src/library.js';
import type { MediaSource, Playlist, Track } from '../src/types.js';

/** En tjeneste i minnet: et sett sanger og spillelister med egne id-er. */
function fakeSource(id: string, songs: [string, string][]) {
  const tracks: Track[] = songs.map(([artist, title], i) => ({ id: `${id}:${id}-t${i}`, sourceId: id, artist, title }));
  const lists = new Map<string, { name: string; ids: string[] }>();
  let next = 1;
  const src = {
    config: { id, name: id, kind: 'navidrome', url: '', enabled: true, priority: 0 },
    async playlists(): Promise<Playlist[]> {
      return [...lists].map(([pid, l]) => ({ id: `${id}:${pid}`, sourceId: id, name: l.name }));
    },
    async playlist(pid: string) {
      const l = lists.get(pid)!;
      return { id: `${id}:${pid}`, sourceId: id, name: l.name, tracks: l.ids.map((x) => tracks.find((t) => t.id === `${id}:${x}`)!) };
    },
    async search(q: string) {
      const n = q.toLowerCase();
      return { tracks: tracks.filter((t) => n.includes(t.title.toLowerCase())), albums: [], artists: [] };
    },
    async createPlaylist(name: string, ids: string[]) {
      const pid = `p${next++}`;
      lists.set(pid, { name, ids: [...ids] });
      return { id: `${id}:${pid}`, sourceId: id, name };
    },
    async addToPlaylist(pid: string, ids: string[]) { lists.get(pid)!.ids.push(...ids); },
    async removeFromPlaylist(pid: string, ids: string[]) { const l = lists.get(pid)!; l.ids = l.ids.filter((x) => !ids.includes(x)); },
  } as unknown as MediaSource;
  const titles = (name: string) => {
    const l = [...lists.values()].find((x) => x.name === name);
    return l ? l.ids.map((x) => tracks.find((t) => t.id === `${id}:${x}`)!.title).sort() : null;
  };
  return { src, lists, titles, idOf: (title: string) => tracks.find((t) => t.title === title)!.id.split(':')[1] };
}

const songs: [string, string][] = [['Åse Wentzel', 'Min Hemmelighet'], ['Inger Lise Rypdal', 'Romeo og Julie'], ['Odd Børretzen', 'Mormor'], ['Looking Glass', 'Brandy']];

async function runSync(s: PlaylistSync) {
  s.start();
  while (s.state.running) await new Promise((r) => setTimeout(r, 5));
  expect(s.state.error).toBeUndefined();
}

describe('synkroniserte spillelister', () => {
  it('slår sammen første gang, lager lista der den mangler, og følger med på senere endringer', async () => {
    const nd = fakeSource('navidrome', songs);
    const jf = fakeSource('jellyfin', songs);
    const px = fakeSource('plex', songs.slice(0, 3)); // Plex mangler «Brandy»
    await nd.src.createPlaylist!('Kos', [nd.idOf('Min Hemmelighet'), nd.idOf('Mormor')]);
    await jf.src.createPlaylist!('kos', [jf.idOf('Romeo og Julie')]);
    const sync = new PlaylistSync(new Db(':memory:'), { enabled: () => [nd.src, jf.src, px.src] } as unknown as Library);

    await runSync(sync);
    const all = ['Min Hemmelighet', 'Mormor', 'Romeo og Julie'];
    expect(nd.titles('Kos')).toEqual(all);
    expect(jf.titles('kos')).toEqual(all);
    expect(px.titles('Kos')).toEqual(all);
    expect(sync.state.report[0].created).toEqual(['plex']);

    // Fjern i Jellyfin, legg til i Navidrome: begge deler skal nå de andre.
    const jfList = [...jf.lists.keys()][0];
    await jf.src.removeFromPlaylist!(jfList, [jf.idOf('Mormor')]);
    const ndList = [...nd.lists.keys()][0];
    await nd.src.addToPlaylist!(ndList, [nd.idOf('Brandy')]);
    await runSync(sync);
    expect(nd.titles('Kos')).toEqual(['Brandy', 'Min Hemmelighet', 'Romeo og Julie']);
    expect(jf.titles('kos')).toEqual(['Brandy', 'Min Hemmelighet', 'Romeo og Julie']);
    // Plex har ikke «Brandy»: den telles som ikke funnet, resten er likt.
    expect(px.titles('Kos')).toEqual(['Min Hemmelighet', 'Romeo og Julie']);
    expect(sync.state.report[0].notFound).toBe(1);

    // Neste runde: at Plex mangler «Brandy», skal ikke fjerne den fra de andre.
    await runSync(sync);
    expect(nd.titles('Kos')).toEqual(['Brandy', 'Min Hemmelighet', 'Romeo og Julie']);
    expect(jf.titles('kos')).toEqual(['Brandy', 'Min Hemmelighet', 'Romeo og Julie']);

    // Fjern i Plex: forsvinner overalt.
    const pxList = [...px.lists.keys()][0];
    await px.src.removeFromPlaylist!(pxList, [px.idOf('Romeo og Julie')]);
    await runSync(sync);
    expect(nd.titles('Kos')).toEqual(['Brandy', 'Min Hemmelighet']);
    expect(jf.titles('kos')).toEqual(['Brandy', 'Min Hemmelighet']);
  });
});
