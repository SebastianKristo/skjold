import type { Recap } from './types';

export type Merke = { navn: string; tittel: string; tekst: string; omslag?: string | null; farge: string };

/** Utledes på nytt fra kontoens statistikk, slik at slettet historikk også forsvinner her. */
export function lyttermerker(r: Pick<Recap, 'topArtists' | 'topTracks' | 'minutes'>): Merke[] {
  const kort: Merke[] = [];
  const artist = r.topArtists[0];
  const sang = r.topTracks[0];
  if (artist?.name && artist.plays >= 5) kort.push({
    navn: 'På førsteplass', tittel: artist.name, omslag: artist.coverId, farge: '#752D3C',
    tekst: 'Du spilte artisten ' + artist.plays + ' ganger. Ingen artist fikk mer lyttetid hos deg.',
  });
  if (sang?.title && sang.plays >= 3) kort.push({
    navn: 'På repeat', tittel: sang.title, omslag: sang.coverId, farge: '#115553',
    tekst: sang.artist + ' · ' + sang.plays + ' avspillinger på én måned.',
  });
  if (r.minutes >= 60) kort.push({
    navn: 'Lyttetid', tittel: r.minutes >= 6000 ? 'Hundre timer' : r.minutes >= 600 ? 'Ti timer' : 'Den første timen',
    tekst: 'Du har lyttet til musikk i ' + r.minutes.toLocaleString('nb-NO') + ' minutter denne måneden.', farge: '#453472',
  });
  return kort;
}
