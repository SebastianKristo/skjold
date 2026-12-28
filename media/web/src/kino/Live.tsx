import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext';
import { api } from '../api/endpoints';
import { imageUrl } from '../api/client';
import type { ItemSummary, ItemDetail } from '../api/types';
import { Kino, type Film } from './Kino';

export function convert(x: ItemSummary): Film {
  const d = x as Partial<ItemDetail>;
  return {
    id: x.id,
    cast: d.cast?.slice(0, 8).map((c) => ({ name: c.name, role: c.role, pic: imageUrl(c.profileUrl, 120) })),
    versions: d.mediaSources?.map((m) => m.name || m.container),
    title: x.showTitle || x.title,
    back: imageUrl(x.backdropUrl || x.thumbUrl || x.posterUrl, 1600) || '/fjord.jpg',
    poster: imageUrl(x.posterUrl || x.thumbUrl, 420) || '/fjord.jpg',
    logo: imageUrl(x.logoUrl, 500),
    year: x.year || 0,
    min: Math.round((x.runtime || 0) / 60),
    score: x.rating || 0,
    genre: x.genres.join(' · '),
    about: x.overview || '',
    progress: x.userData.progress,
    played: x.userData.played,
    ep: x.type === 'episode' ? 'S' + x.seasonNumber + ' E' + x.episodeNumber : x.type === 'show' ? 'Serie' : '',
    badges: x.badges || [],
    age: x.officialRating || '',
    fav: x.userData.favorite,
    trailer: d.trailerUrl,
    sub: d.mediaSources?.length
      ? d.mediaSources.some((m) => m.subtitleTracks.some((t) => /^(no|nb|nn|nor|nob|nno)$/i.test(t.language || '')))
      : undefined,
  };
}
export default function Live() {
  const { user } = useAuth();
  const [data, set] = useState<{ films: Film[]; recent: string[]; resume: string[] }>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let active = true;
    api
      .home()
      .then((h) => {
        const rows = [
          ...h.featured,
          ...h.continueWatching,
          ...h.nextUp,
          ...h.recentMovies,
          ...h.recentShows,
          ...h.rows.flatMap((r) => r.items),
        ];
        const unique = new Map<string, ItemSummary>();
        for (const item of rows) if (!unique.has(item.id)) unique.set(item.id, item);
        if (active)
          set({
            films: Array.from(unique.values()).map(convert),
            recent: [...h.recentMovies, ...h.recentShows].map((x) => x.id),
            resume: [...h.continueWatching, ...h.nextUp].map((x) => x.id),
          });
      })
      .catch(() => active && fail(true));
    return () => {
      active = false;
    };
  }, [user?.id]);
  if (!data?.films.length)
    return (
      <main style={{ padding: '12vw' }}>
        {error ? 'Kunne ikke hente Hjem.' : data ? 'Hjem er tom.' : 'Henter biblioteket …'}{' '}
        <a href="/">Tilbake til Skjold</a>
      </main>
    );
  return (
    <Kino
      initial={data.films}
      recent={data.recent}
      resume={data.resume}
      admin={!!user?.isAdmin}
      name={user?.displayName || user?.username || 'Profil'}
    />
  );
}
