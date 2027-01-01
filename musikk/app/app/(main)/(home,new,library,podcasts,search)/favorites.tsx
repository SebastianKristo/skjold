import { api } from '../../../src/api';
import { useQuery } from '../../../src/hooks';
import { TrackListScreen } from '../../../src/components/TrackListScreen';

export default function Favorites() {
  const q = useQuery(() => api.favorites(), []);
  return (
    <TrackListScreen
      sortable
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      seed="favoritter"
      kicker={api.lokal ? 'På telefonen' : 'Fra alle kildene'}
      title="Favoritter"
      subtitle={api.lokal ? 'Sangene du har merket med stjerne' : 'Dine favoritter fra Navidrome, Jellyfin og Plex'}
      mosaic
      tracks={q.data?.tracks}
    />
  );
}
