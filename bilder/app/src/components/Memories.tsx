import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { LinearGradientFallback } from './Gradient';
import { api } from '../api';
import { useQuery } from '../hooks';
import { colors } from '../theme';
import type { Memory } from '../types';
import { AssetImage } from './Thumb';
import { T } from './ui';

export const MEMORIES_H = 176;

let cached: Memory[] = [];
export const getMemory = (i: number) => cached[i];

/** «Minner» øverst i tidslinjen: «For ett år siden» og lignende, som kort du kan bla i. */
export function Memories() {
  const q = useQuery(() => api.memories(), []);
  const list = q.data ?? [];
  cached = list;
  if (!list.length) {
    return (
      <View style={[s.wrap, { justifyContent: 'center', alignItems: 'center' }]}>
        <T size={13} color={colors.faint}>{q.loading ? '' : 'Ingen minner i dag'}</T>
      </View>
    );
  }
  return (
    <View style={s.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 14, gap: 10 }}>
        {list.map((m, i) => (
          <Pressable key={`${m.title}-${i}`} onPress={() => router.push(`/minne/${i}` as never)} style={(st) => [s.card, st.pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`Minne: ${m.title}`}>
            <AssetImage id={m.assets[0].id} thumbhash={m.assets[0].thumbhash} />
            <LinearGradientFallback style={StyleSheet.absoluteFill} />
            <View style={s.label}>
              <T size={13.5} weight="semibold" numberOfLines={2}>{m.title}</T>
              <T size={11} color="rgba(242,242,238,0.75)" mono>{m.assets.length} bilder</T>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { height: MEMORIES_H, paddingTop: 4 },
  card: { width: 116, height: 160, borderRadius: 14, overflow: 'hidden', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  label: { position: 'absolute', left: 10, right: 10, bottom: 10, gap: 2 },
});
