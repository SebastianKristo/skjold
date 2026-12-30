import assert from 'node:assert/strict';
import test from 'node:test';
import { lesYtSok, medReserve, sokYouTube } from '../src/ytSok.ts';

const artist = (text: string) => ({ text, navigationEndpoint: { browseEndpoint: { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: 'MUSIC_PAGE_TYPE_ARTIST' } } } } });
const kol = (runs: object[]) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs } } });
const rad = (videoId: string, tittel: string, info: object[]) => ({ musicResponsiveListItemRenderer: {
  playlistItemData: { videoId }, flexColumns: [kol([{ text: tittel }]), kol(info)],
  thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://yt3.googleusercontent.com/a=w60-h60-l90-rj', width: 60 }, { url: 'https://yt3.googleusercontent.com/a=w120-h120-l90-rj', width: 120 }] } } },
} });
const SVAR = { contents: { x: [{ contents: [
  rad('aaaaaaaaaaa', 'Nattlys', [artist('Elva Nord'), { text: ' og ' }, artist('Trikk 19'), { text: ' • ' }, { text: 'Album' }, { text: ' • ' }, { text: '5:55' }]),
  rad('aaaaaaaaaaa', 'Nattlys igjen', []), rad('feil', 'Ugyldig', []), rad('bbbbbbbbbbb', 'Uten lengde', [{ text: 'Noen' }]),
] }] } };

test('treffene fra YouTube Music blir vanlige sanger', () => {
  const t = lesYtSok(SVAR);
  assert.equal(t.length, 2);
  assert.deepEqual(t[0], { kind: 'song', title: 'Nattlys', artist: 'Elva Nord, Trikk 19', durationMs: 355_000, thumbnail: 'https://yt3.googleusercontent.com/a=w544-h544-l90-rj', url: 'https://music.youtube.com/watch?v=aaaaaaaaaaa' });
  assert.equal(t[1]!.artist, 'Noen');
  assert.equal(t[1]!.durationMs, null);
  assert.deepEqual(lesYtSok(null), []);
});

test('søket sender bare søkeordet og ingen innlogging', async () => {
  let kall: [string, RequestInit] | undefined;
  await sokYouTube('natt', (async (u: string, o: RequestInit) => { kall = [u, o]; return new Response(JSON.stringify(SVAR)); }) as typeof fetch);
  assert.equal(new URL(kall![0]).hostname, 'youtubei.googleapis.com');
  assert.equal(kall![1].credentials, 'omit');
  assert.ok(!('Authorization' in (kall![1].headers as object)));
  assert.equal(JSON.parse(String(kall![1].body)).query, 'natt');
});

test('tomt sangsøk prøves på nytt uten filter, og bare med rader som har en artist', async () => {
  const filtre: unknown[] = [];
  const treff = await sokYouTube('natt', (async (_u: string, o: RequestInit) => {
    const { params } = JSON.parse(String(o.body)); filtre.push(!!params);
    return new Response(JSON.stringify(params ? {} : SVAR));
  }) as typeof fetch);
  assert.deepEqual(filtre, [true, false]);
  assert.deepEqual(treff.map((x) => x.title), ['Nattlys']);
});

const om = <T,>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms));
const feiler = (ms: number, m: string) => om(ms, 0).then(() => { throw new Error(m); });
const nede = (e: unknown) => (e as Error).message === 'nede';

test('serveren går foran når den svarer', async () => {
  let brukt = false;
  assert.equal(await medReserve({ server: () => om(5, 'server'), reserve: async () => { brukt = true; return 'reserve'; }, nede, vent: 40 }), 'server');
  await om(60, 0);
  assert.equal(brukt, false);
});

test('reserven brukes når serveren er nede eller treg', async () => {
  assert.equal(await medReserve<unknown>({ server: () => feiler(1, 'nede'), reserve: async () => 'reserve', nede, vent: 5000 }), 'reserve');
  assert.equal(await medReserve({ server: () => om(200, 'server'), reserve: async () => 'reserve', nede, vent: 10 }), 'reserve');
});

test('andre feil fra serveren vises, og uten nett vises serverens feil', async () => {
  await assert.rejects(medReserve<unknown>({ server: () => feiler(1, 'logget ut'), reserve: async () => 'reserve', nede, vent: 5000 }), /logget ut/);
  await assert.rejects(medReserve<unknown>({ server: () => feiler(20, 'nede'), reserve: () => feiler(1, 'uten nett'), nede, vent: 0 }), /nede/);
  // Reserven feiler, men serveren kommer fram til slutt.
  assert.equal(await medReserve<unknown>({ server: () => om(20, 'server'), reserve: () => feiler(1, 'uten nett'), nede, vent: 0 }), 'server');
});
