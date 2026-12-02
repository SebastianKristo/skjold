// Tittelfeltet i spilleren: hver del er en lenke. Serienavnet (eller filmnavnet) åpner serien (filmen), «S3» åpner
// sesongen og «E9» åpner episoden. Samme regel i Mac-, iPhone/iPad-, Apple TV- og Android-spilleren.

export interface TitleLinkItem {
  id: string;
  type: string;
  title: string;
  showId?: string | null;
  showTitle?: string | null;
  seasonId?: string | null;
  seasonNumber?: number | null;
  episodeNumber?: number | null;
  episodeEnd?: number | null;
}

export interface TitleLink {
  /** Teksten som vises («Doc», «S3», «E9»). */
  label: string;
  /** Siden som åpnes (`/item/<id>`), eller null når vi ikke vet hvor den er. */
  to: string | null;
  /** Det skjermleseren sier («Åpne serien Doc»). */
  aria: string;
}

export interface PlayerTitleLinks {
  title: TitleLink;
  season: TitleLink | null;
  episode: TitleLink | null;
}

const itemPath = (id: string | null | undefined) => (id ? `/item/${encodeURIComponent(id)}` : null);

/** Lenkene i tittelfeltet. Filmer (og alt som ikke er episoder) har bare navnet. */
export function playerTitleLinks(item: TitleLinkItem): PlayerTitleLinks {
  if (item.type !== 'episode') {
    const kind = item.type === 'movie' ? 'filmen' : '';
    return {
      title: { label: item.title, to: itemPath(item.id), aria: `Åpne ${kind ? `${kind} ` : ''}${item.title}` },
      season: null,
      episode: null,
    };
  }
  const show = item.showTitle ?? item.title;
  const ep =
    item.episodeNumber == null
      ? null
      : item.episodeEnd && item.episodeEnd !== item.episodeNumber
        ? `${item.episodeNumber}–${item.episodeEnd}`
        : String(item.episodeNumber);
  return {
    title: { label: show, to: itemPath(item.showId), aria: `Åpne serien ${show}` },
    season:
      item.seasonNumber == null
        ? null
        : { label: `S${item.seasonNumber}`, to: itemPath(item.seasonId), aria: `Åpne sesong ${item.seasonNumber}` },
    episode: ep == null ? null : { label: `E${ep}`, to: itemPath(item.id), aria: `Åpne episode ${ep}` },
  };
}
