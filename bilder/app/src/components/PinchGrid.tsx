import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Platform, View, type GestureResponderEvent } from 'react-native';
import { zoomGrid } from '../grid';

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
