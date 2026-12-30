import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.SKJOLD_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'skjold-personal-'));
const { lineup, excerpts, yearStats } = await import('../src/routes/personal.js');
await import('../src/admin/history.js');
const { run } = await import('../src/db.js');

test('kanalen har samme sendetid ved omstart, også på programgrensen', () => {
  const films = [10, 20].map((runtime) => ({ id: String(runtime), runtime, title: 'Film', type: 'movie' }));
  assert.deepEqual(lineup([], 0, 0), []);
  assert.equal(lineup(films, 100, 10100)[0]?.id, '20');
  assert.equal(lineup(films, 100, 40150)[0]?.start, 40100);
  assert.equal(lineup(films, 100, 40150)[1]?.start, 60100);
});
test('utdrag og navnesøk gir aldri en pågående eller fremtidig replikk', () => {
  const cues = [1, 2, 3].map((start) => ({ index: start, start, end: start + 1, text: '<i>Ola ' + start + '</i>' }));
  assert.deepEqual(excerpts(cues, 2.5, 'ola'), [{ at: 1, text: 'Ola 1' }]);
  assert.equal(excerpts(cues, 2.5).length, 1);
});
test('året avgrenses til profil og tid, uten å telle filmen på nytt', () => {
  for (const [i, u] of ['a', 'a', 'b', 'a'].entries()) {
    const date = (i === 3 ? '2025' : '2026') + '-02-01T12:0' + i + ':00Z';
    run(
      "INSERT INTO playback_history(id,session_id,user_id,item_id,method,status,started_at,ended_at,watch_sec,item_type) VALUES(?,? ,?,'x','direct','ok',?,?,60,'movie')",
      String(i),
      String(i),
      u,
      date,
      date,
    );
  }
  const stats = yearStats('a', 2026);
  assert.equal(stats.seconds, 120);
  assert.equal(stats.movies, 1);
  assert.equal(stats.discoveries, 0);
  assert.equal(stats.marathon, 120);
  assert.equal(yearStats(null, 2026).seconds, 180);
});
