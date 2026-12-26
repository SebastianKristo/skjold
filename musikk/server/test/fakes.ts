import Fastify, { type FastifyInstance } from 'fastify';
import { createHash } from 'node:crypto';

// Små falske utgaver av Navidrome, Jellyfin, Plex og Yubal, nok til å teste Skjold Klang Server.

export interface Fake {
  app: FastifyInstance;
  url: string;
  calls: string[];
}

async function start(app: FastifyInstance, calls: string[]): Promise<Fake> {
  app.addHook('onRequest', async (req) => {
    calls.push(`${req.method} ${req.url.split('?')[0]}`);
  });
  const address = await app.listen({ port: 0, host: '127.0.0.1' });
  return { app, url: address, calls };
}

const AUDIO = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));

function sendRange(range: string | undefined, reply: import('fastify').FastifyReply, type = 'audio/flac') {
  reply.header('content-type', type).header('accept-ranges', 'bytes');
  const m = range?.match(/bytes=(\d+)-(\d*)/);
  if (m) {
    const start = Number(m[1]);
    const end = m[2] ? Number(m[2]) : AUDIO.length - 1;
    reply.status(206).header('content-range', `bytes ${start}-${end}/${AUDIO.length}`);
    return reply.send(AUDIO.subarray(start, end + 1));
  }
  return reply.send(AUDIO);
}

export async function fakeNavidrome(user = 'lytter', pass = 'hemmelig'): Promise<Fake> {
  const calls: string[] = [];
  const app = Fastify();
  const song = (id: string, title: string, artist: string, extra: Record<string, unknown> = {}) => ({
    id, title, artist, album: 'Vol. 1', albumId: 'al-1', artistId: 'ar-1', coverArt: 'al-1', duration: 164, track: 1,
    suffix: 'flac', bitRate: 900, bitDepth: 16, samplingRate: 44100, genre: 'Visesang', ...extra,
  });
  const ok = (body: object) => ({ 'subsonic-response': { status: 'ok', version: '1.16.1', type: 'navidrome', serverVersion: '0.58.0', ...body } });
  app.get('/rest/:method', async (req, reply) => {
    const q = req.query as Record<string, string>;
    const expected = createHash('md5').update(pass + q.s).digest('hex');
    if (q.u !== user || q.t !== expected) return { 'subsonic-response': { status: 'failed', error: { code: 40, message: 'Wrong username or password' } } };
    const method = (req.params as { method: string }).method;
    switch (method) {
      case 'ping':
      case 'scrobble':
      case 'star':
      case 'unstar':
      case 'startScan':
        return ok({});
      case 'search3':
        return ok({ searchResult3: {
          song: [song('s-1', 'Min Hemmelighet', 'Åse Wentzel & Thor Raymond'), song('s-2', 'Mormor', 'Odd Børretzen', { suffix: 'mp3', bitRate: 320 })],
          album: [{ id: 'al-1', name: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', coverArt: 'al-1', songCount: 12, year: 1979, created: '2026-11-20T10:00:00Z' }],
          artist: [{ id: 'ar-1', name: 'Åse Wentzel', albumCount: 1 }],
        } });
      case 'getAlbumList2':
        return ok({ albumList2: { album: [{ id: 'al-1', name: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', coverArt: 'al-1', songCount: 12, genre: 'Visesang', created: '2026-11-20T10:00:00Z' }] } });
      case 'getPlaylist':
        return ok({ playlist: { id: q.id, name: 'Musikk', songCount: 1, entry: [song('s-1', 'Min Hemmelighet', 'Åse Wentzel & Thor Raymond')] } });
      case 'deletePlaylist':
      case 'updatePlaylist':
        return ok({});
      case 'createPlaylist':
        return ok({ playlist: { id: 'pl-new', name: q.name, songCount: 1 } });
      case 'getArtists':
        return ok({ artists: { index: [
          { name: 'A', artist: [{ id: 'ar-2', name: 'a-ha', albumCount: 3 }, { id: 'ar-3', name: 'ABBA', albumCount: 8 }] },
          { name: 'Å', artist: [{ id: 'ar-1', name: 'Åse Wentzel', albumCount: 1 }] },
        ] } });
      case 'getArtist':
        return ok({ artist: { id: 'ar-1', name: 'Åse Wentzel & Thor Raymond', albumCount: 1, album: [{ id: 'al-1', name: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', coverArt: 'al-1', songCount: 12, year: 1979 }] } });
      case 'getLyricsBySongId':
        return ok({ lyricsList: { structuredLyrics: [{ synced: true, line: [{ start: 0, value: 'Første linje' }, { start: 4200, value: 'Andre linje' }] }] } });
      case 'getAlbum':
        return ok({ album: { id: 'al-1', name: 'Vol. 1', artist: 'Åse Wentzel & Thor Raymond', coverArt: 'al-1', songCount: 1, year: 1979, song: [song('s-1', 'Min Hemmelighet', 'Åse Wentzel & Thor Raymond')] } });
      case 'getPlaylists':
        return ok({ playlists: { playlist: [{ id: 'pl-1', name: 'Musikk', songCount: 2 }] } });
      case 'getStarred2':
        return ok({ starred2: { song: [song('s-1', 'Min Hemmelighet', 'Åse Wentzel & Thor Raymond', { starred: '2026-01-01' })] } });
      case 'stream':
        return sendRange(req.headers.range, reply);
      case 'getCoverArt':
        // Som Navidrome: et ukjent omslag gir 200 med en JSON-feil, ikke 404.
        if (String(q.id ?? '').startsWith('mangler')) return { 'subsonic-response': { status: 'failed', error: { code: 70, message: 'data not found' } } };
        return reply.header('content-type', 'image/jpeg').send(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('JPEGDATA')]));
      default:
        return { 'subsonic-response': { status: 'failed', error: { code: 0, message: `ukjent metode ${method}` } } };
    }
  });
  return start(app, calls);
}

export async function fakeJellyfin(): Promise<Fake> {
  const calls: string[] = [];
  const app = Fastify();
  const audio = (id: string, name: string, artist: string, codec = 'mp3') => ({
    Id: id, Name: name, AlbumArtist: artist, Album: 'Vol. 1', AlbumId: 'jal-1', RunTimeTicks: 1_640_000_000, IndexNumber: 1,
    MediaSources: [{ Container: codec, MediaStreams: [{ Type: 'Audio', Codec: codec, BitRate: 320_000 }] }], UserData: { IsFavorite: false },
  });
  app.post('/Users/AuthenticateByName', async (req, reply) => {
    const b = req.body as { Username: string; Pw: string };
    if (b.Username !== 'lytter' || b.Pw !== 'jelly') return reply.status(401).send('nope');
    return { AccessToken: 'jf-token', User: { Id: 'u1' } };
  });
  app.get('/System/Info/Public', async () => ({ Version: '10.11.0', ServerName: 'hjemme' }));
  app.get('/Users/u1/Items', async (req) => {
    const q = req.query as Record<string, string>;
    if (q.IncludeItemTypes === 'Audio') {
      return { Items: [audio('j-1', 'Min Hemmelighet', 'Åse Wentzel & Thor Raymond'), audio('j-2', 'Romeo og Julie', 'Inger Lise Rypdal', 'flac')] };
    }
    if (q.IncludeItemTypes === 'MusicAlbum') return { Items: [{ Id: 'jal-2', Name: 'I mitt liv', AlbumArtist: 'Inger Lise Rypdal', ProductionYear: 1977, DateCreated: '2026-11-25T10:00:00Z' }] };
    if (q.IncludeItemTypes === 'Playlist') return { Items: [] };
    return { Items: [] };
  });
  app.get('/Artists', async () => ({ Items: [{ Id: 'jar-1', Name: 'Åse Wentzel' }] }));
  app.get('/Audio/:id/stream', async (req, reply) => sendRange(req.headers.range, reply, 'audio/mpeg'));
  return start(app, calls);
}

export async function fakePlex(token = 'plex-token'): Promise<Fake> {
  const calls: string[] = [];
  const app = Fastify();
  app.addHook('onRequest', async (req, reply) => {
    if (req.headers['x-plex-token'] !== token) return reply.status(401).send('unauthorized');
  });
  app.get('/identity', async () => ({ MediaContainer: { version: '1.41.0' } }));
  app.get('/library/sections', async () => ({ MediaContainer: { Directory: [{ key: '7', type: 'artist', title: 'Musikk' }] } }));
  app.get('/hubs/search', async () => ({
    MediaContainer: { Hub: [{ type: 'track', Metadata: [{ ratingKey: '501', title: 'Brandy', grandparentTitle: 'Looking Glass', parentTitle: 'Looking Glass', parentRatingKey: '500', duration: 186000, parentThumb: '/library/metadata/500/thumb/1', Media: [{ audioCodec: 'flac', bitrate: 1000, Part: [{ key: '/library/parts/9/file.flac' }] }] }] }] },
  }));
  app.get('/library/metadata/:id', async () => ({ MediaContainer: { Metadata: [{ ratingKey: '501', title: 'Brandy', Media: [{ Part: [{ key: '/library/parts/9/file.flac' }] }] }] } }));
  app.get('/library/parts/9/file.flac', async (req, reply) => sendRange(req.headers.range, reply));
  app.get('/photo/:/transcode', async (_req, reply) => reply.header('content-type', 'image/jpeg').send(Buffer.from('PLEXIMG')));
  return start(app, calls);
}

export async function fakeYubal(): Promise<Fake & { jobs: Record<string, unknown>[] }> {
  const calls: string[] = [];
  const jobs: Record<string, unknown>[] = [];
  const app = Fastify();
  app.get('/api/health', async () => ({ status: 'ok' }));
  app.get('/api/jobs', async () => ({ jobs }));
  app.post('/api/jobs', async (req, reply) => {
    const id = `job-${jobs.length + 1}`;
    jobs.push({ id, url: (req.body as { url: string }).url, status: 'pending', progress: 0 });
    reply.status(201);
    return { id };
  });
  const f = await start(app, calls);
  return { ...f, jobs };
}
