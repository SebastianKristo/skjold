import Svg, { Path } from 'react-native-svg';
import { SHIELD_RIGHT, SHIELD_PLAY } from '../logos';
import { colors } from '../theme';
import { SkjoldLaunch } from './SkjoldLaunch';

const size = 112;
// La venstresiden gå en halv enhet under høyre fasett for å unngå en lys søm.
const left = 'M50 7 13 18.5V47C13 71.5 29 86 50 93.5L50.5 93.3V7.16Z';
const layers = [
  { x: -24, y: 8, art: <Path d={left} fill={colors.accent} /> },
  { x: 24, y: -8, art: <Path d={SHIELD_RIGHT} fill="#FF8473" /> },
  { x: -30, y: 0, art: <Path d={SHIELD_PLAY} fill="#0E0B14" stroke="#0E0B14" strokeWidth={5} strokeLinejoin="round" /> },
].map(({ art, ...motion }) => ({
  ...motion, art: <Svg width={size * 0.84} height={size} viewBox="12 6 76 88" style={{ alignSelf: 'center' }}>{art}</Svg>,
}));

export function MusicLaunch() {
  return <SkjoldLaunch name="MUSIKK" accent={colors.accent} layers={layers} size={size} />;
}
