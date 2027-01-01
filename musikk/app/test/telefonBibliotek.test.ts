import assert from 'node:assert/strict';
import test from 'node:test';
import { lesData, sporFraYt, telefonBibliotek } from '../src/telefonBibliotek.ts';
import type { Track } from '../src/types.ts';

const A: Track = { id: 'youtube:aaaaaaaaaaa', sourceId: 'youtube', title: 'Morgengry', artist: 'Nordlys', url: 'https://musikk.eksempel.no/x?t=hemmelig' };
const B: Track = { id: 'youtube:bbbbbbbbbbb', sourceId: 'youtube', title: 'Nattog', artist: 'Liv' };
function rigg(start: string | null = null) {
  const r = { fil: start, tid: 1_700_000_000_000, b: null as unknown as ReturnType<typeof telefonBibliotek> };
  r.b = telefonBibliotek(lesData(start), { lagre: (d) => { r.fil = JSON.stringify(d); }, feil: (m) => new Error(m), naa: () => r.tid++ });
  return r;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const k = (r: ReturnType<typeof rigg>, sti: string, metode = 'GET', data?: unknown) => r.b.kall(sti, metode, data) as any;

test('favoritter, spillelister og historikk er der neste gang appen åpnes', () => {
  const r = rigg();
  k(r, '/api/star', 'POST', { id: A.id, on: true, track: A });
  r.b.kjenn(B);
  const { playlist } = k(r, '/api/playlists', 'POST', { name: 'Kveld', trackIds: [B.id] });
  k(r, `/api/playlists/${playlist.id}/tracks`, 'POST', { add: [A.id] });
  k(r, '/api/plays', 'POST', { trackId: A.id, title: A.title, artist: A.artist, playedMs: 9000 });
  const ny = rigg(r.fil);
  assert.deepEqual(k(ny, '/api/favorites').tracks.map((t: Track) => [t.id, t.starred]), [[A.id, true]]);
  assert.deepEqual(k(ny, `/api/playlists/${playlist.id}`).tracks.map((t: Track) => t.id), [B.id, A.id]);
  assert.equal(k(ny, '/api/history').items[0].track.title, 'Morgengry');
  assert.equal(k(ny, '/api/home').quickTracks[0].id, A.id);
  assert.deepEqual(k(ny, `/api/playlists/containing?ids=${A.id}`).containing, [playlist.id]);
  assert.equal(k(ny, '/api/search?q=nordlys%20morgen').tracks.length, 1);
});

test('lydadresser og nøkler havner aldri i fila', () => {
  const r = rigg();
  k(r, '/api/star', 'POST', { id: A.id, on: true, track: A });
  assert.doesNotMatch(r.fil!, /hemmelig|eksempel/);
});

test('sanger ingen viser til lenger, ryddes bort', () => {
  const r = rigg();
  k(r, '/api/star', 'POST', { id: A.id, on: true, track: A });
  k(r, '/api/star', 'POST', { id: A.id, on: false, track: A });
  assert.equal(lesData(r.fil).spor.length, 0);
});

test('spillelister kan endres og slettes', () => {
  const r = rigg();
  r.b.kjenn(A, B);
  const { playlist: p } = k(r, '/api/playlists', 'POST', { name: 'X', trackIds: [A.id, B.id, 'youtube:ukjent'] });
  assert.equal(p.trackCount, 2);
  k(r, `/api/playlists/${p.id}/tracks`, 'POST', { remove: [A.id] });
  assert.equal(k(r, '/api/playlists').playlists[0].trackCount, 1);
  k(r, `/api/playlists/${p.id}`, 'DELETE');
  assert.equal(k(r, '/api/playlists').playlists.length, 0);
  assert.throws(() => k(r, `/api/playlists/${p.id}`), /Fant ikke/);
});

test('en ødelagt fil stopper ikke appen', () => {
  for (const t of [null, '', '{', 'null', '[]', '{"spor":[{"id":1}],"lister":[null],"historikk":[{"id":"x"}],"favoritter":"a"}']) {
    const d = lesData(t);
    assert.deepEqual([d.spor, d.favoritter, d.lister, d.historikk], [[], [], [], []]);
  }
});

test('det som trenger en server, sier fra', () => {
  const r = rigg();
  for (const sti of ['/api/charts', '/api/radio/norske', '/api/settings', '/api/new']) assert.throws(() => k(r, sti), /server/);
});

test('rader fra YouTube Music blir vanlige sanger', () => {
  assert.equal(sporFraYt({ url: 'https://music.youtube.com/watch?v=aaaaaaaaaaa', title: 'x', artist: 'y' })?.id, A.id);
  assert.equal(sporFraYt({ url: 'https://music.youtube.com/playlist?list=PL', title: 'x', artist: 'y' }), null);
});
