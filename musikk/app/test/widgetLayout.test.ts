import test from 'node:test';
import assert from 'node:assert/strict';
import { widgetEpisode, widgetLayout, episodeKey } from '../src/widgetLayout.ts';

const ep = { title: 'Nordlys', feedUrl: 'https://example.org/feed', audioUrl: '/episode', guid: '1', durationSec: 2700 };
test('widgeten hopper over fullførte episoder og viser gjenstående minutter', () => {
  const progress = { completed: true, positionSec: 2700, updatedAt: '2026-01-01' };
  const done = { ...ep, progress };
  assert.equal(widgetEpisode([done]), undefined);
  const next = { ...ep, guid: '2', progress: { ...progress, completed: false, positionSec: 61 } };
  const selected = widgetEpisode([done, next]);
  assert.equal(selected?.minutes, 44);
  assert.equal(selected?.resume, true);
  assert.equal(selected?.id, episodeKey(next));
  assert.notEqual(episodeKey(ep), episodeKey({ ...ep, feedUrl: 'another' }));
  assert.equal(widgetEpisode([{ ...ep, durationSec: 0 }])?.minutes, undefined);
});
test('widgetene tilpasser antall omslag til høyden og holder seg innenfor kantene', () => {
  for (const samsung of [false, true]) {
    assert.equal(widgetLayout(150, 150, samsung).rows, 0);
    assert.equal(widgetLayout(320, 220, samsung).rows, 1);
    assert.equal(widgetLayout(320, 320, samsung).rows, 2);
    for (const width of [110, 150, 240, 320, 680]) for (const height of [130, 160, 240, 320, 390]) {
      const { hero, wide, padding, rows, tile, cover } = widgetLayout(width, height, samsung);
      assert.ok(hero + 2 * padding + rows * (tile + 8) <= height);
      assert.ok(cover + (wide ? 0 : 46) <= hero);
      if (rows) assert.ok(tile * 4 + 24 + 2 * padding <= width);
    }
  }
});
