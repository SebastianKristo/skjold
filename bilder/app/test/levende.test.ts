// Levende bilder i appen: når bevegelsen spilles, at «live» leses fra serveren, og backup av Live Photos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { liveLoops, liveReducer, type LiveState } from '../src/livePlayback.ts';
import { asset, assetDetail } from '../src/normalize.ts';
import { isLivePhoto, needsBackup } from '../src/backup/live.ts';
import { describeSearch } from '../src/recentList.ts';

const run = (s: LiveState, ...types: Parameters<typeof liveReducer>[1]['type'][]) =>
  types.reduce((acc, type) => liveReducer(acc, { type } as Parameters<typeof liveReducer>[1]), s);

test('LIVE på: kort avspilling når bildet åpnes, så stillbilde', () => {
  const s = run({ auto: true, playing: null }, 'open');
  assert.equal(s.playing, 'open');
  assert.equal(liveLoops(s), false);
  assert.equal(run(s, 'ended').playing, null);
});

test('LIVE av: stillbilde, men trykk og hold spiller så lenge du holder', () => {
  const s = run({ auto: false, playing: null }, 'open');
  assert.equal(s.playing, null);
  const held = run(s, 'holdStart');
  assert.equal(held.playing, 'hold');
  assert.equal(liveLoops(held), true);
  // Videoen blir ferdig mens du holder: den spilles igjen.
  assert.equal(run(held, 'ended').playing, 'hold');
  assert.equal(run(held, 'holdEnd').playing, null);
});

test('LIVE-knappen slår av og på', () => {
  const on = run({ auto: true, playing: null }, 'open', 'toggle');
  assert.deepEqual(on, { auto: false, playing: null });
  assert.deepEqual(run(on, 'toggle'), { auto: true, playing: 'open' });
  // Holder du, fortsetter avspillingen selv om knappen slås av.
  assert.deepEqual(run({ auto: true, playing: 'hold' }, 'toggle'), { auto: false, playing: 'hold' });
  assert.equal(run({ auto: true, playing: 'open' }, 'close').playing, null);
});

test('«live» fra serveren, også fra eldre servere (bare live_photo_video_id)', () => {
  assert.equal(asset({ id: 'a', type: 'image', live: true }).live, true);
  assert.equal(asset({ id: 'a', type: 'image', live_photo_video_id: 'v' }).live, true);
  assert.equal(asset({ id: 'a', type: 'image' }).live, false);
  // En video er aldri et levende bilde.
  assert.equal(asset({ id: 'v', type: 'video', live_photo_video_id: 'x' }).live, false);
  const d = assetDetail({ id: 'a', type: 'image', live: true, live_photo_video_id: 'v', live_video: { id: 'v', duration_ms: 2400, ready: false } });
  assert.deepEqual(d.liveVideo, { id: 'v', durationMs: 2400, ready: false });
  assert.deepEqual(assetDetail({ id: 'a', type: 'image', live_photo_video_id: 'v' }).liveVideo, { id: 'v', durationMs: null, ready: true });
  assert.equal(assetDetail({ id: 'a', type: 'image' }).liveVideo, null);
});

test('backup: Live Photos tar med videoen, også for bilder som ble tatt backup av før', () => {
  const live = { id: '1', mediaType: 'photo', mediaSubtypes: ['livePhoto'], modificationTime: 10 };
  const plain = { id: '2', mediaType: 'photo', mediaSubtypes: ['hdr'], modificationTime: 10 };
  assert.equal(isLivePhoto(live), true);
  assert.equal(isLivePhoto(plain), false);
  assert.equal(isLivePhoto({ mediaType: 'video', mediaSubtypes: ['livePhoto'] }), false);
  const done = { 1: 10, 2: 10 };
  assert.equal(needsBackup(plain, done, {}), false);
  assert.equal(needsBackup(live, done, {}), true);
  assert.equal(needsBackup(live, done, { 1: 10 }), false);
  assert.equal(needsBackup({ ...live, modificationTime: 11 }, done, { 1: 10 }), true);
});

test('nylige søk: «Levende bilder»', () => {
  assert.equal(describeSearch({ type: 'live' })?.label, 'Levende bilder');
});
