import { useMemo, useRef, type ReactNode } from 'react';
import { Animated, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { lukkSpiller } from '../lukkSpiller';
import { FJAER, fart, fjaer, useReduceMotion } from '../motion';

export type ArkApi = {
  drag: { setValue(y: number): void; tilbake(vy?: number): void };
  close: (fraDra?: { vy: number }) => void;
};

export function SpillerArk({ children }: { children: (api: ArkApi) => ReactNode }) {
  const { height } = useWindowDimensions();
  const y = useRef(new Animated.Value(0)).current;
  const rolig = useReduceMotion();
  const api = useMemo<ArkApi>(() => ({
    drag: {
      setValue: dy => y.setValue(dy),
      tilbake: (vy = 0) => fjaer(y, 0, fart(vy)).start(),
    },
    close(fraDra) {
      if (fraDra && !rolig) fjaer(y, height, fart(Math.max(fraDra.vy, 0.5)), { ...FJAER.slipp, damping: 40 }).start(() => lukkSpiller(router));
      else lukkSpiller(router);
    },
  }), [height, rolig, y]);
  return <Animated.View style={{ flex: 1, transform: [{ translateY: y }] }}>{children(api)}</Animated.View>;
}
