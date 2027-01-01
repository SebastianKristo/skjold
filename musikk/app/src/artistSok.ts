import type { Artist } from './types';

function navn(s: string) {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/g, 'o').replace(/æ/g, 'ae').trim().replace(/\s+/g, ' ');
}

// Normaliser én gang per katalog. Binærsøk gir også eksakt treff før lengre navn.
export function artistSok(artister: Artist[]) {
  const rader = artister.map(artist => ({ artist, key: navn(artist.name) }));
  rader.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return (tekst: string) => {
    const q = navn(tekst);
    if (!q) return [];
    let start = 0, slutt = rader.length;
    while (start < slutt) {
      const midt = (start + slutt) >>> 1;
      if (rader[midt]!.key < q) start = midt + 1;
      else slutt = midt;
    }
    const treff: Artist[] = [];
    for (let i = start; i < rader.length && treff.length < 6; i++) {
      const rad = rader[i]!;
      if (!rad.key.startsWith(q)) break;
      treff.push(rad.artist);
    }
    return treff;
  };
}
