// «Medieinfo» (GET /api/items/:id/mediainfo, docs/API.md): filer, sammendrag, videospor, lydspor og undertekster –
// med Jellyfin som motor (falsk Jellyfin) og med den innebygde motoren – og «Slett filer» (DELETE /api/admin/items/:id/media).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-mediainfo-'));

const id = (n: number) => String(n).padStart(32, '0');
const MOVIE = id(1);
const SERIES = id(2);
const SEASON = id(3);
const EP1 = id(4);
const EP2 = id(5);
const TICKS = 10_000_000;

const video = {
  Type: 'Video', Index: 0, Codec: 'h264', Profile: 'High', Level: 41, BitDepth: 8, BitRate: 9_800_000, PixelFormat: 'yuv420p',
  ColorPrimaries: 'bt709', ColorSpace: 'bt709', ColorTransfer: 'bt709', ColorRange: 'tv', RefFrames: 4, IsInterlaced: false,
  AspectRatio: '16:9', RealFrameRate: 23.976025, AverageFrameRate: 23.976025, Width: 1920, Height: 1080, VideoRange: 'SDR',
  VideoRangeType: 'SDR', IsDefault: true, DisplayTitle: '1080p H264 SDR',
};
const movie: Record<string, any> = {
  Id: MOVIE, Type: 'Movie', Name: 'Vinterlys', Path: '/media/filmer/Vinterlys (2024)/Vinterlys (2024).mkv',
  MediaSources: [
    {
      Id: MOVIE, Path: '/media/filmer/Vinterlys (2024)/Vinterlys (2024).mkv', Container: 'mkv', Size: 4_831_838_208, Bitrate: 10_500_000,
      RunTimeTicks: 6253 * TICKS, Name: 'Vinterlys',
      MediaStreams: [
        video,
        { Type: 'Audio', Index: 1, Codec: 'ac3', Language: 'eng', Channels: 6, ChannelLayout: '5.1', BitRate: 640_000, SampleRate: 48000, Profile: null, IsDefault: true, Title: 'Surround' },
        { Type: 'Audio', Index: 2, Codec: 'aac', Language: 'nor', Channels: 2, ChannelLayout: 'stereo', BitRate: 192_000, SampleRate: 48000, Profile: 'LC', IsDefault: false },
        { Type: 'Subtitle', Index: 3, Codec: 'subrip', Language: 'nor', IsDefault: true, IsForced: false, IsHearingImpaired: false, IsExternal: false, IsTextSubtitleStream: true },
        { Type: 'Subtitle', Index: 4, Codec: 'PGSSUB', Language: 'eng', IsForced: false, IsHearingImpaired: true, IsExternal: false, IsTextSubtitleStream: false, Title: 'English SDH' },
        { Type: 'Subtitle', Index: 5, Codec: 'subrip', Language: 'und', IsForced: true, IsExternal: true, IsTextSubtitleStream: true, Path: '/media/filmer/Vinterlys (2024)/Vinterlys (2024).forced.srt' },
      ],
    },
    {
      Id: id(9), Path: "/media/filmer/Vinterlys (2024)/Vinterlys (2024) - Director's Cut.mkv", Container: 'matroska,webm', Size: 9_000_000_000,
      Bitrate: 30_000_000, RunTimeTicks: 7000 * TICKS,
      MediaStreams: [
        { Type: 'Video', Index: 0, Codec: 'hevc', Profile: 'Main 10', Level: 153, BitDepth: 10, PixelFormat: 'yuv420p10le', Width: 3840, Height: 1608, IsInterlaced: false, RealFrameRate: 24, VideoRangeType: 'DOVIWithHDR10', ColorTransfer: 'smpte2084', ColorPrimaries: 'bt2020' },
        { Type: 'Audio', Index: 1, Codec: 'truehd', Language: 'eng', Channels: 8, ChannelLayout: '7.1', SampleRate: 48000, IsDefault: true },
      ],
    },
  ],
};
const ep = (Id: string, n: number, size: number) => ({
  Id, Type: 'Episode', Name: `Episode ${n}`, SeriesId: SERIES, SeriesName: 'Fjorden', SeasonId: SEASON, ParentIndexNumber: 1, IndexNumber: n,
  Path: `/media/tv/Fjorden/Season 1/Fjorden S01E0${n}.mkv`, MediaStreams: [video],
  MediaSources: [{ Id, Path: `/media/tv/Fjorden/Season 1/Fjorden S01E0${n}.mkv`, Container: 'mkv', Size: size, RunTimeTicks: 2700 * TICKS, MediaStreams: [video] }],
});
const byId = new Map<string, any>([
  [MOVIE, movie],
  [SERIES, { Id: SERIES, Type: 'Series', Name: 'Fjorden' }],
  [SEASON, { Id: SEASON, Type: 'Season', Name: 'Sesong 1', SeriesId: SERIES, SeriesName: 'Fjorden', IndexNumber: 1 }],
  [EP1, ep(EP1, 1, 1_000_000_000)],
  [EP2, ep(EP2, 2, 1_200_000_000)],
]);
const calls: { method: string; path: string; query: Record<string, string> }[] = [];

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const q = Object.fromEntries(url.searchParams);
  const send = (d: unknown, s = 200) => {
    rs.writeHead(s, { 'content-type': 'application/json' });
    rs.end(d === undefined ? '' : JSON.stringify(d));
  };
  rq.resume();
  rq.on('end', () => {
    const p = url.pathname;
    calls.push({ method: rq.method!, path: p, query: q });
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: 'jfuser' });
    if (/^\/Users\/[^/]+(\/Policy)?$/.test(p)) return rq.method === 'GET' ? send({ Id: 'jfuser', Policy: {} }) : send(undefined, 204);
    if (p === `/Shows/${SERIES}/Episodes`) {
      const eps = [byId.get(EP1), byId.get(EP2)].filter((e) => !q.seasonId || e.SeasonId === q.seasonId);
      return send({ Items: eps, TotalRecordCount: eps.length });
    }
    const m = p.match(/^\/Items\/([0-9a-f]{32})$/);
    if (m && rq.method === 'GET') return byId.has(m[1]!) ? send(byId.get(m[1]!)) : send({}, 404);
    if (m && rq.method === 'DELETE') {
      byId.delete(m[1]!);
      return send(undefined, 204);
    }
    send({ message: 'nope' }, 404);
  });
});

let app: FastifyInstance;
let adminToken = '';
let userToken = '';

const req = async (method: string, url: string, token = adminToken) => {
  const res = await app.inject({ method: method as any, url, headers: { authorization: `Bearer ${token}` } });
  let body: any = null;
  try {
    body = res.body ? JSON.parse(res.body) : null;
  } catch {
    body = null;
  }
  return { status: res.statusCode, body, raw: res.body };
};

before(async () => {
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  const jfUrl = `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`;
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false, jellyfinUrl: jfUrl, jellyfinApiKey: 'jf-key' });
  const { engineState } = await import('../src/engine/state.js');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.0' });
  setTarget({ url: jfUrl, apiKey: 'jf-key' });

  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  adminToken = issueToken(createUser('admin', 'passord', true), 'Nettleser', 'web');
  userToken = issueToken(createUser('ola', 'passord', false), 'Nettleser', 'web');

  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (u) r.user = u;
    else throw new HttpError(401, 'Ikke innlogget');
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  const { installInterceptor } = await import('../src/engine/router.js');
  const { registerMediaInfo } = await import('../src/engine/jellyfin/mediaInfo.js');
  installInterceptor(app);
  registerMediaInfo();
  await app.register((await import('../src/routes/library.js')).default);
  await app.register((await import('../src/routes/adminExtra.js')).default);
  await app.ready();
});

after(async () => {
  await app.close();
  jellyfin.close();
});

test('rene hjelpere: nivå, bildefrekvens, chroma, kanaler, bildeforhold, HDR og visningsnavn', async () => {
  const m = await import('../src/mediaInfo.js');
  assert.equal(m.levelLabel('h264', 41), '4.1');
  assert.equal(m.levelLabel('h264', 40), '4');
  assert.equal(m.levelLabel('hevc', 153), '5.1');
  assert.equal(m.levelLabel('hevc', 150), '5');
  assert.equal(m.levelLabel('h264', 0), null);
  assert.equal(m.frameRateLabel(23.976, false), '24p');
  assert.equal(m.frameRateLabel(25, true), '25i');
  assert.equal(m.frameRateLabel(null, false), null);
  assert.equal(m.chromaSubsampling('yuv420p10le'), '4:2:0');
  assert.equal(m.chromaSubsampling('yuv422p'), '4:2:2');
  assert.equal(m.chromaSubsampling('yuv444p12le'), '4:4:4');
  assert.equal(m.chromaSubsampling(null), null);
  assert.equal(m.channelsLabel(6), '5.1');
  assert.equal(m.channelsLabel(2), 'stereo');
  assert.equal(m.aspectNumber('16:9', 1920, 1080), 1.78);
  assert.equal(m.aspectNumber(null, 1920, 800), 2.4);
  assert.equal(m.aspectNumber('0:1', null, null), null);
  assert.equal(m.hdrLabel('DOVIWithHDR10'), 'Dolby Vision / HDR10');
  assert.equal(m.hdrLabel('HDR10Plus'), 'HDR10+');
  assert.equal(m.videoDisplayTitle({ codec: 'h264', width: 1920, height: 1080, hdr: 'SDR' }), '1080p (H.264)');
  assert.equal(m.audioDisplayTitle({ codec: 'eac3', languageCode: 'eng', channelLayout: '5.1', channels: 6 }), 'Engelsk (EAC3 5.1)');
  assert.equal(m.subtitleDisplayTitle({ format: 'srt', languageCode: 'nor', hearingImpaired: true, forced: false }), 'Norsk (SRT · SDH)');
  assert.equal(m.languageCodeOf('und'), null);
  assert.equal(m.languageCodeOf('en'), 'eng');
});

test('Jellyfin: film med to filer – fil, sammendrag, videospor, alle lydspor og undertekster', async () => {
  const r = await req('GET', `/api/items/${MOVIE}/mediainfo`, userToken);
  assert.equal(r.status, 200, r.raw);
  assert.equal(r.body.type, 'movie');
  assert.equal(r.body.title, 'Vinterlys');
  assert.equal(r.body.episodes, null);
  assert.equal(r.body.canDelete, false, 'ikke admin');
  assert.equal(r.body.files.length, 2);
  const f = r.body.files[0];
  assert.equal(f.path, '/media/filmer/Vinterlys (2024)/Vinterlys (2024).mkv');
  assert.equal(f.fileName, 'Vinterlys (2024).mkv');
  assert.equal(f.size, 4_831_838_208);
  assert.equal(f.container, 'mkv');
  assert.equal(f.duration, 6253);
  assert.equal(f.bitrate, 10_500_000);
  assert.equal(f.width, 1920);
  assert.equal(f.height, 1080);
  assert.equal(f.aspectRatio, 1.78);
  assert.equal(f.videoResolution, '1080p');
  assert.equal(f.videoFrameRate, '24p');
  assert.equal(f.videoCodec, 'h264');
  assert.equal(f.videoProfile, 'High');
  assert.equal(f.audioCodec, 'ac3');
  assert.equal(f.audioChannels, '5.1');
  assert.equal(f.audioProfile, null);

  assert.equal(f.video.length, 1);
  const v = f.video[0];
  assert.deepEqual(
    { codec: v.codec, bitrate: v.bitrate, bitDepth: v.bitDepth, chromaSubsampling: v.chromaSubsampling, chromaLocation: v.chromaLocation, codedWidth: v.codedWidth },
    { codec: 'h264', bitrate: 9_800_000, bitDepth: 8, chromaSubsampling: '4:2:0', chromaLocation: null, codedWidth: null },
  );
  assert.deepEqual(
    [v.colorPrimaries, v.colorRange, v.colorSpace, v.colorTransfer, v.frameRate, v.level, v.profile, v.refFrames, v.scanType, v.hdr, v.index, v.displayTitle, v.aspectRatio],
    ['bt709', 'tv', 'bt709', 'bt709', 23.976, '4.1', 'High', 4, 'progressive', 'SDR', 0, '1080p (H.264)', '16:9'],
  );

  assert.equal(f.audio.length, 2);
  assert.deepEqual(f.audio[0], {
    index: 1, displayTitle: 'Engelsk (AC3 5.1)', codec: 'ac3', title: 'Surround', channels: 6, channelLayout: '5.1', bitrate: 640_000, bitDepth: null,
    language: 'Engelsk', languageCode: 'eng', profile: null, sampleRate: 48000, default: true, forced: false,
  });
  assert.equal(f.audio[1].profile, 'LC');
  assert.equal(f.audio[1].displayTitle, 'Norsk (AAC stereo)');

  assert.equal(f.subtitles.length, 3);
  const [s1, s2, s3] = f.subtitles;
  assert.deepEqual([s1.format, s1.language, s1.languageCode, s1.default, s1.external, s1.source, s1.textBased], ['srt', 'Norsk', 'nor', true, false, 'embedded', true]);
  assert.deepEqual([s2.format, s2.hearingImpaired, s2.title, s2.displayTitle], ['pgs', true, 'English SDH', 'Engelsk (PGS · SDH)']);
  assert.deepEqual([s3.external, s3.forced, s3.language, s3.source, s3.path], [true, true, null, 'external', '/media/filmer/Vinterlys (2024)/Vinterlys (2024).forced.srt']);

  const dc = r.body.files[1];
  assert.equal(dc.name, "Director's Cut");
  assert.equal(dc.container, 'mkv');
  assert.equal(dc.videoResolution, '4K');
  assert.equal(dc.video[0].hdr, 'Dolby Vision / HDR10');
  assert.equal(dc.video[0].level, '5.1');
  assert.equal(dc.video[0].chromaSubsampling, '4:2:0');
  assert.equal(dc.aspectRatio, 2.39);
  assert.equal(dc.audioChannels, '7.1');
});

test('Jellyfin: sesong og serie gir episodelisten med størrelse og oppløsning', async () => {
  const s = await req('GET', `/api/items/${SEASON}/mediainfo`);
  assert.equal(s.status, 200, s.raw);
  assert.equal(s.body.type, 'season');
  assert.equal(s.body.showTitle, 'Fjorden');
  assert.deepEqual(s.body.files, []);
  assert.deepEqual(s.body.episodes, [
    { id: EP1, title: 'Episode 1', seasonNumber: 1, episodeNumber: 1, fileCount: 1, size: 1_000_000_000, videoResolution: '1080p' },
    { id: EP2, title: 'Episode 2', seasonNumber: 1, episodeNumber: 2, fileCount: 1, size: 1_200_000_000, videoResolution: '1080p' },
  ]);
  const epCall = calls.filter((c) => c.path === `/Shows/${SERIES}/Episodes`).at(-1)!;
  assert.equal(epCall.query.seasonId, SEASON);
  assert.match(epCall.query.fields!, /MediaSources/);
  const sh = await req('GET', `/api/items/${SERIES}/mediainfo`);
  assert.equal(sh.body.type, 'show');
  assert.equal(sh.body.episodes.length, 2);
  const e = await req('GET', `/api/items/${EP1}/mediainfo`);
  assert.equal(e.body.type, 'episode');
  assert.equal(e.body.seasonNumber, 1);
  assert.equal(e.body.episodeNumber, 1);
  assert.equal(e.body.files[0].fileName, 'Fjorden S01E01.mkv');
  assert.equal((await req('GET', `/api/items/${id(77)}/mediainfo`)).status, 404);
});

test('«Slett filer»: canDelete bare for admin med «Tillat sletting av media», sletter via Jellyfin DELETE /Items/{id}', async () => {
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ allowMediaDeletion: false });
  assert.equal((await req('GET', `/api/items/${EP2}/mediainfo`)).body.canDelete, false);
  assert.equal((await req('DELETE', `/api/admin/items/${EP2}/media`)).status, 403);
  updateSettings({ allowMediaDeletion: true });
  assert.equal((await req('GET', `/api/items/${EP2}/mediainfo`)).body.canDelete, true);
  assert.equal((await req('GET', `/api/items/${EP2}/mediainfo`, userToken)).body.canDelete, false);
  assert.equal((await req('DELETE', `/api/admin/items/${EP2}/media`, userToken)).status, 403);
  assert.ok(!calls.some((c) => c.method === 'DELETE'), 'ingenting slettet ennå');
  const d = await req('DELETE', `/api/admin/items/${EP2}/media`);
  assert.equal(d.status, 200, d.raw);
  assert.deepEqual(d.body, { ok: true, deleted: 1 });
  assert.deepEqual(calls.filter((c) => c.method === 'DELETE').map((c) => c.path), [`/Items/${EP2}`]);
  updateSettings({ allowMediaDeletion: false });
});

test('innebygd motor: filer fra media_sources og subtitles, gamle skanninger gir null, sesonger gir episoder', async () => {
  const { updateSettings } = await import('../src/settings.js');
  const { run } = await import('../src/db.js');
  updateSettings({ engineMode: 'builtin' });
  try {
    const t = '2026-01-01T00:00:00Z';
    run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('lm', 'Filmer', 'movies', '[]', ?)", t);
    run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('ls', 'Serier', 'shows', '[]', ?)", t);
    run("INSERT INTO items (id, library_id, type, title, sort_title, added_at, updated_at) VALUES ('m1', 'lm', 'movie', 'Fjellet', 'fjellet', ?, ?)", t, t);
    run("INSERT INTO items (id, library_id, type, title, sort_title, added_at, updated_at) VALUES ('sh', 'ls', 'show', 'Fjorden', 'fjorden', ?, ?)", t, t);
    run("INSERT INTO items (id, library_id, type, parent_id, show_id, title, sort_title, season_number, added_at, updated_at) VALUES ('se', 'ls', 'season', 'sh', 'sh', 'Sesong 1', 'sesong 1', 1, ?, ?)", t, t);
    run("INSERT INTO items (id, library_id, type, parent_id, show_id, season_id, title, sort_title, season_number, episode_number, added_at, updated_at) VALUES ('e1', 'ls', 'episode', 'se', 'sh', 'se', 'Ankomst', 'ankomst', 1, 1, ?, ?)", t, t);
    const v = {
      codec: 'hevc', width: 3840, height: 2160, profile: 'Main 10', level: 153, pixFmt: 'yuv420p10le', bitDepth: 10, hdr: 'HDR10', fps: 23.976, bitrate: null,
      index: 0, colorPrimaries: 'bt2020', colorRange: 'tv', colorSpace: 'bt2020nc', colorTransfer: 'smpte2084', chromaLocation: 'topleft',
      codedWidth: 3840, codedHeight: 2160, refFrames: 1, interlaced: false, aspectRatio: '16:9',
    };
    const audio = [{ index: 1, audioIndex: 0, codec: 'eac3', channels: 6, language: 'eng', title: null, default: true, bitrate: 768000, profile: null, channelLayout: '5.1(side)', sampleRate: 48000 }];
    run(
      `INSERT INTO media_sources (id, item_id, path, container, size, mtime, duration, bitrate, video, audio, subs, chapters, probed_at)
       VALUES ('ms1', 'm1', '/media/filmer/Fjellet (2020)/Fjellet (2020).mkv', 'mkv', 21474836480, 0, 7200, 24000000, ?, ?, '[]', '[]', ?)`,
      JSON.stringify(v), JSON.stringify(audio), t,
    );
    // Skannet før de nye feltene: bare de gamle
    run(
      `INSERT INTO media_sources (id, item_id, path, container, size, mtime, duration, bitrate, video, audio, subs, chapters, probed_at)
       VALUES ('ms2', 'e1', '/media/tv/Fjorden/Season 1/Fjorden S01E01.mkv', 'mkv', 1000, 0, 2700, 1000, ?, ?, '[]', '[]', ?)`,
      JSON.stringify({ codec: 'h264', width: 1920, height: 1080, profile: 'High', level: 41, pixFmt: 'yuv420p', bitDepth: 8, hdr: 'SDR', fps: 25, bitrate: null }),
      JSON.stringify([{ index: 1, audioIndex: 0, codec: 'aac', channels: 2, language: 'nor', title: null, default: true, bitrate: null }]), t,
    );
    run(
      `INSERT INTO subtitles (id, item_id, media_source_id, source, stream_index, language, title, format, forced, is_default, hearing_impaired, path, provider, created_at)
       VALUES ('sub1', 'm1', 'ms1', 'embedded', 2, 'nor', NULL, 'subrip', 0, 1, 0, NULL, NULL, ?),
              ('sub2', 'm1', 'ms1', 'downloaded', NULL, 'eng', 'SDH', 'srt', 0, 0, 1, '/data/subs/sub2.srt', 'opensubtitles', ?)`,
      t, t,
    );

    const r = await req('GET', '/api/items/m1/mediainfo');
    assert.equal(r.status, 200, r.raw);
    const f = r.body.files[0];
    assert.equal(f.fileName, 'Fjellet (2020).mkv');
    assert.equal(f.size, 21474836480);
    assert.equal(f.videoResolution, '4K');
    assert.equal(f.videoFrameRate, '24p');
    assert.equal(f.audioChannels, '5.1');
    const vv = f.video[0];
    assert.deepEqual(
      [vv.hdr, vv.level, vv.chromaLocation, vv.chromaSubsampling, vv.codedHeight, vv.colorTransfer, vv.scanType, vv.refFrames],
      ['HDR10', '5.1', 'topleft', '4:2:0', 2160, 'smpte2084', 'progressive', 1],
    );
    assert.equal(f.audio[0].channelLayout, '5.1(side)');
    assert.equal(f.audio[0].sampleRate, 48000);
    assert.equal(f.subtitles.length, 2);
    assert.deepEqual([f.subtitles[0].format, f.subtitles[0].external, f.subtitles[0].provider], ['srt', false, null]);
    assert.deepEqual([f.subtitles[1].source, f.subtitles[1].external, f.subtitles[1].provider, f.subtitles[1].hearingImpaired], ['downloaded', true, 'opensubtitles', true]);

    const e = await req('GET', '/api/items/e1/mediainfo');
    const ev = e.body.files[0].video[0];
    assert.deepEqual([ev.colorPrimaries, ev.chromaLocation, ev.scanType, ev.refFrames, ev.level], [null, null, null, null, '4.1']);
    assert.equal(e.body.files[0].audio[0].sampleRate, null);
    assert.equal(e.body.showTitle, 'Fjorden');

    const s = await req('GET', '/api/items/se/mediainfo');
    assert.deepEqual(s.body.episodes, [{ id: 'e1', title: 'Ankomst', seasonNumber: 1, episodeNumber: 1, fileCount: 1, size: 1000, videoResolution: '1080p' }]);
    assert.equal((await req('GET', '/api/items/sh/mediainfo')).body.episodes.length, 1);
    assert.equal((await req('GET', '/api/items/finnes-ikke/mediainfo')).status, 404);
  } finally {
    updateSettings({ engineMode: 'jellyfin' });
  }
});
