// Synlig skanning og automatisk oppdagelse i Jellyfin-modus (src/engine/jellyfin/scanTracker.ts og partialScan.ts):
// «Skann bibliotekfiler» gir en rad i aktivitetslisten med en gang, prosent og «Fant: …» mens den går, og resultatet
// («Serier: 2 nye (…)») når den er ferdig. Pollingen finner nye filer også når mappens endringstid ikke endrer seg (shfs),
// og alt skannes som sikring etter et visst antall timer.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-skanning-'));
delete process.env.SKJOLD_FULL_SCAN_HOURS;

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-skanning-media-'));
const MOVIES = path.join(tmp, 'movies');
const SHOWS = path.join(tmp, 'tv');
fs.mkdirSync(MOVIES);
fs.mkdirSync(SHOWS);

let tr: typeof import('../src/engine/jellyfin/scanTracker.js');
let ps: typeof import('../src/engine/jellyfin/partialScan.js');
let router: typeof import('../src/engine/router.js');
let changes: typeof import('../src/libraryChanges.js');
let updateSettings: typeof import('../src/settings.js').updateSettings;
let jellyfin: http.Server;

// ───────────── Falsk Jellyfin med styrbar tilstand
const jfState = {
  refresh: { m1: 'Idle', s1: 'Idle' } as Record<string, string>,
  progress: {} as Record<string, number>,
  /** Nye elementer per bibliotek (det /Items med minDateCreated svarer). */
  found: { m1: [] as any[], s1: [] as any[] } as Record<string, any[]>,
  /** Antall filmer + episoder per bibliotek. */
  count: { m1: 10, s1: 100 } as Record<string, number>,
  task: { State: 'Idle', CurrentProgressPercentage: null as number | null, LastExecutionResult: null as any },
};
const calls: { method: string; path: string; query: URLSearchParams; body: any }[] = [];
const posts = () => calls.filter((c) => c.method === 'POST').map((c) => c.path);

const ep = (id: string, n: number) => ({ Id: id, Type: 'Episode', Name: `Episode ${n}`, SeriesName: 'The Blacklist', ParentIndexNumber: 11, IndexNumber: n });

before(async () => {
  jellyfin = http.createServer((rq, rs) => {
    let body = '';
    rq.on('data', (c) => (body += c));
    rq.on('end', () => {
      const u = new URL(rq.url ?? '/', 'http://x');
      const p = u.pathname;
      const q = new URLSearchParams([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
      calls.push({ method: rq.method ?? '', path: p, query: q, body: body ? JSON.parse(body) : null });
      const send = (d: unknown, s = 200) => {
        rs.writeHead(s, { 'content-type': 'application/json' });
        rs.end(d === undefined ? '' : JSON.stringify(d));
      };
      if (p === '/Library/VirtualFolders')
        return send([
          { Name: 'Filmer', ItemId: 'm1', CollectionType: 'movies', Locations: [MOVIES], RefreshStatus: jfState.refresh.m1, RefreshProgress: jfState.progress.m1 ?? null },
          { Name: 'Serier', ItemId: 's1', CollectionType: 'tvshows', Locations: [SHOWS], RefreshStatus: jfState.refresh.s1, RefreshProgress: jfState.progress.s1 ?? null },
        ]);
      if (p === '/Items') {
        const lib = q.get('parentid') ?? '';
        if (q.get('mindatecreated')) {
          const list = jfState.found[lib] ?? [];
          return send({ Items: list.slice(0, Number(q.get('limit') ?? 20)), TotalRecordCount: list.length });
        }
        return send({ Items: [], TotalRecordCount: jfState.count[lib] ?? 0 });
      }
      if (p === '/ScheduledTasks') return send([{ Id: 't1', Key: 'RefreshLibrary', Name: 'Scan Media Library', ...jfState.task }]);
      if (p === '/Library/Refresh' || p === '/Library/Media/Updated' || /^\/Items\/[^/]+\/Refresh$/.test(p)) return send(undefined, 204);
      send({ message: 'nope' }, 404);
    });
  });
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  ({ updateSettings } = await import('../src/settings.js'));
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false } as any, { internal: true });
  const { engineState } = await import('../src/engine/state.js');
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.0' });
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  tr = await import('../src/engine/jellyfin/scanTracker.js');
  ps = await import('../src/engine/jellyfin/partialScan.js');
  router = await import('../src/engine/router.js');
  changes = await import('../src/libraryChanges.js');
  (await import('../src/engine/jellyfin/admin.js')).registerAdmin();
  // Bare rundene testene kjører selv
  Object.assign(tr.scanTiming, { tickMs: 1e9, minMs: 0, quietMs: 0, partialDelayMs: 0 });
});

after(() => {
  tr.resetScanTracker();
  jellyfin?.close();
});

beforeEach(() => {
  calls.length = 0;
  tr.resetScanTracker();
  ps.resetPartialScan();
  Object.assign(jfState, {
    refresh: { m1: 'Idle', s1: 'Idle' }, progress: {}, found: { m1: [], s1: [] }, count: { m1: 10, s1: 100 },
    task: { State: 'Idle', CurrentProgressPercentage: null, LastExecutionResult: null },
  });
});

/** Kall en motor-rute direkte (samme vei som interceptoren i router.ts). */
async function call(method: string, url: string) {
  const [p, qs] = url.split('?');
  const m = router.match(method, p!);
  assert.ok(m, `${method} ${p} finnes`);
  const req = { query: Object.fromEntries(new URLSearchParams(qs ?? '')), user: { id: 'admin', isAdmin: true }, body: null } as any;
  return m.route.handler(req, {} as any, m.params) as Promise<any>;
}

// ───────────── Rene deler

test('standard: automatisk skanning og «bare mappen som endret seg» er på når de aldri er satt', async () => {
  const { mediaDefaults } = await import('../src/admin/mediaSettings.js');
  assert.equal(mediaDefaults.libraryAutoScan, true);
  assert.equal(mediaDefaults.partialScan, true);
  const { getSettings } = await import('../src/settings.js');
  assert.equal(getSettings().libraryAutoScan, true);
  assert.equal(getSettings().partialScan, true);
  // Slått av med vilje: respekteres (ingen polling)
  updateSettings({ libraryAutoScan: false } as any, { internal: true });
  assert.equal(ps.pollerEnabled(), false);
  updateSettings({ libraryAutoScan: true } as any, { internal: true });
  assert.equal(ps.pollerEnabled(), true);
  // «Bare mappen som endret seg» av: pollingen går likevel (en endring gir full skanning)
  updateSettings({ partialScan: false } as any, { internal: true });
  assert.equal(ps.pollerEnabled(), true);
  updateSettings({ partialScan: true } as any, { internal: true });
});

test('full skanning som sikring: SKJOLD_FULL_SCAN_HOURS, ellers «Skann jevnlig»', () => {
  assert.equal(ps.fullScanHours(undefined, 6), 6);
  assert.equal(ps.fullScanHours('3', 6), 3);
  assert.equal(ps.fullScanHours('0', 6), 0);
  assert.equal(ps.fullScanHours('', 12), 12);
  assert.equal(ps.fullScanHours(undefined, 0), 0);
  const h = 3600_000;
  assert.equal(ps.nextFullScanAt(null, 1000, 6), 1000 + 6 * h, 'aldri skannet: regnes fra oppstart');
  assert.equal(ps.nextFullScanAt(10 * h, 1000, 6), 16 * h);
  assert.equal(ps.nextFullScanAt(10 * h, 1000, 0), null);
});

test('mountinfo: Unraid-share i Docker, nettverk og lokal disk', () => {
  const text = [
    '612 523 0:52 / / rw,relatime master:255 - overlay overlay rw,lowerdir=/x',
    '640 612 0:61 /user/media/tv /media/tv rw,noatime master:30 - fuse.shfs shfs rw,user_id=0',
    '641 612 9:1 /cache/appdata/skjold /data rw,noatime - xfs /dev/md1p1 rw',
    '642 612 0:70 / /media/movies\\040HD rw - nfs4 nas:/movies rw',
  ].join('\n');
  const mounts = ps.parseMountInfo(text);
  assert.equal(mounts.length, 4);
  assert.equal(mounts[3]!.mountPoint, '/media/movies HD');
  assert.equal(ps.mountFor('/media/tv/The Blacklist', mounts)!.fsType, 'fuse.shfs');
  assert.equal(ps.mountFor('/opt/app', mounts)!.mountPoint, '/');
  // FUSE (shfs): alltid
  assert.deepEqual(ps.pollDecision(ps.mountFor('/media/tv', mounts), false), { poll: true, fsType: 'fuse.shfs', reason: 'Unraid-share (FUSE)' });
  // Nettverk
  assert.equal(ps.pollDecision(ps.mountFor('/media/movies HD/Film', mounts), false).reason, 'Nettverksdisk');
  // Bind-mount av en vanlig disk i en container: polles likevel
  assert.deepEqual(ps.pollDecision(ps.mountFor('/data/x', mounts), true), { poll: true, fsType: 'xfs', reason: 'Montert inn i containeren' });
  // Samme disk utenfor container: Jellyfin ser endringene selv
  assert.equal(ps.pollDecision(ps.mountFor('/data/x', mounts), false).poll, false);
  // Rot-overlay i container og ukjent filsystem
  assert.equal(ps.pollDecision(ps.mountFor('/opt/app', mounts), true).reason, 'Overlay-filsystem');
  assert.deepEqual(ps.pollDecision(null, false, null), { poll: true, fsType: null, reason: 'Ukjent filsystem' });
  assert.equal(ps.pollDecision(null, false, 'FUSE').poll, true);
});

test('tekstene: «Fant: The Blacklist · S11 E3», «Serier: 3 nye (…)», «Ingen nye filer»', () => {
  const f = tr.toFound(ep('e3', 3));
  assert.equal(tr.foundLabel(f), 'The Blacklist · S11 E3');
  assert.equal(tr.foundShort(f), 'The Blacklist S11 E3');
  assert.equal(tr.foundLabel(tr.toFound({ Id: 'd', Type: 'Movie', Name: 'Dune', ProductionYear: 2021 })), 'Dune (2021)');
  assert.equal(tr.libSummary({ name: 'Serier', added: 3, found: [f] }), 'Serier: 3 nye (The Blacklist S11 E3 …)');
  assert.equal(tr.libSummary({ name: 'Filmer', added: 1, found: [tr.toFound({ Id: 'd', Type: 'Movie', Name: 'Dune', ProductionYear: 2021 })] }), 'Filmer: 1 ny (Dune (2021))');
  assert.equal(tr.libSummary({ name: 'Serier', added: 2, found: [] }), 'Serier: 2 nye');
  assert.equal(tr.scanSummary([{ name: 'Filmer', added: 0, found: [] }, { name: 'Serier', added: 0, found: [] }]), 'Ingen nye filer');
  assert.equal(tr.topFolder('/media/tv/The Blacklist/Season 11', ['/media/movies', '/media/tv']), 'The Blacklist');
  assert.equal(tr.topFolder('/media/movies/Dune (2021).mkv', ['/media/movies']), 'Dune (2021)');
  assert.equal(tr.topFolder('/media/tv', ['/media/tv']), null);
  assert.equal(tr.scanItem({ folders: ['The Blacklist'], libs: [{} as any] }, { found: [] }), 'The Blacklist');
  assert.equal(tr.scanItem({ folders: ['The Blacklist'], libs: [{} as any] }, { found: [f] }), 'Fant: The Blacklist · S11 E3');
  assert.equal(tr.scanItem({ folders: ['A', 'B'], libs: [{} as any] }, { found: [] }), '2 mapper');
});

test('ferdig først når Jellyfin er stille i to runder, minstetiden er gått og ingenting nytt kom', () => {
  const saved = { ...tr.scanTiming };
  tr.scanTiming.quietMs = 10;
  const s = { seenBusy: false, idleTicks: 0, lastChangeAt: 0, minEndAt: 5, maxEndAt: 1000 } as any;
  assert.equal(tr.observe(s, { busy: true, newFound: false }, 1), false);
  assert.equal(tr.observe(s, { busy: false, newFound: true }, 6), false, 'nytt funn nettopp');
  assert.equal(tr.observe(s, { busy: false, newFound: false }, 20), true);
  const slow = { seenBusy: false, idleTicks: 0, lastChangeAt: 0, minEndAt: 50, maxEndAt: 1000 } as any;
  assert.equal(tr.observe(slow, { busy: false, newFound: false }, 20), false, 'delvis skanning: venter på Jellyfins forsinkelse');
  assert.equal(tr.observe(slow, { busy: false, newFound: false }, 60), true);
  const stuck = { seenBusy: true, idleTicks: 0, lastChangeAt: 0, minEndAt: 0, maxEndAt: 100 } as any;
  assert.equal(tr.observe(stuck, { busy: true, newFound: false }, 100), true, 'går for lenge: avsluttes');
  Object.assign(tr.scanTiming, saved);
});

// ───────────── Mot falsk Jellyfin

test('«Skann bibliotekfiler»: rad med en gang, prosent og «Fant: …», så resultatet og ny bibliotekversjon', async () => {
  const v0 = changes.libraryChanges.version;
  const r = await call('POST', '/api/libraries/s1/scan');
  assert.equal(r.label, 'Skanner Serier');
  assert.ok(posts().includes('/Items/s1/Refresh'));
  // Rett etter knappen: raden finnes allerede (ringen begynner å gå)
  let list = await call('GET', '/api/tasks');
  let row = list.find((t: any) => t.kind === 'scan');
  assert.equal(row.status, 'running');
  assert.equal(row.label, 'Skanner Serier');
  assert.equal(row.id, r.taskId);

  // Jellyfin skanner: 40 %, og to nye episoder
  jfState.refresh.s1 = 'Active';
  jfState.progress.s1 = 40;
  jfState.found.s1 = [ep('e4', 4), ep('e3', 3)];
  jfState.count.s1 = 102;
  await tr.tickScans();
  list = await call('GET', '/api/tasks');
  row = list.find((t: any) => t.kind === 'scan');
  assert.equal(row.progress, 0.4);
  assert.equal(row.item, 'Fant: The Blacklist · S11 E4');
  assert.equal(row.title, 'Skanner Serier – Fant: The Blacklist · S11 E4');
  const since = calls.find((c) => c.path === '/Items' && c.query.get('mindatecreated'));
  assert.equal(since!.query.get('sortby'), 'DateCreated');
  assert.equal(since!.query.get('sortorder'), 'Descending');

  // Stille i to runder → ferdig
  jfState.refresh.s1 = 'Idle';
  await tr.tickScans();
  await tr.tickScans();
  await tr.tickScans();
  list = await call('GET', '/api/tasks');
  row = list.find((t: any) => t.kind === 'scan');
  assert.equal(row.status, 'done');
  assert.equal(row.result, 'Serier: 2 nye (The Blacklist S11 E4, The Blacklist S11 E3)');
  assert.equal(row.item, row.result);
  assert.equal(row.newItems, 2);
  assert.notEqual(changes.libraryChanges.version, v0, 'klientene får beskjed om at noe nytt er lagt til');
  assert.equal(changes.libraryChanges.summary, row.result);
});

test('nye siden start: antallet før og etter teller med når datoen ikke treffer', async () => {
  await call('POST', '/api/libraries/m1/scan');
  jfState.count.m1 = 13; // tre nye filmer, men med gammel «dato lagt til»
  for (let i = 0; i < 3; i++) await tr.tickScans();
  const row = (await call('GET', '/api/tasks')).find((t: any) => t.kind === 'scan');
  assert.equal(row.status, 'done');
  assert.equal(row.result, 'Filmer: 3 nye');
});

test('ingen nye filer: «Ingen nye filer», og versjonen står stille', async () => {
  const v0 = changes.libraryChanges.version;
  await call('POST', '/api/libraries/m1/scan');
  for (let i = 0; i < 3; i++) await tr.tickScans();
  const row = (await call('GET', '/api/tasks')).find((t: any) => t.kind === 'scan');
  assert.equal(row.result, 'Ingen nye filer');
  assert.equal(changes.libraryChanges.version, v0);
});

test('full skanning Jellyfin starter selv: én rad per bibliotek med oppgavens prosent, ingen dobbel rad', async () => {
  jfState.task = { State: 'Running', CurrentProgressPercentage: 25, LastExecutionResult: null };
  let list = await call('GET', '/api/tasks');
  assert.equal(list.filter((t: any) => t.kind === 'scan' && t.label === 'Skanner bibliotekene').length, 0);
  await tr.tickScans();
  list = await call('GET', '/api/tasks');
  const rows = list.filter((t: any) => t.kind === 'scan' && t.status === 'running');
  assert.deepEqual(rows.map((t: any) => [t.label, t.progress]), [['Skanner Filmer', 0.25], ['Skanner Serier', 0.25]]);
  assert.equal(tr.runningScans()[0]!.source, 'jellyfin');
  // Biblioteket som skannes nå har egen prosent
  jfState.refresh.s1 = 'Active';
  jfState.progress.s1 = 60;
  await tr.tickScans();
  list = await call('GET', '/api/tasks');
  assert.equal(list.find((t: any) => t.label === 'Skanner Serier').progress, 0.6);
});

test('delvis skanning (automatisk): «Skanner Serier – The Blacklist»', async () => {
  await ps.jellyfinScanChanges([{ path: `${SHOWS}/The Blacklist/Season 11`, type: 'Modified' }], { source: 'auto' });
  assert.ok(posts().includes('/Library/Media/Updated'));
  const row = (await call('GET', '/api/tasks')).find((t: any) => t.kind === 'scan');
  assert.equal(row.label, 'Skanner Serier');
  assert.equal(row.item, 'The Blacklist');
  assert.equal(row.source, 'auto');
  jfState.found.s1 = [ep('e3', 3)];
  jfState.count.s1 = 101;
  for (let i = 0; i < 3; i++) await tr.tickScans();
  const done = (await call('GET', '/api/tasks')).find((t: any) => t.kind === 'scan');
  assert.equal(done.result, 'Serier: 1 ny (The Blacklist S11 E3)');
});

test('polling: ny episode i en sesongmappe oppdages selv når mappens endringstid står stille (shfs)', async () => {
  ps.partialDeps.watchMode = () => ({ poll: true, fsType: 'fuse.shfs', reason: 'Unraid-share (FUSE)' });
  ps.partialTiming.delayMs = 10;
  const season = path.join(SHOWS, 'The Blacklist', 'Season 11');
  fs.mkdirSync(season, { recursive: true });
  fs.writeFileSync(path.join(season, 'S11E01.mkv'), '');
  const film = path.join(MOVIES, 'Dune (2021)');
  fs.mkdirSync(film, { recursive: true });
  fs.writeFileSync(path.join(film, 'Dune (2021).mkv'), '');
  const old = new Date(Date.now() - 86_400_000);
  for (const d of [season, path.join(SHOWS, 'The Blacklist'), film]) fs.utimesSync(d, old, old);
  assert.deepEqual(await ps.pollOnce(), [], 'første runde lager bare øyeblikksbildet');
  assert.equal(ps.autoScanStatus().watching, 2);
  assert.equal(ps.pollStatus(SHOWS)!.reason, 'Unraid-share (FUSE)');

  // Ny episode og en ekstra filmfil – endringstiden settes tilbake, som når shfs leser mappen fra en annen disk
  fs.writeFileSync(path.join(season, 'S11E03.mkv'), '');
  fs.writeFileSync(path.join(film, 'Dune (2021) 2160p.mkv'), '');
  for (const d of [season, path.join(SHOWS, 'The Blacklist'), film]) fs.utimesSync(d, old, old);
  const found = await ps.pollOnce();
  assert.deepEqual(found, [
    { path: `${MOVIES}/Dune (2021)`, type: 'Modified' },
    { path: `${SHOWS}/The Blacklist/Season 11`, type: 'Modified' },
  ]);
  assert.equal(ps.autoScanStatus().lastFound!.name, 'Dune (2021) og 1 til');
  // Etter forsinkelsen: Media/Updated med begge mappene
  for (let t = 0; t < 2000 && !posts().includes('/Library/Media/Updated'); t += 20) await new Promise((r) => setTimeout(r, 20));
  const upd = calls.find((c) => c.path === '/Library/Media/Updated')!;
  assert.equal(upd.body.Updates.length, 2);
});

test('sikring: full skanning når det er lenge siden forrige, ellers ikke', async () => {
  const h = 3600_000;
  jfState.task = { State: 'Idle', CurrentProgressPercentage: null, LastExecutionResult: { EndTimeUtc: new Date(Date.now() - 7 * h).toISOString(), Status: 'Completed' } };
  assert.equal(await ps.checkFullScan(), 'started');
  assert.ok(posts().includes('/Library/Refresh'));
  assert.equal(tr.runningScans()[0]!.source, 'periodic');
  calls.length = 0;
  tr.resetScanTracker();
  ps.resetPartialScan();
  jfState.task.LastExecutionResult = { EndTimeUtc: new Date(Date.now() - 1 * h).toISOString(), Status: 'Completed' };
  assert.equal(await ps.checkFullScan(), 'idle');
  assert.ok(!posts().includes('/Library/Refresh'));
  const next = Date.parse(ps.autoScanStatus().nextFullScanAt!);
  assert.ok(Math.abs(next - (Date.now() + 5 * h)) < 60_000, 'neste fulle skanning om fem timer');
  updateSettings({ libraryScanIntervalHours: 0 } as any, { internal: true });
  assert.equal(await ps.checkFullScan(), 'off');
  updateSettings({ libraryScanIntervalHours: 6 } as any, { internal: true });
});
