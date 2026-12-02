// Opptak (DVR) og reklamehopp: planleggingen (serier, «bare nye», buffer, sletteregler), filnavn og NFO, opptakeren med
// en falsk ffmpeg (deler som skjøtes etter en omstart), comskip-tolkning (.edl/.txt), reserven med svart bilde + stillhet
// (også med ekte ffmpeg når den finnes), og API-et mot en falsk Jellyfin – helt til reklamesegmentene i segmentsystemet.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_LIVETV_LOGOS = 'off';
// Filnavnene bruker lokal tid (TZ): testene forventer norsk tid
process.env.TZ = 'Europe/Oslo';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-dvr-'));
const FOLDER = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-opptak-'));
process.env.SKJOLD_RECORDINGS_DIR = FOLDER;
// Ingen ekte comskip i testene (en falsk brukes der den trengs)
process.env.SKJOLD_COMSKIP = path.join(FOLDER, 'finnes-ikke-comskip');

const C = await import('../src/livetv/commercials.js');
const D = await import('../src/livetv/dvr.js');
const { run } = await import('../src/db.js');
const { ensurePresetSource } = await import('../src/livetv/store.js');

const MIN = 60_000;
const iso = (ms: number) => new Date(ms).toISOString();

// ---------------------------------------------------------------- comskip og reserven

describe('commercial detection', () => {
  test('EDL: cuts (0) and commercials (3) count, mute (1) and scene (2) do not; close breaks merge', () => {
    const b = C.parseEdl('12.50\t75.00\t0\n76.00\t140.00\t3\n300\t310\t1\nugyldig\n900.2 1080.9 3\n1000 1001 3\n');
    assert.deepEqual(b, [{ start: 12.5, end: 140 }, { start: 900.2, end: 1080.9 }]);
  });

  test('comskip .txt: frames at the given rate (2500 = 25 fps), 29.97 fps too', () => {
    const txt = 'FILE PROCESSING COMPLETE  90000 FRAMES AT  2500\n-------------------\n1250\t3125\n45000\t52500\n';
    assert.deepEqual(C.parseComskipTxt(txt), [{ start: 50, end: 125 }, { start: 1800, end: 2100 }]);
    assert.deepEqual(C.parseComskipTxt('FRAMES AT 2997\n----\n2997\t5994\n'), [{ start: 100, end: 200 }]);
    assert.deepEqual(C.parseComskipTxt('-----\n250\t500\n'), [{ start: 10, end: 20 }]);
  });

  test('fallback: black + silence together are cuts; a run of short spots becomes one break, the show is left alone', () => {
    const log = [
      '[blackdetect @ 0x1] black_start:599.8 black_end:600.2 black_duration:0.4',
      '[silencedetect @ 0x2] silence_start: 599.7',
      '[silencedetect @ 0x2] silence_end: 600.3 | silence_duration: 0.6',
      ...[620, 650, 665, 695].flatMap((t) => [
        `[blackdetect @ 0x1] black_start:${t - 0.2} black_end:${t + 0.2} black_duration:0.4`,
        `[silencedetect @ 0x2] silence_start: ${t - 0.3}`,
        `[silencedetect @ 0x2] silence_end: ${t + 0.3} | silence_duration: 0.6`,
      ]),
      // et svart bilde uten stillhet (scene i programmet) teller ikke
      '[blackdetect @ 0x1] black_start:1500 black_end:1500.5 black_duration:0.5',
    ].join('\n');
    const { blacks, silences } = C.parseDetectLog(log);
    assert.equal(blacks.length, 6);
    assert.equal(silences.length, 5);
    assert.deepEqual(C.fallbackBreaks(blacks, silences, 1800), [{ start: 600, end: 695 }]);
    // to skifter er ingen pause
    assert.deepEqual(C.fallbackBreaks(blacks.slice(0, 2), silences.slice(0, 2), 1800), []);
  });

  test('comskip runs with the ini and its EDL is read; exit code 1 (no commercials) is not an error', async () => {
    const fake = path.join(FOLDER, 'comskip-falsk.sh');
    fs.writeFileSync(fake, `#!/bin/sh
if [ "$1" = "--help" ]; then echo "Comskip 0.83"; exit 1; fi
out=""; for a in "$@"; do case "$a" in --output=*) out="\${a#--output=}";; esac; done
f="$(eval echo \\$$#)"; b="$(basename "$f" .ts)"
case "$f" in *ingen*) exit 1;; esac
printf '10.00\\t70.00\\t0\\n' > "$out/$b.edl"
exit 0
`);
    fs.chmodSync(fake, 0o755);
    process.env.SKJOLD_COMSKIP = fake;
    C.forgetComskip();
    const file = path.join(FOLDER, 'prøve.ts');
    fs.writeFileSync(file, 'x');
    const r = await C.detectCommercials(file);
    assert.deepEqual(r, { tool: 'comskip', breaks: [{ start: 10, end: 70 }] });
    const none = path.join(FOLDER, 'ingen.ts');
    fs.writeFileSync(none, 'x');
    assert.deepEqual(await C.detectCommercials(none), { tool: 'comskip', breaks: [] });
    assert.ok(!fs.readdirSync(FOLDER).some((f) => f.startsWith('.comskip-')), 'comskip-mappen ryddes bort');
    assert.ok(fs.existsSync(C.comskipIni()), 'comskip.ini ligger ved serveren');
    assert.match(fs.readFileSync(C.comskipIni(), 'utf8'), /output_edl=1/);
    process.env.SKJOLD_COMSKIP = path.join(FOLDER, 'finnes-ikke-comskip');
    C.forgetComskip();
  });

  test('fallback with real ffmpeg: black + silent gaps every 10 s become one break (skipped without ffmpeg)', async (t) => {
    if (spawnSync('ffmpeg', ['-version']).status !== 0) return t.skip('ffmpeg mangler');
    const file = path.join(FOLDER, 'reklame.ts');
    const gap = "between(mod(t\\,10)\\,9.6\\,10)";
    const r = spawnSync('ffmpeg', [
      '-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=160x90:rate=10:d=52', '-f', 'lavfi', '-i', 'sine=frequency=440:d=52',
      '-vf', `drawbox=enable='${gap}':c=black:t=fill`, '-af', `volume=enable='${gap}':volume=0`,
      '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-f', 'mpegts', file,
    ]);
    if (r.status !== 0) return t.skip(`ffmpeg kunne ikke lage prøven: ${r.stderr}`);
    const res = await C.detectCommercials(file, { duration: 52, useComskip: false });
    assert.equal(res.tool, 'ffmpeg');
    assert.equal(res.breaks.length, 1);
    assert.ok(Math.abs(res.breaks[0]!.start - 9.8) < 0.5 && Math.abs(res.breaks[0]!.end - 49.8) < 0.5, JSON.stringify(res.breaks));
  });
});

// ---------------------------------------------------------------- planlegging

describe('planning', () => {
  const T = Date.UTC(2026, 11, 2, 18, 0); // 19.00 i Oslo
  const prog = (id: string, title: string, start: number, extra: Partial<import('../src/livetv/dvr.js').GuideProgram> = {}) => ({
    id, title, episodeTitle: null, overview: null, start: iso(start), end: iso(start + 45 * MIN), isRepeat: false, imageUrl: null, ...extra,
  });

  test('series: same title (case, quotes, «(R)»), future only, nothing twice; «bare nye» skips repeats and seen episodes', () => {
    const progs = [
      prog('a', 'Dagsrevyen', T),
      prog('b', 'dagsrevyen (R)', T + 3 * 60 * MIN, { isRepeat: true }),
      prog('c', 'Debatten', T + 60 * MIN),
      prog('d', 'Dagsrevyen', T - 2 * 60 * MIN),
      prog('e', '«Dagsrevyen»', T + 24 * 60 * MIN, { episodeTitle: 'Del 2' }),
      prog('f', 'Dagsrevyen', T + 48 * 60 * MIN, { episodeTitle: 'Del 2' }),
    ];
    const all = D.planSeries({ title: 'Dagsrevyen', new_only: 0 }, progs, [], T - MIN);
    assert.deepEqual(all.map((p) => p.id), ['a', 'b', 'e', 'f']);
    const fresh = D.planSeries({ title: 'Dagsrevyen', new_only: 1 }, progs, [], T - MIN);
    assert.deepEqual(fresh.map((p) => p.id), ['a', 'e']);
    const existing = [{ program_id: 'a', start: iso(T), title: 'Dagsrevyen', episode_title: null, status: 'cancelled' as const }];
    assert.deepEqual(D.planSeries({ title: 'Dagsrevyen', new_only: 0 }, progs, existing, T - MIN).map((p) => p.id), ['b', 'e', 'f']);
  });

  test('retention: keep the newest N and/or delete after X days', () => {
    const now = Date.UTC(2026, 11, 10);
    const done = [1, 2, 3, 4, 5].map((d) => ({ id: `r${d}`, start: iso(now - d * 86400_000) }));
    assert.deepEqual(D.retentionVictims({ keep_count: 2, keep_days: null }, done, now).sort(), ['r3', 'r4', 'r5']);
    assert.deepEqual(D.retentionVictims({ keep_count: null, keep_days: 3 }, done, now).sort(), ['r4', 'r5']);
    assert.deepEqual(D.retentionVictims({ keep_count: null, keep_days: null }, done, now), []);
    // «Behold for alltid» teller ikke med og slettes aldri
    const kept = done.map((r) => ({ ...r, keep_forever: r.id === 'r4' ? 1 : 0 }));
    assert.deepEqual(D.retentionVictims({ keep_count: 2, keep_days: null }, kept, now).sort(), ['r3', 'r5']);
    assert.deepEqual(D.retentionVictims({ keep_count: null, keep_days: 3 }, kept, now), ['r5']);
  });

  test('series: a time window («bare kvelder», also across midnight) in local time', () => {
    const at = (h: number, m = 0) => Date.UTC(2026, 11, 2, h - 1, m); // Oslo = UTC+1 i desember
    const progs = [prog('m', 'Nyheter', at(7)), prog('d', 'Nyheter', at(13)), prog('k', 'Nyheter', at(19)), prog('n', 'Nyheter', at(23, 30)), prog('t', 'Nyheter', at(24, 30))];
    const pick = (from: string | null, to: string | null) => D.planSeries({ title: 'Nyheter', new_only: 0, time_from: from, time_to: to }, progs, [], at(6)).map((p) => p.id);
    assert.deepEqual(pick('18:00', '23:59'), ['k', 'n']);
    assert.deepEqual(pick('22:00', '02:00'), ['n', 't'], 'over midnatt');
    assert.deepEqual(pick(null, null), ['m', 'd', 'k', 'n', 't']);
  });

  test('repeat: daily, weekdays (Mon–Fri) and weekly at the same local time, also across the DST change', () => {
    const base = { start_time: '19:00', duration_min: 30, first_date: '2026-12-02', weekday: 3 } as const; // onsdag
    const from = Date.UTC(2026, 11, 2, 12);
    const to = from + 7 * 86400_000;
    const daily = D.repeatOccurrences({ ...base, repeat: 'daily' }, from, to);
    assert.equal(daily.length, 7);
    assert.equal(daily[0]!.start, '2026-12-02T18:00:00.000Z');
    assert.equal(daily[0]!.end, '2026-12-02T18:30:00.000Z');
    const wd = D.repeatOccurrences({ ...base, repeat: 'weekdays' }, from, to).map((o) => new Date(o.start).getUTCDay());
    assert.deepEqual(wd, [3, 4, 5, 1, 2], 'onsdag–fredag, så mandag og tirsdag');
    const weekly = D.repeatOccurrences({ ...base, repeat: 'weekly' }, from, from + 15 * 86400_000);
    assert.deepEqual(weekly.map((o) => o.start), ['2026-12-02T18:00:00.000Z', '2026-12-09T18:00:00.000Z', '2026-12-16T18:00:00.000Z']);
    assert.deepEqual(D.repeatOccurrences({ ...base, repeat: 'once' }, from, to), []);
    // Ikke før første dag, og en gang som allerede er over, tas ikke med
    assert.equal(D.repeatOccurrences({ ...base, repeat: 'daily' }, Date.UTC(2026, 11, 2, 19), to)[0]!.start, '2026-12-03T18:00:00.000Z');
    // Sommertid 29. mars 2027: 19.00 er 18.00 UTC før og 17.00 UTC etter
    const dst = D.repeatOccurrences({ ...base, first_date: '2027-03-27', repeat: 'daily' }, Date.UTC(2027, 2, 27), Date.UTC(2027, 2, 30));
    assert.deepEqual(dst.map((o) => o.start), ['2027-03-27T18:00:00.000Z', '2027-03-28T17:00:00.000Z', '2027-03-29T17:00:00.000Z']);
  });

  test('conflicts: with a limit of 2, the third overlapping recording is flagged; padding counts; 0 = no limit', () => {
    const rec = (id: string, startMin: number, lenMin: number, status: 'scheduled' | 'recording' = 'scheduled', created = '2026-12-01T00:00:00Z') => ({
      id, start: iso(T + startMin * MIN), end: iso(T + (startMin + lenMin) * MIN), pre_pad: 1, post_pad: 5, status, created_at: created,
    });
    const list = [rec('a', 0, 60), rec('b', 30, 60), rec('c', 45, 30), rec('d', 120, 30), rec('e', 60, 20)];
    const c = D.findConflicts(list, 2);
    assert.deepEqual(c.map((x) => x.recordingId), ['c', 'e'], 'c og e kolliderer med a og b (bufferen teller med)');
    assert.deepEqual(c[0]!.withIds.sort(), ['a', 'b']);
    // d (120–150) starter etter at e (60–80 + 5 min) er ferdig: ingen konflikt
    assert.ok(!c.some((x) => x.recordingId === 'd'));
    assert.equal(c[0]!.limit, 2);
    assert.deepEqual(D.findConflicts(list, 0), []);
    assert.deepEqual(D.findConflicts(list, 3).map((x) => x.recordingId), ['e'], 'a, b, c og e går samtidig rundt kl. 20.00');
    // Det som allerede tar opp, går foran det som starter tidligere men ennå ikke er i gang
    const now = [rec('x', 0, 60), rec('y', 10, 60, 'recording')];
    assert.deepEqual(D.findConflicts(now, 1).map((x) => x.recordingId), ['x']);
  });

  test('quality: the highest resolution not above the choice, «Spar plass» = lowest; size per hour from BANDWIDTH; hours of disk left', async () => {
    const M = await import('../src/livetv/m3u.js');
    const master = M.parseMasterPlaylist([
      '#EXTM3U',
      '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"', 'v360.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=1800000,RESOLUTION=960x540,CODECS="avc1.4d401f,mp4a.40.2"', 'v540.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"', 'v720.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=2900000,RESOLUTION=1280x720,CODECS="avc1.4d401f,mp4a.40.2"', 'v720lo.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=7800000,RESOLUTION=1920x1080,CODECS="avc1.640028,mp4a.40.2"', 'v1080.m3u8',
      '#EXT-X-STREAM-INF:BANDWIDTH=128000,CODECS="mp4a.40.2"', 'audio.m3u8',
    ].join('\n'));
    const pick = (q: any) => M.pickVariant(master, 6_000_000, q)!.variant.uri;
    assert.equal(pick('best'), 'v1080.m3u8', 'beste: høyest oppløsning, også over 6 Mbit/s');
    assert.equal(pick('1080p'), 'v1080.m3u8');
    assert.equal(pick('720p'), 'v720.m3u8', 'høyest bitrate i 720p');
    assert.equal(pick('540p'), 'v540.m3u8');
    assert.equal(pick('low'), 'v360.m3u8', 'aldri en ren lydvariant');
    assert.equal(M.pickVariant(master)!.variant.uri, 'v720.m3u8', 'uten kvalitet: som før (best opp til 6 Mbit/s)');
    // Bare 1080p i listen: 720p gir den minste som finnes
    const only = M.parseMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=7000000,RESOLUTION=1920x1080\nhd.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=9000000,RESOLUTION=3840x2160\nuhd.m3u8\n');
    assert.equal(M.pickVariant(only, 6_000_000, '720p')!.variant.uri, 'hd.m3u8');
    // Uten RESOLUTION: bitraten avgjør
    const noRes = M.parseMasterPlaylist('#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=2000000\na.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=4500000\nb.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=8000000\nc.m3u8\n');
    assert.equal(M.pickVariant(noRes, 6_000_000, '720p')!.variant.uri, 'b.m3u8');
    assert.equal(M.pickVariant(noRes, 6_000_000, '540p')!.variant.uri, 'a.m3u8');
    // Hovedlisten Jellyfin/opptakeren får: én variant
    assert.match(M.singleVariantPlaylist(['#EXTM3U', '#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360', 'lo.m3u8', '#EXT-X-STREAM-INF:BANDWIDTH=3500000,RESOLUTION=1280x720', 'hi.m3u8'].join('\n'), 6_000_000, 'low'), /lo\.m3u8\n$/);
    // 3,5 Mbit/s = 1,575 GB per time
    assert.equal(M.bytesPerHourOf(3_500_000), 1_575_000_000);
    assert.equal(D.hoursLeft(66e9, 1_575_000_000), 41);
    assert.equal(D.hoursLeft(5e9, 1e9), 5);
    assert.equal(D.hoursLeft(500e9, 1e9), 500);
    assert.equal(D.hoursLeft(0, 1e9), 0);
    assert.equal(D.resolutionLabel('1280x720'), '720p');
    assert.equal(D.estimatedBytes({ start: iso(T), end: iso(T + 60 * MIN), pre_pad: 0, post_pad: 0 }, 1e9), 1e9);
  });

  test('file name: one folder per title, «S<year>E<nr>», Oslo time, safe characters; NFO is escaped and locked', () => {
    const r = { title: 'Sport: «VM» / finale', episode_title: 'Del 1 <direkte>', start: iso(T), overview: 'A & B', channel_name: 'NRK1' };
    const p = D.recordingPath('/media/opptak', r, 2026, 3);
    assert.equal(p, '/media/opptak/Sport «VM» finale/Sport «VM» finale S2026E03 - 2026-12-02 19.00 - Del 1 direkte.ts');
    assert.equal(D.safeName('../..'), 'Opptak');
    const nfo = D.episodeNfo(r, 2026, 3);
    assert.match(nfo, /<title>Del 1 &lt;direkte&gt;<\/title>/);
    assert.match(nfo, /<plot>A &amp; B<\/plot>/);
    assert.match(nfo, /<aired>2026-12-02<\/aired>/);
    assert.match(nfo, /<lockdata>true<\/lockdata>/);
  });

  test('ffmpeg copies the stream (no re-encoding) for the whole window, as HLS (watch from start)', () => {
    const a = D.ffmpegArgs({ url: 'http://127.0.0.1:7979/api/livetv/feed/ch/nrk1.m3u8?k=x', userAgent: null }, '/tmp/x', 3000.4);
    assert.deepEqual(a.slice(a.indexOf('-c'), a.indexOf('-c') + 2), ['-c', 'copy']);
    assert.ok(!a.includes('-vcodec') && !a.includes('-c:v'), 'ingen omkoding');
    assert.equal(a[a.indexOf('-t') + 1], '3000');
    assert.equal(a[a.indexOf('-f') + 1], 'hls');
    assert.equal(a[a.indexOf('-hls_playlist_type') + 1], 'event');
    assert.equal(a[a.indexOf('-hls_segment_filename') + 1], '/tmp/x/s%05d.ts');
    assert.equal(a[a.length - 1], '/tmp/x/index.m3u8');
    assert.ok(!a.includes('-user_agent'));
    assert.deepEqual(D.ffmpegArgs({ url: 'u', userAgent: 'Boks/1' }, 'o', 5).slice(5, 7), ['-user_agent', 'Boks/1']);
    // Eget lydspor (egne kilder): to innganger, bilde fra den første og lyd fra den andre
    const two = D.ffmpegArgs({ url: 'v.m3u8', audioUrl: 'a.m3u8', userAgent: null }, 'o', 5);
    assert.deepEqual(two.filter((x, i) => two[i - 1] === '-i'), ['v.m3u8', 'a.m3u8']);
    assert.deepEqual(two.filter((x, i) => two[i - 1] === '-map'), ['0:v:0?', '1:a:0?']);
  });

  test('watch from start: the parts as one EVENT playlist with a discontinuity between them; ENDLIST when stopped', () => {
    const p1 = '#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.000000,\ns00000.ts\n#EXTINF:5.960000,\ns00001.ts\n';
    const p2 = '#EXTM3U\n#EXTINF:7.2,\ns00000.ts\n#EXTINF:6,\n../../etc/passwd\n';
    const text = D.livePlaylist([p1, null, p2], (part, name) => `seg/${part}/${name}?s=1`, false);
    const lines = text.trim().split('\n');
    assert.equal(lines[2], '#EXT-X-PLAYLIST-TYPE:EVENT');
    assert.equal(lines[3], '#EXT-X-TARGETDURATION:8');
    assert.deepEqual(lines.filter((l) => !l.startsWith('#')), ['seg/0/s00000.ts?s=1', 'seg/0/s00001.ts?s=1', 'seg/2/s00000.ts?s=1']);
    assert.equal(lines.filter((l) => l === '#EXT-X-DISCONTINUITY').length, 1);
    assert.ok(!text.includes('ENDLIST'));
    assert.ok(D.livePlaylist([p1], () => 'x', true).trim().endsWith('#EXT-X-ENDLIST'));
  });
});

// ---------------------------------------------------------------- opptakeren og API-et

const id = (n: number) => String(n).padStart(32, '0');
const CH1 = id(101);
const T0 = Date.now();
const programmesJf = [
  { Id: id(201), ChannelId: CH1, Name: 'Dagsrevyen', StartDate: iso(T0 - 2 * MIN), EndDate: iso(T0 + 30 * MIN), Overview: 'Nyheter', ImageTags: { Primary: 'p1' } },
  { Id: id(202), ChannelId: CH1, Name: 'Debatten', StartDate: iso(T0 + 30 * MIN), EndDate: iso(T0 + 90 * MIN), EpisodeTitle: 'Strøm' },
  { Id: id(203), ChannelId: CH1, Name: 'Debatten', StartDate: iso(T0 + 26 * 60 * MIN), EndDate: iso(T0 + 27 * 60 * MIN), EpisodeTitle: 'Skole' },
  { Id: id(204), ChannelId: CH1, Name: 'Debatten', StartDate: iso(T0 + 50 * 60 * MIN), EndDate: iso(T0 + 51 * 60 * MIN), EpisodeTitle: 'Strøm', IsRepeat: true },
];
const updates: any[] = [];
const libraries: any[] = [];
let itemPath: string | null = null;

const jellyfin = http.createServer((rq, rs) => {
  const url = new URL(rq.url ?? '/', 'http://x');
  const send = (d: unknown, s = 200, type = 'application/json') => {
    rs.writeHead(s, { 'content-type': type });
    rs.end(d === undefined ? '' : typeof d === 'string' ? d : JSON.stringify(d));
  };
  let body = '';
  rq.on('data', (c) => (body += c));
  rq.on('end', () => {
    const p = url.pathname;
    if (p === '/Users' && rq.method === 'GET') return send([]);
    if (p === '/Users/New') return send({ Id: 'jfuser1' });
    if (p === '/Users/AuthenticateByName') return send({ AccessToken: 'user-token' });
    if (/^\/Users\/[^/]+\/Policy$/.test(p)) return send(undefined, 204);
    if (/^\/Users\/[^/]+$/.test(p)) return send({ Id: 'jfuser1', Policy: {} });
    if (p === '/LiveTv/Channels') return send({ Items: [{ Id: CH1, Name: 'NRK1', ChannelNumber: '1', ImageTags: {} }] });
    if (p === '/LiveTv/Programs') {
      const minEnd = Date.parse(url.searchParams.get('minEndDate') ?? '');
      const maxStart = Date.parse(url.searchParams.get('maxStartDate') ?? '');
      return send({ Items: programmesJf.filter((x) => Date.parse(x.EndDate) > minEnd && Date.parse(x.StartDate) < maxStart) });
    }
    const prog = /^\/LiveTv\/Programs\/([0-9a-f]{32})$/.exec(p);
    if (prog) {
      const x = programmesJf.find((y) => y.Id === prog[1]);
      return x ? send(x) : send({ error: 'nei' }, 404);
    }
    if (/^\/Items\/[0-9a-f]{32}\/Images\/Primary$/.test(p)) return send(Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString('latin1'), 200, 'image/jpeg');
    if (p === '/Library/VirtualFolders' && rq.method === 'GET') return send(libraries);
    if (p === '/Library/VirtualFolders' && rq.method === 'POST') {
      libraries.push({ Name: url.searchParams.get('name'), CollectionType: url.searchParams.get('collectionType'), ItemId: id(900), Locations: JSON.parse(body).LibraryOptions.PathInfos.map((x: any) => x.Path) });
      return send(undefined, 204);
    }
    if (p === '/Library/Media/Updated') {
      updates.push(...JSON.parse(body).Updates);
      return send(undefined, 204);
    }
    if (p === '/Items') return send({ Items: itemPath ? [{ Id: id(950), Path: itemPath }] : [] });
    if (p.startsWith('/MediaSegments/')) return send({ Items: [] });
    send({ message: 'nope' }, 404);
  });
});

/** Falsk ffmpeg: skriver `bytes` til utfilen og avslutter med `code` etter `ms`. */
const spawns: string[][] = [];
let plan: { bytes: number; code: number; ms: number }[] = [];
function fakeSpawn(_cmd: string, args: string[]) {
  spawns.push(args);
  const step = plan.shift() ?? { bytes: 400_000, code: 0, ms: 20 };
  const child: any = new EventEmitter();
  child.stderr = new EventEmitter();
  let timer: NodeJS.Timeout | null = null;
  child.kill = () => {
    if (timer) clearTimeout(timer);
    setImmediate(() => child.emit('close', 255));
    return true;
  };
  timer = setTimeout(() => {
    // HLS: ett segment og spillelisten i delens mappe
    const dir = path.dirname(args[args.length - 1]!);
    if (!fs.existsSync(dir)) return;
    fs.writeFileSync(path.join(dir, 's00000.ts'), Buffer.alloc(step.bytes, step.code ? 1 : 2));
    fs.writeFileSync(args[args.length - 1]!, '#EXTM3U\n#EXT-X-TARGETDURATION:6\n#EXTINF:6.0,\ns00000.ts\n');
    if (step.code) child.stderr.emit('data', Buffer.from('[hls] HTTP error 403 Forbidden\n'));
    child.emit('close', step.code);
  }, step.ms);
  return child;
}

let app: FastifyInstance;
let admin = '';
let viewer = '';
let kid = '';
const req = async (method: string, url: string, body?: unknown, tok: string | null = admin) => {
  const res = await app.inject({ method: method as any, url, payload: body as any, headers: tok ? { authorization: `Bearer ${tok}` } : {} });
  let parsed: any = null;
  try {
    parsed = res.body ? JSON.parse(res.body) : null;
  } catch {
    /* tekst */
  }
  return { status: res.statusCode, body: parsed, raw: res.body };
};
const until = async (fn: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error('tidsavbrudd');
    await new Promise((r) => setTimeout(r, 25));
  }
};

describe('recorder and API', () => {
  before(async () => {
    await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`;
    const { updateSettings } = await import('../src/settings.js');
    updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false });
    const { engineState } = await import('../src/engine/state.js');
    const { setTarget } = await import('../src/engine/jellyfin/client.js');
    Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.11', managed: false, startedAt: null });
    setTarget({ url: base, apiKey: 'jf-key' });
    const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
    const { HttpError } = await import('../src/util/misc.js');
    admin = issueToken(createUser('admin', 'passord', true), 'Chrome', 'web');
    viewer = issueToken(createUser('seer', 'passord', false), 'Chrome', 'web');
    const kidId = createUser('barn', 'passord', false);
    run('UPDATE users SET is_kid = 1 WHERE id = ?', kidId);
    kid = issueToken(kidId, 'Chrome', 'web');
    ensurePresetSource();
    run(`INSERT INTO livetv_channels (id, source_id, preset_id, tvg_id, name, number, enabled) VALUES ('nrk1', 'presets', 'nrk1', 'skjold.nrk1', 'NRK1', 1, 1)`);
    D.setSpawner(fakeSpawn as any);
    const Fastify = (await import('fastify')).default;
    const { default: livetvRoutes } = await import('../src/routes/livetv.js');
    const { default: recordingRoutes } = await import('../src/routes/recordings.js');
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
    await app.register(livetvRoutes);
    await app.register(recordingRoutes);
    await app.ready();
    // Detekteringen er falsk her (comskip/ffmpeg er testet over)
    D.setDvrHooks({
      detect: async () => ({ tool: 'comskip', breaks: [{ start: 60, end: 180 }] }),
      // Varianten kvaliteten gir (hovedlisten hos kringkasteren nås ikke herfra)
      probe: async (_row, q) => (q === 'low' ? { resolution: '640x360', bandwidth: 800_000 } : { resolution: '1280x720', bandwidth: 3_500_000 }),
    });
  });

  after(async () => {
    D.setSpawner(null);
    await app.close();
    jellyfin.close();
  });

  test('settings: folder must be writable and absolute; pads 0–120 min; kids cannot record', async () => {
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { folder: 'relativ/mappe' })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { prePad: 500 })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { commercials: 'kanskje' })).status, 400);
    const ok = await req('PATCH', '/api/admin/livetv/dvr', { folder: FOLDER, prePad: 2, postPad: 5 });
    assert.equal(ok.status, 200, ok.raw);
    assert.equal(ok.body.folder, FOLDER);
    assert.ok(ok.body.status.disk.free > 0);
    assert.equal(ok.body.status.comskip, false);
    assert.equal(libraries[0]?.Name, 'Opptak', 'biblioteket «Opptak» lages for mappen');
    assert.equal(libraries[0]?.CollectionType, 'tvshows');
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { prePad: 1 }, viewer)).status, 403);
    assert.equal((await req('GET', '/api/livetv/recordings', undefined, kid)).status, 403);
  });

  test('series rule: every «Debatten» on the channel; «bare nye» skips the repeat; the guide shows the marks', async () => {
    const r = await req('POST', '/api/livetv/recordings', { programId: id(202), series: true, newOnly: true, keepCount: 5 }, viewer);
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.body.rule.title, 'Debatten');
    assert.equal(r.body.rule.keepCount, 5);
    const sched = r.body.overview.recordings.filter((x: any) => x.status === 'scheduled');
    assert.deepEqual(sched.map((x: any) => x.programId).sort(), [id(202), id(203)]);
    assert.equal(sched[0].prePad, 2, 'standardbufferen fra innstillingene');
    assert.equal((await req('POST', '/api/livetv/recordings', { programId: id(202), series: true }, viewer)).status, 409);
    const g = await req('GET', `/api/livetv/guide?from=${iso(T0 - 3600_000)}&to=${iso(T0 + 3 * 3600_000)}`, undefined, viewer);
    assert.equal(g.status, 200, g.raw);
    const marks = Object.fromEntries(g.body.programs.map((p: any) => [p.title, p.recording]));
    assert.deepEqual(marks, { Dagsrevyen: null, Debatten: 'series' });
    // Andre kan ikke slette regelen
    assert.equal((await req('DELETE', `/api/livetv/recordings/rules/${r.body.rule.id}`, undefined, kid)).status, 403);
    const p = await req('PATCH', `/api/livetv/recordings/rules/${r.body.rule.id}`, { keepDays: 30, postPad: 10 }, viewer);
    assert.equal(p.status, 200, p.raw);
    assert.equal(p.body.rules[0].keepDays, 30);
    assert.ok(p.body.recordings.filter((x: any) => x.status === 'scheduled').every((x: any) => x.postPad === 10));
    const del = await req('DELETE', `/api/livetv/recordings/rules/${r.body.rule.id}`, undefined, admin);
    assert.equal(del.status, 200);
    assert.equal(del.body.rules.length, 0);
    assert.equal(del.body.recordings.filter((x: any) => x.status === 'scheduled').length, 0);
  });

  test('manual recording: validation', async () => {
    assert.equal((await req('POST', '/api/livetv/recordings', {}, viewer)).status, 400);
    assert.equal((await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(T0 + MIN), end: iso(T0) }, viewer)).status, 400);
    assert.equal((await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(T0), end: iso(T0 + 13 * 3600_000) }, viewer)).status, 400);
    assert.equal((await req('POST', '/api/livetv/recordings', { channelId: 'finnes-ikke', start: iso(T0), end: iso(T0 + MIN) }, viewer)).status, 404);
    const r = await req('POST', '/api/livetv/recordings', { channelId: CH1, start: iso(T0 + 3600_000), end: iso(T0 + 7200_000), title: 'Kveld' }, viewer);
    assert.equal(r.status, 200, r.raw);
    assert.equal(r.body.recording.kind, 'manual');
    assert.equal(r.body.recording.channelId, 'nrk1', 'Jellyfin-kanalen blir Skjold-kanalen');
    assert.equal(r.body.recording.prePad, 0);
    const c = await req('POST', `/api/livetv/recordings/${r.body.recording.id}/cancel`, undefined, viewer);
    assert.equal(c.status, 200);
    assert.ok(!c.body.recordings.some((x: any) => x.id === r.body.recording.id), 'avbrutte planlagte vises ikke');
  });

  test('opptaksmaskinen: quality per recording, EPG search, series by title on all channels with a time window, repeats, keep forever, disk estimate', async () => {
    // Standardkvalitet og grense i innstillingene
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { quality: '4k' })).status, 400);
    assert.equal((await req('PATCH', '/api/admin/livetv/dvr', { maxConcurrent: 99 })).status, 400);
    const st = await req('PATCH', '/api/admin/livetv/dvr', { quality: '720p', maxConcurrent: 2 });
    assert.equal(st.status, 200, st.raw);
    assert.equal(st.body.quality, '720p');
    assert.equal(st.body.status.estimate.quality, '720p');
    assert.ok(st.body.status.estimate.hours > 0, 'plass til ca. N timer');

    // Kvalitetene for en kanal: variant og anslått størrelse per time
    const q = await req('GET', `/api/livetv/recordings/qualities?channelId=${CH1}`, undefined, viewer);
    assert.equal(q.status, 200, q.raw);
    assert.equal(q.body.channelId, 'nrk1');
    assert.equal(q.body.default, '720p');
    const low = q.body.qualities.find((x: any) => x.id === 'low');
    assert.deepEqual([low.resolutionLabel, low.estimatedBytesPerHour, low.measured], ['360p', 360_000_000, true]);
    assert.equal(q.body.qualities.find((x: any) => x.id === '720p').estimatedBytesPerHour, 1_575_000_000);

    // Søk i programoversikten
    assert.equal((await req('GET', '/api/livetv/guide/search?q=d', undefined, viewer)).status, 400);
    const sr = await req('GET', '/api/livetv/guide/search?q=debat', undefined, viewer);
    assert.equal(sr.status, 200, sr.raw);
    assert.deepEqual(sr.body.titles.map((t: any) => [t.title, t.count]), [['Debatten', 3]]);
    assert.ok(sr.body.programs.every((p: any) => p.title === 'Debatten'));

    // Ett program i «Spar plass»
    const one = await req('POST', '/api/livetv/recordings', { programId: id(202), quality: 'low' }, viewer);
    assert.equal(one.status, 200, one.raw);
    assert.equal(one.body.recording.quality, 'low');
    assert.equal(one.body.recording.qualityOverride, 'low');
    assert.equal(one.body.recording.estimatedBytesPerHour, 360_000_000);
    assert.equal((await req('POST', '/api/livetv/recordings', { programId: id(203), quality: '8k' }, viewer)).status, 400);
    // Endre kvalitet før start: tilbake til standard
    const ch = await req('PATCH', `/api/livetv/recordings/${one.body.recording.id}`, { quality: null }, viewer);
    assert.equal(ch.status, 200, ch.raw);
    assert.equal(ch.body.recordings.find((x: any) => x.id === one.body.recording.id).quality, '720p');
    await req('POST', `/api/livetv/recordings/${one.body.recording.id}/cancel`, undefined, viewer);

    // Serie fra søket: tittel, alle kanaler, bare kvelder (Debatten går kl. T0+30 min, T0+26 t og T0+50 t)
    assert.equal((await req('POST', '/api/livetv/recordings', { series: true, channelId: '*', title: 'Debatten', timeFrom: '25:00', timeTo: '23:00' }, viewer)).status, 400);
    const sx = await req('POST', '/api/livetv/recordings', { series: true, channelId: '*', title: 'debatten', quality: '1080p', keepCount: 3 }, viewer);
    assert.equal(sx.status, 200, sx.raw);
    assert.equal(sx.body.rule.allChannels, true);
    assert.equal(sx.body.rule.channelName, 'Alle kanaler');
    assert.equal(sx.body.rule.quality, '1080p');
    assert.equal(sx.body.rule.upcoming, 2, 'de to andre sendingene (også reprisen uten «bare nye»); den avbrutte kommer ikke tilbake');
    const ruleRecs = sx.body.overview.recordings.filter((x: any) => x.ruleId === sx.body.rule.id);
    assert.ok(ruleRecs.every((x: any) => x.channelId === 'nrk1' && x.quality === '1080p'));
    assert.equal((await req('POST', '/api/livetv/recordings', { series: true, channelId: '*', title: 'Debatten' }, viewer)).status, 409);
    const g = await req('GET', `/api/livetv/guide?from=${iso(T0)}&to=${iso(T0 + 3 * 3600_000)}`, undefined, viewer);
    assert.equal(g.body.programs.find((p: any) => p.title === 'Debatten').recording, 'series');
    // Tidsrom på regelen: bare sendingen som starter i tidsrommet blir igjen
    const local = (ms: number) => new Intl.DateTimeFormat('nb-NO', { timeZone: 'Europe/Oslo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms)).replace('.', ':');
    const first = local(T0 + 26 * 60 * MIN);
    const pw = await req('PATCH', `/api/livetv/recordings/rules/${sx.body.rule.id}`, { timeFrom: first, timeTo: first }, viewer);
    assert.equal(pw.status, 200, pw.raw);
    await until(() => D.recordings(['scheduled']).filter((x) => x.rule_id === sx.body.rule.id).length > 0);
    const left = D.recordings(['scheduled']).filter((x) => x.rule_id === sx.body.rule.id);
    assert.ok(left.length >= 1 && left.every((x) => local(Date.parse(x.start)) === first), 'bare sendinger i tidsrommet');
    // Pause: planlagte fjernes, regelen står
    const pz = await req('PATCH', `/api/livetv/recordings/rules/${sx.body.rule.id}`, { enabled: false }, viewer);
    assert.equal(pz.body.rules.find((r: any) => r.id === sx.body.rule.id).paused, true);
    assert.equal(pz.body.recordings.filter((x: any) => x.ruleId === sx.body.rule.id && x.status === 'scheduled').length, 0);
    await req('DELETE', `/api/livetv/recordings/rules/${sx.body.rule.id}`, undefined, viewer);

    // Manuelt, gjentatt: ukedager kl. 06.00–06.30, 8 dager frem
    const start = Date.parse(`${new Date(T0 + 86400_000).toISOString().slice(0, 10)}T05:00:00Z`);
    assert.equal((await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(start), end: iso(start + 30 * MIN), repeat: 'hver-dag' }, viewer)).status, 400);
    const rp = await req('POST', '/api/livetv/recordings', { channelId: 'nrk1', start: iso(start), end: iso(start + 30 * MIN), title: 'Morgen', repeat: 'weekdays', quality: '540p' }, viewer);
    assert.equal(rp.status, 200, rp.raw);
    assert.equal(rp.body.rule.kind, 'manual');
    assert.equal(rp.body.rule.repeat, 'weekdays');
    assert.equal(rp.body.rule.durationMinutes, 30);
    const occ = rp.body.overview.recordings.filter((x: any) => x.ruleId === rp.body.rule.id);
    assert.ok(occ.length >= 5 && occ.length <= 7, `${occ.length} ganger`);
    assert.ok(occ.every((x: any) => ![0, 6].includes(new Date(x.start).getUTCDay()) && x.repeat === 'weekdays' && x.quality === '540p'));
    await req('DELETE', `/api/livetv/recordings/rules/${rp.body.rule.id}`, undefined, viewer);
    assert.equal((await req('GET', '/api/livetv/recordings', undefined, viewer)).body.recordings.filter((x: any) => x.ruleId === rp.body.rule.id && x.status === 'scheduled').length, 0);
  });

  test('conflicts: the overview warns; above the limit a recording waits for a free slot; watch from start while recording', async () => {
    await req('PATCH', '/api/admin/livetv/dvr', { maxConcurrent: 1 });
    const row = (await import('../src/livetv/store.js')).channelById('nrk1')!;
    const a = D.insertRecording({ kind: 'manual', channel: row, title: 'Først', start: iso(Date.now() + 2000), end: iso(Date.now() + 10 * MIN), prePad: 0, postPad: 0 });
    const b = D.insertRecording({ kind: 'manual', channel: row, title: 'Andre', start: iso(Date.now() + 3000), end: iso(Date.now() + 10 * MIN), prePad: 0, postPad: 0 });
    const o = await req('GET', '/api/livetv/recordings', undefined, viewer);
    assert.deepEqual(o.body.conflicts.map((c: any) => [c.title, c.withTitles]), [['Andre', ['Først']]]);
    assert.equal(o.body.recordings.find((x: any) => x.id === b.id).conflict.limit, 1);
    assert.equal(o.body.status.conflicts, 1);
    // ffmpeg går lenge (stoppes under)
    plan = [{ bytes: 400_000, code: 0, ms: 60_000 }];
    const before = spawns.length;
    await D.tick({ guide: async () => null }, Date.now() + 4000);
    assert.equal(D.recordingById(a.id)!.status, 'recording');
    assert.equal(D.recordingById(b.id)!.status, 'scheduled');
    assert.match(D.recordingById(b.id)!.error ?? '', /^Venter på ledig plass/);
    await until(() => spawns.length === before + 1);
    assert.ok(spawns[spawns.length - 1]!.join(' ').includes('&q=720p'), 'standardkvaliteten går til Skjolds kanaladresse');
    assert.equal(D.recordingById(a.id)!.resolution, '1280x720', 'varianten lagres på opptaket');
    // «Se fra start»: delen som HLS
    const dir = JSON.parse(D.recordingById(a.id)!.parts!)[0];
    fs.writeFileSync(path.join(dir, 's00000.ts'), Buffer.alloc(1880, 7));
    fs.writeFileSync(path.join(dir, 'index.m3u8'), '#EXTM3U\n#EXTINF:6.0,\ns00000.ts\n');
    const w = await req('GET', `/api/livetv/recordings/${a.id}/watch`, undefined, viewer);
    assert.equal(w.status, 200, w.raw);
    assert.equal(w.body.live, true);
    const pl = await req('GET', w.body.url, undefined, viewer);
    assert.equal(pl.status, 200, pl.raw);
    assert.match(pl.raw, /#EXT-X-PLAYLIST-TYPE:EVENT/);
    assert.ok(!pl.raw.includes('ENDLIST'));
    const segUrl = pl.raw.split('\n').find((l) => l.startsWith('seg/'))!;
    const seg = await app.inject({ method: 'GET', url: w.body.url.replace(/index\.m3u8\?.*$/, segUrl), headers: { authorization: `Bearer ${viewer}` } });
    assert.equal(seg.statusCode, 200);
    assert.equal(seg.rawPayload.length, 1880);
    assert.equal((await req('GET', w.body.url.replace(/s=[^&]+/, 's=feil'), undefined, viewer)).status, 404);
    assert.equal((await app.inject({ method: 'GET', url: w.body.url.replace(/index\.m3u8\?(.*)$/, 'seg/0/..%2F..%2Fx.ts?$1'), headers: { authorization: `Bearer ${viewer}` } })).statusCode, 404);
    // Stopp: det andre får plass
    await req('POST', `/api/livetv/recordings/${a.id}/cancel`, undefined, admin);
    await until(() => !D.isActive(a.id));
    await D.tick({ guide: async () => null }, Date.now() + 4000);
    assert.equal(D.recordingById(b.id)!.status, 'recording');
    await req('POST', `/api/livetv/recordings/${b.id}/cancel`, undefined, admin);
    await until(() => !D.isActive(b.id));
    await req('PATCH', '/api/admin/livetv/dvr', { maxConcurrent: 2, quality: 'best' });
  });

  test('record this programme: ffmpeg stops early (403) → restarted, parts joined, NFO + image, Jellyfin scans, commercials become segments', async () => {
    // Del 1 stopper med en feil, del 2 går til slutten
    plan = [{ bytes: 300_000, code: 1, ms: 10 }, { bytes: 500_000, code: 0, ms: 10 }];
    // Kort vindu: programmet slutter om 20 s (buffer 0), så omstarten skjer og del 2 avslutter opptaket
    programmesJf.push({ Id: id(205), ChannelId: CH1, Name: 'Nyhetsmorgen', StartDate: iso(Date.now() - MIN), EndDate: iso(Date.now() + 17_000), Overview: 'Morgen', ImageTags: { Primary: 'p5' } } as any);
    const before = spawns.length;
    const r = await req('POST', '/api/livetv/recordings', { programId: id(205), prePad: 0, postPad: 0 }, viewer);
    assert.equal(r.status, 200, r.raw);
    const rid = r.body.recording.id;
    assert.equal((await req('POST', '/api/livetv/recordings', { programId: id(205) }, viewer)).status, 409);
    await until(() => D.recordingById(rid)?.status === 'done', 30_000);
    const rec = D.recordingById(rid)!;
    assert.equal(spawns.length - before, 2, 'startet på nytt etter feilen');
    assert.match(spawns[before]!.join(' '), /-i http:\/\/127\.0\.0\.1:\d+\/api\/livetv\/feed\/ch\/nrk1\.m3u8\?k=/);
    assert.equal(rec.restarts, 1);
    assert.equal(rec.size, 800_000, 'delene er skjøtt');
    assert.ok(rec.file!.startsWith(path.join(FOLDER, 'Nyhetsmorgen') + path.sep));
    assert.match(path.basename(rec.file!), /^Nyhetsmorgen S\d{4}E01 - \d{4}-\d\d-\d\d \d\d\.\d\d\.ts$/);
    assert.ok(fs.existsSync(rec.file!.replace(/\.ts$/, '.nfo')));
    assert.ok(fs.existsSync(rec.file!.replace(/\.ts$/, '-thumb.jpg')));
    assert.ok(fs.existsSync(path.join(path.dirname(rec.file!), 'tvshow.nfo')));
    assert.ok(!fs.readdirSync(path.join(FOLDER, '.skjold-opptak')).length, 'delfilene er borte');
    // «done» skrives før Jellyfin får beskjed – vent på skanningen
    await until(() => updates.some((u) => u.Path === rec.file && u.UpdateType === 'Created'));
    // Jellyfin har skannet: reklamepausene kobles til elementet
    itemPath = rec.file;
    await until(() => D.recordingById(rid)?.commercial_status === 'done');
    const { attachSegments } = D;
    await attachSegments(rid);
    const { segmentsFor } = await import('../src/engine/jellyfin/items.js');
    const segs = await segmentsFor(id(950));
    assert.deepEqual(segs.map((s: any) => [s.type, s.start, s.end]), [['commercial', 60, 180]]);
    const list = await req('GET', '/api/livetv/recordings', undefined, viewer);
    const view = list.body.recordings.find((x: any) => x.id === rid);
    assert.equal(view.commercials.count, 1);
    assert.equal(view.itemId, id(950));
    assert.equal(view.status, 'done');
  });

  test('a recording the server missed fails with an alert; delete removes the file', async () => {
    const row = (await import('../src/livetv/store.js')).channelById('nrk1')!;
    const missed = D.insertRecording({ kind: 'manual', channel: row, title: 'Glemt', start: iso(T0 - 3 * 3600_000), end: iso(T0 - 2 * 3600_000), prePad: 0, postPad: 0 });
    await D.tick({ guide: async () => null });
    assert.equal(D.recordingById(missed.id)!.status, 'failed');
    const { listAlerts } = await import('../src/admin/alerts.js');
    assert.ok(listAlerts({ source: 'dvr' }).some((a) => a.message.includes('Glemt')));
    const done = (await req('GET', '/api/livetv/recordings', undefined, viewer)).body.recordings.find((x: any) => x.status === 'done');
    const file = D.recordingById(done.id)!.file!;
    // «Behold for alltid»
    const kf = await req('PATCH', `/api/livetv/recordings/${done.id}`, { keepForever: true }, viewer);
    assert.equal(kf.body.recordings.find((x: any) => x.id === done.id).keepForever, true);
    assert.equal((await req('PATCH', `/api/livetv/recordings/${done.id}`, { quality: 'low' }, viewer)).status, 400, 'kvaliteten kan ikke endres etterpå');
    assert.equal((await req('DELETE', `/api/livetv/recordings/${done.id}`, undefined, kid)).status, 403);
    assert.equal((await req('DELETE', `/api/livetv/recordings/${done.id}`, undefined, viewer)).status, 200);
    assert.ok(!fs.existsSync(file));
    assert.ok(!fs.existsSync(path.dirname(file)), 'tom seriemappe ryddes bort');
  });
});
