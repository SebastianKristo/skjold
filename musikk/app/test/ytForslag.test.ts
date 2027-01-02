import assert from 'node:assert/strict';
import test from 'node:test';
import { lagYtForslag, lesForslag } from '../src/ytForslag.ts';

const kol = (t: string) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: t }] } } });
const bilde = { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://lh3.example/a=w60-h60', width: 60 }, { url: 'https://lh3.example/a=w120-h120', width: 120 }] } } };
const side = (id: string, type: string) => ({ browseEndpoint: { browseId: id, browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: `MUSIC_PAGE_TYPE_${type}` } } } });
const video = (id: string, type: string) => ({ watchEndpoint: { videoId: id, watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: `MUSIC_VIDEO_TYPE_${type}` } } } });
const sok = (q: string) => ({ searchSuggestionRenderer: { navigationEndpoint: { searchEndpoint: { query: q } } } });
const svar = { contents: [
  { searchSuggestionsSectionRenderer: { contents: [sok('michael jackson'), sok('michael buble'), sok('michael jackson')] } },
  { searchSuggestionsSectionRenderer: { contents: [
    { musicResponsiveListItemRenderer: { flexColumns: [kol('Michael Jackson'), kol('500 mill. månedlig målgruppe')], thumbnail: bilde, navigationEndpoint: side('UCartist', 'ARTIST') } },
    { musicResponsiveListItemRenderer: { flexColumns: [kol('Christmas'), kol('Album • Michael Bublé • 2011')], navigationEndpoint: side('MPREb_album', 'ALBUM') } },
    { musicResponsiveListItemRenderer: { flexColumns: [kol('Thriller'), kol('Sang • Michael Jackson • 425 mill. avspillinger')], navigationEndpoint: video('Z85lxckrtzg', 'ATV') } },
    { musicResponsiveListItemRenderer: { flexColumns: [kol('Fanvideo'), kol('Video • 116k avspillinger')], navigationEndpoint: video('aaaaaaaaaaa', 'UGC') } },
    { musicResponsiveListItemRenderer: { flexColumns: [kol(''), kol('Sang • X')], navigationEndpoint: video('bbbbbbbbbbb', 'ATV') } },
  ] } },
] };

test('forslagene leses som ferdige søk og som artist, album og sang', () => {
  const f = lesForslag(svar);
  assert.deepEqual(f.sok, ['michael jackson', 'michael buble']);
  assert.deepEqual(f.treff.map((t) => [t.slag, t.id, t.tittel, t.under, t.artist]), [
    ['artist', 'UCartist', 'Michael Jackson', '500 mill. månedlig målgruppe', 'Michael Jackson'],
    ['album', 'MPREb_album', 'Christmas', 'Michael Bublé • 2011', 'Michael Bublé'],
    ['sang', 'Z85lxckrtzg', 'Thriller', 'Michael Jackson • 425 mill. avspillinger', 'Michael Jackson'],
  ]);
  assert.equal(f.treff[0]!.bilde, 'https://lh3.example/a=w226-h226');
  assert.deepEqual(lesForslag(null), { sok: [], treff: [] });
  assert.deepEqual(lesForslag({ contents: 'x' }), { sok: [], treff: [] });
});

test('samme tekst spør bare én gang, og tom tekst spør ikke', async () => {
  let kall = 0;
  let sendt = '';
  const forslag = lagYtForslag((async (_u: string, o: RequestInit) => { kall++; sendt = JSON.parse(String(o.body)).input; return Response.json(svar); }) as typeof fetch);
  assert.equal((await forslag(' Mich ')).sok.length, 2);
  assert.equal(sendt, 'mich');
  await forslag('mich');
  assert.equal(kall, 1);
  assert.deepEqual(await forslag('  '), { sok: [], treff: [] });
  assert.equal(kall, 1);
  await assert.rejects(lagYtForslag((async () => new Response('', { status: 429 })) as typeof fetch)('x'));
});
