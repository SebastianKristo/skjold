import type { Album } from './types';

export function albumNytt(album: Album[], naa = new Date()) {
  const dag = new Date(naa.getFullYear(), naa.getMonth(), naa.getDate()).getTime();
  const grupper = new Map<string, Album[]>();
  const delte = album.filter(a => !a.isPrivate && (a.shared || a.role === 'viewer' || a.role === 'editor'))
    .map(a => ({ a, tid: Date.parse(a.updatedAt || a.createdAt || '') }))
    .sort((a, b) => (b.tid || 0) - (a.tid || 0));
  for (const { a, tid } of delte) {
    const dato = new Date(tid);
    const mnd = (naa.getFullYear() - dato.getFullYear()) * 12 + naa.getMonth() - dato.getMonth();
    const navn = !Number.isFinite(tid) ? 'Delte album' : tid >= dag ? 'I dag'
      : mnd === 0 ? 'Denne måneden' : mnd === 1 ? 'Forrige måned'
      : dato.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });
    const tittel = navn.charAt(0).toUpperCase() + navn.slice(1);
    if (!grupper.has(tittel)) grupper.set(tittel, []);
    grupper.get(tittel)!.push(a);
  }
  return grupper;
}

export type Samtale = { id: string; name: string; tid: string; tekst: string; bilder: string[]; egen: boolean; ulest: boolean; album_id: string | null };
export type Melding = Omit<Samtale, 'name' | 'ulest'> & { lagret: string[] };
