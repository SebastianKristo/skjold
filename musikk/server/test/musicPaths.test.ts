import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { musicPaths, slug } from '../src/musicPaths.js';

it('gir gyldige stier for norske navn, tegn og andre skriftsystemer', () => {
  expect(slug('Æ Ø Å – AC/DC & P!nk')).toBe('ae-o-aa-ac-dc-p-nk');
  expect(slug('Beyoncé')).toBe('beyonce');
  expect(slug('東京')).toBe('東京');
  expect(slug('../?')).toBe('uten-navn');
});

it('holder navn stabile og skiller artister, album og sanger med samme navn', () => {
  const db = new DatabaseSync(':memory:');
  const p = musicPaths(db);
  expect(p.artist('A/B', 'a:1')).toBe('/artist/a-b');
  expect(p.artist('A B', 'b:1')).toBe('/artist/a-b-2');
  const a = { title: 'Live', artist: 'A/B', artistId: 'a:1', id: 'a:2', sourceId: 'a',
    tracks: ['a:3', 'a:4'].map(id => ({ id, sourceId: 'a', title: 'Intro', artist: 'A/B' })) };
  const one = p.album(a);
  expect(one.tracks.map(t => t.webPath)).toEqual(['/artist/a-b/album/live/sang/intro', '/artist/a-b/album/live/sang/intro-2']);
  expect(p.album({ ...a, id: 'a:5' }).webPath).toBe('/artist/a-b/album/live-2');
  const again = musicPaths(db);
  expect(again.artist('Nytt navn', 'a:1')).toBe('/artist/a-b');
  expect(again.resolve('a-b', 'live-2')).toBe('a:5');
  expect(again.album({ ...a, tracks: a.tracks.slice().reverse() }).tracks[0].webPath).toBe(one.tracks[1].webPath);
  db.close();
});
