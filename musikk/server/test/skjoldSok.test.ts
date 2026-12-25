import { describe, expect, it } from 'vitest';
import { byggSvar, grense, sokeord } from '../src/skjoldSok.js';

const funn = {
  tracks: Array.from({ length: 30 }, (_, i) => ({ id: `t${i}`, title: `Sang ${i}`, artist: 'Artist A', album: 'Plate', albumId: 'al 1' })),
  albums: [{ id: 'al 1', title: 'Plate', artist: 'Artist A' }],
  artists: [{ id: 'ar1', name: 'Artist A' }],
  playlists: [{ id: 'p1', name: 'Morgen', owner: 'liv' }],
  episodes: [{ podcastId: 'pod 7', title: 'Episode 1', podcast: 'Serien' }],
};

describe('søk i hele Skjold', () => {
  it('svarer i det felles formatet, uten «at» når det ikke gjelder', () => {
    const svar = byggSvar('plate', 5, funn, 'https://musikk.example.org/');
    expect(svar.items).toEqual([
      { title: 'Sang 0', sub: 'Artist A · Plate', why: 'navn', url: 'https://musikk.example.org/album/al%201' },
      { title: 'Plate', sub: 'Artist A · Album', why: 'navn', url: 'https://musikk.example.org/album/al%201' },
      { title: 'Artist A', sub: 'Artist', why: 'navn', url: 'https://musikk.example.org/artist/ar1' },
      { title: 'Morgen', sub: 'Spilleliste · liv', why: 'navn', url: 'https://musikk.example.org/playlist/p1' },
      { title: 'Episode 1', sub: 'Serien · Podkast', why: 'navn', url: 'https://musikk.example.org/podcast/pod%207' },
    ]);
    for (const t of svar.items) expect(Object.keys(t)).toEqual(['title', 'sub', 'why', 'url']);
  });

  it('tom q gir tom liste', () => {
    for (const q of ['', '   ', undefined, null, 5]) expect(byggSvar(q, 6, funn)).toEqual({ items: [] });
    expect(sokeord('  hei  ')).toBe('hei');
  });

  it('limit: standard 6, høyst 20', () => {
    expect(grense(undefined)).toBe(6);
    expect(grense('abc')).toBe(6);
    expect(grense(0)).toBe(6);
    expect(grense('3')).toBe(3);
    expect(grense(500)).toBe(20);
    expect(byggSvar('sang', undefined, funn).items).toHaveLength(6);
    expect(byggSvar('sang', 500, funn).items).toHaveLength(20);
    expect(byggSvar('sang', 2, funn).items).toHaveLength(2);
  });

  it('gir bare det den som kaller har hentet for brukeren', () => {
    const liv = byggSvar('x', 20, { playlists: [{ id: 'p1', name: 'Livs liste' }] });
    const ola = byggSvar('x', 20, { playlists: [] });
    expect(liv.items.map((t) => t.title)).toEqual(['Livs liste']);
    expect(ola.items).toEqual([]);
  });

  it('hopper over treff uten navn og sang uten album åpner søket', () => {
    const svar = byggSvar('x', 20, { tracks: [{ id: 't', title: ' ' }, { id: 'u', title: 'Løs sang', artist: 'B' }] });
    expect(svar.items).toEqual([{ title: 'Løs sang', sub: 'B', why: 'navn', url: '/search?q=L%C3%B8s%20sang' }]);
  });
});
