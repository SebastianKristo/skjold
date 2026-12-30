import { useFarger } from '../tema';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Platform, View, type GestureResponderEvent } from 'react-native';

// Linje som i Apple Music (tidslinje og volum): tykk, avrundet, uten knott. Den blir litt
// tykkere og lysere mens du drar. `live`: onChange mens du drar (volum); ellers når du slipper (spoling).

export function AppleBar({ value, onChange, onDrag, live, label, height = 7 }: { value: number; onChange: (v: number) => void; onDrag?: (v: number | null) => void; live?: boolean; label: string; height?: number }) {
  const colors = useFarger();
  const [w, setW] = useState(1);
  const [drag, setDrag] = useState<number | null>(null);
  const ref = useRef<ComponentRef<typeof View>>(null);
  const left = useRef(0);
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.spring(grow, { toValue: drag != null ? 1 : 0, useNativeDriver: false, speed: 30, bounciness: 0 }).start();
  }, [drag != null, grow]);
  const at = (e: GestureResponderEvent) => Math.max(0, Math.min(1, (e.nativeEvent.pageX - left.current) / w));
  const set = (x: number | null) => {
    setDrag(x);
    onDrag?.(x);
    if (x != null && live) onChange(x);
  };
  const v = drag ?? value;
  const h = grow.interpolate({ inputRange: [0, 1], outputRange: [height, height + 5] });
  return (
    <View
      ref={ref}
      onLayout={(e) => { setW(e.nativeEvent.layout.width); ref.current?.measure((_x, _y, _w, _h, px) => { left.current = px; }); }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => ref.current?.measure((_x, _y, _w, _h, px) => { left.current = px; set(at(e)); })}
      onResponderMove={(e) => set(at(e))}
      onResponderRelease={(e) => { const x = at(e); onChange(x); set(null); }}
      onResponderTerminate={() => set(null)}
      style={{ height: 26, justifyContent: 'center', flex: 1, ...(Platform.OS === 'web' ? { cursor: 'pointer' } : null) } as object}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => onChange(Math.max(0, Math.min(1, v + (e.nativeEvent.actionName === 'increment' ? 0.05 : -0.05))))}
    >
      <Animated.View style={{ height: h, borderRadius: 99, backgroundColor: `rgba(${colors.blekk},0.22)`, overflow: 'hidden' }}>
        <Animated.View style={{ height: '100%', width: `${v * 100}%`, backgroundColor: drag != null ? `rgba(${colors.blekk},0.95)` : `rgba(${colors.blekk},0.62)` }} />
      </Animated.View>
    </View>
  );
}
