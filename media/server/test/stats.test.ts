// Status › Statistikk: summering av avspillingshistorikken (admin/stats.ts) – totaler, per bruker, dager i lokal tidssone,
// topplister, filtre på periode og bruker, og utfylling av film/episode-fakta på eldre rader.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Serverens lokale sone: 23:30 UTC 24. nov. er 00:30 onsdag 25. nov. i Oslo
process.env.TZ = 'Europe/Oslo';
process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-stats-test-'));

const { run, get } = await import('../src/db.js');
const { startSession, endSession, getLive } = await import('../src/admin/history.js');
const { historyStats, backfillHistory, metaFromTitle } = await import('../src/admin/stats.js');

const NOW = new Date('2026-11-30T12:00:00Z'); // mandag

run("INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at) VALUES ('u1', 'ola', 'x', 1, '{}', '2026-01-01')");
run("INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at) VALUES ('u2', 'kari', 'x', 0, '{}', '2026-01-01')");
run("INSERT INTO users (id, username, password_hash, is_admin, preferences, created_at) VALUES ('u3', 'per', 'x', 0, '{}', '2026-01-01')");
run("INSERT INTO libraries (id, name, type, paths, created_at) VALUES ('l1', 'Alt', 'movies', '[]', '2026-01-01')");
const item = (id: string, type: string, title: string, extra = '') =>
  run(`INSERT INTO items (id, library_id, type, title, added_at, updated_at${extra ? ', show_id, season_number, episode_number' : ''}) VALUES (?, 'l1', ?, ?, '2026-01-01', '2026-01-01'${extra})`, id, type, title);
item('m1', 'movie', 'Filmen');
item('s1', 'show', 'Serien');
item('e1', 'episode', 'Pilot', ", 's1', 1, 1");
item('e2', 'episode', 'Neste', ", 's1', 1, 2");

let n = 0;
function play(o: { user: string; item: string; title: string; at: string; watch: number; status?: string; method?: string; device?: string; reason?: string; duration?: number }) {
  const id = `h${++n}`;
  const end = new Date(Date.parse(o.at) + o.watch * 1000).toISOString();
  run(
    `INSERT INTO playback_history (id, session_id, user_id, username, device, item_id, title, method, quality, watch_sec, duration, position, status, started_at, ended_at, end_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
    id, `sess-${id}`, o.user, o.user === 'u1' ? 'ola' : 'kari', o.device ?? 'Stue-TV', o.item, o.title, o.method ?? 'direct', o.watch, o.duration ?? 3000, o.watch,
    o.status ?? 'partial', new Date(o.at).toISOString(), end, o.reason ?? 'stop',
  );
  return id;
}

play({ user: 'u1', item: 'm1', title: 'Filmen', at: '2026-11-24T19:00:00Z', watch: 3600, status: 'completed', duration: 6000 }); // tir 20:00
play({ user: 'u1', item: 'e1', title: 'Serien – S1E1 Pilot', at: '2026-11-24T23:20:00Z', watch: 120, method: 'transcode', device: 'iPhone', reason: 'restart' }); // ons 00:20
play({ user: 'u1', item: 'e1', title: 'Serien – S1E1 Pilot', at: '2026-11-24T23:30:00Z', watch: 1800, method: 'transcode', device: 'iPhone' }); // ons 00:30
play({ user: 'u2', item: 'e2', title: 'Serien – S1E2 Neste', at: '2026-11-29T18:00:00Z', watch: 2400, status: 'completed' }); // søn 19:00
play({ user: 'u2', item: 'x9', title: 'Gammel serie – S2E5 Borte', at: '2026-11-28T10:00:00Z', watch: 600, method: 'remux', device: 'Nettleser' }); // lør 11:00
play({ user: 'u2', item: 'x8', title: 'Borte film', at: '2026-11-10T10:00:00Z', watch: 5000 }); // utenfor 7 dager
play({ user: 'u1', item: 'm1', title: 'Filmen', at: '2025-06-01T10:00:00Z', watch: 1000 }); // i fjor

test('metaFromTitle leser episoder ut av den lagrede tittelen', () => {
  assert.deepEqual(metaFromTitle('Gammel serie – S2E5 Borte'), { type: 'episode', showId: null, showTitle: 'Gammel serie', season: 2, episode: 5 });
  assert.equal(metaFromTitle('Borte film').type, 'movie');
  assert.equal(metaFromTitle(null).type, 'movie');
});

test('backfillHistory fyller film/episode og serie på eldre rader', async () => {
  assert.equal(get<{ c: number }>('SELECT COUNT(*) AS c FROM playback_history WHERE item_type IS NULL')!.c, 7);
  const done = await backfillHistory();
  assert.equal(done, 5); // m1, e1, e2, x9, x8
  assert.equal(get<{ c: number }>('SELECT COUNT(*) AS c FROM playback_history WHERE item_type IS NULL')!.c, 0);
  const e1 = get<any>("SELECT * FROM playback_history WHERE item_id = 'e1' LIMIT 1");
  assert.equal(e1.item_type, 'episode');
  assert.equal(e1.show_id, 's1');
  assert.equal(e1.show_title, 'Serien');
  assert.equal(e1.season_number, 1);
  const gone = get<any>("SELECT * FROM playback_history WHERE item_id = 'x9'");
  assert.equal(gone.item_type, 'episode');
  assert.equal(gone.show_title, 'Gammel serie');
  assert.equal(get<any>("SELECT item_type FROM playback_history WHERE item_id = 'x8'").item_type, 'movie');
  assert.equal(get<any>("SELECT item_type FROM playback_history WHERE item_id = 'm1' LIMIT 1").item_type, 'movie');
  assert.equal(await backfillHistory(), 0);
});

test('7 dager: totaler, omstarter teller tid men ikke avspilling', () => {
  const s = historyStats({ from: '2026-11-24', to: '2026-11-30', now: NOW });
  assert.equal(s.range.days, 7);
  assert.equal(s.range.bucket, 'day');
  assert.equal(s.range.fromDay, '2026-11-24');
  assert.equal(s.range.toDay, '2026-11-30');
  assert.equal(s.totals.watchSec, 3600 + 120 + 1800 + 2400 + 600);
  assert.equal(s.totals.plays, 4);
  assert.equal(s.totals.completed, 2);
  assert.equal(s.totals.users, 2);
  assert.equal(s.totals.titles, 3); // Filmen, Serien, Gammel serie
  assert.equal(s.totals.items, 4);
  assert.equal(s.totals.movies, 1);
  assert.equal(s.totals.episodes, 3);
  assert.equal(s.totals.avgPerDaySec, Math.round(8520 / 7));
});

test('dager i lokal tid: økten 23:30 UTC havner på neste dag i Oslo, tomme dager fylles inn', () => {
  const s = historyStats({ from: '2026-11-24', to: '2026-11-30', now: NOW });
  assert.deepEqual(s.series.map((b) => b.start), ['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29', '2026-11-30']);
  const by = Object.fromEntries(s.series.map((b) => [b.start, b]));
  assert.equal(by['2026-11-24']!.watchSec, 3600);
  assert.equal(by['2026-11-25']!.watchSec, 1920);
  assert.equal(by['2026-11-25']!.plays, 1);
  assert.deepEqual(by['2026-11-25']!.users, { u1: 1920 });
  assert.equal(by['2026-11-26']!.watchSec, 0);
  assert.deepEqual(by['2026-11-29']!.users, { u2: 2400 });
  // ukedag × time: 0 = mandag
  assert.equal(s.heatmap[1]![20], 3600); // tirsdag 20
  assert.equal(s.heatmap[2]![0], 1920); // onsdag 00
  assert.equal(s.heatmap[5]![11], 600); // lørdag 11
  assert.equal(s.heatmap[6]![19], 2400); // søndag 19
  assert.equal(s.heatPlays[2]![0], 1);
  assert.equal(s.heatmap.flat().reduce((a, b) => a + b, 0), 8520);
});

test('ISO-grenser følger tidspunktet, ikke dagen', () => {
  // Fra 00:00 lokal tid 25. nov. (= 23:00 UTC 24. nov.): 23:20 og 23:30 UTC er med, 19:00 UTC er ikke
  const s = historyStats({ from: '2026-11-24T23:00:00.000Z', to: '2026-11-26T00:00:00.000Z', now: NOW });
  assert.equal(s.totals.watchSec, 1920);
});

test('per bruker: tid, avspillinger, sist sett, mest sette serie og enheter', () => {
  const s = historyStats({ from: '2026-11-24', to: '2026-11-30', now: NOW });
  assert.deepEqual(s.users.map((u) => u.id), ['u1', 'u2']); // mest tid først
  const ola = s.users[0]!;
  assert.equal(ola.username, 'ola');
  assert.equal(ola.watchSec, 5520);
  assert.equal(ola.plays, 2);
  assert.equal(ola.last?.title, 'Serien – S1E1 Pilot');
  assert.deepEqual(ola.topShow, { title: 'Serien', showId: 's1', watchSec: 1920 });
  assert.deepEqual(ola.devices.map((d) => d.device), ['Stue-TV', 'iPhone']);
  const kari = s.users[1]!;
  assert.equal(kari.watchSec, 3000);
  assert.equal(kari.topShow?.title, 'Serien');
  // filteret viser alle brukere, mest sett totalt først (også dem uten avspillinger)
  assert.deepEqual(s.allUsers.map((u) => u.id), ['u2', 'u1', 'u3']);
});

test('topplister: filmer, serier (episoder summert), enheter og metode', () => {
  const s = historyStats({ from: '2026-11-24', to: '2026-11-30', now: NOW });
  assert.deepEqual(s.topMovies.map((m) => [m.itemId, m.watchSec, m.plays]), [['m1', 3600, 1]]);
  assert.deepEqual(s.topShows.map((x) => [x.title, x.watchSec, x.plays, x.episodes, x.users]), [
    ['Serien', 4320, 2, 2, 2],
    ['Gammel serie', 600, 1, 1, 1],
  ]);
  assert.equal(s.topShows[0]!.showId, 's1');
  assert.deepEqual(s.devices.map((d) => [d.device, d.watchSec]), [['Stue-TV', 6000], ['iPhone', 1920], ['Nettleser', 600]]);
  assert.deepEqual(s.methods, { direct: { plays: 2, watchSec: 6000 }, remux: { plays: 1, watchSec: 600 }, transcode: { plays: 1, watchSec: 1920 } });
  assert.deepEqual(s.recent.map((r) => r.title), ['Serien – S1E2 Neste', 'Gammel serie – S2E5 Borte', 'Serien – S1E1 Pilot', 'Serien – S1E1 Pilot', 'Filmen']);
  assert.equal(s.recent[0]!.showTitle, 'Serien');
});

test('brukerfilter gjelder alle tallene', () => {
  const s = historyStats({ from: '2026-11-24', to: '2026-11-30', userId: 'u2', now: NOW });
  assert.equal(s.totals.watchSec, 3000);
  assert.equal(s.totals.plays, 2);
  assert.equal(s.totals.users, 1);
  assert.deepEqual(s.users.map((u) => u.id), ['u2']);
  assert.deepEqual(s.topMovies, []);
  assert.equal(s.recent.length, 2);
  assert.equal(s.series.reduce((a, b) => a + b.watchSec, 0), 3000);
  assert.equal(s.allUsers.length, 3);
});

test('«Alt» starter ved første avspilling og bruker uker; lange perioder bruker måneder', () => {
  const all = historyStats({ now: NOW });
  assert.equal(all.range.fromDay, '2025-06-01');
  assert.equal(all.range.bucket, 'week');
  assert.equal(all.series[0]!.start, '2025-05-26'); // mandag i uka
  assert.equal(all.series[0]!.watchSec, 1000);
  assert.equal(all.totals.watchSec, 8520 + 5000 + 1000);
  assert.equal(all.series.reduce((a, b) => a + b.watchSec, 0), all.totals.watchSec);
  assert.equal(all.series.at(-1)!.start, '2026-11-30');

  const long = historyStats({ from: '2023-01-01', to: '2026-11-30', now: NOW });
  assert.equal(long.range.bucket, 'month');
  assert.equal(long.series[0]!.start, '2023-01-01');
  assert.equal(long.series.find((b) => b.start === '2025-06-01')!.watchSec, 1000);
  assert.equal(long.series.find((b) => b.start === '2026-11-01')!.watchSec, 8520 + 5000);

  const kari = historyStats({ userId: 'u2', now: NOW });
  assert.equal(kari.range.fromDay, '2026-11-10');
});

test('ugyldige grenser gir 400', () => {
  assert.throws(() => historyStats({ from: 'i går', now: NOW }), /Ugyldig/);
  assert.throws(() => historyStats({ from: '2026-11-30', to: '2026-11-01', now: NOW }), /etter/);
});

test('avsluttet økt lagrer film/episode-faktaene', () => {
  startSession({
    sessionId: 'live-1', userId: 'u3', username: 'per', device: 'TV', itemId: 'e2', title: 'Serien – S1E2 Neste', method: 'direct', quality: null,
    duration: 3000, startPosition: 0, remote: false, ip: null, bitrate: null, reasons: [], logPath: null, mediaSourceId: null,
  });
  getLive('live-1')!.meta = { type: 'episode', showId: 's1', showTitle: 'Serien', season: 1, episode: 2 };
  endSession('live-1', 'stop');
  const r = get<any>("SELECT * FROM playback_history WHERE session_id = 'live-1'");
  assert.equal(r.item_type, 'episode');
  assert.equal(r.show_title, 'Serien');
  assert.equal(r.episode_number, 2);
});

test('Jellyfin: elementene slås opp i bolker med /Items?ids= (ikke ett kall per rad)', async () => {
  const http = await import('node:http');
  const { setTarget } = await import('../src/engine/jellyfin/client.js');
  const { engineState } = await import('../src/engine/state.js');
  const { updateSettings } = await import('../src/settings.js');
  const { resolveItems } = await import('../src/admin/stats.js');
  const calls: string[] = [];
  const server = http.createServer((req, res) => {
    const u = new URL(req.url ?? '/', 'http://x');
    calls.push(u.pathname);
    const ids = (u.searchParams.get('ids') ?? '').split(',').filter((i) => i !== 'borte');
    const Items = ids.map((i) =>
      i.startsWith('ep') ? { Id: i, Type: 'Episode', Name: 'Pilot', SeriesId: 'serie1', SeriesName: 'Serien', ParentIndexNumber: 2, IndexNumber: 4 } : { Id: i, Type: 'Movie', Name: `Film ${i}` },
    );
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ Items, TotalRecordCount: Items.length }));
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const port = (server.address() as { port: number }).port;
  setTarget({ url: `http://127.0.0.1:${port}`, apiKey: 'k' });
  updateSettings({ engineMode: 'jellyfin' });
  engineState.ready = true;
  try {
    const ids = [...Array.from({ length: 149 }, (_, i) => `m${i}`), 'ep1', 'borte'];
    const found = await resolveItems(ids);
    assert.equal(calls.length, 2); // 151 id-er → to forespørsler
    assert.ok(calls.every((c) => c === '/Items'));
    assert.equal(found.size, 150);
    assert.deepEqual(found.get('ep1'), { type: 'episode', showId: 'serie1', showTitle: 'Serien', season: 2, episode: 4, title: 'Serien – S2E4 Pilot' });
    assert.equal(found.get('m3')?.type, 'movie');
    assert.equal(found.has('borte'), false);
  } finally {
    updateSettings({ engineMode: 'builtin' });
    engineState.ready = false;
    setTarget(null);
    server.close();
  }
});

test('sone med halvtimer (+5:30) regnes rad for rad', () => {
  process.env.TZ = 'Asia/Kolkata';
  try {
    const s = historyStats({ from: '2026-11-24', to: '2026-11-30', now: NOW });
    // 19:00 UTC = 00:30 onsdag, 23:20/23:30 UTC = 04:50/05:00 onsdag
    assert.equal(s.heatmap[2]![0], 3600);
    assert.equal(s.heatmap[2]![4], 120);
    assert.equal(s.heatmap[2]![5], 1800);
    assert.equal(s.series.find((b) => b.start === '2026-11-25')!.watchSec, 3600 + 1920);
  } finally {
    process.env.TZ = 'Europe/Oslo';
  }
});

test('mellomlageret gir samme svar til historikken endres', () => {
  const a = historyStats({ from: '2026-11-24' });
  assert.equal(historyStats({ from: '2026-11-24' }), a);
  play({ user: 'u3', item: 'm1', title: 'Filmen', at: new Date(Date.now() - 3600_000).toISOString(), watch: 900 });
  assert.equal(historyStats({ from: '2026-11-24' }), a); // rader lagt inn direkte i SQL merkes ikke …
  endSession('finnes-ikke', 'stop');
  startSession({
    sessionId: 'live-2', userId: 'u3', username: 'per', device: 'TV', itemId: 'm1', title: 'Filmen', method: 'direct', quality: null,
    duration: 3000, startPosition: 0, remote: false, ip: null, bitrate: null, reasons: [], logPath: null, mediaSourceId: null,
  });
  endSession('live-2', 'stop'); // … men en avsluttet økt gjør det
  const b = historyStats({ from: '2026-11-24' });
  assert.notEqual(b, a);
  assert.equal(b.totals.watchSec, a.totals.watchSec + 900);
});
