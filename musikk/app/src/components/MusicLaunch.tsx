import { Platform } from 'react-native';
import { MUSIC_START } from '../logos';
import { SvgXml } from 'react-native-svg';
import { colors } from '../theme';
import { SkjoldLaunch } from './SkjoldLaunch';

const size = 136;
// Én SVG på iOS, slik at bare den ferdige logoen trenger å flyttes.
const layers = Platform.OS === 'ios' ? [{
  x: 0, y: 0,
  art: <SvgXml width={size} height={size} xml={`<svg viewBox="0 0 100 100">${MUSIC_START.join('')}</svg>`} />,
}] : MUSIC_START.map((layer, i) => ({
  x: [0,-2,0,0][i],
  y: [0,5,10,12][i],
  art: <SvgXml width={size} height={size} xml={`<svg viewBox="0 0 100 100">${layer}</svg>`} />,
}));

export function MusicLaunch() {
  return <SkjoldLaunch name="MUSIKK" accent={colors.accent} layers={layers} size={size} />;
}
