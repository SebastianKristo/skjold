/**
 * «Se sammen»: may this user see this item? Same checks as the rest of the API – in Jellyfin mode the item is fetched
 * as the user's own Jellyfin user (library access + parental rating), in builtin mode from the database; household
 * kids profiles are also held to their age limit (profiles/hooks.ts). Returns a short, user-neutral summary.
 */
import type { AuthUser } from '../auth.js';
import { engineActive } from '../engine/state.js';
import { getItem, summary as builtinSummary } from '../items.js';
import { itemAllowed } from '../profiles/hooks.js';

export interface PartyItem {
  id: string;
  type: 'movie' | 'episode';
  title: string;
  year: number | null;
  showId: string | null;
  showTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  runtime: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  thumbUrl: string | null;
}

export type PartyUser = Pick<AuthUser, 'id' | 'isKid' | 'maxRating'>;

type AnySummary = {
  id: string;
  type: string;
  title: string;
  year: number | null;
  showId: string | null;
  showTitle: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  runtime: number | null;
  posterUrl: string | null;
  backdropUrl: string | null;
  thumbUrl: string | null;
};

const trim = (s: AnySummary): PartyItem => ({
  id: s.id,
  type: s.type as PartyItem['type'],
  title: s.title,
  year: s.year,
  showId: s.showId,
  showTitle: s.showTitle,
  seasonNumber: s.seasonNumber,
  episodeNumber: s.episodeNumber,
  runtime: s.runtime,
  posterUrl: s.posterUrl,
  backdropUrl: s.backdropUrl,
  thumbUrl: s.thumbUrl,
});

/** The item as this user sees it, or null when it does not exist / is hidden for the user. Any type. */
export async function itemForUser(user: PartyUser, id: string): Promise<(PartyItem & { type: string }) | null> {
  if (typeof id !== 'string' || !id || id.length > 100) return null;
  let s: AnySummary | null = null;
  if (engineActive()) {
    try {
      const { getDto } = await import('../engine/jellyfin/items.js');
      const { summary } = await import('../engine/jellyfin/map.js');
      s = summary(await getDto(user.id, id));
    } catch {
      return null;
    }
  } else {
    const row = getItem(id);
    if (!row) return null;
    s = builtinSummary(row, user.id);
  }
  if (!(await itemAllowed(user, id).catch(() => false))) return null;
  return trim(s);
}

/** A playable item (movie or episode) for this user, or null. */
export async function playableForUser(user: PartyUser, id: string): Promise<PartyItem | null> {
  const it = await itemForUser(user, id);
  return it && (it.type === 'movie' || it.type === 'episode') ? (it as PartyItem) : null;
}
