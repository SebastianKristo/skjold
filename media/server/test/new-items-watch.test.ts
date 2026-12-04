// Vakten for nytt innhold i Jellyfin-modus (src/engine/jellyfin/newItemsWatch.ts): det Jellyfin legger til på egen hånd
// (sanntidsovervåking, Sonarr/Radarr, planlagte skanninger) skal øke telleren i libraryChanges.ts, så «Nylig lagt til»
// oppdateres uten at siden lastes på nytt. Første runde er bare utgangspunktet, og vakten er stille uten Jellyfin.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-nytt-'));

let watch: typeof import('../src/engine/jellyfin/newItemsWatch.js');
let changes: typeof import('../src/libraryChanges.js');
let engineState: typeof import('../src/engine/state.js').engineState;
let jellyfin: http.Server;

// ───────────── Falsk Jellyfin: biblioteker med elementer (nyeste først etter DateCreated)
interface Item {
  Id: string;
  Type: string;
  Name: string;
  DateCreated: string;
  SeriesId?: string;
  SeriesName?: string;
  ParentIndexNumber?: number;
  IndexNumber?: number;
  ProductionYear?: number;
}
const lib: Record<string, Item[]> = { m1: [], s1: [] };
let down = false;
const calls: URLSearchParams[] = [];

const at = (min: number) => new Date(Date.UTC(2026, 11, 1, 12, min)).toISOString();

before(async () => {
  jellyfin = http.createServer((rq, rs) => {
    const u = new URL(rq.url ?? '/', 'http://x');
    const q = new URLSearchParams([...u.searchParams].map(([k, v]) => [k.toLowerCase(), v]));
    const send = (d: unknown, s = 200) => {
      rs.writeHead(s, { 'content-type': 'application/json' });
      rs.end(JSON.stringify(d));
    };
    if (down) return send({ message: 'nede' }, 503);
    if (u.pathname === '/Library/VirtualFolders')
      return send([
        { Name: 'Filmer', ItemId: 'm1', CollectionType: 'movies', Locations: ['/media/movies'] },
        { Name: 'Serier', ItemId: 's1', CollectionType: 'tvshows', Locations: ['/media/tv'] },
        { Name: 'Musikk', ItemId: 'x1', CollectionType: 'music', Locations: ['/media/music'] },
      ]);
    if (u.pathname === '/Items') {
      calls.push(q);
      const types = (q.get('includeitemtypes') ?? '').split(',');
      let list = [...(lib[q.get('parentid') ?? ''] ?? [])].filter((i) => types.includes(i.Type)).sort((a, b) => (a.DateCreated < b.DateCreated ? 1 : -1));
      const min = q.get('mindatecreated');
      if (min) list = list.filter((i) => i.DateCreated >= min);
      return send({ Items: list.slice(0, Number(q.get('limit') ?? 100)), TotalRecordCount: list.length });
    }
    send({ message: 'nope' }, 404);
  });
  await new Promise<void>((r) => jellyfin.listen(0, '127.0.0.1', r));
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'jellyfin', jellyfinManaged: false } as any, { internal: true });
  ({ engineState } = await import('../src/engine/state.js'));
  Object.assign(engineState, { ready: true, serverId: 'srv1', version: '10.11.0' });
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  setTarget({ url: `http://127.0.0.1:${(jellyfin.address() as AddressInfo).port}`, apiKey: 'jf-key' });
  watch = await import('../src/engine/jellyfin/newItemsWatch.js');
  changes = await import('../src/libraryChanges.js');
  watch.newItemsTiming.rowsWaitMs = 0;
});

after(() => {
  watch.resetNewItemsWatch();
  jellyfin?.close();
});

beforeEach(() => {
  watch.resetNewItemsWatch();
  engineState.ready = true;
  down = false;
  calls.length = 0;
  lib.m1 = [{ Id: 'dune', Type: 'Movie', Name: 'Dune', ProductionYear: 2021, DateCreated: at(0) }];
  lib.s1 = [
    { Id: 'bl', Type: 'Series', Name: 'The Blacklist', DateCreated: at(0) },
    { Id: 'bl-e2', Type: 'Episode', Name: 'Episode 2', SeriesId: 'bl', SeriesName: 'The Blacklist', ParentIndexNumber: 11, IndexNumber: 2, DateCreated: at(1) },
  ];
});

/** Følg med på telleren mens en runde går. */
function spy() {
  const seen: (string | null)[] = [];
  const stop = changes.onLibraryChanged((c) => seen.push(c.summary));
  return { seen, stop };
}

// ───────────── Rene deler

test('sammendraget: nye serier med navnet sitt, episoder i serier som fantes fra før, og fjernet', () => {
  const f = (id: string, type: string, name: string, extra: Record<string, unknown> = {}) =>
    ({ id, type, name, series: null, season: null, episode: null, year: null, ...extra }) as any;
  const found = [
    f('sev-e1', 'Episode', 'Good News About Hell', { series: 'Severance', season: 1, episode: 1 }),
    f('sev', 'Series', 'Severance'),
    f('bl-e3', 'Episode', 'Episode 3', { series: 'The Blacklist', season: 11, episode: 3 }),
  ];
  const titles = watch.newTitles(found, new Map([['sev-e1', 'sev'], ['bl-e3', 'bl']]));
  assert.deepEqual(titles, ['Severance', 'The Blacklist S11 E3']);
  assert.equal(watch.changeSummary({ name: 'Serier', added: 2, removed: 0 }, titles), 'Serier: 2 nye (Severance, The Blacklist S11 E3)');
  assert.equal(watch.changeSummary({ name: 'Serier', added: 3, removed: 0 }, titles), 'Serier: 3 nye (Severance, The Blacklist S11 E3 …)');
  assert.equal(watch.changeSummary({ name: 'Filmer', added: 1, removed: 0 }, []), 'Filmer: 1 ny');
  assert.equal(watch.changeSummary({ name: 'Filmer', added: 0, removed: 2 }, []), 'Filmer: 2 fjernet');
  assert.equal(watch.changeSummary({ name: 'Filmer', added: 0, removed: 0 }, []), null);
  assert.equal(watch.changed({ count: 1, newestId: 'a', newestAt: null }, { count: 1, newestId: 'a', newestAt: null }), false);
  assert.equal(watch.changed({ count: 1, newestId: 'a', newestAt: null }, { count: 1, newestId: 'b', newestAt: null }), true);
});

// ───────────── Runden mot den falske Jellyfin

test('første runde er bare utgangspunktet, og ingenting nytt gir ingen melding', async () => {
  const s = spy();
  const v0 = changes.libraryChanges.version;
  assert.deepEqual(await watch.checkNewItems(), []);
  assert.deepEqual(await watch.checkNewItems(), []);
  s.stop();
  assert.deepEqual(s.seen, []);
  assert.equal(changes.libraryChanges.version, v0);
  // Billig: Limit=1, nyeste etter DateCreated, filmer/serier/episoder, rekursivt, bare biblioteker med filmer og serier
  const q = calls[0]!;
  assert.equal(q.get('limit'), '1');
  assert.equal(q.get('sortorder'), 'Descending');
  assert.match(q.get('sortby') ?? '', /^DateCreated/);
  assert.equal(q.get('includeitemtypes'), 'Movie,Series,Episode');
  assert.equal(q.get('recursive'), 'true');
  assert.ok(!calls.some((c) => c.get('parentid') === 'x1'), 'musikkbiblioteket spørres ikke');
});

test('en ny serie som Jellyfin la til på egen hånd øker telleren med et norsk sammendrag', async () => {
  await watch.checkNewItems();
  const v0 = changes.libraryChanges.version;
  lib.s1!.push(
    { Id: 'sev', Type: 'Series', Name: 'Severance', DateCreated: at(5) },
    { Id: 'sev-e1', Type: 'Episode', Name: 'Good News About Hell', SeriesId: 'sev', SeriesName: 'Severance', ParentIndexNumber: 1, IndexNumber: 1, DateCreated: at(6) },
    { Id: 'sev-e2', Type: 'Episode', Name: 'Half Loop', SeriesId: 'sev', SeriesName: 'Severance', ParentIndexNumber: 1, IndexNumber: 2, DateCreated: at(6) },
  );
  const s = spy();
  const r = await watch.checkNewItems();
  s.stop();
  assert.equal(r?.length, 1);
  assert.equal(r![0]!.libraryId, 's1');
  assert.equal(r![0]!.added, 1);
  assert.deepEqual(s.seen, ['Serier: 1 ny (Severance)']);
  assert.notEqual(changes.libraryChanges.version, v0);
  assert.equal(changes.libraryChanges.summary, 'Serier: 1 ny (Severance)');
  // Samme tilstand igjen: ingen ny melding
  const v1 = changes.libraryChanges.version;
  assert.deepEqual(await watch.checkNewItems(), []);
  assert.equal(changes.libraryChanges.version, v1);
});

test('ny episode og ny film i hvert sitt bibliotek; en fil med gammel «lagt til»-dato fanges av antallet', async () => {
  await watch.checkNewItems();
  lib.s1!.push({ Id: 'bl-e3', Type: 'Episode', Name: 'Episode 3', SeriesId: 'bl', SeriesName: 'The Blacklist', ParentIndexNumber: 11, IndexNumber: 3, DateCreated: at(9) });
  lib.m1!.push({ Id: 'arrival', Type: 'Movie', Name: 'Arrival', ProductionYear: 2016, DateCreated: at(8) });
  const s = spy();
  await watch.checkNewItems();
  assert.deepEqual(s.seen, ['Filmer: 1 ny (Arrival (2016)) · Serier: 1 ny (The Blacklist S11 E3)']);
  // Eldre dato enn det nyeste: bare antallet endrer seg
  lib.m1!.push({ Id: 'old', Type: 'Movie', Name: 'Gammel', DateCreated: at(-60) });
  await watch.checkNewItems();
  s.stop();
  assert.equal(s.seen[1], 'Filmer: 1 ny');
});

test('noe fjernet i Jellyfin melder også fra (kortet forsvinner fra Hjem)', async () => {
  await watch.checkNewItems();
  lib.m1 = [];
  const s = spy();
  await watch.checkNewItems();
  s.stop();
  assert.deepEqual(s.seen, ['Filmer: 1 fjernet']);
});

test('stille uten Jellyfin: ikke klar, nede eller innebygd motor gir ingen melding og ingen feil', async () => {
  engineState.ready = false;
  assert.equal(await watch.checkNewItems(), null);
  engineState.ready = true;
  const { updateSettings } = await import('../src/settings.js');
  updateSettings({ engineMode: 'builtin' } as any, { internal: true });
  assert.equal(await watch.checkNewItems(), null);
  updateSettings({ engineMode: 'jellyfin' } as any, { internal: true });
  assert.equal(calls.length, 0);
  await watch.checkNewItems();
  down = true;
  lib.m1!.push({ Id: 'arrival', Type: 'Movie', Name: 'Arrival', DateCreated: at(8) });
  const s = spy();
  assert.equal(await watch.checkNewItems(), null);
  // Jellyfin er tilbake: det nye meldes da
  down = false;
  await watch.checkNewItems();
  s.stop();
  assert.equal(s.seen.length, 1);
  assert.match(s.seen[0] ?? '', /^Filmer: 1 ny/);
});

test('når skanningen allerede har meldt fra, tar vakten bare nytt utgangspunkt (ingen dobbel melding)', async () => {
  await watch.checkNewItems();
  lib.m1!.push({ Id: 'arrival', Type: 'Movie', Name: 'Arrival', DateCreated: at(8) });
  const s = spy();
  await watch.checkNewItems({ quiet: true });
  assert.deepEqual(s.seen, []);
  assert.deepEqual(await watch.checkNewItems(), []);
  s.stop();
});

test('vakten starter ikke av seg selv – bare startNewItemsWatch() (admin/index.ts) setter i gang tidtakeren', async () => {
  const src = fs.readFileSync(new URL('../src/engine/jellyfin/newItemsWatch.ts', import.meta.url), 'utf8');
  // Ingen setInterval/setTimeout på toppnivå: de står bare inne i startNewItemsWatch
  const top = src.split('export function startNewItemsWatch')[0]!;
  assert.ok(!/^\s*set(Interval|Timeout)\(/m.test(top));
  const admin = fs.readFileSync(new URL('../src/admin/index.ts', import.meta.url), 'utf8');
  assert.match(admin, /startNewItemsWatch\(\)/);
});
