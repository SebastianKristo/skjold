import Svg, { Path } from 'react-native-svg';
import { SHIELD, SHIELD_PLAY } from '../logos';

const SHIELD_RIGHT = 'M50 7 87 18.5V47C87 71.5 71 86 50 93.5z';

/** Skjold Musikk-merket: Skjold Lab-skjoldet med play-knapp. `size` er høyden. */
export function AppMark({ size = 24, play = '#0E0B14' }: { size?: number; play?: string }) {
  return (
    <Svg width={size * 0.84} height={size} viewBox="12 6 76 88" accessibilityIgnoresInvertColors>
      <Path d={SHIELD} fill="#FF6B5A" />
      <Path d={SHIELD_RIGHT} fill="#FF8473" />
      <Path d={SHIELD_PLAY} fill={play} stroke={play} strokeWidth={5} strokeLinejoin="round" />
    </Svg>
  );
}
