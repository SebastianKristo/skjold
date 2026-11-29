import { type ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';

// Liquid Glass: ekte iOS 26-glass (UIGlassEffect) der det finnes, ellers uskarphet med glans-kant
// som ligner (eldre iOS, Android og web).

export const LIQUID_GLASS = Platform.OS === 'ios' && safe(isLiquidGlassAvailable);

function safe(fn: () => boolean) {
  try {
    return fn();
  } catch {
    return false;
  }
}

export function Glass({
  children, style, interactive, tint, radius = 24,
}: { children?: ReactNode; style?: StyleProp<ViewStyle>; interactive?: boolean; tint?: string; radius?: number }) {
  if (LIQUID_GLASS) {
    return (
      <GlassView glassEffectStyle="regular" colorScheme="dark" isInteractive={interactive} tintColor={tint} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  return (
    <View style={[s.shadow, { borderRadius: radius }, style]}>
      <BlurView intensity={Platform.OS === 'web' ? 28 : 50} tint="dark" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} />
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.fallback, { borderRadius: radius }, tint ? { backgroundColor: tint } : null]} />
      {children}
    </View>
  );
}

/**
 * Som GlassEffectContainer i SwiftUI: glassflater som ligger nær hverandre smelter sammen og
 * morfer når de endrer seg. Uten Liquid Glass er det en vanlig View.
 */
export function GlassGroup({ children, spacing = 12, style }: { children: ReactNode; spacing?: number; style?: StyleProp<ViewStyle> }) {
  if (LIQUID_GLASS) return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style}>{children}</View>;
}

const s = StyleSheet.create({
  shadow: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  fallback: {
    backgroundColor: 'rgba(38,38,42,0.42)',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: 'rgba(255,255,255,0.18)',
  },
});
