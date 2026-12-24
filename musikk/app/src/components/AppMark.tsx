import { SvgXml } from 'react-native-svg';
import { MUSIC_LAYERS } from '../logos';

export function AppMark({ size = 24, play = 'white' }: { size?: number; play?: string }) {
  const arrow = MUSIC_LAYERS[2].replace(/"white"/g, '"' + play + '"');
  return <SvgXml width={size * 0.84} height={size} xml={`<svg viewBox="12 6 76 88">${MUSIC_LAYERS[0]}${MUSIC_LAYERS[1]}${arrow}</svg>`} />;
}
