// Stabler i appen: merket i rutenettet, at stack_id og stack_count leses fra serveren, og lista i visningen når en
// stabel endres.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asset, assetDetail, stack } from '../src/normalize.ts';
import { byttIStabel, erstattPlass, etterFjerning, harStabel, kanSlaSammen, stabelEtikett, stabelTall, utenStabel } from '../src/stablerLogikk.ts';
import type { Asset } from '../src/types.ts';

const a = (id: string, o: Partial<Asset> = {}): Asset => ({ id, type: 'image', takenAt: '2024-07-14T12:00:00Z', isFavorite: false, isArchived: false, isTrashed: false, ...o });

test('merket: bare med minst to bilder, og 99+ for store stabler', () => {
  assert.equal(harStabel(a('x', { stackCount: 14 })), true);
  assert.equal(harStabel(a('x', { stackCount: 1 })), false);
  assert.equal(harStabel(a('x')), false);
  assert.equal(harStabel(null), false);
  assert.equal(stabelTall(14), '14');
  assert.equal(stabelTall(240), '99+');
  assert.equal(stabelEtikett(14), 'Stabel med 14 bilder');
  assert.equal(stabelEtikett(1), 'Stabel med 1 bilde');
});

test('leser stack_id, stack_count og stabelen fra serveren', () => {
  const x = asset({ id: 'a', type: 'image', taken_at: '2024-07-14T12:00:00Z', stack_id: 's1', stack_count: 14 });
  assert.equal(x.stackId, 's1');
  assert.equal(x.stackCount, 14);
  assert.equal(asset({ id: 'b', type: 'image' }).stackId, null);
  const d = assetDetail({ id: 'a', type: 'image', stack: { id: 's1', count: 3, cover_asset_id: 'a', source: 'auto' } });
  assert.deepEqual(d.stack, { id: 's1', count: 3, coverAssetId: 'a', source: 'auto' });
  assert.equal(assetDetail({ id: 'a', type: 'image', stack: null }).stack, null);
  const s = stack({ id: 's1', cover_asset_id: 'b', source: 'user', cover_chosen: true, assets: [{ id: 'a', type: 'image' }, { id: 'b', type: 'image' }] });
  assert.equal(s.count, 2);
  assert.equal(s.coverChosen, true);
  assert.deepEqual(s.assets.map((x) => x.id), ['a', 'b']);
});

test('visningen: bytt bilde i stabelen på samme plass', () => {
  const list = [a('f', { stackId: 's', stackCount: 3 }), a('z')];
  const ny = byttIStabel(list, 0, a('m2', { stackId: 's' }));
  assert.equal(ny[0].id, 'm2');
  assert.equal(ny[0].stackCount, 3);
  assert.equal(ny[1].id, 'z');
  assert.equal(byttIStabel(list, 0, a('f')), list);
  assert.equal(byttIStabel(list, 5, a('m2')), list);
});

test('visningen: ta ut og løs opp gir riktig liste og plass', () => {
  const medlemmer = [a('m1'), a('m2'), a('m3')];
  assert.deepEqual(etterFjerning(medlemmer, ['m2'], 'm2').igjen.map((x) => x.id), ['m1', 'm3']);
  assert.equal(etterFjerning(medlemmer, ['m2'], 'm2').vis?.id, 'm1');
  assert.equal(etterFjerning(medlemmer, ['m1', 'm2', 'm3'], 'm2').vis, null);
  const list = [a('x'), a('m2', { stackId: 's', stackCount: 3 }), a('y')];
  const r = erstattPlass(list, 1, medlemmer.map(utenStabel), 'm2');
  assert.deepEqual(r.list.map((x) => x.id), ['x', 'm1', 'm2', 'm3', 'y']);
  assert.equal(r.index, 2);
  assert.equal(r.list[2].stackId, null);
  assert.deepEqual(erstattPlass(list, 1, [], 'm2'), { list, index: 1 });
});

test('«Slå sammen» trenger minst to bilder', () => {
  const finn = (id: string) => (id.startsWith('v') ? { type: 'video' as const } : { type: 'image' as const });
  assert.equal(kanSlaSammen(['a', 'b'], finn), true);
  assert.equal(kanSlaSammen(['a', 'v1'], finn), false);
  assert.equal(kanSlaSammen(['a'], finn), false);
  // Ukjent bilde (ikke lastet i lista): regnes som bilde, serveren sjekker.
  assert.equal(kanSlaSammen(['a', 'ukjent'], () => undefined), true);
});
