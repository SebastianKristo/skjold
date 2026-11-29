import { describe, expect, it } from 'vitest';
import { NdClient } from '../src/cluster/navidrome.js';

// En liten Navidrome i minnet (Subsonic-API-et vi bruker), for å teste speilingen mellom to steder.
function fakeNavidrome(songs: { id: string; title: string; artist: string; album: string; albumId: string; artistId: string }[]) {
  const playlists = new Map<string, { id: string; name: string; owner: string; songs: string[] }>();
  const stars = { id: new Set<string>(), albumId: new Set<string>(), artistId: new Set<string>() };
  let next = 1;
  const ok = (extra: object) => new Response(JSON.stringify({ 'subsonic-response': { status: 'ok', ...extra } }));
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const method = String(input).split('/rest/')[1]!;
    const p = new URLSearchParams(String(init?.body ?? ''));
    const entry = (id: string) => songs.find((s) => s.id === id)!;
    switch (method) {
      case 'getPlaylists': return ok({ playlists: { playlist: [...playlists.values()].map((x) => ({ id: x.id, name: x.name, owner: x.owner })) } });
      case 'getPlaylist': { const x = playlists.get(p.get('id')!)!; return ok({ playlist: { entry: x.songs.map(entry) } }); }
      case 'createPlaylist': {
        const ids = p.getAll('songId');
        if (p.get('playlistId')) playlists.get(p.get('playlistId')!)!.songs = ids;
        else { const id = `pl${next++}`; playlists.set(id, { id, name: p.get('name')!, owner: 'admin', songs: ids }); }
        return ok({});
      }
      case 'deletePlaylist': playlists.delete(p.get('id')!); return ok({});
      case 'getStarred2': return ok({ starred2: {
        song: [...stars.id].map(entry),
        album: [...stars.albumId].map((id) => ({ id, name: songs.find((s) => s.albumId === id)!.album, artist: songs.find((s) => s.albumId === id)!.artist })),
        artist: [...stars.artistId].map((id) => ({ id, name: songs.find((s) => s.artistId === id)!.artist })),
      } });
      case 'star': for (const k of ['id', 'albumId', 'artistId'] as const) for (const v of p.getAll(k)) stars[k].add(v); return ok({});
      case 'unstar': for (const k of ['id', 'albumId', 'artistId'] as const) for (const v of p.getAll(k)) stars[k].delete(v); return ok({});
      case 'search3': { const off = Number(p.get('songOffset') ?? 0); return ok({ searchResult3: { song: songs.slice(off, off + 500) } }); }
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { fetchFn, playlists, stars };
}

const conn = { url: 'http://nd', username: 'admin', password: 'x' };

describe('Navidrome-speiling', () => {
  it('gjør spillelister og favoritter like, også når id-ene er forskjellige', async () => {
    // Hjemme og på hytta: samme sanger, men «Kveld» har fått en annen id på hytta.
    const home = fakeNavidrome([
      { id: 'a', title: 'Morgen', artist: 'Ola', album: 'Dag', albumId: 'al1', artistId: 'ar1' },
      { id: 'b', title: 'Kveld', artist: 'Kari', album: 'Natt', albumId: 'al2', artistId: 'ar2' },
    ]);
    const cabin = fakeNavidrome([
      { id: 'a', title: 'Morgen', artist: 'Ola', album: 'Dag', albumId: 'al1', artistId: 'ar1' },
      { id: 'b2', title: 'Kveld', artist: 'Kari', album: 'Natt', albumId: 'al2x', artistId: 'ar2x' },
    ]);
    const h = new NdClient(conn, home.fetchFn);
    const c = new NdClient(conn, cabin.fetchFn);
    await h.call('createPlaylist', [['name', 'Favoritter'], ['songId', 'b'], ['songId', 'a']]);
    await h.call('star', [['id', 'b'], ['albumId', 'al2'], ['artistId', 'ar1']]);
    // En gammel liste på hytta som er slettet hjemme.
    await c.call('createPlaylist', [['name', 'Gammel'], ['songId', 'a']]);

    const r = await c.apply(await h.export());
    expect(r.missing).toBe(0);
    const lists = [...cabin.playlists.values()];
    expect(lists.map((x) => x.name)).toEqual(['Favoritter']);
    expect(lists[0]!.songs).toEqual(['b2', 'a']);
    expect([...cabin.stars.id]).toEqual(['b2']);
    expect([...cabin.stars.albumId]).toEqual(['al2x']);
    expect([...cabin.stars.artistId]).toEqual(['ar1']);

    // Ingen endringer: ingenting skrives andre gang.
    const again = await c.apply(await h.export());
    expect(again).toEqual({ playlists: 0, stars: 0, missing: 0, skipped: 0 });
  });
});
