// Episodetitler i lister og på kort: «3. Ekte navn». Er navnet bare «Episode 3» (serveren fant ikke noe bedre hos
// TMDB, `titleIsGeneric`), vises bare «Episode 3» – aldri «3. Episode 3». Samme regel i Apple- og Android-appen.

export interface EpisodeTitleParts {
  title: string;
  episodeNumber?: number | null;
  episodeEnd?: number | null;
  titleIsGeneric?: boolean;
}

const GENERIC = /^(episode|episod|ep\.?|del|part)\s*\d+$/i;

/** Tittelen er bare «Episode 3» / «Ep. 3» / «Del 3» / «Part 3» eller tom. Serverens flagg først (eldre servere har det ikke). */
export function isGenericEpisodeTitle(e: Pick<EpisodeTitleParts, 'title' | 'titleIsGeneric'>): boolean {
  if (typeof e.titleIsGeneric === 'boolean') return e.titleIsGeneric || !e.title?.trim();
  const t = (e.title ?? '').trim();
  return !t || GENERIC.test(t);
}

/** «3», eller «3–4» for dobbeltepisoder. */
export function episodeNumberLabel(e: Pick<EpisodeTitleParts, 'episodeNumber' | 'episodeEnd'>): string | null {
  if (e.episodeNumber == null) return null;
  return e.episodeEnd && e.episodeEnd !== e.episodeNumber ? `${e.episodeNumber}–${e.episodeEnd}` : String(e.episodeNumber);
}

/** «3. Ekte navn», eller «Episode 3» når navnet er generisk. Uten nummer: bare tittelen. */
export function episodeTitle(e: EpisodeTitleParts): string {
  const n = episodeNumberLabel(e);
  if (!n) return e.title?.trim() || 'Episode';
  return isGenericEpisodeTitle(e) ? `Episode ${n}` : `${n}. ${e.title.trim()}`;
}

/** Bare navnet, uten nummer – null når det er generisk (kort med «S1 · E3» under). */
export function episodeName(e: Pick<EpisodeTitleParts, 'title' | 'titleIsGeneric'>): string | null {
  return isGenericEpisodeTitle(e) ? null : e.title.trim();
}
