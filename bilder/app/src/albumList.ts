import type { Album } from './types';

// Album-fanen: søk i navnet, «Alle / Delt med meg / Mine album» og sorteringen. Ren logikk (testes i test/).

export type AlbumFilter = 'all' | 'shared' | 'mine';
export type AlbumSort = 'recent' | 'name' | 'newest' | 'count';

export const ALBUM_FILTERS: { value: AlbumFilter; label: string }[] = [
  { value: 'all', label: 'Alle' },
  { value: 'shared', label: 'Delt med meg' },
  { value: 'mine', label: 'Mine album' },
];

export const ALBUM_SORTS: { value: AlbumSort; label: string }[] = [
  { value: 'recent', label: 'Sist brukte' },
  { value: 'newest', label: 'Nyeste bilde' },
  { value: 'name', label: 'Navn' },
  { value: 'count', label: 'Antall bilder' },
];

/** Er albumet ditt? Uten rolle fra serveren regnes det som ditt. */
export const isMine = (a: Album) => !a.role || a.role === 'owner';

const time = (s?: string | null) => (s ? new Date(s).getTime() || 0 : 0);

export function filterAlbums(list: Album[], opts: { q?: string; filter?: AlbumFilter; sort?: AlbumSort }): Album[] {
  const q = (opts.q ?? '').trim().toLocaleLowerCase('nb');
  const out = list.filter((a) => {
    if (opts.filter === 'mine' && !isMine(a)) return false;
    if (opts.filter === 'shared' && isMine(a)) return false;
    return !q || a.name.toLocaleLowerCase('nb').includes(q) || (a.description ?? '').toLocaleLowerCase('nb').includes(q);
  });
  const sort = opts.sort ?? 'recent';
  const byName = (x: Album, y: Album) => x.name.localeCompare(y.name, 'nb');
  if (sort === 'name') return out.sort(byName);
  if (sort === 'count') return out.sort((x, y) => y.count - x.count || byName(x, y));
  if (sort === 'newest') return out.sort((x, y) => time(y.endDate ?? y.createdAt) - time(x.endDate ?? x.createdAt) || byName(x, y));
  // Sist brukte: rekkefølgen fra serveren (sist endret først), eller updated_at når den finnes.
  return out.map((a, i) => ({ a, i })).sort((x, y) => time(y.a.updatedAt) - time(x.a.updatedAt) || x.i - y.i).map((x) => x.a);
}

/** «233 elementer · Eier», «12 elementer · Delt av Ola». */
export function albumSubtitle(a: Album): string {
  const n = `${String(a.count).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${a.count === 1 ? 'element' : 'elementer'}`;
  if (isMine(a)) return `${n} · Eier${a.shared ? ' · Delt' : ''}`;
  return `${n} · ${a.ownerName ? `Delt av ${a.ownerName}` : 'Delt med deg'}`;
}
