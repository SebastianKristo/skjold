import { useCallback, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type ColorValue, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable, type GlassEffectStyleConfig, type GlassStyle } from 'expo-glass-effect';
import { fasteMal, glassRadius } from '../glassForm';
import { Pressable, type TrykkProps } from './Trykk';

// Glass for de egne kontrollene som ligger over innholdet (knappene øverst, i visningen, i velg-modus og backup-pillen).
// Fanelinja på iPhone er systemets egen (NativeTabs), og den tegner Liquid Glass selv.
// Liquid Glass (expo-glass-effect) på iOS 26, uskarphet (expo-blur) på eldre iOS og Android, backdrop-filter på web.
// Apple: bruk glass sparsomt og bare på kontroller som ligger over innholdet, aldri på selve innholdet.
//
// Slik oppfører glasset seg som systemets (iOS 26):
// - Knapper er `GlassTrykk`: glasset er «interactive», og trykkflaten ligger inni glasset. Da lyser glasset opp, buler
//   og fjærer når du trykker, slik UIKit gjør det. Vi legger ingen egen krymping, gjennomsiktighet eller farge oppå:
//   en forelder med opacity under 1 eller en transform gjør at UIKit tegner glasset flatt.
// - Glasset klippes ikke (`overflow: hidden` tar bort kanten, lyset og skyggen, og da ser det ut som vanlig uskarphet).
//   Hjørnene er halve høyden; 999 er ikke en kapsel for UIKit (se glassForm.ts).
// - Knapper som står tett, legges i `GlassGruppe` (GlassContainer): de tegnes som ett glass og smelter sammen når de nærmer seg.

let liquid = false;
try {
  // isGlassEffectAPIAvailable: noen betaversjoner av iOS 26 mangler UIGlassEffect, og da blir GlassView tom.
  liquid = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
} catch {
  liquid = false;
}

/** Sant når enheten har ekte Liquid Glass (iOS 26 og nyere). */
export const hasLiquidGlass = liquid;

const TINT = 'rgba(28,28,30,0.55)';
const EDGE = 'rgba(255,255,255,0.10)';
const STERK = 'rgba(20,20,21,0.4)';

/** Hjørneradius for ekte glass: fra stilen hvis den har fast høyde, ellers målt etter første layout. */
function useGlassRadius(radius: number, style: StyleProp<ViewStyle>, onLayout?: (e: LayoutChangeEvent) => void) {
  const { bredde, hoyde } = fasteMal(StyleSheet.flatten(style) as ViewStyle | undefined);
  const fast = glassRadius(radius, bredde, hoyde);
  const [malt, setMalt] = useState<number | undefined>(undefined);
  const layout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const r = glassRadius(radius, width, height);
    setMalt((f) => (f === r ? f : r));
    onLayout?.(e);
  }, [radius, onLayout]);
  return { r: fast ?? malt ?? 0, layout: fast === undefined || onLayout ? layout : undefined };
}

/**
 * Glassflate. `interactive`: glasset svarer på berøring (bruk `GlassTrykk` for knapper, eller la trykkflatene ligge inni).
 * `klipp`: klipper innholdet til formen (kort, ark og menyer med rader). Standard: klipp bare flater som ikke er knapper.
 * Uklippet ekte glass får kanten, lyset og skyggen sin rundt formen, som systemknappene.
 */
export function Glass({ children, style, radius = 999, interactive = false, strong = false, klipp = !interactive, tint, onLayout, synlig }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; radius?: number; interactive?: boolean; strong?: boolean; klipp?: boolean;
  tint?: ColorValue; onLayout?: (e: LayoutChangeEvent) => void;
  /** Bare iOS 26: glasset toner selv inn og ut (se glassStil). Ellers toner forelderen. */
  synlig?: boolean;
}) {
  if (liquid) return <EkteGlass style={style} radius={radius} interactive={interactive} klipp={klipp} tint={tint ?? (strong ? STERK : undefined)} onLayout={onLayout} synlig={synlig}>{children}</EkteGlass>;
  const shape = { borderRadius: Math.min(radius, 999), overflow: 'hidden' as const };
  if (Platform.OS === 'web') {
    return (
      <View onLayout={onLayout} style={[shape, s.web, strong && { backgroundColor: 'rgba(24,24,26,0.82)' }, style]}>
        {children}
      </View>
    );
  }
  return (
    <View onLayout={onLayout} style={[shape, s.edge, style]}>
      <BlurView intensity={strong ? 60 : 45} tint="dark" blurMethod="dimezisBlurView" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: TINT }]} pointerEvents="none" />
      {children}
    </View>
  );
}

/**
 * `synlig` (valgfritt): glasset toner selv inn og ut (UIKit animerer det), for flater som kommer og går.
 * En forelder med opasitet under 1 ville gjort glasset flatt mens det toner.
 */
const GLASS_INN: GlassEffectStyleConfig = { style: 'regular', animate: true, animationDuration: 0.22 };
const GLASS_UT: GlassEffectStyleConfig = { style: 'none', animate: true, animationDuration: 0.16 };
function glassStil(synlig?: boolean): GlassStyle | GlassEffectStyleConfig {
  if (synlig === undefined) return 'regular';
  return synlig ? GLASS_INN : GLASS_UT;
}

function EkteGlass({ children, style, radius, interactive, klipp, tint, onLayout, synlig }: {
  children?: ReactNode; style?: StyleProp<ViewStyle>; radius: number; interactive: boolean; klipp: boolean; tint?: ColorValue; onLayout?: (e: LayoutChangeEvent) => void;
  synlig?: boolean;
}) {
  const { r, layout } = useGlassRadius(radius, style, onLayout);
  // colorScheme «auto» følger appen (Bilder er alltid mørk), så glasset får riktig tone selv.
  return (
    <GlassView glassEffectStyle={glassStil(synlig)} colorScheme="auto" isInteractive={interactive} tintColor={tint} onLayout={layout}
      style={[style, { borderRadius: r }, klipp && { overflow: 'hidden' }]}>
      {children}
    </GlassView>
  );
}

export type GlassTrykkProps = Omit<TrykkProps, 'style' | 'children'> & {
  children?: ReactNode;
  /** Størrelse og plass (bredde, høyde, marg, posisjon). */
  style?: StyleProp<ViewStyle>;
  /** Oppsettet av innholdet inni glasset (rad, luft, midtstilling). */
  innhold?: StyleProp<ViewStyle>;
  radius?: number;
  /** Farget glass (som .glassProminent), f.eks. for «Ferdig». Bare på iOS 26. */
  tint?: ColorValue;
};

/**
 * Knapp i glass. iOS 26: ekte interaktivt glass med trykkflaten inni, så det er glasset som tar imot fingeren og
 * lyser opp, buler og fjærer (systemets egen effekt; ingen egen krymping eller gjennomsiktighet oppå).
 * Ellers: uskarphet med Trykk-fjæringen som før.
 */
export function GlassTrykk({ children, style, innhold, radius = 999, tint, disabled, ...rest }: GlassTrykkProps) {
  if (liquid) {
    return (
      <EkteGlass style={style} radius={radius} interactive klipp={false} tint={tint}>
        <Pressable {...rest} disabled={disabled} trykk={false} style={[s.fyll, innhold, disabled && s.av]}>
          {children}
        </Pressable>
      </EkteGlass>
    );
  }
  return (
    <Pressable {...rest} disabled={disabled} style={[style, disabled && s.av]}>
      <Glass radius={radius} style={[s.fyll, innhold]}>{children}</Glass>
    </Pressable>
  );
}

/**
 * Som GlassEffectContainer i SwiftUI: glass som står tett sammen, tegnes som én flate og smelter sammen når de nærmer
 * seg hverandre (innenfor `spacing`). Bare på iOS 26; ellers en vanlig View. Pakk bare inn knapper som står inntil
 * hverandre, og la gruppen være så liten som innholdet: den klipper det som stikker utenfor, og den tar trykk på hele flaten.
 */
export function GlassGruppe({ children, style, spacing = 12 }: { children: ReactNode; style?: StyleProp<ViewStyle>; spacing?: number }) {
  if (liquid) return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style} pointerEvents="box-none">{children}</View>;
}

const s = StyleSheet.create({
  fyll: { flexGrow: 1 },
  av: { opacity: 0.4 },
  edge: { borderWidth: StyleSheet.hairlineWidth, borderColor: EDGE },
  web: {
    backgroundColor: 'rgba(28,28,30,0.62)', borderWidth: 1, borderColor: EDGE,
    backdropFilter: 'blur(22px) saturate(160%)', WebkitBackdropFilter: 'blur(22px) saturate(160%)',
    boxShadow: '0 10px 30px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.08)',
  } as unknown as ViewStyle,
});
