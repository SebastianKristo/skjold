import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { stabelEtikett, stabelTall } from '../stablerLogikk';
import { T } from './ui';

/**
 * Stabel-ikonet, tegnet selv: to avrundede firkanter. Den fremste er fylt svakt, den bakerste er forskjøvet opp og til
 * høyre og vises bare der den stikker fram.
 */
export function StabelIkon({ size = 14, color = '#fff', strokeWidth = 2 }: { size?: number; color?: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityIgnoresInvertColors>
      <Path d="M8.5 8.5V6.5A2.5 2.5 0 0 1 11 4h6.5A2.5 2.5 0 0 1 20 6.5V13a2.5 2.5 0 0 1-2.5 2.5H16" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <Rect x={4} y={8.5} width={12} height={12} rx={2.5} stroke={color} strokeWidth={strokeWidth} fill={color} fillOpacity={0.22} />
    </Svg>
  );
}

/** Merket øverst til høyre i rutenettet: antall og stabel-ikonet («14 ⧉»). */
export function StabelMerke({ antall }: { antall: number }) {
  return (
    <View style={s.merke} accessibilityLabel={stabelEtikett(antall)}>
      <T size={11.5} weight="semibold" mono style={s.tall}>{stabelTall(antall)}</T>
      <StabelIkon size={13} />
    </View>
  );
}

const s = StyleSheet.create({
  merke: { position: 'absolute', top: 5, right: 6, flexDirection: 'row', alignItems: 'center', gap: 3 },
  tall: { color: '#fff', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 3 },
});
