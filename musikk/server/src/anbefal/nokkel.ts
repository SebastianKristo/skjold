import { normalize } from '../library.js';

// Nøkler som kjenner igjen samme sang og samme artist på tvers av kildene
// (Navidrome, Jellyfin, Plex og YouTube Music har ulike id-er for samme sang).

/** «Linkin Park feat. Jay-Z» / «A & B» / «A, B» → «Linkin Park». */
export const mainArtist = (a: string) => a.split(/\s+(?:feat\.?|ft\.?|featuring|with|x|&|og|and)\s+|\s*[,;/]\s*/i)[0].trim();

/** Artisten uten gjester, normalisert. */
export const artistNokkel = (artist: string | undefined | null) => normalize(mainArtist(artist ?? ''));

export const sangMedArtistnokkel = (key: string, title: string | undefined | null) => `${key}|${normalize(title ?? '')}`;

/** Samme sang i alle kilder: hovedartist + tittel uten «(Remastered)» o.l. */
export const sangNokkel = (artist: string | undefined | null, title: string | undefined | null) => sangMedArtistnokkel(artistNokkel(artist), title);

/** Sjanger uten store bokstaver og tegn: «Hip-Hop» og «hip hop» er det samme. */
export const sjangerNokkel = (genre: string | undefined | null) => normalize(genre ?? '');

/** Artister som ikke sier noe om smaken. */
export const ukjentArtist = (k: string) => !k || k === 'ukjent artist' || k === 'unknown artist' || k === 'various artists' || k === 'ukjent';
