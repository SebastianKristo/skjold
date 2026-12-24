import { MUSIC_START } from '../logos';
import { SvgXml } from 'react-native-svg';
import { colors } from '../theme';
import { SkjoldLaunch } from './SkjoldLaunch';

const size = 136;
const layers = MUSIC_START.map((layer, i) => ({
  x: [0,-2,0,0][i],
  y: [0,5,10,12][i],
  art: <SvgXml width={size} height={size} xml={`<svg viewBox="0 0 100 100">${layer}</svg>`} />,
}));

export function MusicLaunch() {
  return <SkjoldLaunch name="MUSIKK" accent={colors.accent} layers={layers} size={size} />;
}
