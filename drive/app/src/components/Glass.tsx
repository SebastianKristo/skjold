import type { ReactNode } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable, type TrykkProps } from './Trykk';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable, type GlassEffectStyleConfig, type GlassStyle } from 'expo-glass-effect';
import { colors, currentScheme } from '../theme';
import { Icon, type IconName } from './Icon';
import { IconButton } from './ui';

// Glass for de få egne kontrollene i navigasjonslaget: knappene øverst på Hjem og i Filer, og på iPad
// fanene og handlingene i toppfeltet.
// Fanelinja på iPhone er systemets egen (NativeTabs) og tegner Liquid Glass selv.
// Apple: bruk glass sparsomt, bare på kontroller som ligger over innholdet, aldri på selve innholdet.

let liquid = false;
try {
  liquid = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
} catch {
  liquid = false;
}

/** Sant når enheten har ekte Liquid Glass (iOS 26 og nyere). */
export const hasLiquidGlass = liquid;

/** Rund knapp øverst: interaktivt Liquid Glass på iOS 26, ellers dagens knapp med kort og kant. */
export function GlassIconButton({ icon, label, onPress, color = colors.text }: { icon: IconName; label: string; onPress: () => void; color?: string }) {
  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive colorScheme={currentScheme()} style={s.round}>
        <Pressable onPress={onPress} style={s.inner} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}>
          <Icon name={icon} size={21} color={color} />
        </Pressable>
      </GlassView>
    );
  }
  return <IconButton icon={icon} label={label} color={color} onPress={onPress} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }} />;
}

/**
 * Glasset på iOS 26. `synlig` (valgfritt): glasset toner selv inn og ut (UIKit animerer det), for flater som kommer og
 * går. En forelder med opasitet under 1 ville gjort glasset flatt mens det toner.
 */
const GLASS_INN: GlassEffectStyleConfig = { style: 'regular', animate: true, animationDuration: 0.22 };
const GLASS_UT: GlassEffectStyleConfig = { style: 'none', animate: true, animationDuration: 0.16 };
function glassStil(synlig?: boolean): GlassStyle | GlassEffectStyleConfig {
  if (synlig === undefined) return 'regular';
  return synlig ? GLASS_INN : GLASS_UT;
}

/**
 * Glassflate med fast form (kapsel eller kort). `radius` må oppgis: UIKit tegner glasset med de hjørnene vi gir det,
 * og 999 blir ikke en kapsel der. Bruk halve høyden for en kapsel.
 * iOS 26: ekte Liquid Glass. Ellers: kortflaten med kant og skygge, i appens lyse eller mørke tema.
 * `synlig`: se glassStil (gjelder bare ekte glass; ellers toner forelderen).
 */
export function Glass({ children, style, radius, interactive = false, synlig }: { children?: ReactNode; style?: StyleProp<ViewStyle>; radius: number; interactive?: boolean; synlig?: boolean }) {
  if (liquid) {
    return (
      <GlassView glassEffectStyle={glassStil(synlig)} isInteractive={interactive} colorScheme={currentScheme()} style={[style, { borderRadius: radius }]}>
        {children}
      </GlassView>
    );
  }
  return <View style={[s.flate, { borderRadius: radius, backgroundColor: colors.card, borderColor: colors.lineStrong }, style]}>{children}</View>;
}

/**
 * Knapp i glass. iOS 26: interaktivt glass med trykkflaten inni, så det er glasset som lyser opp og fjærer
 * (systemets egen effekt; ingen egen krymping oppå). Ellers: kortflaten med Trykk-fjæringen som før.
 */
export function GlassTrykk({ children, style, innhold, radius, ...rest }: Omit<TrykkProps, 'style' | 'children'> & {
  children?: ReactNode;
  /** Størrelse og plass. */
  style?: StyleProp<ViewStyle>;
  /** Oppsettet av innholdet inni glasset. */
  innhold?: StyleProp<ViewStyle>;
  radius: number;
}) {
  if (liquid) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive colorScheme={currentScheme()} style={[style, { borderRadius: radius }]}>
        <Pressable {...rest} trykk={false} style={[s.fyll, innhold]}>{children}</Pressable>
      </GlassView>
    );
  }
  return (
    <Pressable {...rest} style={style}>
      <View style={[s.fyll, s.kant, { borderRadius: radius, backgroundColor: colors.card, borderColor: colors.line }, innhold]}>{children}</View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fyll: { flex: 1 },
  kant: { borderWidth: 1 },
  flate: { borderWidth: 1, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 8 },
  round: { width: 42, height: 42, borderRadius: 21, overflow: 'hidden' },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
