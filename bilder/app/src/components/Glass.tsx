import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

// Glass for de få egne kontrollene i navigasjonslaget (knappene øverst og backup-pillen).
// Fanelinja på iOS er systemets egen (NativeTabs), og den tegner Liquid Glass selv.
// Liquid Glass (expo-glass-effect) på iOS 26, uskarphet (expo-blur) på eldre iOS og Android, backdrop-filter på web.
// Apple: bruk glass sparsomt og bare på kontroller som ligger over innholdet, aldri på selve innholdet.

let liquid = false;
try {
  liquid = Platform.OS === 'ios' && isLiquidGlassAvailable();
} catch {
  liquid = false;
}

/** Sant når enheten har ekte Liquid Glass (iOS 26 og nyere). */
export const hasLiquidGlass = liquid;

const TINT = 'rgba(28,28,30,0.55)';
const EDGE = 'rgba(255,255,255,0.10)';

export function Glass({ children, style, radius = 999, interactive = false, strong = false }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number; interactive?: boolean; strong?: boolean;
}) {
  const shape = { borderRadius: radius, overflow: 'hidden' as const };
  if (liquid) {
    // colorScheme «auto» følger appen (Bilder er alltid mørk), så glasset får riktig tone selv.
    return (
      <GlassView glassEffectStyle="regular" colorScheme="auto" isInteractive={interactive} tintColor={strong ? 'rgba(20,20,21,0.4)' : undefined} style={[shape, style]}>
        {children}
      </GlassView>
    );
  }
  if (Platform.OS === 'web') {
    return (
      <View style={[shape, s.web, strong && { backgroundColor: 'rgba(24,24,26,0.82)' }, style]}>
        {children}
      </View>
    );
  }
  return (
    <View style={[shape, s.edge, style]}>
      <BlurView intensity={strong ? 60 : 45} tint="dark" blurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: TINT }]} pointerEvents="none" />
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  edge: { borderWidth: StyleSheet.hairlineWidth, borderColor: EDGE },
  web: {
    backgroundColor: 'rgba(28,28,30,0.62)', borderWidth: 1, borderColor: EDGE,
    backdropFilter: 'blur(22px) saturate(160%)', WebkitBackdropFilter: 'blur(22px) saturate(160%)',
    boxShadow: '0 10px 30px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08)',
  } as unknown as ViewStyle,
});
