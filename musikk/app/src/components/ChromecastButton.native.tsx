import { CastButton } from 'react-native-google-cast';
import { CHROMECAST } from '../cast/chromecast';

/** Googles egen Cast-knapp: viser Chromecast, Google Nest-høyttalere og TV-er på nettet. Fylt når du caster. */
export function ChromecastButton({ size = 24, color = '#FFFFFF' }: { size?: number; color?: string }) {
  if (!CHROMECAST) return null;
  return <CastButton style={{ width: size + 12, height: size + 12, tintColor: color }} tintColor={color} />;
}
