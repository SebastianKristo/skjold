import { useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Pressable } from './Trykk';
import { router } from 'expo-router';
import { LinearGradientFallback } from './Gradient';
import { api } from '../api';
import { MONTHS } from '../format';
import { useIsWide, useQuery } from '../hooks';
import { colors, fonts, space } from '../theme';
import { useMarg } from './layout';
import type { Memory } from '../types';
import { Icon } from './Icon';
import { AssetImage } from './Thumb';
import { T } from './ui';

// Minnene øverst i tidslinjen: en vannrett rad med store kort («Høydepunkter fra oktober», «Den gylne timen»,
// «2 år siden» …) som blas sidelengs. Tittelen står over bildet nederst, en liten linje i Plex Mono øverst.

const CARD = { wide: { w: 196, h: 264 }, phone: { w: 168, h: 232 } };
/** Luften mellom kortene: 16 på brede skjermer (8-punkts rutenettet), 12 på telefon som før. */
const gapFor = (wide: boolean) => (wide ? space.md : 12);

/** Høyden raden tar i tidslinjen (kortet pluss luft). */
export const memoriesHeight = (wide: boolean) => (wide ? CARD.wide.h + space.lg : CARD.phone.h + 22);

let cached: Memory[] = [];
export const getMemory = (i: number) => cached[i];

/** Minnene i samme rekkefølge som raden (høydepunktene først). Hentes én gang og deles. */
export function useMemories() {
  const q = useQuery(() => api.allMemories(), []);
  if (q.data) cached = q.data;
  return q;
}

/** «2 år siden», «Ett år siden». Ellers tittelen fra serveren. */
export function memoryTitle(m: Memory) {
  if (m.yearsAgo && m.yearsAgo > 0) return m.yearsAgo === 1 ? 'Ett år siden' : `${m.yearsAgo} år siden`;
  return m.title;
}

/** Den lille linja øverst på kortet: året, måneden eller «Gjennom årene». */
export function memoryKicker(m: Memory) {
  if (m.kind === 'month') {
    const name = MONTHS.find((x) => m.title.toLowerCase().endsWith(x));
    return [name, m.subtitle].filter(Boolean).join(' ') || 'Høydepunkter';
  }
  if (m.kind === 'golden') return m.subtitle ?? 'Gjennom årene';
  if (m.yearsAgo) {
    const y = m.assets[0]?.takenAt?.slice(0, 4);
    return y ?? '';
  }
  return m.subtitle ?? '';
}

/** Et stort minnekort. Brukes i tidslinjen og på Minner-siden. */
export function MemoryCard({ m, index, width, height, titleSize = 17 }: { m: Memory; index: number; width: number; height: number; titleSize?: number }) {
  const cover = m.assets.find((a) => a.isFavorite) ?? m.assets[0];
  return (
    <Pressable
      onPress={() => router.push(`/minne/${index}` as never)}
      style={(st) => [s.card, { width, height }, st.pressed && { opacity: 0.82, transform: [{ scale: 0.98 }] }, (st as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]}
      accessibilityRole="button"
      accessibilityLabel={`Minne: ${memoryTitle(m)}`}
    >
      <AssetImage id={cover.id} kind="preview" thumbhash={cover.thumbhash} />
      <LinearGradientFallback style={[StyleSheet.absoluteFill, { top: '35%' }]} to="rgba(0,0,0,0.78)" />
      <LinearGradientFallback style={[StyleSheet.absoluteFill, { bottom: '70%' }]} from="rgba(0,0,0,0.45)" to="rgba(0,0,0,0)" />
      <View style={s.kicker}>
        {m.kind === 'golden' ? <Icon name="sparkle" size={12} color={colors.gold} /> : null}
        <T style={s.kickerText} numberOfLines={1}>{memoryKicker(m).toUpperCase()}</T>
      </View>
      <View style={s.label}>
        <T size={titleSize} weight="bold" numberOfLines={3} style={{ letterSpacing: -0.3, lineHeight: titleSize * 1.18 }} color="#fff">{memoryTitle(m)}</T>
        <T size={11} color="rgba(242,242,238,0.72)" mono>{m.assets.length} {m.assets.length === 1 ? 'bilde' : 'bilder'}</T>
      </View>
    </Pressable>
  );
}

export function Memories() {
  const q = useMemories();
  const wide = useIsWide();
  const size = wide ? CARD.wide : CARD.phone;
  const list = q.data ?? [];
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const [x, setX] = useState(0);
  const [viewW, setViewW] = useState(0);
  const h = memoriesHeight(wide);
  // Kortene starter på samme linje som tittelen over og månedsoverskriften under.
  const marg = useMarg();
  const gap = gapFor(wide);

  if (!list.length) {
    return (
      <View style={{ height: h, justifyContent: 'center', alignItems: 'center' }}>
        <T size={13} color={colors.faint}>{q.loading ? '' : 'Ingen minner i dag'}</T>
      </View>
    );
  }

  const step = (size.w + gap) * 3;
  const scrollBy = (dir: 1 | -1) => ref.current?.scrollTo({ x: Math.max(0, x + dir * step), animated: true });
  const showArrows = wide || Platform.OS === 'web';
  const canLeft = x > 4;
  const contentW = list.length * (size.w + gap) - gap + 2 * marg;
  const canRight = viewW > 0 && contentW - viewW - x > 4;

  return (
    <View style={{ height: h, paddingTop: space.xs }}>
      <ScrollView
        ref={ref}
        horizontal
        onLayout={(e) => setViewW(e.nativeEvent.layout.width)}
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={size.w + gap}
        contentContainerStyle={{ paddingHorizontal: marg, gap }}
        onScroll={(e: NativeSyntheticEvent<NativeScrollEvent>) => setX(e.nativeEvent.contentOffset.x)}
        scrollEventThrottle={32}
      >
        {list.map((m, i) => <MemoryCard key={`${m.title}-${i}`} m={m} index={i} width={size.w} height={size.h} titleSize={wide ? 19 : 17} />)}
      </ScrollView>
      {showArrows && canLeft ? (
        <Pressable onPress={() => scrollBy(-1)} style={[s.arrow, { left: space.sm, top: space.xs + size.h / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Forrige minner">
          <Icon name="chevronLeft" size={20} color={colors.text} />
        </Pressable>
      ) : null}
      {showArrows && canRight ? (
        <Pressable onPress={() => scrollBy(1)} style={[s.arrow, { right: space.sm, top: space.xs + size.h / 2 - 20 }]} accessibilityRole="button" accessibilityLabel="Flere minner">
          <Icon name="chevronRight" size={20} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 22, overflow: 'hidden', backgroundColor: colors.card2, borderWidth: 1, borderColor: colors.line },
  kicker: { position: 'absolute', top: 12, left: 14, right: 14, flexDirection: 'row', alignItems: 'center', gap: 5 },
  kickerText: { fontFamily: fonts.monoMedium, fontSize: 10, letterSpacing: 1.4, color: 'rgba(255,255,255,0.86)' },
  label: { position: 'absolute', left: 14, right: 14, bottom: 14, gap: 4 },
  arrow: {
    position: 'absolute', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(27,27,29,0.92)', borderWidth: 1, borderColor: colors.lineStrong,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
});
