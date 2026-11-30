import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router } from 'expo-router';
import { LinearGradientFallback } from './Gradient';
import { api } from '../api';
import { useIsWide, useQuery } from '../hooks';
import { colors } from '../theme';
import type { Memory } from '../types';
import { Icon } from './Icon';
import { AssetImage } from './Thumb';
import { T } from './ui';

// «Minner» øverst i tidslinjen: en vannrett rad med store kort («For 1 år siden» …) og piler på web og nettbrett.

const CARD = { wide: { w: 176, h: 236 }, phone: { w: 132, h: 184 } };

/** Høyden raden tar i tidslinjen (kortet pluss luft). */
export const memoriesHeight = (wide: boolean) => (wide ? CARD.wide.h : CARD.phone.h) + 20;

let cached: Memory[] = [];
export const getMemory = (i: number) => cached[i];

/** «For 1 år siden», «For 3 år siden» … Ellers tittelen fra serveren. */
export function memoryTitle(m: Memory) {
  return m.yearsAgo && m.yearsAgo > 0 ? `For ${m.yearsAgo} år siden` : m.title;
}

export function Memories() {
  const q = useQuery(() => api.memories(), []);
  const wide = useIsWide();
  const size = wide ? CARD.wide : CARD.phone;
  const list = q.data ?? [];
  cached = list;
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);
  const h = memoriesHeight(wide);

  if (!list.length) {
    return (
      <View style={{ height: h, justifyContent: 'center', alignItems: 'center' }}>
        <T size={13} color={colors.faint}>{q.loading ? '' : 'Ingen minner i dag'}</T>
      </View>
    );
  }

  const step = (size.w + 12) * 3;
  const scrollBy = (dir: 1 | -1) => ref.current?.scrollTo({ x: Math.max(0, x + dir * step), animated: true });
  const showArrows = wide || Platform.OS === 'web';
  const canLeft = x > 4;
  // Bredden på raden: kortene, mellomrommene og luft i begge ender.
  const contentW = list.length * (size.w + 12) - 12 + 28;
  const canRight = viewW > 0 && contentW - viewW - x > 4;

  return (
    <View style={{ height: h, paddingTop: 6 }}>
      <ScrollView
        ref={ref}
        horizontal
        onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, gap: 12 }}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => setX(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
      >
        {list.map((m, i) => (
          <Pressable
            key={`${m.title}-${i}`}
            onPress={() => router.push(`/minne/${i}` as never)}
            style={(st) => [s.card, { width: size.w, height: size.h }, st.pressed && { opacity: 0.8 }, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]}
            accessibilityRole="button"
            accessibilityLabel={`Minne: ${memoryTitle(m)}`}
          >
            <AssetImage id={m.assets[0].id} kind="preview" thumbhash={m.assets[0].thumbhash} />
            <LinearGradientFallback style={StyleSheet.absoluteFill} />
            <View style={s.label}>
              <T size={wide ? 15.5 : 14} weight="semibold" numberOfLines={2}>{memoryTitle(m)}</T>
              <T size={11} color="rgba(242,242,238,0.75)" mono>{m.assets.length} bilder</T>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {showArrows && canLeft ? (
        <Pressable onPress={() => scrollBy(-1)} style={[s.arrow, { left: 8, top: 6 + size.h / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Forrige minner">
          <Icon name="chevronLeft" size={20} color={colors.text} />
        </Pressable>
      ) : null}
      {showArrows && canRight ? (
        <Pressable onPress={() => scrollBy(1)} style={[s.arrow, { right: 8, top: 6 + size.h / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Flere minner">
          <Icon name="chevronRight" size={20} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 16, overflow: 'hidden', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  label: { position: 'absolute', left: 12, right: 12, bottom: 12, gap: 3 },
  arrow: {
    position: 'absolute', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(27,27,29,0.92)', borderWidth: 1, borderColor: colors.lineStrong,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
});
