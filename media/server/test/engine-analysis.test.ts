// Jellyfin mode: Skjold's own intro/credits detection (engine/jellyfin/analysis.ts), segment merging and HLS proxy helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-analysis-test-'));

const { markerKinds, seasonSignature, chaptersOf, hasTrickplay, shouldResumeTrickplay, sigCovers, mergeSig, planMarkerRun, queueAllMarkers } = await import('../src/engine/jellyfin/analysis.js');
const { detectEpisodes } = await import('../src/segments/detect.js');
const { POINT } = await import('../src/segments/fingerprint.js');
const { segmentsFor } = await import('../src/engine/jellyfin/items.js');
const { stripKeys, trickplayFor } = await import('../src/engine/jellyfin/playback.js');
const { encodingPatch } = await import('../src/engine/jellyfin/settingsSync.js');
const { setTarget } = await import('../src/engine/jellyfin/client.js');
const { run } = await import('../src/db.js');
const { getSettings, updateSettings } = await import('../src/settings.js');
const { engineState } = await import('../src/engine/state.js');
const { listTasks } = await import('../src/tasks.js');
const { get } = await import('../src/db.js');

function rand(seed: number) {
  let s = seed >>> 0;
  return () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0);
}
const series = (seconds: number, seed: number) => {
  const r = rand(seed);
  return Array.from({ length: Math.round(seconds / POINT) }, () => r());
};

test('marker kinds follow «Intromarkører» / «Rulletekstmarkører»', () => {
  const s = { introMarkersMode: 'scheduledAndAdded', creditsMarkersMode: 'scheduled', segmentDetection: true };
  assert.deepEqual(markerKinds(s, 'added'), { intro: true, credits: false });
  assert.deepEqual(markerKinds(s, 'scheduled'), { intro: true, credits: true });
  assert.deepEqual(markerKinds({ ...s, creditsMarkersMode: 'never' }, 'scheduled'), { intro: true, credits: false });
  assert.deepEqual(markerKinds({ ...s, segmentDetection: false }, 'scheduled'), { intro: false, credits: false });
});

test('season signature changes with files and kinds, not with order', () => {
  const k = { intro: true, credits: true };
  const a = seasonSignature([{ id: 'a', size: 1 }, { id: 'b', size: 2 }], k);
  assert.equal(a, seasonSignature([{ id: 'b', size: 2 }, { id: 'a', size: 1 }], k));
  assert.notEqual(a, seasonSignature([{ id: 'a', size: 1 }, { id: 'b', size: 3 }], k)); // file replaced
  assert.notEqual(a, seasonSignature([{ id: 'a', size: 1 }, { id: 'b', size: 2 }, { id: 'c', size: 9 }], k)); // episode added
  assert.notEqual(a, seasonSignature([{ id: 'a', size: 1 }, { id: 'b', size: 2 }], { intro: true, credits: false }));
});

test('hasTrickplay: true only when a resolution has thumbnails', () => {
  assert.equal(hasTrickplay({}), false);
  assert.equal(hasTrickplay({ Trickplay: {} }), false);
  assert.equal(hasTrickplay({ Trickplay: { abc: { '320': { ThumbnailCount: 0 } } } }), false);
  assert.equal(hasTrickplay({ Trickplay: { abc: { '320': { ThumbnailCount: 412 } } } }), true);
});

test('Jellyfin chapters get end times', () => {
  const c = chaptersOf([{ StartPositionTicks: 900_000_000, Name: 'Intro' }, { StartPositionTicks: 0, Name: 'Kold åpning' }], 1200);
  assert.deepEqual(c, [{ start: 0, end: 90, title: 'Kold åpning' }, { start: 90, end: 1200, title: 'Intro' }]);
  assert.deepEqual(chaptersOf(null, 10), []);
});

test('detectEpisodes: shared intro at different offsets and shared credits (Jellyfin items, no database)', async () => {
  const intro = series(30, 777);
  const credits = series(40, 999);
  const duration = 1500;
  // start region = first 600 s, end region = last 360 s (computeFingerprint)
  const offsets = [60, 95, 12];
  const start = offsets.map((o, i) => [...series(o, 10 + i), ...intro, ...series(600 - o - 30, 20 + i)]);
  const end = offsets.map((_, i) => [...series(320, 30 + i), ...credits]);
  const eps = offsets.map((_, i) => ({ id: `ep${i}`, sourceId: `ms${i}`, path: '/dev/null', duration, chapters: [] }));
  const getFp = async (ep: { id: string }, region: 'start' | 'end') => {
    const i = Number(ep.id.slice(2));
    return region === 'start' ? { data: Uint32Array.from(start[i]!), start: 0 } : { data: Uint32Array.from(end[i]!), start: duration - 360 };
  };
  const r = await detectEpisodes(eps, { intro: true, credits: true }, getFp);
  offsets.forEach((o, i) => {
    const segs = r.get(`ep${i}`)!;
    const it = segs.find((s) => s.type === 'intro')!;
    const cr = segs.find((s) => s.type === 'credits')!;
    assert.ok(it && Math.abs(it.start - o) < 1.5 && Math.abs(it.end - (o + 30)) < 1.5, `ep${i} intro ${it?.start}–${it?.end} (ventet ${o}–${o + 30})`);
    assert.ok(cr && Math.abs(cr.start - (duration - 40)) < 1.5 && cr.end === duration, `ep${i} credits ${cr?.start}–${cr?.end}`);
  });
  // Intro only: no credits
  const onlyIntro = await detectEpisodes(eps, { intro: true, credits: false }, getFp);
  assert.ok([...onlyIntro.values()].every((s) => !s.some((x) => x.type === 'credits')));
});

test('segmentsFor: Jellyfin segments win per kind, Skjold detection fills in, manual overrides win over both', async () => {
  const item = 'a'.repeat(32);
  const srv = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url?.startsWith(`/MediaSegments/${item}`)) {
      res.end(JSON.stringify({ Items: [{ Id: 'jf1', Type: 'Intro', StartTicks: 50_000_000, EndTicks: 350_000_000 }] }));
    } else res.end(JSON.stringify({ Items: [] }));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  setTarget({ url: `http://127.0.0.1:${(srv.address() as any).port}`, apiKey: 'k' });
  try {
    const now = new Date().toISOString();
    run('INSERT INTO jf_segments (item_id, id, type, start, "end", created_at, source) VALUES (?, ?, ?, ?, ?, ?, ?)', item, 'd1', 'intro', 1, 31, now, 'detected');
    run('INSERT INTO jf_segments (item_id, id, type, start, "end", created_at, source) VALUES (?, ?, ?, ?, ?, ?, ?)', item, 'd2', 'credits', 1300, 1400, now, 'detected');
    const merged = await segmentsFor(item);
    assert.deepEqual(merged.map((s) => [s.type, s.start, s.end, s.source]), [['intro', 5, 35, 'detected'], ['credits', 1300, 1400, 'detected']]);
    assert.equal(merged[0]!.id, 'jf1'); // Jellyfin's own intro, not Skjold's
    // Manual override: only manual rows
    run('INSERT INTO jf_segments (item_id, id, type, start, "end", created_at) VALUES (?, ?, ?, ?, ?, ?)', item, 'm1', 'intro', 2, 40, now);
    run('INSERT INTO jf_segment_overrides (item_id, updated_at) VALUES (?, ?)', item, now);
    assert.deepEqual((await segmentsFor(item)).map((s) => [s.id, s.source]), [['m1', 'manual']]);
  } finally {
    setTarget(null);
    srv.close();
  }
});

test('playlist keys are stripped without breaking quoted URIs (trickplay image stream)', () => {
  const line = '#EXT-X-IMAGE-STREAM-INF:BANDWIDTH=4844,RESOLUTION=320x180,CODECS="jpeg",URI="Trickplay/320/tiles.m3u8?MediaSourceId=abc&ApiKey=secret"';
  assert.equal(stripKeys(line), '#EXT-X-IMAGE-STREAM-INF:BANDWIDTH=4844,RESOLUTION=320x180,CODECS="jpeg",URI="Trickplay/320/tiles.m3u8?MediaSourceId=abc"');
  assert.equal(stripKeys('main.m3u8?api_key=x&DeviceId=d'), 'main.m3u8?DeviceId=d');
  assert.equal(stripKeys('hls1/main/0.mp4?DeviceId=d&ApiKey=x'), 'hls1/main/0.mp4?DeviceId=d');
});

test('Jellyfin never throttles the transcoder (seeking), whatever the builtin buffer says', () => {
  assert.equal(encodingPatch({ ...getSettings(), throttleBufferSec: 60 }, true).EnableThrottling, false);
});

test('trickplay info: Jellyfin tile layout, sheet URL names the source that has the sheets', () => {
  const info = { Width: 320, Height: 180, TileWidth: 10, TileHeight: 10, ThumbnailCount: 72, Interval: 10000 };
  const d = { Id: 'a'.repeat(32), Trickplay: { ['a'.repeat(32)]: { '320': info } } };
  assert.deepEqual(trickplayFor(d, 'a'.repeat(32)), {
    interval: 10, width: 320, height: 180, columns: 10, rows: 10, count: 72, sheetUrl: `/api/trickplay/${'a'.repeat(32)}/320/{index}.jpg`,
  });
  // Another version without sheets of its own: fall back to the item's sheets – and their URL
  assert.equal(trickplayFor(d, 'b'.repeat(32))!.sheetUrl, `/api/trickplay/${'a'.repeat(32)}/320/{index}.jpg`);
  assert.equal(trickplayFor({ Id: 'c'.repeat(32) }, 'c'.repeat(32)), null);
});

test('missing media file: a renamed folder next to it is suggested', async () => {
  const { lookAlike } = await import('../src/engine/jellyfin/missingFile.js');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-missing-'));
  fs.mkdirSync(path.join(root, 'Gran Torino (2008)'));
  fs.mkdirSync(path.join(root, 'Gravity (2013)'));
  assert.equal(lookAlike(path.join(root, 'Gran Torino (2008) [1080p]')), path.join(root, 'Gran Torino (2008)'));
  assert.equal(lookAlike(path.join(root, 'Heat (1995)')), null);
  fs.rmSync(root, { recursive: true, force: true });
});

test('shouldResumeTrickplay: only after Jellyfin restarted mid-job, once per run, within a day', () => {
  const now = Date.parse('2026-11-30T21:00:00Z');
  const task = (Status: string, EndTimeUtc = '2026-11-30T20:36:00Z', State = 'Idle') => ({ State, LastExecutionResult: { Status, EndTimeUtc } });
  const o = { mode: 'scan', resumedFor: null as string | null, now };
  assert.equal(shouldResumeTrickplay(task('Aborted'), o), true);
  assert.equal(shouldResumeTrickplay(task('Aborted'), { ...o, resumedFor: '2026-11-30T20:36:00Z' }), false);
  assert.equal(shouldResumeTrickplay(task('Cancelled'), o), false);
  assert.equal(shouldResumeTrickplay(task('Completed'), o), false);
  assert.equal(shouldResumeTrickplay(task('Aborted', '2026-11-28T20:36:00Z'), o), false);
  assert.equal(shouldResumeTrickplay(task('Aborted', undefined, 'Running'), o), false);
  assert.equal(shouldResumeTrickplay(task('Aborted'), { ...o, mode: 'never' }), false);
  assert.equal(shouldResumeTrickplay(undefined, o), false);
});

test('sigCovers / mergeSig: «ic» dekker «i» for de samme filene, typene samles når filene er de samme', () => {
  const eps = [{ id: 'a', size: 1 }];
  const ic = seasonSignature(eps, { intro: true, credits: true });
  const i = seasonSignature(eps, { intro: true, credits: false });
  const c = seasonSignature(eps, { intro: false, credits: true });
  assert.equal(sigCovers(ic, i), true);
  assert.equal(sigCovers(i, ic), false);
  assert.equal(sigCovers(ic, seasonSignature([{ id: 'a', size: 2 }], { intro: true, credits: false })), false); // ny fil
  assert.equal(sigCovers(null, i), false);
  assert.equal(mergeSig(i, c), ic);
  assert.equal(mergeSig(null, i), i);
  assert.equal(mergeSig(seasonSignature([{ id: 'a', size: 2 }], { intro: false, credits: true }), i), i); // filene endret: bare de nye typene
});

test('planMarkerRun: analysert uten funn prøves på nytt én gang (knappen), aldri av den automatiske kontrollen', () => {
  const kinds = { intro: true, credits: true };
  const sig = (id: string) => seasonSignature([{ id, size: 1 }], kinds);
  const seasons = [
    { seasonId: 's-ny', sig: sig('ny'), episodeIds: ['n1'] },
    { seasonId: 's-hull', sig: sig('hull'), episodeIds: ['h1', 'h2', 'h3'] },
    { seasonId: 's-ferdig', sig: sig('ferdig'), episodeIds: ['f1'] },
    { seasonId: 's-provd', sig: sig('provd'), episodeIds: ['p1', 'p2'] },
    { seasonId: 's-manuell', sig: sig('manuell'), episodeIds: ['m1'] },
    { seasonId: 's-ko', sig: sig('ko'), episodeIds: ['k1'] },
    { seasonId: 's-feil', sig: sig('feil'), episodeIds: ['x1'] },
  ];
  const now = Date.parse('2026-12-13T12:00:00Z');
  const st = {
    known: new Map([
      ['s-hull', { signature: sig('hull'), retried: false }],
      ['s-ferdig', { signature: sig('ferdig'), retried: false }],
      ['s-provd', { signature: sig('provd'), retried: true }],
      ['s-manuell', { signature: sig('manuell'), retried: false }],
    ]),
    intro: new Set(['h1', 'f1']),
    credits: new Set(['h1', 'h2', 'f1', 'p1']),
    manual: new Set(['m1']),
    pending: new Set(['s-ko']),
    failedAt: new Map([[`s-feil:${sig('feil')}`, now - 3600_000]]),
  };
  const auto = planMarkerRun(seasons, kinds, st, { retryMissing: false, force: false, now });
  assert.deepEqual(auto.fresh, ['s-ny']);
  assert.deepEqual(auto.retry, []);
  const knapp = planMarkerRun(seasons, kinds, st, { retryMissing: true, force: false, now });
  assert.deepEqual(knapp.fresh, ['s-ny']);
  assert.deepEqual(knapp.retry, ['s-hull']);
  assert.equal(knapp.retryEpisodes, 2); // h2 mangler intro, h3 mangler begge
  assert.equal(knapp.exhausted, 1);
  assert.equal(knapp.exhaustedEpisodes, 2);
  assert.equal(knapp.inQueue, 1);
  assert.equal(knapp.failedRecently, 1);
  const tving = planMarkerRun(seasons, kinds, st, { retryMissing: true, force: true, now });
  assert.deepEqual(tving.fresh, ['s-ny', 's-feil']);
  assert.deepEqual(tving.retry, ['s-hull', 's-provd']);
  assert.equal(tving.inQueue, 1); // det som står i kø, legges aldri i kø to ganger
  // Bare rulletekst slått på: intro som mangler, teller ikke («ic» lagret dekker «c»)
  const bareRulletekst = planMarkerRun(seasons, { intro: false, credits: true }, st, { retryMissing: true, force: false, now });
  assert.equal(bareRulletekst.retryEpisodes, 1); // h3
  assert.equal(bareRulletekst.exhaustedEpisodes, 1); // p2
});

test('«Finn intro og rulletekst»: sesonger analysert uten funn ble hoppet over for alltid – nå prøves de på nytt én gang', async () => {
  const eps = [
    { Id: 'e'.repeat(31) + '1', Path: '/finnes/ikke/S01E01.mkv' },
    { Id: 'e'.repeat(31) + '2', Path: '/finnes/ikke/S01E02.mkv' },
  ].map((e, i) => ({ ...e, Type: 'Episode', SeasonId: 'sesong1', SeriesId: 'serie1', SeriesName: '3 Body Problem', SeasonName: 'Sesong 1', IndexNumber: i + 1, ParentIndexNumber: 1 }));
  const srv = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const u = new URL(req.url ?? '/', 'http://x');
    const ids = u.searchParams.get('ids');
    const items = ids ? eps.filter((e) => ids.split(',').includes(e.Id)) : eps;
    res.end(JSON.stringify({ Items: items, TotalRecordCount: items.length }));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', () => r()));
  setTarget({ url: `http://127.0.0.1:${(srv.address() as any).port}`, apiKey: 'k' });
  updateSettings({ engineMode: 'jellyfin', introMarkersMode: 'scheduledAndAdded', creditsMarkersMode: 'scheduledAndAdded', segmentDetection: true });
  engineState.ready = true;
  const idle = async () => {
    for (let i = 0; i < 200 && listTasks().some((t) => t.type === 'segments' && (t.status === 'queued' || t.status === 'running')); i++) await new Promise((r) => setTimeout(r, 10));
  };
  try {
    // Analysert før uten funn (samme filer): før svarte knappen «Ingenting nytt å analysere»
    const sig = seasonSignature(eps.map((e) => ({ id: e.Id, size: -1 })), { intro: true, credits: true });
    run('INSERT INTO jf_segment_scans (season_id, signature, scanned_at) VALUES (?, ?, ?)', 'sesong1', sig, new Date().toISOString());
    const first = await queueAllMarkers();
    assert.equal(first.queued, 1);
    assert.equal(first.retry, 1);
    assert.equal(first.retryEpisodes, 2);
    assert.equal(first.episodes, 2);
    await idle();
    assert.equal(get<{ retried: number }>('SELECT retried FROM jf_segment_scans WHERE season_id = ?', 'sesong1')?.retried, 1);
    // Fortsatt ingen intro: ikke en gang til av seg selv (ingen løkke), men sier ærlig hvorfor
    const second = await queueAllMarkers();
    assert.equal(second.queued, 0);
    assert.equal(second.exhausted, 1);
    assert.equal(second.exhaustedEpisodes, 2);
    // «Prøv alle på nytt»
    const forced = await queueAllMarkers({ force: true });
    assert.equal(forced.queued, 1);
    assert.equal(forced.retry, 1);
    await idle();
    // Markørene slått av: sier det i stedet for «ingenting nytt»
    updateSettings({ introMarkersMode: 'never', creditsMarkersMode: 'never' });
    assert.equal((await queueAllMarkers()).disabled, true);
  } finally {
    updateSettings({ engineMode: 'builtin', introMarkersMode: 'scheduledAndAdded', creditsMarkersMode: 'scheduledAndAdded' });
    engineState.ready = false;
    setTarget(null);
    srv.close();
  }
});
