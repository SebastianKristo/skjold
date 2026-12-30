import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ytTreff } from '../src/ytLenke.ts';

const sang = { title: 'Test', artist: 'Artist', kind: 'song', url: 'https://music.youtube.com/watch?v=test_123456' };
const liste = { title: 'Utvalg', owner: 'Test', url: 'https://music.youtube.com/playlist?list=PL_test' };

test('viser sangene i søkerekkefølge og legger bare til nye treff fra artistkatalogen', () => {
  const ekstra = { ...sang, title: 'Neste', url: 'https://youtu.be/test_123457' };
  const svar = ytTreff({ remote: [sang, { ...sang, kind: 'album' }], artist: { songs: [sang, ekstra] } });
  assert.deepEqual(svar.sanger.map(t => t.title), ['Test', 'Neste']);
  assert.equal(svar.sanger[0].spiller, 'test_123456?playsinline=1');
});

test('offentlige spillelister har egen gruppe og viser eier', () => {
  const svar = ytTreff({ remote: [], playlists: [liste, liste] });
  assert.equal(svar.lister.length, 1);
  assert.equal(svar.lister[0].artist, 'Test');
  assert.equal(svar.lister[0].side, 'playlist?list=PL_test');
});

test('ukjent mål eller feil trefftype kan ikke åpne spilleren', () => {
  const svar = ytTreff({ remote: [{ ...sang, url: 'https://example.com/' }, { ...sang, url: liste.url }],
    playlists: [{ ...liste, url: sang.url }] });
  assert.deepEqual(svar, { sanger: [], album: [], lister: [] });
  assert.deepEqual(ytTreff(), svar);
});

test('album skilles fra spillelister og vises bare én gang', () => {
  const svar = ytTreff({ remote: [{ ...sang, kind: 'album', url: liste.url }], playlists: [liste] });
  assert.equal(svar.album.length, 1);
  assert.equal(svar.lister.length, 0);
});
