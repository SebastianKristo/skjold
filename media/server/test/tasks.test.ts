// GET /api/tasks for aktivitetsknappen i toppfeltet: norske etiketter, hva som behandles nå (`item`),
// Sonarr/Radarr-køen og Jellyfins oppgaver på norsk (tasks.ts, arr/queue.ts, engine/jellyfin/admin.ts).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-tasks-'));

let app: FastifyInstance;
let adminToken = '';
let userToken = '';
let tasks: typeof import('../src/tasks.js');
let arrQueue: typeof import('../src/arr/queue.js');

before(async () => {
  const { createUser, issueToken, userFromToken, tokenFromRequest } = await import('../src/auth.js');
  const { HttpError } = await import('../src/util/misc.js');
  tasks = await import('../src/tasks.js');
  arrQueue = await import('../src/arr/queue.js');
  adminToken = issueToken(createUser('admin', 'passord', true), 'Test', 'web');
  userToken = issueToken(createUser('ola', 'passord', false), 'Test', 'web');
  const Fastify = (await import('fastify')).default;
  app = Fastify();
  app.decorateRequest('user', null as any);
  app.addHook('onRequest', async (r) => {
    const u = userFromToken(tokenFromRequest(r));
    if (!u) throw new HttpError(401, 'Ikke innlogget');
    r.user = u;
  });
  app.setErrorHandler((err: any, _r, reply) => {
    reply.code(err instanceof HttpError ? err.statusCode : (err.statusCode ?? 500)).send({ error: err.message });
  });
  await app.register((await import('../src/routes/admin.js')).default);
  await app.ready();
});

after(async () => {
  arrQueue.watcher.stop();
  await app.close();
});

const get = async (token: string) => {
  const res = await app.inject({ method: 'GET', url: '/api/tasks', headers: { authorization: `Bearer ${token}` } });
  return { status: res.statusCode, body: JSON.parse(res.body) };
};

test('Jellyfins oppgaver får norsk etikett og type', () => {
  const t = tasks.jellyfinTaskInfo;
  assert.deepEqual(t('RefreshLibrary', 'Scan Media Library'), { kind: 'scan', label: 'Skanner bibliotekene' });
  assert.deepEqual(t('RefreshTrickplayImages', 'Generate Trickplay Images'), { kind: 'trickplay', label: 'Lager forhåndsbilder' });
  assert.deepEqual(t('RefreshChapterImages', 'Extract Chapter Images'), { kind: 'chapters', label: 'Lager kapittelbilder' });
  assert.deepEqual(t('TaskExtractMediaSegments', 'Media Segment Scan'), { kind: 'segments', label: 'Leser mediesegmenter' });
  assert.deepEqual(t('CPBIntroSkipperDetectIntroductions', 'Detect Introductions'), { kind: 'segments', label: 'Finner intro og rulletekst' });
  assert.deepEqual(t('DownloadSubtitles', 'Download missing subtitles'), { kind: 'subtitles', label: 'Laster ned undertekster' });
  assert.deepEqual(t('RefreshGuide', 'Refresh Guide'), { kind: 'livetv', label: 'Oppdaterer TV-guiden' });
  // ukjent: navnet fra Jellyfin beholdes
  assert.deepEqual(t('SomethingNew', 'Something New'), { kind: 'jellyfin', label: 'Something New' });
});

test('egne oppgaver: etikett etter typen eller fra enqueue, og hva som behandles nå', async () => {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  let report!: (p: number, title?: string, item?: string | null) => void;
  const started = new Promise<void>((r) => {
    tasks.enqueue('test-segments', 'segments', 'Finner intro/rulletekst (2 sesonger)', async (p) => {
      report = p;
      r();
      await gate;
    }, undefined, { item: 'Suits – Sesong 5' });
  });
  const scan = tasks.enqueue('test-scan', 'scan', 'Skanner Serier', async () => undefined, undefined, { label: 'Skanner Serier' });
  await started;
  report(0.5, undefined, 'Suits – Sesong 6');

  const r = await get(adminToken);
  assert.equal(r.status, 200);
  const seg = r.body.find((t: any) => t.type === 'segments');
  assert.equal(seg.status, 'running');
  assert.equal(seg.kind, 'segments');
  assert.equal(seg.label, 'Finner intro og rulletekst');
  assert.equal(seg.item, 'Suits – Sesong 6');
  assert.equal(seg.progress, 0.5);
  assert.equal(r.body[0].status, 'running', 'det som kjører kommer først');

  release();
  await new Promise((r2) => setTimeout(r2, 20));
  const done = (await get(adminToken)).body.find((t: any) => t.id === scan.id);
  assert.equal(done.label, 'Skanner Serier');
  assert.equal(done.status, 'done');
  assert.equal(done.item, null);
});

test('Sonarr/Radarr-køen vises som nedlastinger uten ekstra kall', async () => {
  const q = (over: Partial<import('../src/arr/queue.js').QueueEntry>) => ({
    id: 1, kind: 'sonarr' as const, title: 'Suits', subtitle: 'S6 · E3', posterUrl: null, progress: 0.4, size: 100, sizeLeft: 60, timeLeft: 60, eta: null,
    status: 'downloading' as const, statusText: null, quality: null, requestedBy: null, releaseTitle: null, downloadClient: null, ...over,
  });
  arrQueue.watcher.known.set('sonarr:1', q({}));
  arrQueue.watcher.known.set('radarr:2', q({ id: 2, kind: 'radarr', title: 'Dune', subtitle: '2024', progress: 0, status: 'queued' }));
  arrQueue.watcher.known.set('radarr:3', q({ id: 3, kind: 'radarr', title: 'Ferdig', subtitle: null, status: 'completed' }));
  const list = (await get(adminToken)).body.filter((t: any) => t.kind === 'arr-download');
  assert.deepEqual(
    list.map((t: any) => [t.label, t.item, t.status]),
    [
      ['Laster ned (Sonarr)', 'Suits – S6 · E3', 'running'],
      ['Laster ned (Radarr)', 'Dune (2024)', 'queued'],
    ],
  );
  arrQueue.watcher.known.clear();
});

test('bare for administratorer', async () => {
  assert.equal((await get(userToken)).status, 403);
});

test('mergeTasks: kjørende først, så i kø, så ferdige – ellers samme rekkefølge', () => {
  const t = (id: string, status: import('../src/tasks.js').Task['status']) =>
    ({ id, type: 'x', title: id, progress: 0, status, startedAt: null, finishedAt: null, error: null, kind: 'x', label: id, item: null });
  const out = tasks.mergeTasks([t('a', 'done'), t('b', 'running')], [t('c', 'queued'), t('d', 'running')], [t('e', 'failed')]);
  assert.deepEqual(out.map((x) => x.id), ['b', 'd', 'c', 'a', 'e']);
});

test('seasonItem: «Suits – Sesong 6»', async () => {
  const { seasonItem } = await import('../src/engine/jellyfin/analysis.js');
  assert.equal(seasonItem({ seriesName: 'Suits', label: 'Suits Sesong 6' }), 'Suits – Sesong 6');
  assert.equal(seasonItem({ seriesName: '', label: 'Sesong 1' }), 'Sesong 1');
});
