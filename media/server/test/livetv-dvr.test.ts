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

  test('ffmpeg copies the stream (no re-encoding) for the whole window', () => {
    const a = D.ffmpegArgs({ url: 'http://127.0.0.1:7979/api/livetv/feed/ch/nrk1.m3u8?k=x', userAgent: null }, '/tmp/x.ts', 3000.4);
    assert.deepEqual(a.slice(a.indexOf('-c'), a.indexOf('-c') + 2), ['-c', 'copy']);
    assert.equal(a[a.indexOf('-t') + 1], '3000');
    assert.equal(a[a.length - 1], '/tmp/x.ts');
    assert.ok(!a.includes('-user_agent'));
    assert.deepEqual(D.ffmpegArgs({ url: 'u', userAgent: 'Boks/1' }, 'o', 5).slice(5, 7), ['-user_agent', 'Boks/1']);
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
  child.kill = () => {
    setImmediate(() => child.emit('close', 255));
    return true;
  };
  setTimeout(() => {
    fs.writeFileSync(args[args.length - 1]!, Buffer.alloc(step.bytes, step.code ? 1 : 2));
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
    D.setDvrHooks({ detect: async () => ({ tool: 'comskip', breaks: [{ start: 60, end: 180 }] }) });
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

  test('record this programme: ffmpeg stops early (403) → restarted, parts joined, NFO + image, Jellyfin scans, commercials become segments', async () => {
    // Del 1 stopper med en feil, del 2 går til slutten
    plan = [{ bytes: 300_000, code: 1, ms: 10 }, { bytes: 500_000, code: 0, ms: 10 }];
    // Kort vindu: programmet slutter om 20 s (buffer 0), så omstarten skjer og del 2 avslutter opptaket
    programmesJf.push({ Id: id(205), ChannelId: CH1, Name: 'Nyhetsmorgen', StartDate: iso(Date.now() - MIN), EndDate: iso(Date.now() + 17_000), Overview: 'Morgen', ImageTags: { Primary: 'p5' } } as any);
    const r = await req('POST', '/api/livetv/recordings', { programId: id(205), prePad: 0, postPad: 0 }, viewer);
    assert.equal(r.status, 200, r.raw);
    const rid = r.body.recording.id;
    assert.equal((await req('POST', '/api/livetv/recordings', { programId: id(205) }, viewer)).status, 409);
    await until(() => D.recordingById(rid)?.status === 'done', 30_000);
    const rec = D.recordingById(rid)!;
    assert.equal(spawns.length, 2, 'startet på nytt etter feilen');
    assert.match(spawns[0]!.join(' '), /-i http:\/\/127\.0\.0\.1:\d+\/api\/livetv\/feed\/ch\/nrk1\.m3u8\?k=/);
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
    assert.equal((await req('DELETE', `/api/livetv/recordings/${done.id}`, undefined, kid)).status, 403);
    assert.equal((await req('DELETE', `/api/livetv/recordings/${done.id}`, undefined, viewer)).status, 200);
    assert.ok(!fs.existsSync(file));
    assert.ok(!fs.existsSync(path.dirname(file)), 'tom seriemappe ryddes bort');
  });
});
