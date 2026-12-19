import { useRef, useState } from 'react';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';

// Barna i linjen har pointerEvents="none", så locationX måles fra selve sporet.
// Lås først når retningen er tydelig. Et avbrutt drag skal ikke sende en kommando.
export function useLinjedrag(maks: number, slipp?: (verdi: number) => void, endre?: (verdi: number) => void, startDrag?: (verdi: number) => void, avbryt?: () => void) {
  const bredde = useRef(0);
  const start = useRef({ x: 0, y: 0, venstre: 0 });
  const retning = useRef<'vent' | 'rull' | 'dra'>('vent');
  const [verdi, vis] = useState<number | null>(null);
  const les = (e: GestureResponderEvent) => {
    const { pageX, pageY } = e.nativeEvent;
    const dx = Math.abs(pageX - start.current.x);
    const dy = Math.abs(pageY - start.current.y);
    if (retning.current === 'vent' && Math.max(dx, dy) > 5) retning.current = dx > dy ? 'dra' : 'rull';
    const andel = (pageX - start.current.venstre) / Math.max(1, bredde.current);
    return Math.max(0, Math.min(maks, Math.round(andel * maks)));
  };
  const handlers = {
    onLayout: (e: LayoutChangeEvent) => { bredde.current = e.nativeEvent.layout.width; },
    onStartShouldSetResponder: () => !!slipp && bredde.current > 0,
    onResponderGrant: (e: GestureResponderEvent) => {
      const { pageX, pageY, locationX } = e.nativeEvent;
      start.current = { x: pageX, y: pageY, venstre: pageX - locationX };
      retning.current = 'vent';
      startDrag?.(les(e));
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const v = les(e);
      if (retning.current === 'dra') { vis(v); endre?.(v); }
    },
    onResponderTerminationRequest: () => retning.current !== 'dra',
    onResponderTerminate: () => {
      if (retning.current === 'dra') avbryt?.();
      vis(null);
    },
    onResponderRelease: (e: GestureResponderEvent) => {
      const v = les(e);
      vis(null);
      if (retning.current !== 'rull') slipp?.(v);
    },
  };
  return { verdi, handlers };
}
