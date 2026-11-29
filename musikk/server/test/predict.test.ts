import { describe, expect, it } from 'vitest';
import { Db } from '../src/db.js';
import type { Library } from '../src/library.js';
import { Predictor, mainArtist } from '../src/predict.js';
import type { ArtistRelated, RemoteItem } from '../src/ytmusic.js';

const song = (artist: string, title: string): RemoteItem => ({ kind: 'song', title, artist, url: `https://music.youtube.com/watch?v=${(artist + title).replace(/\W/g, '').slice(0, 11).padEnd(11, 'x')}` });
const ARTISTS: Record<string, ArtistRelated> = {
  'linkin park': { name: 'Linkin Park', songs: [song('Linkin Park', 'Numb'), song('Linkin Park', 'In the End'), song('Linkin Park', 'Faint')], albums: [], similar: ['Disturbed', 'Papa Roach'] },
  metallica: { name: 'Metallica', songs: [song('Metallica', 'One'), song('Metallica', 'Fade to Black')], albums: [], similar: ['Disturbed', 'Megadeth'] },
  disturbed: { name: 'Disturbed', songs: [song('Disturbed', 'Down with the Sickness'), song('Disturbed', 'The Sound of Silence')], albums: [], similar: [] },
  'papa roach': { name: 'Papa Roach', songs: [song('Papa Roach', 'Last Resort')], albums: [], similar: [] },
  megadeth: { name: 'Megadeth', songs: [song('Megadeth', 'Symphony of Destruction')], albums: [], similar: [] },
};

function setup() {
  const db = new Db(':memory:');
  const now = Date.now();
  const play = (artist: string, title: string, minutesAgoDays: number, n: number) => {
    for (let i = 0; i < n; i++) db.addPlay({ user_id: 1, track_id: `navidrome:${title}${i}`, source_id: 'navidrome', title, artist, album: null, album_id: null, cover_id: null, genre: 'Rock', duration_ms: 240000, played_ms: 240000, played_at: new Date(now - minutesAgoDays * 86400_000).toISOString() });
  };
  play('Linkin Park feat. Jay-Z', 'Numb/Encore', 1, 10);
  play('Metallica', 'Enter Sandman', 2, 8);
  play('Åse Wentzel', 'Gammel vise', 90, 10); // lenge siden: veier lite
  const library = {
    playlists: async () => ({ playlists: [], warnings: [] }),
    starred: async () => ({ tracks: [], warnings: [] }),
    // «In the End» har vi allerede.
    search: async (q: string) => ({ tracks: /in the end/i.test(q) ? [{ id: 'navidrome:x', sourceId: 'navidrome', title: 'In the End', artist: 'Linkin Park' }] : [], albums: [], artists: [], warnings: [] }),
    source: () => ({ playlist: async () => null }),
  } as unknown as Library;
  const queued: { item: RemoteItem; reason: string }[] = [];
  const p = new Predictor(db, library, {
    related: async (a) => ARTISTS[a.toLowerCase()] ?? null,
    queue: async (item, reason) => { queued.push({ item, reason }); },
    requested: () => new Set(queued.map((q) => q.item.url)),
    delayMs: 0,
  });
  return { p, queued };
}

describe('smart nedlasting', () => {
  it('finner hovedartisten', () => {
    expect(mainArtist('Linkin Park feat. Jay-Z')).toBe('Linkin Park');
    expect(mainArtist('Åse Wentzel & Thor Raymond')).toBe('Åse Wentzel');
  });

  it('bygger profil, henter mer fra favorittartistene og lignende band, men ikke det du har', async () => {
    const { p, queued } = setup();
    const picks = await p.run({ perDay: 8, albums: false });
    expect(p.state.profile[0].artist).toBe('Linkin Park');
    const titles = picks.map((x) => x.title);
    expect(titles).toContain('Numb');
    expect(titles).toContain('One');
    expect(titles).not.toContain('In the End'); // finnes allerede
    // Disturbed anbefales via både Linkin Park og Metallica, og nevner begge.
    const d = picks.find((x) => x.artist === 'Disturbed');
    expect(d?.reason).toMatch(/Linkin Park og Metallica/);
    expect(queued).toHaveLength(picks.length);
    expect(picks.length).toBeLessThanOrEqual(8);
  });

  it('holder seg innenfor dagens kvote', async () => {
    const { p } = setup();
    await p.run({ perDay: 3, albums: false });
    expect(p.usedToday()).toBe(3);
    expect(await p.run({ perDay: 3, albums: false })).toHaveLength(0);
  });

  it('henter mer fra en artist du legger i en spilleliste', async () => {
    const { p, queued } = setup();
    const picks = await p.fromPlaylist(['Papa Roach'], { perDay: 10, albums: false });
    expect(picks.map((x) => x.title)).toEqual(['Last Resort']);
    expect(queued[0].reason).toMatch(/spilleliste/);
  });
});
