import { useCallback, useEffect, useMemo, useRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { klypeNivaa } from '../klyp';
import { MAX_LEVEL, columnsFor, useGridLevel, zoomGrid } from '../grid';

// Knipe-zoom på rutenettet: to fingre fra hverandre = færre og større bilder, sammen = flere.
// Med mus: Ctrl/⌘ + rullehjul (og knipe på styreflaten, som nettleseren sender som Ctrl + hjul).

function dist(e: GestureResponderEvent) {
  const t = e.nativeEvent.touches;
  if (!t || t.length < 2) return 0;
  return Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
}

export function PinchGrid({ children }: { children: ReactNode }) {
  const start = useRef(0);
  const ref = useRef<ComponentRef<typeof View>>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const el = ref.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) > 40) { zoomGrid(acc < 0 ? 'in' : 'out'); acc = 0; }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  if (Platform.OS !== 'web') return <View style={{ flex: 1, overflow: 'hidden' }}>{children}</View>;
  return (
    <View
      ref={ref}
      style={{ flex: 1 }}
      onStartShouldSetResponderCapture={(e) => (e.nativeEvent.touches?.length ?? 0) >= 2}
      onMoveShouldSetResponderCapture={(e) => (e.nativeEvent.touches?.length ?? 0) >= 2}
      onResponderGrant={(e) => { start.current = dist(e); }}
      onResponderMove={(e) => {
        const d = dist(e);
        if (!d) return;
        if (!start.current) { start.current = d; return; }
        const r = d / start.current;
        if (r > 1.3) { zoomGrid('in'); start.current = d; }
        else if (r < 0.75) { zoomGrid('out'); start.current = d; }
      }}
      onResponderRelease={() => { start.current = 0; }}
      onResponderTerminationRequest={() => false}
    >
      {children}
    </View>
  );
}

// Under selve bevegelsen endres bare transformasjonen på UI-tråden.
// FlatList pakkes om én gang, når fingrene slippes.
export function useKlyp(width: number, height: number, rull: SharedValue<number>,
  bytt: (nivaa: number, x: number, y: number, rullY: number) => void) {
  const nivaa = useGridLevel();
  const siste = useRef(bytt);
  siste.current = bytt;
  const skala = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const start = useSharedValue(1);
  const stil = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value * (1 - skala.value) },
      { translateY: y.value * (1 - skala.value) }, { scale: skala.value }],
  }));
  const land = useCallback((forhold: number) => {
    'worklet';
    skala.value = Math.min(1.32, Math.max(0.78, skala.value * forhold));
    skala.value = withTiming(1, { duration: 185 });
  }, [skala]);
  const slipp = useCallback((s: number, fx: number, fy: number, offset: number) => {
    const kolonner = Array.from({ length: MAX_LEVEL + 1 }, (_, i) => columnsFor(width, i));
    const neste = klypeNivaa(kolonner, nivaa, s);
    if (neste === nivaa) land(1);
    else siste.current(neste, fx, fy, offset);
  }, [width, nivaa, land]);
  const gest = useMemo(() => Gesture.Pinch().enabled(Platform.OS !== 'web')
    .onStart(e => {
      cancelAnimation(skala);
      start.value = skala.value;
      x.value = e.focalX - width / 2;
      y.value = e.focalY - height / 2;
    })
    .onUpdate(e => {
      const s = start.value * e.scale;
      skala.value = s < 1 ? 1 / (1 + (1 - s) * 0.64) : 1 + Math.min(0.85, s - 1);
    })
    .onEnd((e, ok) => {
      if (ok) runOnJS(slipp)(start.value * e.scale, x.value + width / 2, y.value + height / 2, rull.value);
      else land(1);
    }), [height, width, land, rull, skala, slipp, start, x, y]);
  return { gest, stil, land };
}
