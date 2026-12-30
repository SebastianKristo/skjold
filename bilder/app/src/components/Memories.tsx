import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Pressable } from './Trykk';
import { MinneSpiller } from './MinneSpiller';
import { LinearGradientFallback } from './Gradient';
import { api } from '../api';
import Svg, { Path } from 'react-native-svg';
import { useIsWide, useQuery } from '../hooks';
import { colors, space } from '../theme';
import { androidOppsett, useMarg } from './layout';
import type { Memory } from '../types';
import { Icon } from './Icon';
import { AssetImage } from './Thumb';
import { T } from './ui';

// Minnene øverst i tidslinjen: en vannrett rad med store kort («Høydepunkter fra oktober», «Den gylne timen»,
// «2 år siden» …) som blas sidelengs. Bildet fyller kortet helt ut til de avrundede hjørnene.

const webKortAktiv = Platform.OS === 'web' && !androidOppsett;
const CARD = { wide: webKortAktiv ? {w:280,h:205} : { w: 196, h: 264 }, phone: webKortAktiv ? {w:230,h:205} : { w: 168, h: 232 } };
/** Luften mellom kortene: 16 på brede skjermer (8-punkts rutenettet), 12 på telefon som før. */
const gapFor = (wide: boolean) => (wide ? space.md : 12);

/** Høyden raden tar i tidslinjen (kortet pluss luft). */
export const memoriesHeight = (wide: boolean) => (wide ? CARD.wide.h + space.lg : CARD.phone.h + 22);

let cached: Memory[] = [];
export const getMemory = (i: number) => cached[i];

/** Minnene i samme rekkefølge som raden (høydepunktene først). Hentes én gang og deles. */
export function useMemories(aktiv = true) {
  const q = useQuery(() => api.allMemories(), [], aktiv);
  if (q.data) cached = q.data;
  return q;
}

/** «2 år siden», «Ett år siden». Ellers tittelen fra serveren. */
export function memoryTitle(m: Memory) {
  if (m.yearsAgo && m.yearsAgo > 0) return m.yearsAgo === 1 ? 'Ett år siden' : `${m.yearsAgo} år siden`;
  return m.title;
}

/** Et stort minnekort. Brukes i tidslinjen og på Minner-siden. */
export function MemoryCard({ m, liste, index, width = 0, height = 0, titleSize = 17, webKort = 'cover' }: { webKort?: 'cover' | 'story'; m: Memory; liste: Memory[]; index: number; width?: number; height?: number; titleSize?: number }) {
  const [spill, start] = useState<Memory[] | null>(null);
  const cover = m.assets.find((a) => a.isFavorite) ?? m.assets[0];
  if (!cover) return null;
  const years = m.yearsAgo;
  const title = years ? 'På denne dagen' : m.title;
  const subtitle = years ? (years === 1 ? 'For ett år siden' : `For ${years} år siden`) : m.subtitle;
  if (webKortAktiv) return <>
    <button className={webKort} style={width > 0 ? {width,height} : undefined}
      onClick={() => start(liste)} aria-label={`Minne: ${memoryTitle(m)}, ${m.assets.length} bilder`}>
      <img draggable={false} src={api.fileUrl(cover.id, 'preview')} alt="" loading="lazy" />
      <strong>{title}</strong>{subtitle && <small>{subtitle}</small>}
    </button>
    {spill && <MinneSpiller liste={spill} start={index} lukk={() => start(null)} />}
  </>;
  const size = Math.min(titleSize, width * 0.079);
  return (
    <>
    <Pressable
      onPress={() => start(liste)}
      style={(st) => [s.card, { width, height }, st.pressed && { opacity: 0.82, transform: [{ scale: 0.98 }] }]}
      accessibilityRole="button"
      accessibilityLabel={`Minne: ${memoryTitle(m)}, ${m.assets.length} ${m.assets.length === 1 ? 'bilde' : 'bilder'}`}
    >
      <AssetImage id={cover.id} kind="preview" thumbhash={cover.thumbhash} />
      {<Svg pointerEvents="none" style={s.wave} width={width} height={height * 0.22} viewBox="0 0 300 88" preserveAspectRatio="none">
        <Path fill="#ff8d74" d="M0 0H300V82C252 39 190 45 150 85C128 24 58 -3 0 27Z" />
      </Svg>}
      <LinearGradientFallback style={[StyleSheet.absoluteFill, { top: '54%' }]} to="rgba(0,0,0,0.76)" />
      <View style={s.label}>
        <T size={size} weight="bold" numberOfLines={3} style={s.caption} color="#fff">{title}</T>
        {subtitle ? <T size={size} weight='bold' numberOfLines={2} style={s.caption} color="#fff">{subtitle}</T> : null}
      </View>
    </Pressable>
    {spill && <MinneSpiller liste={spill} start={spill.length === 1 ? 0 : index} lukk={() => start(null)} />}
    </>
  );
}

export function WebMinner({ list }: {list: Memory[]}) {
  const ref = useRef<HTMLDivElement>(null);
  const [kan, sett] = useState({v:false,h:false});
  useEffect(() => {
    const el = ref.current!;
    const maal = () => sett({v:el.scrollLeft > 2,h:el.scrollLeft + el.clientWidth < el.scrollWidth - 2});
    const obs = new ResizeObserver(maal);
    obs.observe(el);
    el.addEventListener('scroll',maal);
    return () => { obs.disconnect(); el.removeEventListener('scroll',maal); };
  }, [list]);
  const flytt = (dir:number) => {
    const el = ref.current!;
    el.scrollBy({left:dir * el.clientWidth,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth'});
  };
  return <div className="m3 minneTopp"><div className="memories">
    <div ref={ref} className="strip">{list.map((m,i) => <MemoryCard key={i} m={m} liste={list} index={i} webKort="story" />)}</div>
    {kan.v && <button title="Forrige minner" className="prev" onClick={() => flytt(-1)}><i>chevron_left</i></button>}
    {kan.h && <button title="Flere minner" className="next" onClick={() => flytt(1)}><i>chevron_right</i></button>}
  </div></div>;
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
  const showArrows = wide || webKortAktiv;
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
        {list.map((m, i) => <MemoryCard key={`${m.title}-${i}`} m={m} liste={list} index={i} width={size.w} height={size.h} titleSize={wide ? 19 : 17} />)}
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
  card: { borderRadius: 26, overflow: 'hidden', backgroundColor: colors.card2 },
  wave: { position: 'absolute', top: 0, left: 0 },
  label: { position: 'absolute', left: 10, right: 10, bottom: 12, gap: 1 },
  caption: { textAlign: 'center', letterSpacing: -0.2, textShadowColor: 'rgba(0,0,0,0.45)', textShadowRadius: 3 },
  arrow: {
    position: 'absolute', width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(27,27,29,0.92)', borderWidth: 1, borderColor: colors.lineStrong,
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 4,
  },
});
