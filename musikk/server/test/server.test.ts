import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { normalize } from '../src/library.js';
import { lyricsKey, parseLrc } from '../src/lyrics.js';
import { parseArtistStats } from '../src/ytmusic.js';
import { fakeJellyfin, fakeNavidrome, fakePlex, fakeYubal, type Fake } from './fakes.js';


/** Syntetisk podkastlyd: ulik «tale» (støy) per episode, samme reklame (25 s) på ulike steder. */
const noise = (seed: number, n: number) => { const out = new Float32Array(n); let x = seed; for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; out[i] = (x / 2 ** 32 - 0.5) * 0.6; } return out; };
function fakeEpisodeAudio(url: string): Float32Array {
  const sr = 5512, ad = noise(999, 25 * sr);
  const at = url.endsWith('/1.mp3') ? 300 : url.endsWith('/2.mp3') ? 100 : -1;
  const pcm = noise(url.length + (url.endsWith('1.mp3') ? 1 : 2), 600 * sr);
  if (at >= 0) pcm.set(ad, at * sr);
  return pcm;
}

let app: FastifyInstance;
let nd: Fake, jf: Fake, plex: Fake;
let yubal: Fake & { jobs: Record<string, unknown>[] };
let token = '';
let db: Db;
let ytCalls = 0;
let cdn: FastifyInstance;
let cdnUrl = '';
const podmeCalls: string[] = [];
/** Endres i testene: fremdriften Podme har for episode 55, og om Podme avviser oppdateringer. */
const podmeState = { ep55: {} as Record<string, unknown>, failUpdate: false, updates: [] as unknown[] };
const lmsCalls: string[][] = [];
const outputsFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
  if (url === 'http://lms.lan:9000/jsonrpc.js') {
    const [player, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
    lmsCalls.push([player, ...cmd]);
    if (cmd[0] === 'players') return json({ result: { players_loop: [
      { playerid: 'aa:bb:cc:00:00:01', name: 'squeezelite', model: 'squeezelite', isplaying: 0, connected: 1 },
      { playerid: '00:04:20:12:34:56', name: 'Kjøkken', modelname: 'Squeezebox Radio', isplaying: 1, connected: 1 },
      { playerid: 'aa:bb:cc:00:00:02', name: 'Røst Stue', model: 'squeezelite', isplaying: 0, connected: 1 },
    ] } });
    if (cmd[0] === 'status') return json({ result: { mode: 'play', playlist_tracks: 3, time: 12.5, duration: 200, playlist_cur_index: '1', 'mixer volume': 40, playlist_loop: [{ title: 'Min Hemmelighet', artist: 'Åse' }] } });
    return json({ result: {} });
  }
  if (url === 'http://10.0.0.5:8765/api/rom') return json({ rom: [{ id: 'n1', navn: 'Kontor', produkt: 'node', base: 'http://10.0.0.6:8765' }] });
  if (url === 'http://10.0.0.5:8765/api/status') return json({ name: 'Pultforsterker', product: 's1', lyrion_player: 'AA:BB:CC:00:00:01' });
  if (url === 'http://10.0.0.6:8765/api/status') return json({ name: 'Kontor', product: 'node', lyrion_player: 'ff:ff:ff:ff:ff:ff' });
  if (url.endsWith('/api/rom')) return json({ rom: [] });
  return new Response('nei', { status: 404 });
}) as typeof fetch;
const podmeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = String(input);
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { 'content-type': 'application/json' } });
  if (url.startsWith(cdnUrl)) return fetch(url, init);
  const u = new URL(url);
  podmeCalls.push(`${init?.method ?? 'GET'} ${u.pathname}`);
  const cookie = (init?.headers as Record<string, string> | undefined)?.Cookie ?? '';
  if (u.host === 'payment.schibsted.no') {
    if (u.pathname === '/oauth/authorize') return new Response(null, { status: 302, headers: { location: '/authn/?client_id=x' } });
    if (u.pathname === '/authn/') return new Response('<html>', { headers: { 'set-cookie': 'sid=abc; Path=/; HttpOnly' } });
    if (u.pathname === '/authn/api/settings/csrf') return cookie.includes('sid=abc') ? json({ data: { attributes: { csrfToken: 'csrf1' } } }) : json({}, 403);
    if (u.pathname === '/authn/api/identity/login/') {
      const form = new URLSearchParams(String(init?.body));
      return form.get('password') === 'podmepass' ? json({ ok: true }) : json({ error: 'wrong' }, 401);
    }
    if (u.pathname === '/authn/identity/finish/') return new Response(null, { status: 302, headers: { location: 'https://payment.schibsted.no/oauth/authorize/continue' } });
    if (u.pathname === '/oauth/authorize/continue') return new Response(null, { status: 302, headers: { location: 'pme.podme.62557b19f552881812b7431c:/login?code=kode1' } });
    if (u.pathname === '/oauth/token') return json({ access_token: 'tok1', refresh_token: 'ref1', expires_in: 3600 });
  }
  if (u.host === 'api.podme.com') {
    const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
    if (auth !== 'Bearer tok1') return json({}, 401);
    const p = u.pathname.replace('/mobile/api/', '');
    const page = Number(u.searchParams.get('page') ?? 0);
    const ep = { id: 55, podcastId: 7, title: 'Premium-episode', podcastTitle: 'Premium-podden', length: '00:42:10', imageUrl: 'https://img.podme/7.jpg', publishDate: '2026-11-20T06:00:00Z', currentSpotSec: 300, hasCompleted: false, ...podmeState.ep55 };
    if (p === 'v2/user') return json({ email: 'lytter@example.org' });
    if (p === 'v2/subscriptions') return json([{ id: 1 }]);
    if (p === 'v2/podcasts/mypodcasts') return json(page ? [] : [{ id: 7, title: 'Premium-podden', slug: 'premium', isPremium: true, imageUrl: 'https://img.podme/7.jpg', authorFullName: 'Podme' }]);
    if (p === 'v2/podcasts/search') return json({ podcasts: page ? [] : [{ podcastId: 7, podcastTitle: 'Premium-podden', imageUrl: 'https://img.podme/7.jpg', authorFullName: 'Podme', isPremium: true }] });
    if (p === 'v2/episodes/podcast/7' || p === 'v2/episodes/continue' || p === 'v2/episodes/feed') return json(page ? [] : [ep]);
    if (p === 'v2/episodes/55') return json({ ...ep, streamUrl: `${cdnUrl}/hls/master.m3u8?sig=1` });
    if (p === 'v3/episodes/player-update' || p.startsWith('v2/episodes/55/')) {
      if (podmeState.failUpdate) return new Response('nede', { status: 503 });
      if (p === 'v3/episodes/player-update') podmeState.updates.push(JSON.parse(String(init?.body)));
      return new Response(null, { status: 200 });
    }
  }
  return new Response('nei', { status: 404 });
}) as typeof fetch;
const lyricsCalls: string[] = [];

const auth = () => ({ authorization: `Bearer ${token}` });

beforeAll(async () => {
  [nd, jf, plex, yubal] = await Promise.all([fakeNavidrome(), fakeJellyfin(), fakePlex(), fakeYubal()]);
  cdn = Fastify();
  cdn.get('/hls/master.m3u8', async () => '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=64000\naudio/index.m3u8\n');
  cdn.get('/hls/audio/index.m3u8', async () => '#EXTM3U\n#EXTINF:2530,\nepisode.mp4?part=1\n#EXT-X-ENDLIST\n');
  cdn.get('/hls/audio/episode.mp4', async (_req, reply) => reply.header('content-type', 'audio/mp4').send(Buffer.from('MP4AUDIO')));
  cdnUrl = await cdn.listen({ port: 0, host: '127.0.0.1' });
  const built = await buildApp({
    config: { port: 0, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: true, yubalUrl: yubal.url },
    db: (db = new Db(':memory:')),
    adDecode: async (url: string) => fakeEpisodeAudio(url),
    podmeFetch,
    outputsFetch,
    // Ingen ekte UDP-kringkasting eller gateway i testene.
    lyrionFinn: { udp: async () => [], gateway: () => null },
    // Ingen ekte YouTube Music i testene: miksen skal ikke avhenge av hva YouTube svarer i dag.
    artistRelated: async () => null,
    getChart: async id => ({
      id, name: id, query: '', color: '#FF6B5A', fetchedAt: 1,
      items: [{ rank: 1, kind: 'song' as const, title: 'Testspor ' + id, artist: 'Testartist', url: 'https://example.org/' + id }],
    }),
    podcastFetch: (async (input: string | URL | Request) => {
      const url = String(input);
      if (url.startsWith('https://itunes.apple.com/search')) {
        return new Response(JSON.stringify({ results: [{ collectionId: 1, collectionName: 'Klangpodden', artistName: 'Skjold', feedUrl: 'https://pod.example/feed.xml', artworkUrl600: 'https://pod.example/a.jpg' }] }));
      }
      if (url === 'https://pod.example/feed.xml') {
        return new Response(`<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel>
          <title>Klangpodden</title><itunes:author>Skjold</itunes:author><itunes:image href="https://pod.example/a.jpg"/>
          <description><![CDATA[<p>Om musikk &amp; lyd</p>]]></description>
          <item><title>Episode 1</title><guid>ep-1</guid><pubDate>Mon, 02 Nov 2026 08:00:00 GMT</pubDate><itunes:duration>01:02:03</itunes:duration><enclosure url="https://pod.example/1.mp3" type="audio/mpeg"/></item>
          <item><title>Episode 2</title><guid>ep-2</guid><pubDate>Mon, 16 Nov 2026 08:00:00 GMT</pubDate><itunes:duration>1800</itunes:duration><enclosure url="https://pod.example/2.mp3" type="audio/mpeg"/></item>
        </channel></rss>`);
      }
      return new Response('nei', { status: 404 });
    }) as typeof fetch,
    fetchLyrics: async (q) => {
      lyricsCalls.push(q.title);
      return q.title === 'Romeo og Julie' ? { synced: true, lines: parseLrc('[00:01.50]Romeo\n[00:03.20]og Julie') } : null;
    },
    ytArtist: async (q) =>
      normalize(q).startsWith('ase wentzel')
        ? {
            artist: { name: 'Åse Wentzel & Thor Raymond', url: 'https://music.youtube.com/channel/x' },
            albums: [
              { kind: 'album', title: 'Vol. 2', artist: 'Åse Wentzel & Thor Raymond', year: 1975, url: 'https://music.youtube.com/playlist?list=v2' },
              { kind: 'album', title: 'Vol. 1 (Remastered)', artist: 'Åse Wentzel & Thor Raymond', year: 1973, url: 'https://music.youtube.com/playlist?list=v1' },
            ],
            singles: [],
            songs: [
              { kind: 'song', title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond', url: 'https://music.youtube.com/watch?v=mh' },
              { kind: 'song', title: 'Ny sang', artist: 'Åse Wentzel & Thor Raymond', url: 'https://music.youtube.com/watch?v=ny' },
            ],
          }
        : null,
    recognize: async (audio) => (audio.length > 5000 ? { title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond' } : null),
    ytPlaylists: async () => [{ id: 'PLjul123456', title: 'Julelåter', owner: 'YouTube Music', url: 'https://music.youtube.com/playlist?list=PLjul123456' }],
    ytPlaylist: async (id) => ({
      id, title: 'Julelåter', owner: 'YouTube Music', url: `https://music.youtube.com/playlist?list=${id}`,
      items: [
        { kind: 'song' as const, title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond', url: 'https://music.youtube.com/watch?v=dup' },
        { kind: 'song' as const, title: 'Last Christmas', artist: 'Wham!', url: 'https://music.youtube.com/watch?v=wham' },
      ],
    }),
    ytSearch: async (_q, have) => {
      ytCalls++;
      const items = [
        { kind: 'song' as const, title: 'Son Of A Preacher Man', artist: 'Dusty Springfield', url: 'https://music.youtube.com/watch?v=abc' },
        { kind: 'song' as const, title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond', url: 'https://music.youtube.com/watch?v=dup' },
      ];
      return items.filter((i) => !have.has(`${normalize(i.artist)}|${normalize(i.title)}`));
    },
  });
  app = built.app;
  await app.ready();
});

afterAll(async () => {
  await Promise.all([cdn?.close(), app?.close(), nd.app.close(), jf.app.close(), plex.app.close(), yubal.app.close()]);
});

describe('innlogging', () => {
  it('health er åpen', async () => {
    const r = await app.inject({ url: '/api/health' });
    expect(r.statusCode).toBe(200);
    expect(r.json().name).toBe('Skjold Klang Server');
  });

  it('avviser kall uten token og feil passord', async () => {
    expect((await app.inject({ url: '/api/home' })).statusCode).toBe(401);
    const bad = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'feil' } });
    expect(bad.statusCode).toBe(401);
  });

  it('gir token med riktig passord', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { password: 'klang', device: 'test' } });
    expect(r.statusCode).toBe(200);
    token = r.json().token;
    expect(token).toContain('.');
  });

  it('appvelgeren: krever innlogging, og uten Skjold Cloud er bare Musikk («her») åpen', async () => {
    expect((await app.inject({ url: '/api/apps' })).statusCode).toBe(401);
    const r = (await app.inject({ url: '/api/apps', headers: { authorization: `Bearer ${token}` } })).json();
    expect(r.cloud_url).toBeNull();
    expect(r.apps.find((a: { id: string }) => a.id === 'musikk')).toMatchObject({ url: '/', her: true });
    expect(r.apps.filter((a: { url: string | null }) => a.url).map((a: { id: string }) => a.id)).toEqual(['musikk']);
  });
});

describe('kilder', () => {
  it('legger til Navidrome, Jellyfin og Plex og pinger dem', async () => {
    const add = (payload: object) => app.inject({ method: 'POST', url: '/api/sources', headers: auth(), payload });
    const a = await add({ kind: 'navidrome', url: nd.url, username: 'lytter', password: 'hemmelig' });
    expect(a.statusCode).toBe(201);
    expect(a.json().status.ok).toBe(true);
    expect(a.json().source).not.toHaveProperty('password');
    const b = await add({ kind: 'jellyfin', url: jf.url, username: 'lytter', password: 'jelly' });
    expect(b.json().status.ok).toBe(true);
    const c = await add({ kind: 'plex', url: plex.url, token: 'plex-token' });
    expect(c.json().status).toMatchObject({ ok: true });
    const list = await app.inject({ url: '/api/sources', headers: auth() });
    expect(list.json().sources.map((s: { id: string }) => s.id)).toEqual(['navidrome', 'jellyfin', 'plex']);
  });

  it('rapporterer feil passord som en advarsel uten å stoppe de andre', async () => {
    const bad = await app.inject({ method: 'POST', url: '/api/sources', headers: auth(), payload: { kind: 'navidrome', url: nd.url, username: 'lytter', password: 'feil', name: 'Feil' } });
    expect(bad.json().status.ok).toBe(false);
    const s = await app.inject({ url: '/api/search?q=hemmelighet&remote=false', headers: auth() });
    expect(s.statusCode).toBe(200);
    expect(s.json().warnings.some((w: { sourceId: string }) => w.sourceId === 'navidrome2')).toBe(true);
    // Feil passord hos kilden er ikke «logget ut» i Skjold Musikk: aldri 401 (da logger appen ut midt i en sang).
    const album = await app.inject({ url: '/api/albums/navidrome2:al-1', headers: auth() });
    expect(album.statusCode).toBe(502);
    expect(album.json().error).toMatch(/Navidrome/);
    await app.inject({ method: 'DELETE', url: '/api/sources/navidrome2', headers: auth() });
  });
});

describe('søk og bibliotek', () => {
  it('slår sammen like sanger og velger beste kvalitet (FLAC fra Navidrome over MP3 fra Jellyfin)', async () => {
    const r = await app.inject({ url: '/api/search?q=Min%20Hemmelighet&remote=false', headers: auth() });
    const tracks = r.json().tracks as { id: string; title: string; alternatives: string[] }[];
    const hits = tracks.filter((t) => t.title === 'Min Hemmelighet');
    expect(hits).toHaveLength(1);
    expect(hits[0].id).toBe('navidrome:s-1');
    expect(hits[0].alternatives).toContain('jellyfin:j-1');
    expect(tracks.some((t) => t.id === 'plex:501')).toBe(true);
  });

  it('viser YouTube Music-treff som ikke finnes lokalt', async () => {
    const r = await app.inject({ url: '/api/search?q=Min%20Hemmelighet', headers: auth() });
    const remote = r.json().remote as { title: string }[];
    expect(ytCalls).toBeGreaterThan(0);
    expect(remote.map((x) => x.title)).toEqual(['Son Of A Preacher Man']);
  });

  it('søk på artist viser hele katalogen, med det du mangler merket', async () => {
    const r = await app.inject({ url: '/api/search?q=%C3%85se%20Wentzel', headers: auth() });
    const artist = r.json().artist;
    expect(artist.name).toBe('Åse Wentzel & Thor Raymond');
    const byTitle = (list: { title: string }[], t: string) => list.find((x) => x.title === t) as { have: boolean; localId?: string; track?: { id: string } };
    expect(byTitle(artist.albums, 'Vol. 1 (Remastered)')).toMatchObject({ have: true, localId: 'navidrome:al-1' });
    expect(byTitle(artist.albums, 'Vol. 2').have).toBe(false);
    expect(byTitle(artist.songs, 'Min Hemmelighet').have).toBe(true);
    expect(byTitle(artist.songs, 'Min Hemmelighet').track?.id).toBeTruthy();
    expect(byTitle(artist.songs, 'Ny sang').have).toBe(false);
  });

  it('artistsiden får katalogen fra YouTube Music med det du har merket', async () => {
    const search = await app.inject({ url: '/api/search?q=%C3%85se%20Wentzel&remote=false', headers: auth() });
    const local = (search.json().artists as { id: string; name: string }[]).find((a) => a.id.startsWith('navidrome:'));
    expect(local).toBeTruthy();
    const r = await app.inject({ url: `/api/artists/${encodeURIComponent(local!.id)}`, headers: auth() });
    const disc = r.json().discography;
    expect(disc.albums.find((a: { title: string }) => a.title === 'Vol. 1 (Remastered)').have).toBe(true);
    expect(disc.albums.find((a: { title: string }) => a.title === 'Vol. 2').have).toBe(false);
  });

  it('legger sanger i og tar dem ut av spillelister i Navidrome', async () => {
    const lists = (await app.inject({ url: '/api/playlists', headers: auth() })).json().playlists as { id: string; sourceId: string }[];
    const nd1 = lists.find((p) => p.sourceId === 'navidrome')!;
    const c = await app.inject({ url: `/api/playlists/containing?ids=${encodeURIComponent('navidrome:s-1')}`, headers: auth() });
    expect(c.json().containing).toContain(nd1.id);
    expect(c.json().editable).toContain(nd1.id);
    const add = await app.inject({ method: 'POST', url: `/api/playlists/${encodeURIComponent(nd1.id)}/tracks`, headers: auth(), payload: { add: ['navidrome:s-2'] } });
    expect(add.statusCode).toBe(200);
    expect(nd.calls).toContain('GET /rest/updatePlaylist');
    const created = await app.inject({ method: 'POST', url: '/api/playlists', headers: auth(), payload: { name: 'Nattlig', trackIds: ['navidrome:s-1'] } });
    expect(created.json().playlist).toMatchObject({ id: 'navidrome:pl-new', name: 'Nattlig' });
  });

  it('sanger fra YouTube Music legges i spillelista nå hvis du har dem, ellers når de er lastet ned', async () => {
    const lists = (await app.inject({ url: '/api/playlists', headers: auth() })).json().playlists as { id: string; sourceId: string }[];
    const nd1 = lists.find((p) => p.sourceId === 'navidrome')!;
    const url = `/api/playlists/${encodeURIComponent(nd1.id)}/pending`;
    const have = await app.inject({ method: 'POST', url, headers: auth(), payload: { url: 'https://music.youtube.com/watch?v=aaaaaaaaaaa', title: 'Min Hemmelighet', artist: 'Åse Wentzel' } });
    expect(have.json()).toEqual({ added: true });
    const later = await app.inject({ method: 'POST', url, headers: auth(), payload: { url: 'https://music.youtube.com/watch?v=bbbbbbbbbbb', title: 'Kommer Du Ihåg', artist: 'Lisa Nilsson' } });
    expect(later.json()).toEqual({ pending: true });
  });

  it('lagrer en toppliste som spilleliste: det du har nå, resten når det er lastet ned', async () => {
    const r = await app.inject({
      method: 'POST', url: '/api/playlists/import', headers: auth(),
      payload: { name: 'Topp 100 Norge', items: [
        { url: 'https://music.youtube.com/watch?v=aaaaaaaaaaa', title: 'Min Hemmelighet', artist: 'Åse Wentzel' },
        { url: 'https://music.youtube.com/watch?v=ccccccccccc', title: 'Ukjent Sang', artist: 'Ingen' },
      ] },
    });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ added: 1, pending: 1 });
  });

  it('Bibliotek → Artister og Album: hele biblioteket sortert A–Å, med antall', async () => {
    const ar = (await app.inject({ url: '/api/browse/artists', headers: auth() })).json().artists as { name: string }[];
    expect(ar.map((a) => a.name)).toEqual(['a-ha', 'ABBA', 'Åse Wentzel']);
    const al = (await app.inject({ url: '/api/browse/albums', headers: auth() })).json().albums as { title: string }[];
    expect(al.length).toBeGreaterThan(0);
    const counts = (await app.inject({ url: '/api/browse', headers: auth() })).json();
    expect(counts).toMatchObject({ artists: 3 });
  });

  it('Skjold-enhet krever både innlogging, riktig kode og separat engangsnøkkel', async () => {
    const url = '/api/auth/public/enhet';
    const { id, key, kode } = (await app.inject({ method: 'POST', url, payload: {} })).json();
    const poll = (k: string) => app.inject({ method: 'POST', url, payload: { id, key: k } });
    const godkjenn = (k: string, headers = {}) => app.inject({ method: 'POST', url: '/api/auth/enhet/godkjenn', headers, payload: { id, kode: k } });
    expect((await godkjenn(kode)).statusCode).toBe(401);
    expect((await godkjenn('feil', auth())).statusCode).toBe(400);
    expect((await poll(key)).json()).toEqual({ status: 'pending' });
    expect((await godkjenn(kode, auth())).json()).toEqual({ ok: true });
    expect((await godkjenn(kode, auth())).statusCode).toBe(410);
    expect((await poll(kode)).statusCode).toBe(410);
    expect((await poll(key)).json()).toMatchObject({ status: 'approved', token: expect.any(String) });
    expect((await poll(key)).statusCode).toBe(410);
  });

  it('QR-innlogging: nettleseren får en kode, mobilappen godkjenner, nettleseren blir logget inn', async () => {
    const qr = (await app.inject({ method: 'POST', url: '/api/auth/public/qr', headers: { origin: 'https://musikk.example.com' } })).json();
    expect(qr.svg).toContain('<svg');
    const poll = () => app.inject({ url: `/api/auth/public/qr/${qr.id}?k=${qr.k}` }).then((r) => r.json());
    expect((await poll()).status).toBe('pending');
    const bad = await app.inject({ method: 'POST', url: `/api/auth/qr/${qr.id}/approve`, headers: auth(), payload: { k: 'feil' } });
    expect(bad.statusCode).toBe(410);
    const ok = await app.inject({ method: 'POST', url: `/api/auth/qr/${qr.id}/approve`, headers: auth(), payload: { k: qr.k } });
    expect(ok.statusCode).toBe(200);
    const done = await poll();
    expect(done.status).toBe('approved');
    expect((await app.inject({ url: '/api/me', headers: { authorization: `Bearer ${done.token}` } })).statusCode).toBe(200);
    expect((await poll()).status).toBe('expired');
  });

  it('passkeys: innlogging gir alternativer, og krever https', async () => {
    const o = await app.inject({ method: 'POST', url: '/api/auth/public/passkey/options', headers: { origin: 'https://musikk.example.com' } });
    expect(o.json().options.rpId).toBe('musikk.example.com');
    const http = await app.inject({ method: 'POST', url: '/api/auth/public/passkey/options', headers: { origin: 'http://10.0.0.2:4747' } });
    expect(http.statusCode).toBe(400);
  });

  it('Hjem har sanger som snarveier, med det du spiller mest først', async () => {
    const r = await app.inject({ url: '/api/home', headers: auth() });
    const quick = r.json().quickTracks as { id: string; title: string }[];
    expect(quick.length).toBeGreaterThan(0);
    expect(quick[0].id).toBe('navidrome:s-1');
    expect(new Set(quick.map((t) => t.id)).size).toBe(quick.length);
    expect(Array.isArray(r.json().jumpBackIn)).toBe(true);
    expect(Array.isArray(r.json().favoriteArtists)).toBe(true);
  });

  it('henter synkronisert sangtekst fra Navidrome', async () => {
    const r = await app.inject({ url: '/api/lyrics/navidrome:s-1?artist=x&title=y', headers: auth() });
    expect(r.json().lyrics).toEqual({ synced: true, provider: 'kilde', lines: [{ startMs: 0, text: 'Første linje' }, { startMs: 4200, text: 'Andre linje' }] });
  });

  it('henter sangtekst fra LRCLIB når kilden ikke har, og husker den', async () => {
    const url = '/api/lyrics/jellyfin:j-2?artist=Inger%20Lise%20Rypdal&title=Romeo%20og%20Julie&album=I%20mitt%20liv&durationMs=180000';
    const a = await app.inject({ url, headers: auth() });
    expect(a.json().lyrics).toMatchObject({ synced: true, provider: 'lrclib', lines: [{ startMs: 1500, text: 'Romeo' }, { startMs: 3200, text: 'og Julie' }] });
    const before = lyricsCalls.length;
    await app.inject({ url, headers: auth() });
    expect(lyricsCalls.length).toBe(before);
  });

  it('går gjennom hele biblioteket etter sangtekster', async () => {
    const start = await app.inject({ method: 'POST', url: '/api/lyrics-scan', headers: auth() });
    expect(start.json().running).toBe(true);
    let st = start.json();
    for (let i = 0; i < 50 && st.running; i++) {
      await new Promise((r) => setTimeout(r, 50));
      st = (await app.inject({ url: '/api/lyrics-scan', headers: auth() })).json();
    }
    expect(st.running).toBe(false);
    expect(st.albums).toBeGreaterThan(0);
    expect(st.found).toBeGreaterThan(0);
    expect(st.stored.found).toBeGreaterThan(0);
  });

  it('henter album med prefiksede id-er', async () => {
    const r = await app.inject({ url: '/api/albums/navidrome:al-1', headers: auth() });
    expect(r.statusCode).toBe(200);
    expect(r.json().tracks[0]).toMatchObject({ id: 'navidrome:s-1', albumId: 'navidrome:al-1', quality: { lossless: true } });
  });

  it('åpner lesbare nettadresser og kontrollerer kildetilgang på nytt', async () => {
    const get = (url: string) => app.inject({ url, headers: auth() });
    const artist = await get('/api/artists/navidrome:ar-1?web=1&fast=1');
    expect(artist.json().webPath).toBe('/artist/aase-wentzel-thor-raymond');
    const album = await get('/api/albums/navidrome:al-1?web=1');
    expect(album.json().tracks[0].webPath).toBe('/artist/aase-wentzel-thor-raymond/album/vol-1/sang/min-hemmelighet');
    const a = '/api/artists/aase-wentzel-thor-raymond?fast=1';
    const b = '/api/albums/vol-1?artist=aase-wentzel-thor-raymond&web=1';
    expect((await get(a)).json().id).toBe(artist.json().id);
    expect((await get(b)).json().id).toBe(album.json().id);
    expect((await get('/api/albums/vol-1?artist=ukjent')).statusCode).toBe(404);
    const prev = db.getSetting('sourceUsers');
    try {
      db.setSetting('sourceUsers', JSON.stringify({ navidrome: [-1] }));
      expect((await get(a)).statusCode).toBe(404);
      expect((await get(b)).statusCode).toBe(404);
    } finally {
      db.setSetting('sourceUsers', prev ?? '{}');
    }
  });

  it('bygger Hjem med nylig lagt til fra alle kilder, nyeste først', async () => {
    const r = await app.inject({ url: '/api/home', headers: auth() });
    const recent = r.json().recentlyAdded as { title: string }[];
    expect(recent[0].title).toBe('I mitt liv');
    expect(r.json().playlists[0].name).toBe('Musikk');
  });

  it('gir 404 for ukjent kilde', async () => {
    const r = await app.inject({ url: '/api/albums/finnesikke:1', headers: auth() });
    expect(r.statusCode).toBe(404);
  });
});

describe('strømming og bilder', () => {
  it('videresender Range og gir 206', async () => {
    const r = await app.inject({ url: `/api/stream/navidrome:s-1?t=${token}`, headers: { range: 'bytes=10-19' } });
    expect(r.statusCode).toBe(206);
    expect(r.headers['content-range']).toBe('bytes 10-19/1000');
    expect(r.rawPayload.length).toBe(10);
    expect(r.rawPayload[0]).toBe(10);
  });

  it('strømmer fra Plex med token i header (aldri til appen)', async () => {
    const r = await app.inject({ url: `/api/stream/plex:501?t=${token}` });
    expect(r.statusCode).toBe(200);
    expect(r.rawPayload.length).toBe(1000);
    expect(JSON.stringify(r.headers)).not.toContain('plex-token');
  });

  it('Plex: id-er som ikke er tall slipper ikke inn i stien mot Plex', async () => {
    for (const id of ['plex:..%2F..%2Faccounts', 'plex:501%3Fx%3D1', 'plex:abc']) {
      expect((await app.inject({ url: `/api/albums/${id}`, headers: auth() })).statusCode).toBe(404);
      expect((await app.inject({ url: `/api/stream/${id}`, headers: auth() })).statusCode).toBe(404);
    }
    // Omslag: bare stier på Plex-serveren, ikke adresser Plex ville hentet for oss.
    const ekstern = 't' + Buffer.from('http://169.254.169.254/latest').toString('base64url');
    expect((await app.inject({ url: `/api/cover/plex:${ekstern}`, headers: auth() })).statusCode).toBe(404);
  });

  it('sikkerhetsheadere på svarene', async () => {
    const r = await app.inject({ url: `/api/cover/navidrome:al-1?size=300&t=${token}` });
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(String(r.headers['content-security-policy'])).toContain('sandbox');
  });

  it('henter omslag via proxy', async () => {
    const r = await app.inject({ url: `/api/cover/navidrome:al-1?size=300&t=${token}` });
    expect(r.statusCode).toBe(200);
    expect(r.rawPayload.subarray(4).toString()).toBe('JPEGDATA');
    expect(r.headers['cache-control']).toContain('max-age');
  });

  it('lagrer ikke en feilmelding som omslag (Navidrome svarer 200 med JSON)', async () => {
    for (let i = 0; i < 2; i++) {
      const r = await app.inject({ url: `/api/cover/navidrome:mangler-1?size=300&t=${token}` });
      expect(r.statusCode).toBe(404);
    }
  });
});

describe('avspillinger og Recap', () => {
  it('logger avspillinger, scrobbler til kilden og lager Recap', async () => {
    const year = new Date().getUTCFullYear();
    const play = (payload: object) => app.inject({ method: 'POST', url: '/api/plays', headers: auth(), payload });
    const base = { trackId: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond', album: 'Vol. 1', albumId: 'navidrome:al-1', genre: 'Visesang', durationMs: 164_000 };
    expect((await play({ ...base, playedMs: 164_000 })).json().scrobbled).toBe(true);
    await play({ ...base, playedMs: 164_000 });
    expect((await play({ ...base, trackId: 'jellyfin:j-2', title: 'Romeo og Julie', artist: 'Inger Lise Rypdal', playedMs: 10_000 })).json().scrobbled).toBe(false);
    await new Promise((r) => setTimeout(r, 50));
    expect(nd.calls.filter((c) => c === 'GET /rest/scrobble').length).toBe(2);

    const r = await app.inject({ url: `/api/recap/${year}`, headers: auth() });
    const recap = r.json();
    expect(recap.plays).toBe(3);
    expect(recap.minutes).toBe(6);
    expect(recap.topTracks[0]).toMatchObject({ title: 'Min Hemmelighet', plays: 2 });
    expect(recap.topArtists[0].name).toBe('Åse Wentzel & Thor Raymond');
    expect(recap.topGenre).toBe('Visesang');
    expect(recap.biggestDay.minutes).toBe(6);
    expect(recap.topPercent).toBeNull(); // alene på serveren
    expect(recap.halves.length).toBe(1);
    expect(recap.halves[0].artist).toBe('Åse Wentzel & Thor Raymond');
    expect(recap.bySource.map((s: { sourceId: string }) => s.sourceId)).toEqual(['navidrome', 'jellyfin']);
    // Musikkalder: for lite lytting her, men året er fylt inn fra albumet i Navidrome (1979).
    expect(recap.musicAge).toMatchObject({ forLiteData: true });
    expect(db.albumYear('navidrome:al-1')).toBe(1979);
    const hist = (await app.inject({ url: '/api/history?limit=2', headers: auth() })).json().items;
    expect(hist.length).toBe(2);
    expect(hist[0].track.title).toBe('Romeo og Julie');

    // Månedlig Recap: denne måneden har alt, forrige måned (samme år) ingenting.
    const m = new Date().getUTCMonth() + 1;
    const month = (await app.inject({ url: `/api/recap/${year}/${m}`, headers: auth() })).json();
    expect(month).toMatchObject({ month: m, plays: 3, halves: [] });
    expect(month.topTracks[0].title).toBe('Min Hemmelighet');
    if (m > 1) expect((await app.inject({ url: `/api/recap/${year}/${m - 1}`, headers: auth() })).json().plays).toBe(0);
    expect((await app.inject({ url: `/api/recap/${year}/13`, headers: auth() })).statusCode).toBe(400);
    // Året appen sender med, lagres.
    await play({ ...base, trackId: 'navidrome:s-9', title: 'Med år', albumId: undefined, year: 1999, playedMs: 1000 });
    expect((db.sql.prepare("SELECT year FROM plays WHERE title = 'Med år'").get() as { year: number }).year).toBe(1999);
    await play({ ...base, trackId: 'navidrome:s-9', title: 'Rart år', albumId: undefined, year: 0, playedMs: 1000 });
    expect((db.sql.prepare("SELECT year FROM plays WHERE title = 'Rart år'").get() as { year: number | null }).year).toBeNull();

  });
});

describe('Yubal', () => {
  it('avviser lenker som ikke er YouTube', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/yubal/jobs', headers: auth(), payload: { url: 'https://example.com/x' } });
    expect(r.statusCode).toBe(400);
  });

  it('lager jobb, viser den, og ber Navidrome skanne når den er ferdig', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/yubal/jobs', headers: auth(), payload: { url: 'https://music.youtube.com/playlist?list=OLAK5uy_x', title: 'Dusty in Memphis', artist: 'Dusty Springfield', kind: 'album' } });
    expect(r.statusCode).toBe(201);
    const list = await app.inject({ url: '/api/yubal', headers: auth() });
    expect(list.json()).toMatchObject({ configured: true, online: true });
    expect(list.json().jobs).toHaveLength(1);
    expect(nd.calls).not.toContain('GET /rest/startScan');

    yubal.jobs[0].status = 'completed';
    await app.inject({ url: '/api/yubal', headers: auth() });
    expect(nd.calls).toContain('GET /rest/startScan');

    const recap = await app.inject({ url: `/api/recap/${new Date().getUTCFullYear()}`, headers: auth() });
    expect(recap.json().yubal).toMatchObject({ albums: 1, first: { title: 'Dusty in Memphis' } });
  });

  it('finner ferdige nedlastinger i biblioteket, så de kan spilles', async () => {
    const nå = new Date().toISOString();
    yubal.jobs.push(
      // Én sang (fra Yubal: «Topic»-kanal og tittel med parentes).
      { id: 'sang-1', url: 'https://music.youtube.com/watch?v=abcdefghijk', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Min Hemmelighet (Remastered)', artist: 'Åse Wentzel', kind: 'track', track_count: 1 } },
      // Et album: hele albumet i rekkefølge.
      { id: 'album-1', url: 'https://music.youtube.com/playlist?list=OLAK5uy_vol1', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', kind: 'album', track_count: 12 } },
      // Ikke skannet inn ennå.
      { id: 'sang-2', url: 'https://music.youtube.com/watch?v=zzzzzzzzzzz', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Finnes ikke', artist: 'Ingen', kind: 'track' } },
      // Ferdig for lenge siden, og fortsatt ikke i biblioteket.
      { id: 'sang-3', url: 'https://music.youtube.com/watch?v=yyyyyyyyyyy', status: 'completed', progress: 100, completed_at: '2026-01-01T00:00:00Z', content_info: { title: 'Borte', artist: 'Ingen', kind: 'track' } },
      { id: 'pågår', url: 'https://music.youtube.com/watch?v=xxxxxxxxxxx', status: 'downloading', progress: 40, content_info: { title: 'Mormor', artist: 'Odd Børretzen', kind: 'track' } },
    );
    const r = await app.inject({ url: '/api/yubal', headers: auth() });
    const jobs = r.json().jobs as { id: string; library?: { state: string; tracks?: { id: string }[]; albumId?: string } }[];
    const av = (id: string) => jobs.find((j) => j.id === id)!.library;
    expect(av('sang-1')).toMatchObject({ state: 'ready', kind: 'song', tracks: [{ id: 'navidrome:s-1' }], albumId: 'navidrome:al-1' });
    expect(av('album-1')).toMatchObject({ state: 'ready', kind: 'album', albumId: 'navidrome:al-1', tracks: [{ id: 'navidrome:s-1' }] });
    expect(av('sang-2')).toEqual({ state: 'scanning' });
    expect(av('sang-3')).toEqual({ state: 'missing' });
    expect(av('pågår')).toBeUndefined();
    yubal.jobs.splice(1);
  });
});

describe('flere brukere', () => {
  let anneToken = '';
  const as = (t: string) => ({ authorization: `Bearer ${t}` });

  it('admin logger inn med brukernavn og ser seg selv', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'ADMIN', password: 'klang' } });
    expect(r.statusCode).toBe(200);
    expect(r.json().user).toMatchObject({ username: 'admin', role: 'admin' });
    const me = await app.inject({ url: '/api/me', headers: auth() });
    expect(me.json().role).toBe('admin');
  });

  it('admin lager en vanlig bruker som deler samme kilder', async () => {
    const weak = await app.inject({ method: 'POST', url: '/api/users', headers: auth(), payload: { username: 'anne', password: 'kort' } });
    expect(weak.statusCode).toBe(400);
    const r = await app.inject({ method: 'POST', url: '/api/users', headers: auth(), payload: { username: 'anne', password: 'anne-passord', displayName: 'Anne' } });
    expect(r.statusCode).toBe(201);
    expect(r.json().user.role).toBe('user');
    const dup = await app.inject({ method: 'POST', url: '/api/users', headers: auth(), payload: { username: 'Anne', password: 'anne-passord' } });
    expect(dup.statusCode).toBe(409);

    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: 'anne', password: 'anne-passord' } });
    anneToken = login.json().token;
    const album = await app.inject({ url: '/api/albums/navidrome:al-1', headers: as(anneToken) });
    expect(album.statusCode).toBe(200);
    expect(album.json().tracks.length).toBeGreaterThan(0);
  });

  it('skiller søk per konto og avviser overskriving fra en utdatert klient', async () => {
    const url = '/api/me/recent-searches';
    const headers = as(anneToken);
    const put = (payload: object) => app.inject({ method: 'PUT', url, headers, payload });
    const get = async () => (await app.inject({ url, headers })).json();
    expect((await put({ queries: ['Jazz'] })).statusCode).toBe(200);
    const baseAt = (await get()).at;
    expect((await put({ baseAt, queries: ['Pop', 'Jazz'] })).statusCode).toBe(200);
    expect((await put({ baseAt, queries: ['Rock'] })).statusCode).toBe(409);
    expect((await get()).queries).toEqual(['Pop', 'Jazz']);
    expect((await app.inject({ url, headers: auth() })).json().queries).toEqual([]);
    expect((await put({ baseAt: (await get()).at, queries: [], items: [] })).statusCode).toBe(200);
    expect((await get()).queries).toEqual([]);
  });

  it('vanlige brukere kan ikke endre kilder, innstillinger eller brukere', async () => {
    const h = as(anneToken);
    expect((await app.inject({ method: 'POST', url: '/api/sources', headers: h, payload: { kind: 'navidrome', url: nd.url } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: '/api/settings', headers: h, payload: {} })).statusCode).toBe(403);
    expect((await app.inject({ url: '/api/users', headers: h })).statusCode).toBe(403);
  });

  it('favoritter og Recap er personlige', async () => {
    const h = as(anneToken);
    const track = { id: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond' };
    expect((await app.inject({ method: 'POST', url: '/api/star', headers: h, payload: { id: track.id, on: true, track } })).statusCode).toBe(200);
    const fav = await app.inject({ url: '/api/favorites', headers: h });
    expect(fav.json().tracks.map((t: { id: string }) => t.id)).toEqual(['navidrome:s-1']);
    const album = await app.inject({ url: '/api/albums/navidrome:al-1', headers: h });
    expect(album.json().tracks.find((t: { id: string }) => t.id === 'navidrome:s-1').starred).toBe(true);

    const recap = await app.inject({ url: `/api/recap/${new Date().getUTCFullYear()}`, headers: h });
    expect(recap.json().plays).toBe(0);
  });

  it('gjenkjenner en sang fra et opptak', async () => {
    const hit = await app.inject({ method: 'POST', url: '/api/recognize', headers: { ...auth(), 'content-type': 'audio/webm' }, payload: Buffer.alloc(8000, 1) });
    expect(hit.statusCode).toBe(200);
    expect(hit.json().match).toMatchObject({ title: 'Min Hemmelighet' });
    const miss = await app.inject({ method: 'POST', url: '/api/recognize', headers: { ...auth(), 'content-type': 'audio/mp4' }, payload: Buffer.alloc(3000, 1) });
    expect(miss.json().match).toBeNull();
    const empty = await app.inject({ method: 'POST', url: '/api/recognize', headers: { ...auth(), 'content-type': 'audio/mp4' }, payload: Buffer.alloc(10) });
    expect(empty.statusCode).toBe(400);
  });

  it('søk viser offentlige YouTube Music-spillelister, og spillelisten merker det du har', async () => {
    const r = await app.inject({ url: '/api/search?q=jul', headers: auth() });
    expect(r.json().playlists[0]).toMatchObject({ id: 'PLjul123456', title: 'Julelåter' });
    const p = await app.inject({ url: '/api/yt/playlist/PLjul123456', headers: auth() });
    expect(p.statusCode).toBe(200);
    const items = p.json().items as { title: string; have?: boolean; track?: { id: string } }[];
    expect(items.find((x) => x.title === 'Min Hemmelighet')?.have).toBe(true);
    expect(items.find((x) => x.title === 'Last Christmas')?.have).toBeUndefined();
  });

  it('sletter bare en bekreftet spilleliste som tilhører brukeren', async () => {
    const slett = (id: string, headers = auth()) => app.inject({
      method: 'DELETE', url: '/api/playlists/' + encodeURIComponent(id), headers,
    });
    const antall = () => nd.calls.filter(c => c === 'GET /rest/deletePlaylist').length;
    const før = antall();
    expect((await slett('navidrome:pl-1', as(anneToken))).statusCode).toBe(404);
    expect((await slett('navidrome:s-1')).statusCode).toBe(404);
    expect(antall()).toBe(før);
    expect((await slett('navidrome:pl-1')).statusCode).toBe(200);
    expect(antall()).toBe(før + 1);
  });

  it('spillelister er personlige, og kilder kan begrenses til enkelte brukere', async () => {
    const h = as(anneToken);
    // Spillelister fra før (uten eier) hører til admin.
    const mine = (await app.inject({ url: '/api/playlists', headers: h })).json().playlists as { id: string }[];
    expect(mine).toHaveLength(0);
    const adminLists = (await app.inject({ url: '/api/playlists', headers: auth() })).json().playlists as { id: string }[];
    expect(adminLists.length).toBeGreaterThan(0);
    expect((await app.inject({ url: `/api/playlists/${encodeURIComponent(adminLists[0].id)}`, headers: h })).statusCode).toBe(404);
    // Forslagene til en annens liste røper også innholdet: 404.
    expect((await app.inject({ url: `/api/playlists/${encodeURIComponent(adminLists[0].id)}/suggestions`, headers: h })).statusCode).toBe(404);

    // Jellyfin bare for admin: Anne ser ikke lenger sanger derfra.
    const patch = await app.inject({ method: 'PATCH', url: '/api/sources/jellyfin', headers: auth(), payload: { users: [1] } });
    expect(patch.json().source.users).toEqual([1]);
    const srcs = (await app.inject({ url: '/api/sources', headers: h })).json().sources as { id: string }[];
    expect(srcs.map((x) => x.id)).not.toContain('jellyfin');
    const status = (await app.inject({ url: '/api/sources/status', headers: h })).json().status as { id: string }[];
    expect(status.map((x) => x.id)).not.toContain('jellyfin');
    const r = await app.inject({ url: '/api/search?q=Min%20Hemmelighet&remote=false', headers: h });
    const hit = (r.json().tracks as { title: string; alternatives?: string[] }[]).find((t) => t.title === 'Min Hemmelighet')!;
    expect(hit.alternatives ?? []).not.toContain('jellyfin:j-1');
    const adminHit = (await app.inject({ url: '/api/search?q=Min%20Hemmelighet&remote=false', headers: auth() })).json().tracks.find((t: { title: string }) => t.title === 'Min Hemmelighet');
    expect(adminHit.alternatives).toContain('jellyfin:j-1');
    // Direkte med id-en (strøm, omslag, deling) gir heller ikke tilgang til kilden.
    expect((await app.inject({ url: '/api/stream/jellyfin:j-1', headers: h })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/cover/jellyfin:j-1', headers: h })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/share', headers: h, payload: { kind: 'playlist', title: 'x', coverId: 'jellyfin:j-1' } })).statusCode).toBe(404);
    expect((await app.inject({ url: '/api/stream/jellyfin:j-1', headers: auth() })).statusCode).not.toBe(404);
    await app.inject({ method: 'PATCH', url: '/api/sources/jellyfin', headers: auth(), payload: { users: [] } });
  });

  it('nytt passord logger ut gamle økter', async () => {
    const bad = await app.inject({ method: 'POST', url: '/api/me/password', headers: as(anneToken), payload: { current: 'feil', password: 'nytt-passord' } });
    expect(bad.statusCode).toBe(400);
    const r = await app.inject({ method: 'POST', url: '/api/me/password', headers: as(anneToken), payload: { current: 'anne-passord', password: 'nytt-passord' } });
    expect(r.statusCode).toBe(200);
    expect((await app.inject({ url: '/api/me', headers: as(anneToken) })).statusCode).toBe(401);
    anneToken = r.json().token;
    expect((await app.inject({ url: '/api/me', headers: as(anneToken) })).statusCode).toBe(200);
  });

  it('siste admin kan ikke fjernes, og admin kan slette brukere', async () => {
    const users = (await app.inject({ url: '/api/users', headers: auth() })).json().users as { id: number; username: string }[];
    const admin = users.find((u) => u.username === 'admin')!;
    const anne = users.find((u) => u.username === 'anne')!;
    expect((await app.inject({ method: 'PATCH', url: `/api/users/${admin.id}`, headers: auth(), payload: { role: 'user' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: `/api/users/${admin.id}`, headers: auth() })).statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: `/api/users/${anne.id}`, headers: auth() })).statusCode).toBe(204);
    expect((await app.inject({ url: '/api/me', headers: as(anneToken) })).statusCode).toBe(401);
  });

  it('kan endre eget navn og brukernavn, og innloggingen til en kilde', async () => {
    const r = await app.inject({ method: 'PATCH', url: '/api/me', headers: auth(), payload: { displayName: 'Ola' } });
    expect(r.json().displayName).toBe('Ola');
    const bad = await app.inject({ method: 'PATCH', url: '/api/me', headers: auth(), payload: { username: 'a' } });
    expect(bad.statusCode).toBe(400);
    const src = (await app.inject({ url: '/api/sources', headers: auth() })).json().sources.find((x: { kind: string }) => x.kind === 'navidrome');
    const wrong = await app.inject({ method: 'PATCH', url: `/api/sources/${src.id}`, headers: auth(), payload: { password: 'feil-passord' } });
    expect(wrong.json().status.ok).toBe(false);
    const right = await app.inject({ method: 'PATCH', url: `/api/sources/${src.id}`, headers: auth(), payload: { password: 'hemmelig' } });
    expect(right.json().status.ok).toBe(true);
  });

  it('endret KLANG_PASSWORD i .env gjelder ved neste oppstart', async () => {
    const { ensureAdmin } = await import('../src/app.js');
    const db = new Db(':memory:');
    const cfg = { port: 0, host: '', dataDir: ':memory:', password: 'første-passord', adminUser: 'lytter', ytmusicSearch: false };
    ensureAdmin(db, cfg);
    const { verifyPassword } = await import('../src/auth.js');
    expect(verifyPassword(db.getUserByName('lytter')!.password_hash, 'første-passord')).toBe(true);
    ensureAdmin(db, { ...cfg, password: 'mitt-eget' });
    expect(verifyPassword(db.getUserByName('lytter')!.password_hash, 'mitt-eget')).toBe(true);
  });
});

describe('normalize', () => {
  it('ser bort fra aksenter, æøå, «Remastered» og tegnsetting', () => {
    expect(normalize('Åse Wentzel & Thor Raymond')).toBe(normalize('ase wentzel and thor raymond'));
    expect(normalize('Min Hemmelighet (2019 Remastered)')).toBe('min hemmelighet');
    expect(normalize('Børretzen')).toBe('borretzen');
  });
});

describe('sangtekst-hjelpere', () => {
  it('leser LRC med flere tidsstempler og metadata', () => {
    expect(parseLrc('[ar:Noen]\n[00:10.00][00:20.5]Refreng\n[00:05.123]Start')).toEqual([
      { startMs: 5123, text: 'Start' }, { startMs: 10000, text: 'Refreng' }, { startMs: 20500, text: 'Refreng' },
    ]);
  });
  it('samme sang i flere utgaver får samme nøkkel', () => {
    expect(lyricsKey('Åse Wentzel & Thor Raymond', 'Min Hemmelighet (2019 Remaster)')).toBe(lyricsKey('Åse Wentzel', 'Min hemmelighet'));
  });
});

describe('podkaster', () => {
  it('søker, åpner feed, abonnerer og husker hvor langt du har hørt', async () => {
    const found = (await app.inject({ url: '/api/podcasts/search?q=klang', headers: auth() })).json();
    expect(found.shows[0]).toMatchObject({ title: 'Klangpodden', feedUrl: 'https://pod.example/feed.xml' });

    const feedUrl = encodeURIComponent('https://pod.example/feed.xml');
    const feed = (await app.inject({ url: `/api/podcasts/feed?url=${feedUrl}`, headers: auth() })).json();
    expect(feed.subscribed).toBe(false);
    expect(feed.description).toBe('Om musikk & lyd');
    expect(feed.episodes.map((e: { guid: string }) => e.guid)).toEqual(['ep-2', 'ep-1']);
    expect(feed.episodes[1].durationSec).toBe(3723);

    expect((await app.inject({ method: 'POST', url: '/api/podcasts', headers: auth(), payload: { feedUrl: 'https://pod.example/feed.xml' } })).statusCode).toBe(200);
    await app.inject({ method: 'PUT', url: '/api/podcasts/progress', headers: auth(), payload: { guid: 'ep-1', feedUrl: 'https://pod.example/feed.xml', positionSec: 600, durationSec: 3723 } });
    await app.inject({ method: 'PUT', url: '/api/podcasts/progress', headers: auth(), payload: { guid: 'ep-2', feedUrl: 'https://pod.example/feed.xml', positionSec: 1790, durationSec: 1800 } });

    const mine = (await app.inject({ url: '/api/podcasts', headers: auth() })).json();
    expect(mine.shows[0]).toMatchObject({ title: 'Klangpodden', unplayed: 1 });
    expect(mine.inProgress[0]).toMatchObject({ guid: 'ep-1', progress: { positionSec: 600 } });
    expect(mine.latest.map((e: { guid: string }) => e.guid)).toEqual(['ep-1']);

    await app.inject({ method: 'DELETE', url: `/api/podcasts?url=${feedUrl}`, headers: auth() });
    expect((await app.inject({ url: '/api/podcasts', headers: auth() })).json().shows).toEqual([]);
  });
});

describe('Podme', () => {
  it('avviser feil passord', async () => {
    const r = await app.inject({ method: 'PUT', url: '/api/podme', headers: auth(), payload: { email: 'lytter@example.org', password: 'feil' } });
    expect(r.statusCode).toBe(424);
    expect(r.json().error).toMatch(/avviste/);
  });

  it('logger inn, viser podkastene og premium-episodene, og spiller via serveren', async () => {
    const r = await app.inject({ method: 'PUT', url: '/api/podme', headers: auth(), payload: { email: 'lytter@example.org', password: 'podmepass' } });
    expect(r.json()).toMatchObject({ ok: true, username: 'lytter@example.org', subscriptions: 1 });

    const mine = (await app.inject({ url: '/api/podcasts', headers: auth() })).json();
    expect(mine.shows[0]).toMatchObject({ feedUrl: 'podme:7', title: 'Premium-podden', provider: 'podme' });
    expect(mine.inProgress[0]).toMatchObject({ guid: 'podme-55', show: 'Premium-podden', progress: { positionSec: 300 } });

    const found = (await app.inject({ url: '/api/podcasts/search?q=premium', headers: auth() })).json();
    expect(found.shows[0].feedUrl).toBe('podme:7');

    const feed = (await app.inject({ url: '/api/podcasts/feed?url=podme%3A7', headers: auth() })).json();
    expect(feed).toMatchObject({ title: 'Premium-podden', subscribed: true });
    expect(feed.episodes[0]).toMatchObject({ guid: 'podme-55', durationSec: 2530, audioUrl: '/api/podme/stream/55' });
    expect(feed.progress['podme-55'].positionSec).toBe(300);

    const audio = await app.inject({ url: `/api/podme/stream/55?t=${token}` });
    expect(audio.statusCode).toBe(200);
    expect(audio.body).toBe('MP4AUDIO');
    expect(audio.headers['content-disposition']).toBe('attachment; filename="podme-55.m4a"');

    await app.inject({ method: 'PUT', url: '/api/podcasts/progress', headers: auth(), payload: { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 900, durationSec: 2530 } });
    await new Promise((res) => setTimeout(res, 20));
    expect(podmeCalls).toContain('POST /mobile/api/v3/episodes/player-update');
    // Innloggingen gjenbrukes: bare én runde mot Schibsted.
    expect(podmeCalls.filter((c) => c === 'POST /oauth/token').length).toBe(1);
  });

  it('husker det du har hørt her, selv om Podme har en eldre plass', async () => {
    // Forrige test hørte til 900 s; Podme svarer fortsatt 300 (uten tidspunkt).
    const feed = (await app.inject({ url: '/api/podcasts/feed?url=podme%3A7', headers: auth() })).json();
    expect(feed.progress['podme-55'].positionSec).toBe(900);
    const home = (await app.inject({ url: '/api/podcasts', headers: auth() })).json();
    expect(home.inProgress.find((e: { guid: string }) => e.guid === 'podme-55').progress.positionSec).toBe(900);
  });

  it('sender fremdriften på nytt når Podme ikke svarte', async () => {
    podmeState.failUpdate = true;
    await app.inject({ method: 'PUT', url: '/api/podcasts/progress', headers: auth(), payload: { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 1200, durationSec: 2530 } });
    await new Promise((res) => setTimeout(res, 20));
    expect(db.unsyncedPodcastProgress(1, 'podme:').map((p) => p.guid)).toEqual(['podme-55']);
    podmeState.failUpdate = false;
    podmeState.updates.length = 0;
    // Neste gang podkastene åpnes, sendes den.
    await app.inject({ url: '/api/podcasts', headers: auth() });
    expect(podmeState.updates).toEqual([{ episodeId: 55, currentSpotSec: 1200, playMode: null, playAction: null }]);
    expect(db.unsyncedPodcastProgress(1, 'podme:')).toEqual([]);
  });

  it('tar inn det du har hørt i Podme-appen (nyere enn her)', async () => {
    podmeState.ep55 = { currentSpotSec: 2000, hasPlayed: true, playInfoUpdatedAt: new Date(Date.now() + 60_000).toISOString() };
    const home = (await app.inject({ url: '/api/podcasts', headers: auth() })).json();
    expect(home.inProgress.find((e: { guid: string }) => e.guid === 'podme-55').progress.positionSec).toBe(2000);
    const feed = (await app.inject({ url: '/api/podcasts/feed?url=podme%3A7', headers: auth() })).json();
    expect(feed.progress['podme-55']).toMatchObject({ positionSec: 2000, completed: false });

    // Hørt ferdig i Podme-appen: ute av «Fortsett å lytte» og «Nytt».
    podmeState.ep55 = { currentSpotSec: 0, hasPlayed: true, hasCompleted: true, playInfoUpdatedAt: new Date(Date.now() + 120_000).toISOString() };
    const sync = (await app.inject({ method: 'POST', url: '/api/podme/sync', headers: auth() })).json();
    expect(sync).toMatchObject({ ok: true, pushed: 0 });
    expect(sync.imported).toBeGreaterThan(0);
    const after = (await app.inject({ url: '/api/podcasts', headers: auth() })).json();
    expect(after.inProgress.some((e: { guid: string }) => e.guid === 'podme-55')).toBe(false);
    expect(after.latest.some((e: { guid: string }) => e.guid === 'podme-55')).toBe(false);
    expect(db.podcastProgress(1, 'podme:7')['podme-55']).toMatchObject({ completed: true, positionSec: 2530 });
    podmeState.ep55 = {};
  });
  it('deler Podme per bruker uten å dele kontoen, følgerlisten eller fremdriften', async () => {
    const login = { username: 'lytter', password: 'lytter-passord' };
    const user = (await app.inject({ method: 'POST', url: '/api/users', headers: auth(), payload: login })).json().user;
    const session = (await app.inject({ method: 'POST', url: '/api/auth/login', payload: login })).json();
    const headers = { authorization: `Bearer ${session.token}` };
    const email = 'lytter@example.org';
    const connect = (email: string) => app.inject({ method: 'PUT', url: '/api/podme', headers: auth(), payload: { email, password: 'podmepass' } });
    await connect(email);
    const access = (enabled: boolean, h = auth()) => app.inject({ method: 'PUT', url: '/api/podme/access/' + user.id, headers: h, payload: { enabled, email } });
    const get = (url: string) => app.inject({ url, headers });
    const stream = '/api/podme/stream/55';
    const show = '/api/podcasts/feed?url=podme%3A7';
    const progress = { guid: 'podme-55', feedUrl: 'podme:7', positionSec: 87, durationSec: 2530 };
    expect((await get(stream)).statusCode).toBe(404);
    expect((await access(true, headers)).statusCode).toBe(403);
    expect((await access(true)).statusCode).toBe(200);
    expect((await app.inject({ url: '/api/podme', headers: auth() })).json().users).toContainEqual(expect.objectContaining({ id: user.id, enabled: true }));
    expect((await get('/api/podme')).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/podme/sync', headers })).statusCode).toBe(403);
    expect((await get('/api/skjold/enhet/podme')).json()).toEqual({ configured: false });
    const start = podmeCalls.length;
    expect((await get('/api/podcasts')).json()).toMatchObject({ podmeShared: true, shows: [], inProgress: [] });
    expect((await get('/api/podcasts/search?q=premium')).json().shows[0].feedUrl).toBe('podme:7');
    expect((await get(show)).json()).toMatchObject({ subscribed: false, progress: {} });
    expect((await get(stream)).body).toBe('MP4AUDIO');
    const before = db.podcastProgress(1, 'podme:7');
    expect((await app.inject({ method: 'POST', url: '/api/podcasts', headers, payload: { feedUrl: 'podme:7' } })).statusCode).toBe(200);
    expect((await get('/api/podcasts')).json().latest[0].progress).toBeNull();
    await app.inject({ method: 'PUT', url: '/api/podcasts/progress', headers, payload: progress });
    expect((await get(show)).json()).toMatchObject({ subscribed: true, progress: { 'podme-55': { positionSec: 87 } } });
    expect((await get('/api/podcasts')).json().inProgress[0].progress.positionSec).toBe(87);
    expect(db.podcastProgress(1, 'podme:7')).toEqual(before);
    expect(db.unsyncedPodcastProgress(user.id, 'podme:')).toEqual([]);
    expect(podmeCalls.slice(start).filter((x) => /player-update|mypodcasts|continue|episodes\/feed|follow/.test(x))).toEqual([]);
    await access(false);
    expect((await get(stream)).statusCode).toBe(404);
    expect((await get(show)).statusCode).toBe(404);
    expect((await get('/api/podcasts')).json().shows).toEqual([]);
    await access(true);
    await app.inject({ method: 'DELETE', url: '/api/podcasts?url=podme%3A7', headers });
    expect((await get(show)).json().subscribed).toBe(false);
    await connect('ny@example.no');
    expect((await get(stream)).statusCode).toBe(404);
    expect((await access(true)).statusCode).toBe(409);
    await connect(email);
    await access(true);
    await app.inject({ method: 'DELETE', url: '/api/podme', headers: auth() });
    expect(db.hasPodmeAccess(user.id)).toBe(false);
    db.deleteUser(user.id);
  });

});

describe('spilletall på artistsiden', () => {
  it('leser månedlige lyttere og avspillinger fra YouTube Music', () => {
    const raw = {
      header: { musicImmersiveHeaderRenderer: { title: { runs: [{ text: 'Adele' }] }, monthlyListenerCount: { runs: [{ text: '42,1 mill. månedlige lyttere' }] } } },
      contents: { x: [{ musicShelfRenderer: { contents: [
        { musicResponsiveListItemRenderer: { playlistItemData: { videoId: 'v1' }, flexColumns: [
          { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Hello' }] } } },
          { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Adele' }] } } },
          { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: '1,9 mrd. avspillinger' }] } } },
        ] } },
      ] } }] },
    };
    const st = parseArtistStats(raw);
    expect(st.audience).toBe('42,1 mill. månedlige lyttere');
    expect(st.plays.get('v1')).toBe('1,9 mrd. avspillinger');
  });

  it('viser hvor mye du har hørt på artisten', async () => {
    for (let i = 0; i < 3; i++) {
      await app.inject({ method: 'POST', url: '/api/plays', headers: auth(), payload: { trackId: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond', durationMs: 164000, playedMs: 120000 } });
    }
    const r = (await app.inject({ url: '/api/artists/navidrome:ar-1', headers: auth() })).json();
    expect(r.listening.plays).toBeGreaterThanOrEqual(3);
    expect(r.listening.tracks['min hemmelighet']).toBeGreaterThanOrEqual(3);
  });
});

describe('nedlasting i valgt kvalitet', () => {
  it('ber kilden om mp3 i valgt bitrate og gir filen et eget navn', async () => {
    const r = await app.inject({ url: `/api/stream/navidrome:s-1?t=${token}&maxBitRate=192&format=mp3&dl=1` });
    expect(r.statusCode).toBe(200);
    expect(String(r.headers['content-disposition'])).toMatch(/klang-[0-9a-f]{20}-192\./);
  });
});

describe('start miks', () => {
  it('gir lignende sanger uten sangen selv', async () => {
    const r = await app.inject({ url: '/api/mix/navidrome:s-1?artist=%C3%85se%20Wentzel&genre=Visesang', headers: auth() });
    expect(r.statusCode).toBe(200);
    expect(r.json().tracks.every((t: { id: string }) => t.id !== 'navidrome:s-1')).toBe(true);
    // Hvert forslag har en kort norsk grunn, og samme artist kommer ikke to ganger på rad.
    const tracks = r.json().tracks as { artist: string; reason?: string }[];
    expect(tracks.every((t) => typeof t.reason === 'string' && t.reason.length > 0)).toBe(true);
    const artister = new Set(tracks.map((t) => t.artist));
    if (artister.size > 1) expect(tracks[1].artist).not.toBe(tracks[0].artist);
  });

  it('«Ikke interessert» fjerner sangen fra miksen', async () => {
    const url = '/api/mix/navidrome:s-1?artist=%C3%85se%20Wentzel&genre=Visesang';
    const before = (await app.inject({ url, headers: auth() })).json().tracks as { title: string; artist: string }[];
    expect(before.length).toBeGreaterThan(0);
    const t = before[0];
    await app.inject({ method: 'POST', url: '/api/dislikes', headers: auth(), payload: { title: t.title, artist: t.artist } });
    const after = (await app.inject({ url, headers: auth() })).json().tracks as { title: string; artist: string }[];
    expect(after.some((x) => x.title === t.title && x.artist === t.artist)).toBe(false);
    expect((await app.inject({ url: '/api/dislikes', headers: auth() })).json().dislikes[0].title).toBe(t.title);
    await app.inject({ method: 'POST', url: '/api/dislikes', headers: auth(), payload: { title: t.title, artist: t.artist, on: false } });
    expect((await app.inject({ url: '/api/dislikes', headers: auth() })).json().dislikes).toEqual([]);
  });
});

describe('avspillingsenheter', () => {
  it('finner Squeezebox, Skjold og Røst via Lyrion og spiller køen der', async () => {
    // Ingen Lyrion funnet: tom liste og en feiltekst med råd (network_mode: host eller skriv inn adressen).
    const ingen = (await app.inject({ url: '/api/outputs', headers: auth() })).json();
    expect(ingen).toMatchObject({ configured: false, outputs: [] });
    expect(ingen.error).toMatch(/network_mode: host/);
    const set = await app.inject({ method: 'PUT', url: '/api/outputs/settings', headers: auth(), payload: { lmsUrl: 'lms.lan', skjoldHosts: '10.0.0.5', streamBase: 'http://klang.lan:4747' } });
    expect(set.json()).toMatchObject({ ok: true, players: 3, skjold: 2 });

    const outs = (await app.inject({ url: '/api/outputs', headers: auth() })).json().outputs;
    expect(outs).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: 'lms:aa:bb:cc:00:00:01', name: 'Pultforsterker', kind: 'skjold', product: 's1' }),
      expect.objectContaining({ name: 'Kjøkken', kind: 'squeezebox', model: 'Squeezebox Radio', playing: true }),
      expect.objectContaining({ name: 'Røst Stue', kind: 'skjold', product: 'rost' }),
    ]));

    lmsCalls.length = 0;
    const play = await app.inject({ method: 'POST', url: '/api/outputs/lms:aa:bb:cc:00:00:01/play', headers: auth(), payload: { tracks: [{ id: 'navidrome:s-1', title: 'Min Hemmelighet', artist: 'Åse' }, { id: 'jellyfin:j-2', title: 'Romeo og Julie' }], index: 1 } });
    expect(play.statusCode).toBe(200);
    // Først huskes det spilleren holdt på med (radioen o.l.), så starter sangen du står på (index 1).
    const spillerKall = lmsCalls.filter((c) => c[0] === 'aa:bb:cc:00:00:01');
    expect(spillerKall[0]!.slice(0, 2)).toEqual(['aa:bb:cc:00:00:01', 'status']);
    expect(spillerKall[1]!.slice(0, 3)).toEqual(['aa:bb:cc:00:00:01', 'playlist', 'save']);
    const playCall = lmsCalls.find((c) => c[1] === 'playlist' && c[2] === 'play')!;
    // Lyrion får et lydtoken, ikke innloggingsnøkkelen: det gir lyd, men ikke resten av kontoen.
    const m = /^http:\/\/klang\.lan:4747\/api\/stream\/jellyfin%3Aj-2\?t=([^&]+)&lms=1$/.exec(playCall[3]);
    expect(m).not.toBeNull();
    const lydToken = decodeURIComponent(m![1]!);
    expect(lydToken).not.toBe(token);
    expect((await app.inject({ url: `/api/stream/navidrome:s-1?t=${encodeURIComponent(lydToken)}` })).statusCode).toBe(200);
    expect((await app.inject({ url: `/api/me?t=${encodeURIComponent(lydToken)}` })).statusCode).toBe(401);
    expect((await app.inject({ url: '/api/users', headers: { authorization: `Bearer ${lydToken}` } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/skjold/enhet', headers: { authorization: `Bearer ${lydToken}` }, payload: {} })).statusCode).toBe(401);
    expect(play.json().base).toBe(1);

    await app.inject({ method: 'POST', url: '/api/outputs/lms:aa:bb:cc:00:00:01/control', headers: auth(), payload: { action: 'volume', value: 55 } });
    expect(lmsCalls.at(-1)).toEqual(['aa:bb:cc:00:00:01', 'mixer', 'volume', '55']);
    const st = (await app.inject({ url: '/api/outputs/lms:aa:bb:cc:00:00:01/status', headers: auth() })).json();
    expect(st).toMatchObject({ playing: true, positionSec: 12.5, durationSec: 200, index: 1, volume: 40 });

    // Slutt å caste: stopp, og gå tilbake til det spilleren spilte før (den spilte, så den fortsetter).
    lmsCalls.length = 0;
    await app.inject({ method: 'POST', url: '/api/outputs/lms:aa:bb:cc:00:00:01/control', headers: auth(), payload: { action: 'release' } });
    expect(lmsCalls[0]).toEqual(['aa:bb:cc:00:00:01', 'stop']);
    expect(lmsCalls[1].slice(1, 3)).toEqual(['playlist', 'resume']);
    expect(lmsCalls[1]).toContain('noplay:0');
  });
});

describe('oppdatering av serveren', () => {
  it('sier fra når oppdatereren ikke er installert', async () => {
    const r = (await app.inject({ url: '/api/system/update', headers: auth() })).json();
    expect(r.installed).toBe(false);
    expect((await app.inject({ method: 'POST', url: '/api/system/update', headers: auth(), payload: { action: 'update' } })).statusCode).toBe(409);
  });
});

describe('sjangre', () => {
  it('lister sjangre fra albumene og viser albumene i en sjanger', async () => {
    const r = await app.inject({ url: '/api/genres', headers: auth() });
    expect(r.statusCode).toBe(200);
    const list = r.json().genres as { name: string; albums: number }[];
    expect(Array.isArray(list)).toBe(true);
    expect(list.map((g) => g.name)).toContain('Visesang');
    if (list.length) {
      const g = await app.inject({ url: `/api/genres/${encodeURIComponent(list[0].name)}`, headers: auth() });
      expect(g.json().albums.length).toBe(list[0].albums);
    }
    expect((await app.inject({ url: '/api/genres/finnes-ikke', headers: auth() })).statusCode).toBe(404);
  });
});

describe('Nytt', () => {
  it('viser nytt i biblioteket og nye utgivelser fra artistene du hører på', async () => {
    const r = await app.inject({ url: '/api/new', headers: auth() });
    expect(r.statusCode).toBe(200);
    const d = r.json();
    expect(Array.isArray(d.added)).toBe(true);
    expect(Array.isArray(d.fromArtists)).toBe(true);
    expect(d.charts).toMatchObject([
      { id: 'norge', items: [{ title: 'Testspor norge' }] },
      { id: 'trender-norge', items: [{ title: 'Testspor trender-norge' }] },
    ]);
    expect(Array.isArray(d.forYou)).toBe(true);
  });
});

describe('foreslåtte sanger', () => {
  it('foreslår sanger som ikke ligger i spillelisten', async () => {
    const lists = (await app.inject({ url: '/api/playlists', headers: auth() })).json().playlists as { id: string }[];
    expect(lists.length).toBeGreaterThan(0);
    const pl = (await app.inject({ url: `/api/playlists/${encodeURIComponent(lists[0].id)}`, headers: auth() })).json();
    const r = await app.inject({ url: `/api/playlists/${encodeURIComponent(lists[0].id)}/suggestions`, headers: auth() });
    expect(r.statusCode).toBe(200);
    const inList = new Set((pl.tracks as { title: string }[]).map((t) => t.title));
    for (const t of r.json().tracks as { title: string }[]) expect(inList.has(t.title)).toBe(false);
  });
});

describe('deling', () => {
  it('lager en offentlig delingsside for spillelister', async () => {
    const r = await app.inject({ method: 'POST', url: '/api/share', headers: { ...auth(), host: 'musikk.example' }, payload: { kind: 'playlist', title: 'Julemusikk', artist: 'admin', coverId: 'navidrome:al-1' } });
    expect(r.statusCode).toBe(200);
    const url = r.json().url as string;
    expect(url).toMatch(/^http:\/\/musikk\.example\/s\//);
    const page = await app.inject({ url: new URL(url).pathname });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('Julemusikk');
    expect(page.body).toContain('music.youtube.com/search');
    expect((await app.inject({ url: '/s/tull.feil' })).statusCode).toBe(404);
  });
});

describe('hopp over reklame i podkaster', () => {
  const auth = () => ({ authorization: `Bearer ${token}` });
  it('finner reklamen som går igjen i to episoder', async () => {
    const q = 'guid=ep-1&feedUrl=' + encodeURIComponent('https://pod.example/feed.xml');
    const first = await app.inject({ method: 'GET', url: `/api/podcasts/segments?${q}`, headers: auth() });
    expect(first.statusCode).toBe(200);
    expect(['i kø', 'analyserer']).toContain(first.json().status);
    let body: { status: string; segments: { id: number; startSec: number; endSec: number; kind: string }[] } = first.json();
    for (let i = 0; i < 100 && body.status !== 'ferdig'; i++) {
      await new Promise((r) => setTimeout(r, 100));
      body = (await app.inject({ method: 'GET', url: `/api/podcasts/segments?${q}`, headers: auth() })).json();
    }
    expect(body.status).toBe('ferdig');
    expect(body.segments).toHaveLength(1);
    expect(body.segments[0]!.kind).toBe('reklame');
    expect(body.segments[0]!.startSec).toBeGreaterThan(298);
    expect(body.segments[0]!.startSec).toBeLessThan(301);
    expect(body.segments[0]!.endSec).toBeGreaterThan(324);
    expect(body.segments[0]!.endSec).toBeLessThan(327);
  }, 30_000);

  it('lar brukeren markere selv og fjerne («ikke reklame»)', async () => {
    const add = await app.inject({ method: 'POST', url: '/api/podcasts/segments', headers: auth(), payload: { guid: 'ep-2', feedUrl: 'https://pod.example/feed.xml', startSec: 500, endSec: 560 } });
    expect(add.statusCode).toBe(200);
    const id = add.json().id as number;
    expect(add.json().segments.some((x: { id: number }) => x.id === id)).toBe(true);
    const bad = await app.inject({ method: 'POST', url: '/api/podcasts/segments', headers: auth(), payload: { guid: 'ep-2', feedUrl: 'x', startSec: 10, endSec: 11 } });
    expect(bad.statusCode).toBe(400);
    expect((await app.inject({ method: 'DELETE', url: `/api/podcasts/segments/${id}`, headers: auth() })).statusCode).toBe(200);
    const after = (await app.inject({ method: 'GET', url: '/api/podcasts/segments?guid=ep-2', headers: auth() })).json();
    expect(after.segments.some((x: { id: number }) => x.id === id)).toBe(false);
  });
});

