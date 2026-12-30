import { useFarger } from '../../../../src/tema';
import { StyleSheet, View } from 'react-native';
import { Pressable } from '../../../../src/components/Trykk';
import { api } from '../../../../src/api';
import { useQuery } from '../../../../src/hooks';
import { go } from '../../../../src/nav';
import { Screen } from '../../../../src/components/Screen';
import { Cover, ErrorView, Loading, T } from '../../../../src/components/ui';

export default function BrowseGenres() {
  const colors = useFarger();
  const q = useQuery(() => api.genres(), []);
  const list = [...(q.data?.genres ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'nb'));
  return (
    <Screen title="Sjangre" back onRefresh={q.reload}>
      {q.loading && !q.data ? <Loading /> : null}
      {q.error ? <ErrorView message={q.error} onRetry={q.reload} /> : null}
      {list.map((g) => (
        <Pressable key={g.name} onPress={() => go(`/genre/${encodeURIComponent(g.name)}`)} style={({ pressed }) => [s.row, pressed && { opacity: 0.6 }]} accessibilityRole="button">
          <Cover coverId={g.coverIds[0]} seed={g.name} size={48} rounded={6} />
          <View style={{ flex: 1 }}>
            <T weight="bold" size={16}>{g.name}</T>
            <T size={13} color={colors.textDim}>{g.albums} album</T>
          </View>
        </Pressable>
      ))}
    </Screen>
  );
}

const s = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 8 } });
