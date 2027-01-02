import assert from 'node:assert/strict';
import test from 'node:test';
import { hentMusikkvideo, lesVideosok, velgMusikkvideo } from '../src/ytVideo.ts';

const rad = (id: string, type: string, tittel: string, under: string) => ({ musicResponsiveListItemRenderer: {
  playlistItemData: { videoId: id },
  flexColumns: [
    { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: tittel, navigationEndpoint: { watchEndpoint: { videoId: id, watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: `MUSIC_VIDEO_TYPE_${type}` } } } } }] } } },
    { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: under }] } } },
  ],
} });
const svar = { contents: { x: [
  rad('bbbbbbbbbbb', 'UGC', 'A-ha - Take On Me (Countdown 1985)', 'ClassicVideos80s • 23k avspillinger • 3:34'),
  rad('ccccccccccc', 'OMV', 'Take On Me (Live)', 'a-ha • 1 mill. avspillinger • 4:10'),
  rad('aaaaaaaaaaa', 'OMV', 'Take On Me', 'a-ha • 2,5 mrd. avspillinger • 4:04'),
  rad('ikke gyldig', 'OMV', 'Take On Me', 'a-ha • 4:04'),
] } };
const sang = { title: 'Take on Me (2015 Remaster)', artist: 'a-ha - Topic', durationMs: 225_000 };

test('bare den offisielle musikkvideoen til samme sang og artist velges', () => {
  const treff = lesVideosok(svar);
  assert.deepEqual(treff.map((t) => [t.id, t.type, t.sek]), [['bbbbbbbbbbb', 'UGC', 214], ['ccccccccccc', 'OMV', 250], ['aaaaaaaaaaa', 'OMV', 244]]);
  assert.equal(velgMusikkvideo(treff, sang), 'aaaaaaaaaaa');
  // Konsertutgaven av sangen får konsertvideoen.
  assert.equal(velgMusikkvideo(treff, { ...sang, title: 'Take On Me (Live)' }), 'ccccccccccc');
  // Feil artist, feil sang og helt feil lengde gir ingen video.
  assert.equal(velgMusikkvideo(treff, { ...sang, artist: 'Weezer' }), null);
  assert.equal(velgMusikkvideo(treff, { ...sang, title: 'Hunting High and Low' }), null);
  assert.equal(velgMusikkvideo(treff, { ...sang, durationMs: 600_000 }), null);
  assert.equal(velgMusikkvideo(lesVideosok({}), sang), null);
});

test('søket spør YouTube Music om videoer og sender ikke mer enn sang og artist', async () => {
  let sendt: { query?: string; params?: string } = {};
  const hent = (async (_u: string, o: RequestInit) => { sendt = JSON.parse(String(o.body)); return Response.json(svar); }) as typeof fetch;
  assert.equal(await hentMusikkvideo(sang, hent), 'aaaaaaaaaaa');
  assert.equal(sendt.query, 'Take on Me a-ha');
  assert.ok(sendt.params);
  await assert.rejects(hentMusikkvideo(sang, (async () => new Response('', { status: 500 })) as typeof fetch));
});
