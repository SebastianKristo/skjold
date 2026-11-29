import { LinearGradient } from 'expo-linear-gradient';
import type { StyleProp, ViewStyle } from 'react-native';

/** Mørk toning nederst på et bilde, så teksten over blir lesbar. */
export function LinearGradientFallback({ style, from = 'rgba(0,0,0,0)', to = 'rgba(0,0,0,0.72)' }: { style?: StyleProp<ViewStyle>; from?: string; to?: string }) {
  return <LinearGradient pointerEvents="none" colors={[from, to]} start={{ x: 0, y: 0.35 }} end={{ x: 0, y: 1 }} style={style} />;
}
