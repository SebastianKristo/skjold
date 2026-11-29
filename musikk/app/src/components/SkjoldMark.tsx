import Svg, { Rect } from 'react-native-svg';

// Skjold-merket fra Skjold Lab (assets/skjold-lab): fem stolper som henger fra en felles topp og
// danner et skjold, den midterste i gull. `size` er høyden; bredden følger merkets proporsjoner.
export const SKJOLD_GOLD = '#D9A441';
const LIGHT = '#F2F2EE';
const W = 169.12;
const H = 117.65;
const BARS: [number, number][] = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];

export function SkjoldMark({ size = 24, color = LIGHT, accent = SKJOLD_GOLD }: { size?: number; color?: string; accent?: string }) {
  return (
    <Svg width={(size * W) / H} height={size} viewBox={`0 0 ${W} ${H}`} accessibilityIgnoresInvertColors>
      {BARS.map(([x, h], i) => (
        <Rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={i === 2 ? accent : color} />
      ))}
    </Svg>
  );
}
