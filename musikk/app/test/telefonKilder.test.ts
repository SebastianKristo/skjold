import assert from 'node:assert/strict';
import test from 'node:test';
import { lesData, telefonBibliotek } from '../src/telefonBibliotek.ts';
import { lesFeed, NRK_LYD, telefonKilder } from '../src/telefonKilder.ts';

const RSS = `<?xml version="1.0"?><rss><channel>
<image><url>https://bilder.eksempel.no/a.jpg</url><title>Feil tittel</title></image>
<title><![CDATA[Fjell & fjord]]></title><itunes:author>Ola &amp; Kari</itunes:author><description>&lt;p&gt;Om b&#xE5;ter&lt;/p&gt;</description>
<itunes:category text="Natur"><itunes:category text="Sj&#248;"/></itunes:category>
<item><title>Eldst</title><guid isPermaLink="false">g1</guid><pubDate>Mon, 04 Jan 2027 06:00:00 +0100</pubDate><itunes:duration>01:02:03</itunes:duration><enclosure length="1" url="https://lyd.eksempel.no/1.mp3?a=1&amp;b=2" type="audio/mpeg"/></item>
<item><title>Nyest &amp; best</title><pubDate>Tue, 05 Jan 2027 06:00:00 GMT</pubDate><itunes:duration>90</itunes:duration><itunes:image href='https://bilder.eksempel.no/2.jpg'/><content:encoded><![CDATA[Hei<br/>på &aring;s]]></content:encoded><enclosure url="https://lyd.eksempel.no/2.mp3"/></item>
<item><title>Uten lyd</title></item></channel></rss>`;
const FEED = 'https://podkast.eksempel.no/rss';

const sang = (id: string, tittel: string, artist: string) => ({ musicResponsiveListItemRenderer: {
  playlistItemData: { videoId: id },
  flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: tittel }] } } }, { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: artist, navigationEndpoint: { browseEndpoint: { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } } }] } } }],
  fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '3:05' }] } } }],
} });
const liste = (id: string, navn: string, av: string) => ({ musicResponsiveListItemRenderer: {
  navigationEndpoint: { browseEndpoint: { browseId: 'VL' + id } },
  flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: navn }] } } }, { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: av }] } } }],
} });

function rigg(svar: (url: string, kropp: string) => unknown, start: string | null = null) {
  const r = { kall: [] as string[], fil: start as string | null };
  const hent = (async (url: string, o: RequestInit) => {
    r.kall.push(url);
    const s = svar(url, String(o.body ?? ''));
    return s === undefined ? new Response('', { status: 404 }) : new Response(typeof s === 'string' ? s : JSON.stringify(s));
  }) as unknown as typeof fetch;
  const kilder = telefonKilder(hent, () => 1_800_000_000_000);
  const b = telefonBibliotek(lesData(start), { lagre: (d) => { r.fil = JSON.stringify(d); }, feil: (m) => new Error(m), naa: () => 1_800_000_000_000, kilder });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return { ...r, r, kilder, k: async (sti: string, metode = 'GET', data?: unknown) => await b.kall(sti, metode, data) as any };
}

test('leser en podkast med CDATA, tegnkoder og nøstede kategorier', () => {
  const f = lesFeed(RSS, FEED);
  assert.deepEqual([f.title, f.author, f.description, f.image, f.categories], ['Fjell & fjord', 'Ola & Kari', 'Om båter', 'https://bilder.eksempel.no/a.jpg', ['Natur', 'Sjø']]);
  assert.deepEqual(f.episodes.map((e) => [e.title, e.guid, e.durationSec, e.audioUrl]), [
    ['Nyest & best', 'https://lyd.eksempel.no/2.mp3', 90, 'https://lyd.eksempel.no/2.mp3'],
    ['Eldst', 'g1', 3723, 'https://lyd.eksempel.no/1.mp3?a=1&b=2'],
  ]);
  assert.equal(f.episodes[0]!.description, 'Hei\npå ås');
  assert.equal(f.episodes[0]!.image, 'https://bilder.eksempel.no/2.jpg');
  assert.throws(() => lesFeed('<html></html>', FEED), /Ikke en podkast/);
});

test('følger podkaster og husker hvor langt du kom, også etter omstart', async () => {
  const svar = (u: string) => (u === FEED ? RSS : undefined);
  const a = rigg(svar);
  await a.k('/api/podcasts', 'POST', { feedUrl: FEED });
  await a.k('/api/podcasts/progress', 'PUT', { guid: 'g1', feedUrl: FEED, positionSec: 600, durationSec: 3723 });
  await a.k('/api/podcasts/progress', 'PUT', { guid: 'https://lyd.eksempel.no/2.mp3', feedUrl: FEED, positionSec: 85, durationSec: 90 });
  const b = rigg(svar, a.r.fil);
  const h = await b.k('/api/podcasts');
  assert.deepEqual([h.shows[0].title, h.shows[0].unplayed], ['Fjell & fjord', 1]);
  assert.deepEqual(h.inProgress.map((e: { guid: string }) => e.guid), ['g1']);
  const f = await b.k(`/api/podcasts/feed?url=${encodeURIComponent(FEED)}`);
  assert.equal(f.subscribed, true);
  assert.equal(f.progress.g1.positionSec, 600);
  assert.equal(b.r.kall.length, 1); // samme svar brukes om igjen
  await b.k(`/api/podcasts?url=${encodeURIComponent(FEED)}`, 'DELETE');
  assert.deepEqual((await b.k('/api/podcasts')).shows, []);
});

test('NRK går foran gamle kopier hos Apple, og lyden slås opp når den trengs', async () => {
  const a = rigg((u) => (u.includes('/radio/search/') ? { results: { series: { results: [{ seriesId: 'taarn', type: 'podcast', title: 'Tårnet', images_1_1: [{ uri: 'https://gfx.nrk.no/a', width: 600 }] }] } } }
    : u.includes('itunes.apple.com') ? { results: [{ collectionName: 'Tårnet', feedUrl: 'https://gammel.eksempel.no' }, { collectionName: 'Annet', feedUrl: FEED }, { collectionName: 'Uten feed' }] }
    : u.includes('/episodes?') ? { _embedded: { episodes: [{ episodeId: 'e1', titles: { title: 'En' }, date: '2027-01-01T06:00:00+01:00' }, { episodeId: 'e2', availability: { status: 'expired' } }] } }
    : u.endsWith('/playback/manifest/podcast/e1') ? { playable: { assets: [{ url: 'https://podkast.nrk.no/e1.mp3' }] } } : undefined));
  assert.deepEqual((await a.k('/api/podcasts/search?q=t%C3%A5rnet')).shows.map((s: { feedUrl: string }) => s.feedUrl), ['nrk:podcast:taarn', FEED]);
  const f = await a.k('/api/podcasts/feed?url=nrk%3Apodcast%3Ataarn');
  assert.deepEqual(f.episodes.map((e: { audioUrl: string }) => e.audioUrl), [NRK_LYD + 'podcast/e1']);
  assert.equal(await a.kilder.nrkLyd(f.episodes[0].audioUrl), 'https://podkast.nrk.no/e1.mp3');
  await assert.rejects(a.kilder.nrkLyd(NRK_LYD + 'podcast/borte'), /ikke lyd/);
});

test('radio: katalog, reserve når speilet er nede, favoritter og egne kanaler', async () => {
  const a = rigg((u) => (u.includes('/json/servers') ? [{ name: 'nede.api.radio-browser.info' }, { name: 'ond.eksempel.no' }]
    : u.startsWith('https://de1.') ? [{ stationuuid: 'x', name: ' P1 ', url_resolved: 'https://lyd.eksempel.no/p1', tags: 'pop,prat', hls: 1 }, { stationuuid: 'y', name: 'P1', url: 'http://lyd.eksempel.no/p1' }]
    : u.endsWith('.pls') ? '[playlist]\nFile1=https://lyd.eksempel.no/hytte\n' : undefined));
  const { kanaler } = await a.k('/api/radio/norske');
  assert.deepEqual(kanaler.map((k: { id: string; navn: string }) => [k.id, k.navn]), [['rb:x', 'P1']]);
  assert.ok(!a.r.kall.some((u) => u.includes('ond.')));
  await a.k('/api/radio/favoritter', 'PUT', { plass: 2, kanal: kanaler[0] });
  const { kanal } = await a.k('/api/radio/egne', 'POST', { navn: 'Hytta', url: 'https://x.eksempel.no/a.pls' });
  assert.equal(kanal.url, 'https://lyd.eksempel.no/hytte');
  const b = rigg(() => undefined, a.r.fil);
  assert.equal((await b.k('/api/radio/favoritter')).favoritter[1].kanal.navn, 'P1');
  assert.equal((await b.k('/api/radio/egne')).kanaler[0].navn, 'Hytta');
  await b.k(`/api/radio/egne/${encodeURIComponent(kanal.id)}`, 'DELETE');
  assert.deepEqual((await b.k('/api/radio/egne')).kanaler, []);
});

test('topplister bruker bare den offisielle lista, og alle sangene kan spilles', async () => {
  const a = rigg((u, kropp) => (u.includes('/search') ? { x: [liste('PLfeil00000', 'Top 100 Songs Norway mix', 'En'), liste('PLandre0000', 'Top 100 Songs Norway', 'En'), liste('PLrett00000', 'Top 100 Songs Norway', 'YouTube Music • 100')] }
    : kropp.includes('VLPLrett00000') ? { a: { musicResponsiveHeaderRenderer: { title: { runs: [{ text: 'Topp' }] } } }, b: { musicPlaylistShelfRenderer: { contents: [sang('aaaaaaaaaaa', 'En', 'Ada'), sang('bbbbbbbbbbb', 'To', 'Bo')] } }, c: [sang('ccccccccccc', 'Forslag', 'Cy')] } : undefined));
  const c = await a.k('/api/charts/norge');
  assert.deepEqual(c.items.map((i: { rank: number; title: string; artist: string; durationMs: number; have: boolean; track: { id: string } }) => [i.rank, i.title, i.artist, i.durationMs, i.have, i.track.id]), [[1, 'En', 'Ada', 185000, true, 'youtube:aaaaaaaaaaa'], [2, 'To', 'Bo', 185000, true, 'youtube:bbbbbbbbbbb']]);
  // Bare den ene lista finnes her. De andre utelates uten å stoppe siden.
  assert.deepEqual((await a.k('/api/charts')).charts.map((x: { id: string }) => x.id), ['norge']);
  await assert.rejects(a.k('/api/charts/finnes-ikke'), /Ukjent/);
});
