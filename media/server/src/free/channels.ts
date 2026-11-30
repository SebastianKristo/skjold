/**
 * YouTube-kildene til Gratis filmer – rediger fritt.
 *
 * Regler for listen:
 *  - Bare offisielle kanaler som tilhører rettighetshaveren (studioet, distributøren eller filmprodusenten), og som selv
 *    legger ut hele filmer gratis. Aldri kanaler som laster opp andres filmer.
 *  - Filmene vises med YouTube sin egen spiller (youtube-nocookie.com). Skjold laster aldri ned noe fra YouTube.
 *  - Bruk `channelId` (UC…) eller `playlistId` (PL…) når du vet den. `handle` (@navn) slås opp automatisk og
 *    huskes i en uke. `user` er det gamle brukernavnet (youtube.com/user/<navn>).
 *  - `include`: bare videoer med tittel som passer (f.eks. «Full Movie»). `exclude` legges til standardlisten
 *    (trailer, teaser, klipp, #shorts …).
 *  - `minMinutes`: korteste lengde. Brukes bare når en YouTube Data API-nøkkel er lagt inn (Innstillinger ›
 *    Gratis filmer), fordi RSS-strømmen ikke har lengden.
 *
 * RSS-strømmene (https://www.youtube.com/feeds/videos.xml?channel_id=…) trenger ingen nøkkel, men viser bare de
 * siste 15 videoene per kanal eller spilleliste. Spillelister med bare hele filmer gir derfor best resultat.
 *
 * Sjekk kanalene før du slår modulen på: navn og eiere kan endre seg.
 */

export interface YoutubeSource {
  /** kort id, brukes i bufferen */
  id: string;
  /** navnet som vises i Skjold («Fra YouTube · Blender Studio») */
  name: string;
  /** hvem som eier rettighetene – vises som kreditering */
  owner: string;
  channelId?: string;
  playlistId?: string;
  handle?: string;
  user?: string;
  include?: RegExp;
  exclude?: RegExp;
  minMinutes?: number;
}

export const YOUTUBE_SOURCES: YoutubeSource[] = [
  {
    // Blender Studio – Blender Foundation sitt eget filmstudio. Legger ut sine åpne filmer (CC BY) i full lengde.
    id: 'blender-studio',
    name: 'Blender Studio',
    owner: 'Blender Foundation',
    handle: '@BlenderStudio',
    include: /open movie|open film|blender studio film/i,
    minMinutes: 3,
  },
  {
    // Paramount Vault – Paramount Pictures sin egen kanal med hele filmer gratis.
    id: 'paramount-vault',
    name: 'Paramount Vault',
    owner: 'Paramount Pictures',
    handle: '@ParamountVault',
    include: /full movie|full film/i,
    minMinutes: 60,
  },
  {
    // FilmRise – distributør som eier rettighetene og legger ut hele filmer gratis på egne kanaler.
    id: 'filmrise-movies',
    name: 'FilmRise Movies',
    owner: 'FilmRise',
    handle: '@FilmRiseMovies',
    include: /full movie|full film|free movie/i,
    minMinutes: 60,
  },
  {
    // National Film Board of Canada (NFB/ONF) – Canadas statlige filmprodusent. Legger ut egne kortfilmer og dokumentarer.
    id: 'nfb',
    name: 'NFB',
    owner: 'National Film Board of Canada',
    user: 'nfb',
    minMinutes: 5,
  },
];

/** Gjelder alle kildene: dette er ikke hele filmer. */
export const DEFAULT_EXCLUDE = /\b(trailer|teaser|clip|klipp|#shorts?|shorts|behind the scenes|featurette|making[- ]of|bloopers?|interview|sneak peek|promo|live ?stream|reaction|recap|preview)\b/i;
