import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

/**
 * Skjold-ringen rundt profilbilder: fem buer i Skjold-fargene, med klokka fra toppen.
 * Hver bue er 72° med 7° åpning mellom, og den første er sentrert øverst.
 * Ringen er `max(2, round(px/18))` tykk, med `max(1.5, round(px/28))` luft inn til bildet.
 */
export const RING_COLORS = ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'] as const;
const SEGMENT = 72;
const OPENING = 7;

export const ringThickness = (px: number) => Math.max(2, Math.round(px / 18));
export const ringGap = (px: number) => Math.max(1.5, Math.round(px / 28));
/** Størrelsen på bildet inne i ringen. */
export const ringInner = (px: number) => px - 2 * (ringThickness(px) + ringGap(px));

/** Ringen alene, `size` er hele bredden. Barnet (bildet) legges i midten med størrelsen `ringInner(size)`. */
export function SkjoldRing({ size, children }: { size: number; children?: ReactNode }) {
  const t = ringThickness(size);
  const r = (size - t) / 2;
  const c = 2 * Math.PI * r;
  const arc = ((SEGMENT - OPENING) / 360) * c;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
        {RING_COLORS.map((color, i) => {
          // SVG-sirkler starter klokka tre (-90° er toppen). Første bue går fra -32,5° til 32,5° rundt toppen.
          const startDeg = (((-90 - (SEGMENT - OPENING) / 2 + SEGMENT * i) % 360) + 360) % 360;
          const offset = (c - (startDeg / 360) * c) % c;
          return (
            <Circle
              key={color}
              cx={size / 2}
              cy={size / 2}
              r={r}
              fill="none"
              stroke={color}
              strokeWidth={t}
              strokeDasharray={`${arc} ${c - arc}`}
              strokeDashoffset={offset}
            />
          );
        })}
      </Svg>
      {children}
    </View>
  );
}
