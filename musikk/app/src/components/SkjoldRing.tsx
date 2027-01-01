import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { ringArcs, ringThickness } from '../skjoldRing';

export { ringInner } from '../skjoldRing';

/**
 * Skjold-ringen rundt profilbilder. Målene og regelen for når den vises, ligger i ../skjoldRing.ts.
 * Ringen er pynt og skjules for skjermlesere. `size` er hele bredden.
 * Barnet (bildet) legges i midten med størrelsen `ringInner(size)`.
 */
export function SkjoldRing({ size, children }: { size: number; children?: ReactNode }) {
  const c = size / 2;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View aria-hidden pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0 }}>
        <Svg width={size} height={size}>
          {ringArcs(size).map((a) => (
            <Circle key={a.color} cx={c} cy={c} r={a.r} fill="none" stroke={a.color} strokeWidth={ringThickness(size)} strokeDasharray={a.dash} strokeLinecap="butt" transform={`rotate(${a.rotate} ${c} ${c})`} />
          ))}
        </Svg>
      </View>
      {children}
    </View>
  );
}
