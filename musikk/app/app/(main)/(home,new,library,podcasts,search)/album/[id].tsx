import { artistLager } from '../../../../src/artistLager';
import { useLibraryVersion } from '../../../../src/libraryVersion';
import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { offline } from '../../../../src/offline';
import { TrackListScreen, goArtist } from '../../../../src/components/TrackListScreen';
import type { AlbumWithTracks } from '../../../../src/types';

export default function AlbumScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  // Uten nett: bruk albumet fra telefonen hvis det er lastet ned.
  const q = useQuery(
    () =>
      api.album(id).then(
        (a) => ({ ...a, fromPhone: false }),
        (err) => {
          const c = offline.collection('album', id);
          if (!c) throw err;
          return { id, sourceId: c.tracks[0]?.sourceId ?? '', title: c.name, artist: c.subtitle ?? '', coverId: c.coverId, tracks: c.tracks, fromPhone: true } as AlbumWithTracks & { fromPhone: boolean };
        },
      ),
    [id],
  );
  const a = q.data;
  // Bildet av artisten ved navnet (Spotify-stil).
  const versjon = useLibraryVersion();
  const artistId = a?.artistId;
  const artist = useQuery(() => artistLager.forBibliotek(api, versjon).hent(artistId!, () => api.artist(artistId!)),
    [artistId, versjon], Boolean(artistId && !a?.fromPhone));
  useEffect(() => {
    if (a && !a.fromPhone) offline.syncCollection('album', a, a.tracks);
  }, [a]);
  return (
    <TrackListScreen
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      coverId={a?.coverId}
      seed={id}
      kicker="Album"
      year={a?.year}
      title={a?.title}
      owner={a?.artist}
      ownerOnPress={goArtist(a?.artistId)}
      ownerCoverId={artist.data?.coverId}
      sourceId={a?.sourceId}
      tracks={a?.tracks}
      numbered
      offlineInfo={a ? { kind: 'album', info: a } : undefined}
      offlineNote={a?.fromPhone}
    />
  );
}
