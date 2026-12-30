// Nye serier og filmer får temasangen med en gang (src/engine/jellyfin/theme.ts): når biblioteket får noe nytt
// (libraryChanges.ts), starter Skjold oppgaven til Theme Songs i Jellyfin litt etterpå, høyst én gang per halvtime.
// «Hent temasanger nå» (POST /api/plugins/theme-songs/run) bruker den samme funksjonen.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-temahent-'));

let theme: typeof import('../src/engine/jellyfin/theme.js');
let changes: typeof import('../src/libraryChanges.js');
let jellyfin: http.Server;

const tasks = [
  { Id: 'scan', Key: 'RefreshLibrary', Name: 'Scan Media Library', Category: 'Library', State: 'Idle' },
  { Id: 'ts', Key: 'DownloadThemeSongs', Name: 'Download Theme Songs', Category: 'Theme Songs', State: 'Idle' },
];
let withPlugin = true;
const started: string[] = [];

before(async () => {
  jellyfin = http.createServer((rq, rs) => {
    const u = new URL(rq.url ?? '/', 'http://x');
    const send = (d: unknown, s = 200) => {
      rs.writeHead(s, { 'content-type': 'application/json' });
      rs.end(d === undefined ? '' : JSON.stringify(d));
    };
    if (rq.method === 'GET' && u.pathname === '/ScheduledTasks') return send(withPlugin ? tasks : tasks.slice(0, 1));
    const m = /^\/ScheduledTasks\/Running\/(\w+)$/.exec(u.pathname);
    if (rq.method === 'POST' && m) {
      started.push(m[1]!);
      rs.writeHead(204);
      return rs.end();
    }
    send({ message: 'nope' }, 404);
  });
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false } as any, { internal: true });
  const { engineState } = await import('../src/engine/state.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.0' });
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  theme = await import('../src/engine/jellyfin/theme.js');
  changes = await import('../src/libraryChanges.js');
});

after(() => {
  theme.resetThemeSongsAutoFetch();
  jellyfin?.close();
});

beforeEach(() => {
  theme.resetThemeSongsAutoFetch();
  theme.themeFetchTiming.delayMs = 20;
  theme.themeFetchTiming.minGapMs = 30 * 60_000;
  withPlugin = true;
  started.length = 0;
  tasks[1]!.State = 'Idle';
});

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Vent på den lokale HTTP-forespørselen også på travle byggmaskiner.
async function waitForStart() {
  const deadline = Date.now() + 3000;
  while (!started.length && Date.now() < deadline) await wait(20);
  assert.deepEqual(started, ['ts']);
}

test('ny serie: oppgaven til Theme Songs startes, og flere endringer samles til én kjøring', async () => {
  theme.startThemeSongsAutoFetch();
  changes.markLibraryChanged('Serier: 1 ny (12 12 12)');
  changes.markLibraryChanged('Filmer: 2 nye (Dune, Nordlys)');
  await waitForStart();
  await wait(80);
  assert.deepEqual(started, ['ts']);
});

test('bare fjernet: ingen kjøring', async () => {
  theme.startThemeSongsAutoFetch();
  changes.markLibraryChanged('Filmer: 1 fjernet');
  await wait(80);
  assert.deepEqual(started, []);
});

test('høyst én gang per halvtime', async () => {
  theme.startThemeSongsAutoFetch();
  changes.markLibraryChanged('Serier: 1 ny (A)');
  await waitForStart();
  changes.markLibraryChanged('Serier: 1 ny (B)');
  await wait(80);
  assert.deepEqual(started, ['ts']);
});

test('«Hent temasanger nå»: starter oppgaven, eller sier fra når den allerede går / pluginen mangler', async () => {
  assert.deepEqual(await theme.runThemeSongsTask(), { name: 'Download Theme Songs', alreadyRunning: false });
  assert.deepEqual(started, ['ts']);
  tasks[1]!.State = 'Running';
  assert.deepEqual(await theme.runThemeSongsTask(), { name: 'Download Theme Songs', alreadyRunning: true });
  assert.deepEqual(started, ['ts']);
  withPlugin = false;
  assert.equal(await theme.runThemeSongsTask(), null);
});

test('uten pluginen: ingen feil når noe nytt kommer', async () => {
  withPlugin = false;
  theme.startThemeSongsAutoFetch();
  changes.markLibraryChanged('Serier: 1 ny (A)');
  await wait(80);
  assert.deepEqual(started, []);
});
