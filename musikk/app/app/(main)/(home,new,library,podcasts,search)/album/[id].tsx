import { useArtistforsmak } from '../../../../src/useArtistforsmak';
import { useWebPath } from '../../../../src/webPath';
import { ErrorView } from '../../../../src/components/ui';
import { artistLager } from '../../../../src/artistLager';
import { useLibraryVersion } from '../../../../src/libraryVersion';
import { useEffect } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { useLibraryPage } from '../../../../src/hooks';
import { offline } from '../../../../src/offline';
import { TrackListScreen, goArtist } from '../../../../src/components/TrackListScreen';
import type { AlbumWithTracks } from '../../../../src/types';

export default function AlbumScreen() {
  const params = useLocalSearchParams<{ id: string; album?: string; sang?: string }>();
  const id = params.album ?? params.id;
  const artistSlug = params.album ? params.id : undefined;
  // Uten nett: bruk albumet fra telefonen hvis det er lastet ned.
  const q = useLibraryPage(JSON.stringify(['album', artistSlug, id]),
    () =>
      api.album(id, artistSlug).then(
        (a) => ({ ...a, fromPhone: false }),
        (err) => {
          if (artistSlug) throw err;
          const c = offline.collection('album', id);
          if (!c) throw err;
          return { id, sourceId: c.tracks[0]?.sourceId ?? '', title: c.name, artist: c.subtitle ?? '', coverId: c.coverId, tracks: c.tracks, fromPhone: true } as AlbumWithTracks & { fromPhone: boolean };
        },
      ),
  );
  const a = q.data;
  const song = params.sang ? a?.tracks.find(t => t.webPath === a.webPath + '/sang/' + params.sang) : undefined;
  useWebPath(params.sang ? song?.webPath : a?.webPath);
  // Bildet av artisten ved navnet (Spotify-stil).
  const versjon = useLibraryVersion();
  const artistId = a?.artistId;
  useArtistforsmak(a?.fromPhone ? undefined : song?.artistId ?? artistId);
  const lager = artistLager.forBibliotek(api, versjon);
  // Albumet trenger bare artistbildet. Ikke vent på den eksterne katalogen.
  const lagret = artistId && !a?.fromPhone ? lager.les(artistId) : undefined;
  const artist = useLibraryPage(JSON.stringify(['artist:kort', artistId]), () => api.artist(artistId!, true),
    Boolean(artistId && !a?.fromPhone && !lagret));
  useEffect(() => {
    if (!q.preview && a && !a.fromPhone) offline.syncCollection('album', a, a.tracks);
  }, [a, q.preview]);
  if (params.sang && a && !song && !q.loading) return <ErrorView message="Fant ikke sangen på dette albumet." />;
  return (
    <TrackListScreen
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      coverId={a?.coverId}
      seed={a?.id ?? id}
      kicker={params.sang ? 'Sang' : 'Album'}
      year={a?.year}
      title={song?.title ?? a?.title}
      subtitle={song ? a?.title : undefined}
      owner={song?.artist ?? a?.artist}
      ownerOnPress={goArtist(song?.artistId ?? a?.artistId)}
      ownerCoverId={artistId && !a?.fromPhone ? (lagret ?? artist.data)?.coverId : undefined}
      sourceId={a?.sourceId}
      tracks={song ? [song] : a?.tracks}
      numbered
      offlineInfo={a && !params.sang ? { kind: 'album', info: a } : undefined}
      offlineNote={a?.fromPhone}
    />
  );
}
