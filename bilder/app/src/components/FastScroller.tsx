import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View } from 'react-native';
import { colors, fonts } from '../theme';
import { T } from './ui';

// Rask rullefelt til høyre i tidslinjen: dra i håndtaket for å hoppe gjennom årene.
// Mens du drar vises måneden du er på, og årene står langs feltet.

export interface ScrollMark {
  key: string;
  y: number;
  label: string;
  year: string;
}

const THUMB = 44;
const STRIP = 46;

export function FastScroller({ marks, scrollY, contentHeight, viewportHeight, topInset, bottomInset, onSeek }: {
  marks: ScrollMark[]; scrollY: number; contentHeight: number; viewportHeight: number; topInset: number; bottomInset: number; onSeek: (y: number) => void;
}) {
  const top = Math.max(8, topInset * 0.5);
  const trackH = Math.max(60, viewportHeight - top - bottomInset - 12);
  const maxScroll = Math.max(1, contentHeight - viewportHeight);
  const [drag, setDrag] = useState<number | null>(null);
  const [active, setActive] = useState(false);
  const fade = useRef(new Animated.Value(0)).current;
  const strip = useRef<ComponentRef<typeof View>>(null);
  const stripTop = useRef(0);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const y = drag ?? scrollY;
  const thumbY = (Math.min(maxScroll, Math.max(0, y)) / maxScroll) * (trackH - THUMB);

  // Vis feltet når du ruller, skjul det litt etter.
  useEffect(() => {
    setActive(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setActive(false), 1600);
  }, [scrollY]);
  useEffect(() => {
    Animated.timing(fade, { toValue: active || drag !== null ? 1 : Platform.OS === 'web' ? 0.55 : 0, duration: 180, useNativeDriver: true }).start();
  }, [active, drag, fade]);

  const current = useMemo(() => {
    let m = marks[0];
    for (const x of marks) { if (x.y <= y + 1) m = x; else break; }
    return m;
  }, [marks, y]);

  const years = useMemo(() => {
    const out: { year: string; pos: number }[] = [];
    let lastPos = -100;
    let lastYear = '';
    for (const m of marks) {
      if (m.year === lastYear) continue;
      lastYear = m.year;
      const pos = (Math.min(maxScroll, m.y) / maxScroll) * (trackH - THUMB) + THUMB / 2;
      if (pos - lastPos < 22) continue;
      out.push({ year: m.year, pos });
      lastPos = pos;
    }
    return out;
  }, [marks, maxScroll, trackH]);

  const seekTo = (pageY: number) => {
    const frac = Math.min(1, Math.max(0, (pageY - stripTop.current - THUMB / 2) / (trackH - THUMB)));
    const target = frac * maxScroll;
    setDrag(target);
    onSeek(target);
  };

  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      const pageY = e.nativeEvent.pageY;
      strip.current?.measureInWindow((_x: number, wy: number) => { stripTop.current = wy; seekTo(pageY); });
    },
    onPanResponderMove: (_e, g) => seekTo(g.moveY),
    onPanResponderRelease: () => setDrag(null),
    onPanResponderTerminate: () => setDrag(null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [trackH, maxScroll, onSeek]);

  return (
    <Animated.View pointerEvents="box-none" style={[s.wrap, { top, height: trackH, opacity: fade }]}>
      {drag !== null || active ? years.map((yr) => (
        <View key={yr.year} pointerEvents="none" style={[s.year, { top: yr.pos - 8 }]}>
          <T size={10.5} mono color={colors.dim}>{yr.year}</T>
        </View>
      )) : null}
      {drag !== null && current ? (
        <View pointerEvents="none" style={[s.bubble, { top: thumbY + THUMB / 2 - 17 }]}>
          <T size={13} weight="semibold" style={{ fontFamily: fonts.semibold }}>{current.label}</T>
        </View>
      ) : null}
      <View ref={strip} style={s.strip} {...pan.panHandlers} accessibilityRole="adjustable" accessibilityLabel={`Rullefelt, ${current?.label ?? ''}`}>
        <View style={[s.thumb, { top: thumbY }, drag !== null && s.thumbOn]}>
          <View style={s.grip} /><View style={s.grip} />
        </View>
      </View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { position: 'absolute', right: 0, width: 150 },
  strip: { position: 'absolute', right: 0, top: 0, bottom: 0, width: STRIP },
  thumb: {
    position: 'absolute', right: 4, width: 30, height: THUMB, borderRadius: 15, backgroundColor: colors.card3,
    borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center', gap: 4,
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
  thumbOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  grip: { width: 12, height: 2, borderRadius: 1, backgroundColor: colors.text, opacity: 0.8 },
  year: { position: 'absolute', right: 40, paddingHorizontal: 6, height: 16, borderRadius: 8, backgroundColor: 'rgba(11,11,12,0.8)', justifyContent: 'center' },
  bubble: { position: 'absolute', right: 44, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.card3, borderWidth: 1, borderColor: colors.lineStrong, justifyContent: 'center' },
});
