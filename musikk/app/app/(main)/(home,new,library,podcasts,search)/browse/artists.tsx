import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { BrowseGrid } from '../../../../src/components/BrowseGrid';

export default function BrowseArtists() {
  const q = useQuery(() => api.browseArtists(), []);
  return (
    <BrowseGrid kind="artist" title={q.data ? `Artister · ${q.data.artists.length.toLocaleString('nb-NO')}` : 'Artister'} items={q.data?.artists} loading={q.loading} error={q.error} onRetry={q.reload} />
  );
}
