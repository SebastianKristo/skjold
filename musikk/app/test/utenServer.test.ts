import { test } from 'node:test';
import assert from 'node:assert/strict';
import { harHjem, helSide, ryddLister, lokaleLister, manglerServer } from '../src/utenServer.ts';
import { ytLenke, ytMal } from '../src/ytLenke.ts';

test('nettfeil, tidsavbrudd og utilgjengelig reserve gir lokal visning', () => {
  for (const s of [0, 408, 500, 502, 503, 504]) assert.equal(manglerServer(s), true);
});

test('tilgangsfeil og vanlige svar håndteres fortsatt separat', () => {
  for (const s of [undefined, 200, 401, 403, 404, 429]) assert.equal(manglerServer(s), false);
});

test('tomt bibliotek er gyldig, men en feilside fra et mellomledd er ikke det', () => {
  for (const data of [null, {}, '<html>', { playlists: [] }]) assert.equal(harHjem(data), false);
  assert.equal(harHjem({ recentlyAdded: [], mostPlayed: [], random: [], playlists: [] }), true);
});

test('lokale lister beholder rekkefølge og gjentakelser, og hopper over manglende filer', () => {
  const l = { id: '1', kind: 'playlist', name: 'Tur', trackIds: ['b','c','b','a'] };
  const a = { id: 'a' }, b = { id: 'b' };
  const samlinger = [l, { ...l, kind: 'album' }, { ...l, id: '2', trackIds: ['c'] }];
  assert.deepEqual(lokaleLister([a,b], samlinger), [{ ...l, tracks: [b,b,a] }]);
  assert.deepEqual(lokaleLister([], samlinger), []);
});

test('delte YouTube-lenker blir bare til spiller-ID-er uten delingsdata', () => {
  for (const url of ['https://music.youtube.com/watch?v=123456789_A&si=test', 'https://youtu.be/123456789_A?t=5']) {
    assert.equal(ytLenke(url)?.spiller, '123456789_A?playsinline=1');
  }
  assert.equal(ytLenke('https://music.youtube.com/playlist?list=PL_demo')?.spiller, 'videoseries?list=PL_demo&playsinline=1');
});

test('avviser andre verter, påloggingsdata og ugyldige ID-er', () => {
  for (const url of ['https://youtu.be.test/123456789_A', 'http://youtu.be/123456789_A', 'https://user@youtu.be/123456789_A', 'https://youtu.be/kort','javascript:alert(1)']) {
    assert.equal(ytMal(url), null);
  }
});

test('fritekst åpnes som søk i YouTube Music', () => {
  assert.equal(ytMal(' Blå & grå '), 'https://music.youtube.com/search?q=Bl%C3%A5%20%26%20gr%C3%A5');
});

test('et halvt lagret svar vises aldri, så Hjem ikke stopper hver gang den åpnes', () => {
  assert.equal(helSide('home', {}), false);
  assert.equal(helSide('home', { recentlyAdded: [], mostPlayed: [], random: [], playlists: [] }), true);
  assert.equal(helSide('playlists', {}), false);
  assert.equal(helSide('playlists', { playlists: [] }), true);
});

test('lister som mangler eller har hull, blir tomme i stedet for å stoppe Hjem', () => {
  const svar = ryddLister({ lister: undefined, vaer: null } as { lister?: object[]; vaer: null }, ['lister']);
  assert.deepEqual(svar, { lister: [], vaer: null });
  assert.deepEqual(ryddLister({ a: [null, { id: 1 }, 'x'] as unknown[] }, ['a']), { a: [{ id: 1 }] });
  assert.equal(ryddLister(null, []), undefined);
});
