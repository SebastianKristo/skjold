import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { BrowseGrid } from '../../../../src/components/BrowseGrid';

export default function BrowseAlbums() {
  const q = useQuery(() => api.browseAlbums(), []);
  return (
    <BrowseGrid kind="album" title={q.data ? `Album · ${q.data.albums.length.toLocaleString('nb-NO')}` : 'Album'} items={q.data?.albums} loading={q.loading} error={q.error} onRetry={q.reload} />
  );
}
