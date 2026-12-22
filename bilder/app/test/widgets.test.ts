import test from 'node:test';
import assert from 'node:assert/strict';
import { albumCard, memoryCard, rotateCards, emptyChoice } from '../src/widgetData.ts';
import type { AlbumDetail, Asset } from '../src/types.ts';

function asset(id: string): Asset {
  return { id, type: 'image', takenAt: '2026-04-01', isFavorite: false, isArchived: false, isTrashed: false };
}
const assets: Asset[] = [
  { ...asset('a'), folderId: 'locked' },
  { ...asset('b'), isTrashed: true },
  { ...asset('c'), isArchived: true },
  { ...asset('d'), type: 'video' },
  asset('e'),
  asset('f'),
  asset('g'),
  asset('h'),
];
const album: AlbumDetail = { id: 'a/b', name: 'Norge', count: 8, assets, members: [], coverAssetId: 'f' };
test('Hjemmeskjermen er privat inntil brukeren velger innhold', () => {
  assert.deepEqual(emptyChoice, { albums: [], memories: false });
  for (const flags of [{ isPrivate: true }, { shared: true }, { role: 'viewer' }, { assets: assets.slice(0, 4) }]) {
    assert.equal(albumCard({ ...album, ...flags }), null);
  }
});
test('Widgeten velger trygt omslag og høyst tre miniatyrer', () => {
  const card = albumCard(album);
  assert.equal(card?.path, 'album/a%2Fb');
  assert.deepEqual(
    card?.images.map((a) => a.id),
    ['f', 'e', 'g'],
  );
  assert.equal(albumCard({ ...album, coverAssetId: 'a' })?.images[0].id, 'e');
});
test('Minne bruker stabil bilde-ID, aldri posisjonen i listen', () => {
  assert.equal(memoryCard({ title: 'Vår', assets })?.path, 'widget-minne?id=e');
  assert.equal(memoryCard({ title: 'Vår', assets: assets.slice(0, 4) }), null);
});
test('Valgte album bytter plass uten å endre brukerens liste', () => {
  const original = ['a', 'b', 'c'];
  assert.deepEqual(rotateCards(original, 21600000), ['b', 'c', 'a']);
  assert.deepEqual(original, ['a', 'b', 'c']);
});
