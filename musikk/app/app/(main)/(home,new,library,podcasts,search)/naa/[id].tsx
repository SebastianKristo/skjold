import { useLocalSearchParams } from 'expo-router';
import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { TrackListScreen } from '../../../../src/components/TrackListScreen';

// En «Akkurat nå»-liste (vær og tid på døgnet). Spilles som andre lister, også i rommene.
export default function NowListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery(() => api.nowList(id), [id]);
  return (
    <TrackListScreen
      loading={q.loading}
      error={q.error}
      onRetry={q.reload}
      seed={`naa-${id}`}
      kicker="Akkurat nå"
      title={q.data?.tittel}
      subtitle={q.data ? `${q.data.forklaring}. Lages på nytt hver time.` : undefined}
      mosaic
      tracks={q.data?.tracks}
    />
  );
}
