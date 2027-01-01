import type { Album, ArtistDiscography, Track } from './types';

const gyldig = (år?: number | null): år is number =>
  typeof år === 'number' && Number.isInteger(år) && år >= 1000 && år <= new Date().getFullYear();
const navn = (s: string) => s.trim().normalize().toLowerCase();

// Begrens oppslagene til tre utgivelser. Ikke bruk datoen albumet ble lagt til.
export function nyesteAlbum(album: Album[]) {
  return [...new Map(album.map(a => [a.id, a])).values()]
    .filter(a => gyldig(a.year)).sort((a, b) => b.year! - a.year!).slice(0, 3);
}

export function sisteSanger(artist: string, spor: Track[], katalog?: ArtistDiscography | null) {
  const lokale = spor.filter(t => gyldig(t.year) && navn(t.artist) === navn(artist))
    .map(track => ({ title: track.title, year: track.year!, track, item: undefined }));
  const eksterne = (katalog?.songs ?? []).flatMap(item => {
    // Bare entydige singeltreff. En EP er ikke i seg selv en sang.
    const treff = katalog?.singles.filter(s => navn(s.title) === navn(item.title) && navn(s.artist) === navn(item.artist));
    const year = item.track?.year ?? item.year ?? (treff?.length === 1 ? treff[0].year : undefined);
    return gyldig(year) ? [{ title: item.title, year, track: item.have ? item.track : undefined, item }] : [];
  });
  const sett = new Set<string>();
  return [...lokale, ...eksterne].filter(s => {
    const key = navn(s.title);
    if (sett.has(key)) return false;
    sett.add(key);
    return true;
  }).sort((a, b) => b.year - a.year).slice(0, 5);
}
