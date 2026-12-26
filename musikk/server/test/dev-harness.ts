// Starter falske kilder + Skjold Klang Server med web-appen, for manuell testing og skjermbilder.
//   npx tsx test/dev-harness.ts ../app/dist
import { buildApp } from '../src/app.js';
import { Db } from '../src/db.js';
import { fakeJellyfin, fakeNavidrome, fakePlex, fakeYubal } from './fakes.js';

const webDir = process.argv[2];
const [nd, jf, plex, yubal] = await Promise.all([fakeNavidrome(), fakeJellyfin(), fakePlex(), fakeYubal()]);
const db = new Db(':memory:');
const { app, library } = await buildApp({
  config: { port: 4747, host: '127.0.0.1', dataDir: ':memory:', password: 'klang', ytmusicSearch: true, yubalUrl: yubal.url, webDir },
  db,
  outputsFetch: (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const json = (b: unknown) => new Response(JSON.stringify(b), { headers: { 'content-type': 'application/json' } });
    if (url.endsWith('/jsonrpc.js')) {
      const [, cmd] = JSON.parse(String(init?.body)).params as [string, string[]];
      if (cmd[0] === 'players') return json({ result: { players_loop: [
        { playerid: 'aa:01', name: 'Pultforsterker', model: 'squeezelite', isplaying: 0, connected: 1 },
        { playerid: 'aa:02', name: 'Kontor', model: 'squeezelite', isplaying: 0, connected: 1 },
        { playerid: 'aa:03', name: 'Røst Stue', model: 'squeezelite', isplaying: 0, connected: 1 },
        { playerid: '00:04', name: 'Kjøkkenradio', modelname: 'Squeezebox Radio', isplaying: 1, connected: 1 },
      ] } });
      if (cmd[0] === 'status') return json({ result: { mode: 'play', time: 30, duration: 182, playlist_cur_index: 0, 'mixer volume': 35, playlist_loop: [{}] } });
      return json({ result: {} });
    }
    if (url.endsWith(':8765/api/rom')) return json({ rom: [{ base: 'http://10.0.0.6:8765' }] });
    if (url === 'http://10.0.0.5:8765/api/status') return json({ name: 'Pultforsterker', product: 's1', lyrion_player: 'aa:01' });
    if (url === 'http://10.0.0.6:8765/api/status') return json({ name: 'Kontor', product: 'node', lyrion_player: 'aa:02' });
    return new Response('nei', { status: 404 });
  }) as typeof fetch,
  fetchLyrics: async (q) => (q.title === 'Min Hemmelighet' ? { synced: true, lines: [{ startMs: 0, text: 'Du er min hemmelighet' }, { startMs: 4000, text: 'som ingen andre vet' }] } : null),
  // Reklamesøk: syntetisk lyd der samme 25 s «reklame» ligger på 2 min i alle episodene.
  adDecode: async (url: string) => {
    const sr = 5512, n = 600 * sr, out = new Float32Array(n);
    let x = url.length * 7919 + url.charCodeAt(url.length - 5);
    for (let i = 0; i < n; i++) { x = (Math.imul(x, 1103515245) + 12345) >>> 0; out[i] = (x / 2 ** 32 - 0.5) * 0.6; }
    let y = 99;
    for (let i = 120 * sr; i < 145 * sr; i++) { y = (Math.imul(y, 1103515245) + 12345) >>> 0; out[i] = (y / 2 ** 32 - 0.5) * 0.6; }
    return out;
  },
  podcastFetch: (async (input: string | URL | Request) => {
    const url = String(input);
    const show = (n: number) => ({ collectionId: n, collectionName: ['Klangpodden', 'Lyd og bilde', 'Homelab-kvarteret', 'Robotpraten'][n % 4], artistName: 'Skjold Lab', feedUrl: `https://pod.example/${n}.xml`, artworkUrl600: '' });
    if (url.includes('marketingtools')) return new Response(JSON.stringify({ feed: { results: [1, 2, 3, 4].map((n) => ({ id: String(n) })) } }));
    if (url.includes('itunes.apple.com')) return new Response(JSON.stringify({ results: [1, 2, 3, 4].map(show) }));
    const m = url.match(/pod\.example\/(\d+)\.xml/);
    if (m) {
      const name = show(Number(m[1])).collectionName;
      const items = [0, 1, 2, 3, 4, 5].map((i) => `<item><title>${name} #${40 - i}: ${['Ny musikk i november', 'Proxmox på hytta', 'Glass og lyd', 'Vinyl mot strømming', 'Bygg din egen forsterker', 'Årets beste album'][i]}</title><guid>${m[1]}-${i}</guid><pubDate>${new Date(Date.now() - (i * 7 + Number(m[1])) * 86400_000).toUTCString()}</pubDate><itunes:duration>${2400 + i * 300}</itunes:duration><description>Vi snakker om ${name.toLowerCase()}, selvhostet musikk og alt som piper og blinker.</description><enclosure url="https://pod.example/${m[1]}-${i}.mp3" type="audio/mpeg"/></item>`).join('');
      return new Response(`<?xml version="1.0"?><rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>${name}</title><itunes:author>Skjold Lab</itunes:author><description>En podkast om lyd, smarthus og homelab.</description><itunes:category text="Teknologi"/>${items}</channel></rss>`);
    }
    return new Response('nei', { status: 404 });
  }) as typeof fetch,
  getChart: async (id) => {
    const names: Record<string, [string, string]> = { verden: ['Topp 100 Verden', '#FFC247'], norge: ['Topp 100 Norge', '#FF6B5A'], 'trender-norge': ['Trender i Norge', '#E8457C'] };
    if (!names[id]) throw new Error('ukjent');
    const songs = [['Min Hemmelighet', 'Åse Wentzel & Thor Raymond'], ['Espresso', 'Sabrina Carpenter'], ['Die With A Smile', 'Lady Gaga, Bruno Mars'], ['APT.', 'ROSÉ & Bruno Mars'], ['Birds of a Feather', 'Billie Eilish'], ['Ordinary', 'Alex Warren'], ['Kjærlighetsvise', 'Unge Ferrari']];
    return { id, name: names[id][0], query: '', color: names[id][1], fetchedAt: 1, items: songs.map(([title, artist], i) => ({ rank: i + 1, kind: 'song' as const, title, artist, url: `https://music.youtube.com/watch?v=${id}${i}` })) };
  },
  ytArtist: async (q) =>
    /^(åse|ase)/i.test(q.trim())
      ? {
          artist: { name: 'Åse Wentzel & Thor Raymond', url: 'https://music.youtube.com/channel/x', audience: '184 k månedlige lyttere' },
          albums: [
            { kind: 'album', title: 'Vol. 2', artist: 'Åse Wentzel & Thor Raymond', year: 1975, url: 'https://music.youtube.com/playlist?list=v2' },
            { kind: 'album', title: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', year: 1973, url: 'https://music.youtube.com/playlist?list=v1' },
            { kind: 'album', title: 'Viser fra Norge', artist: 'Åse Wentzel & Thor Raymond', year: 1971, url: 'https://music.youtube.com/playlist?list=v0' },
          ],
          singles: [{ kind: 'album', title: 'Julesang', artist: 'Åse Wentzel & Thor Raymond', year: 1974, url: 'https://music.youtube.com/playlist?list=s1' }],
          songs: [
            { kind: 'song', title: 'Min Hemmelighet', artist: 'Åse Wentzel & Thor Raymond', durationMs: 182000, url: 'https://music.youtube.com/watch?v=mh', plays: '2,4 mill. avspillinger' },
            { kind: 'song', title: 'Sommernatt ved fjorden', artist: 'Åse Wentzel & Thor Raymond', durationMs: 201000, url: 'https://music.youtube.com/watch?v=sf' },
            { kind: 'song', title: 'Vise til en venn', artist: 'Åse Wentzel & Thor Raymond', durationMs: 165000, url: 'https://music.youtube.com/watch?v=vv' },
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
  ytSearch: async () => [
    { kind: 'song', title: 'Son Of A Preacher Man', artist: 'Dusty Springfield', url: 'https://music.youtube.com/watch?v=abc' },
    { kind: 'album', title: 'Dusty in Memphis', artist: 'Dusty Springfield', year: 1969, url: 'https://music.youtube.com/playlist?list=OLAK5' },
  ],
});
const add = (kind: string, url: string, extra: Record<string, unknown>, priority: number) =>
  db.upsertSource({ id: kind, kind: kind as never, name: kind[0].toUpperCase() + kind.slice(1), url, enabled: true, priority, ...extra });
add('navidrome', nd.url, { username: 'lytter', password: 'hemmelig' }, 30);
add('jellyfin', jf.url, { username: 'lytter', password: 'jelly' }, 20);
add('plex', plex.url, { token: 'plex-token' }, 10);
const year = new Date().getFullYear();
const plays: [string, string, string, string, number][] = [
  ['navidrome:s-1', 'Min Hemmelighet', 'Åse Wentzel & Thor Raymond', 'Visesang', 9],
  ['navidrome:s-2', 'Mormor', 'Odd Børretzen', 'Visesang', 7],
  ['jellyfin:j-2', 'Romeo og Julie', 'Inger Lise Rypdal', 'Pop', 5],
  ['plex:501', 'Brandy', 'Looking Glass', 'Rock', 3],
];
for (const [id, title, artist, genre, n] of plays) {
  for (let i = 0; i < n; i++) {
    db.addPlay({ user_id: 1, track_id: id, source_id: id.split(':')[0], title, artist, album: 'Vol. 1', album_id: 'navidrome:al-1', cover_id: null, genre, duration_ms: 180000, played_ms: 180000, played_at: `${year}-0${(i % 9) + 1}-15T12:00:00.000Z` });
  }
}
db.addYubalJob({ id: 'x', user_id: 1, url: 'https://music.youtube.com/playlist?list=1', title: 'Dusty in Memphis', artist: 'Dusty Springfield', kind: 'album', created_at: `${year}-03-01T00:00:00.000Z` });
// Yubal-køen (eldste først, som Yubal svarer): ferdig og funnet i biblioteket, ferdig men ikke skannet, og en som lastes ned.
const nå = new Date().toISOString();
yubal.jobs.push(
  { id: 'job-c', url: 'https://music.youtube.com/playlist?list=OLAK5uy_vol1', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', kind: 'album', track_count: 1, thumbnail_url: 'https://i.ytimg.com/vi/x/hqdefault.jpg' } },
  { id: 'job-d', url: 'https://music.youtube.com/watch?v=mormor00000', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Mormor', artist: 'Odd Børretzen', kind: 'track', track_count: 1 } },
  { id: 'job-b', url: 'https://music.youtube.com/watch?v=abcdefghijk', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Son Of A Preacher Man', artist: 'Dusty Springfield', kind: 'track', track_count: 1 } },
  { id: 'job-e', url: 'https://music.youtube.com/watch?v=minhemmelig', status: 'completed', progress: 100, completed_at: nå, content_info: { title: 'Min Hemmelighet', artist: 'Åse Wentzel - Topic', kind: 'track', track_count: 1 } },
  { id: 'job-a', url: 'https://music.youtube.com/playlist?list=OLAK5', status: 'downloading', progress: 64, content_info: { title: 'Dusty in Memphis', artist: 'Dusty Springfield', track_count: 11 } },
);
library.reload();
db.setSetting('lmsUrl', 'lms.lan');
db.setSetting('skjoldHosts', '10.0.0.5');
// Navidrome-falsk kjenner bare getAlbumList2 med ett album; legg til litt mer variasjon i Hjem via Jellyfin/Plex.
// PORT=4848 når 4747 er opptatt (en annen server kjører).
const port = Number(process.env.PORT ?? 4747);
await app.listen({ port, host: '127.0.0.1' });
console.log(`KLAR http://127.0.0.1:${port}`);
