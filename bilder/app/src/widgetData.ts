import type { AlbumDetail, Asset, Memory } from './types';

export type Choice = { albums: string[]; memories: boolean };
export const emptyChoice: Choice = { albums: [], memories: false };

export function photo(a: Asset) {
  return a.type === 'image' && !a.folderId && !a.isTrashed && !a.isArchived && !!a.id;
}

export function albumCard(a: AlbumDetail) {
  if (a.isPrivate || a.shared || (a.role && a.role !== 'owner')) return null;
  const images = a.assets.filter(photo);
  if (!images.length) return null;
  const cover = images.find((i) => i.id === a.coverAssetId) ?? images[0];
  return {
    title: a.name,
    subtitle: images.length === 1 ? '1 bilde' : images.length + ' bilder',
    path: 'album/' + encodeURIComponent(a.id),
    images: [cover, ...images.filter((i) => i !== cover)].slice(0, 3),
  };
}

export function memoryCard(m: Memory) {
  const images = m.assets.filter(photo).slice(0, 3);
  if (!images.length) return null;
  return {
    title: m.title || 'På denne dagen',
    subtitle: m.subtitle || images[0].takenAt.slice(0, 10),
    path: 'widget-minne?id=' + encodeURIComponent(images[0].id),
    images,
  };
}

// La også små widgeter vise alle de valgte albumene over tid.
export function rotateCards<T>(cards: T[], now: number) {
  if (cards.length < 2) return cards;
  const index = Math.floor(now / 21600000) % cards.length;
  return [...cards.slice(index), ...cards.slice(0, index)];
}
