import { lagStil, useFarger } from '../tema';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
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

// Andre skjermer er synlige med en gang. Spilleren venter til arket er åpnet.
export const SpillerGlassKlart = createContext(true);

// Vent på både knappens mål og arket. Gi UIKit en tegnerunde uten effekt før
// glasset settes, også når en tidligere brukt iOS-visning kommer tilbake.
function SpillerGlass(props: React.ComponentProps<typeof GlassView>) {
  const klart = useContext(SpillerGlassKlart);
  const [målt, settMålt] = useState(false);
  const [vis, settVis] = useState(false);
  useEffect(() => {
    if (!klart || !målt) {
      settVis(false);
      return;
    }
    let ramme = requestAnimationFrame(() => {
      ramme = requestAnimationFrame(() => settVis(true));
    });
    return () => cancelAnimationFrame(ramme);
  }, [klart, målt]);
  return <GlassView {...props} onLayout={() => settMålt(true)} glassEffectStyle={vis && klart ? 'regular' : 'none'} />;
}

export function Glass({
  children, style, interactive, spillerflate, tint, radius = 24,
}: { children?: ReactNode; style?: StyleProp<ViewStyle>; interactive?: boolean; spillerflate?: boolean; tint?: string; radius?: number }) {
  const s = useStil();
  const colors = useFarger();
  if (LIQUID_GLASS) {
    const Flate = spillerflate ? SpillerGlass : GlassView;
    return (
      <Flate glassEffectStyle="regular" colorScheme={colors.lys ? 'light' : 'dark'} isInteractive={interactive} tintColor={tint} style={[{ borderRadius: radius, overflow: 'hidden' }, style]}>
        {/* Behold konturen også når UIKit midlertidig ikke tegner glasset. */}
        {spillerflate ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, {
          borderRadius: radius, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.28)',
          backgroundColor: colors.lys ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.08)',
        }]} /> : null}
        {children}
      </Flate>
    );
  }
  return (
    <View style={[s.shadow, { borderRadius: radius }, style]}>
      <BlurView intensity={Platform.OS === 'web' ? 28 : 50} tint={colors.lys ? 'light' : 'dark'} style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} />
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

const useStil = lagStil(colors => StyleSheet.create({
  shadow: { shadowColor: '#000', shadowOpacity: colors.lys ? 0.09 : 0.45, shadowRadius: 15, shadowOffset: { width: 0, height: 10 }, elevation: 8 },
  fallback: {
    backgroundColor: colors.lys ? 'rgba(255,255,255,0.82)' : 'rgba(38,38,38,0.42)',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: `rgba(${colors.blekk},0.18)`,
  },
}));
