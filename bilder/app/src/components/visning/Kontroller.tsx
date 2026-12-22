import type { ReactNode } from 'react';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from '../Trykk';
import { colors } from '../../theme';
import { Glass, GlassTrykk, hasLiquidGlass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';

// Glasskontrollene som ligger over bildet i visningen og redigeringen: runde knapper, kapsler med flere ikoner
// og tekstkapsler (Avbryt, Ferdig). Liquid Glass på iOS 26, uskarphet ellers (se Glass.tsx).
// På iOS 26 er glasset ekte og interaktivt: det er glasset som tar imot trykket og lyser opp, buler og fjærer.
// Derfor ingen egen krymping eller gjennomsiktighet på knappene her (det gjør glasset flatt), bare på reserven.

export const KNAPP = 46;
const RUND = KNAPP / 2;

/** Bredden på en knapp i kapselen, og luften inn til kanten på hver side. */
const KAPSEL_KNAPP_B = 48;
const KAPSEL_KANT = 6;
/** Hvor bred en kapsel med `n` knapper blir (så andre knapper kan holde av plass til den). */
export const kapselBredde = (n: number) => n * KAPSEL_KNAPP_B + 2 * KAPSEL_KANT;

/** Rund glassknapp med ett ikon. */
export function GlassKnapp({ icon, label, onPress, color = '#fff', fill, size = 21, symbol, style, disabled }: {
  icon: IconName; label: string; onPress?: () => void; color?: string; fill?: string; size?: number; symbol?: SFSymbol; style?: StyleProp<ViewStyle>; disabled?: boolean;
}) {
  return (
    <GlassTrykk onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} hitSlop={6}
      radius={RUND} style={[s.rund, style]} innhold={s.midt}>
      {symbol && Platform.OS === 'ios'
        ? <SymbolView name={symbol} size={size} weight={symbol === 'square.and.arrow.up' || symbol === 'chevron.left' ? 'heavy' : 'bold'} tintColor={color} />
        : <Icon name={icon} size={size} color={color} fill={fill} />}
    </GlassTrykk>
  );
}

/**
 * Kapsel i glass med plass til flere knapper ved siden av hverandre. Knappene deler ett interaktivt glass.
 * `hoyde`: en annen høyde enn KNAPP, f.eks. i toppfeltet, der kapselen skal være like høy som de runde knappene.
 */
export function GlassKapsel({ children, style, hoyde = KNAPP }: { children: ReactNode; style?: StyleProp<ViewStyle>; hoyde?: number }) {
  return (
    <Glass interactive radius={hoyde / 2} klipp={false} style={[s.kapsel, { height: hoyde }, style]}>
      <View style={[s.rad, { height: hoyde }]}>{children}</View>
    </Glass>
  );
}

/** Ikonknapp inne i en kapsel. På iOS 26 svarer kapselglasset på trykket; reserven dempes litt. */
export function KapselKnapp({ icon, label, onPress, color = '#fff', fill, aktiv, symbol, hoyde = KNAPP }: { icon: IconName; label: string; onPress?: () => void; color?: string; fill?: string; aktiv?: boolean; symbol?: SFSymbol; hoyde?: number }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: aktiv }} hitSlop={4}
      trykk={!hasLiquidGlass} style={(st) => [s.kapselKnapp, { height: hoyde }, symbol && { width: Platform.OS === 'ios' ? 52 : 50 }, st.pressed && !hasLiquidGlass && { opacity: 0.6 }]}>
      {symbol && Platform.OS === 'ios'
        ? <SymbolView name={symbol} size={symbol === 'square.and.arrow.up' ? 28 : symbol === 'ellipsis' ? 25 : 26} weight={symbol === 'heart' || symbol === 'square.and.arrow.up' ? 'heavy' : 'bold'} tintColor={aktiv ? colors.accent : color} />
        : <Icon name={icon} size={21} color={aktiv ? colors.accent : color} fill={fill} />}
    </Pressable>
  );
}

/**
 * Tekst i en glasskapsel (Avbryt, Ferdig). `fremhevet`: fylt med aksentfargen (farget glass på iOS 26).
 * Glasset er interaktivt på iOS 26, som systemets knapper.
 */
export function TekstKapsel({ tekst, onPress, fremhevet, disabled, style }: { tekst: string; onPress?: () => void; fremhevet?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const fg = disabled ? 'rgba(242,242,238,0.4)' : fremhevet ? colors.bgDeep : '#fff';
  const etikett = <T weight="semibold" size={15} color={fg}>{tekst}</T>;
  if (hasLiquidGlass) {
    return (
      <GlassTrykk onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={tekst} accessibilityState={{ disabled }} hitSlop={10}
        radius={RUND} tint={fremhevet && !disabled ? colors.accent : undefined} style={[{ height: KNAPP }, style]} innhold={s.tekst}>
        {etikett}
      </GlassTrykk>
    );
  }
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={tekst} accessibilityState={{ disabled }} hitSlop={10}
      style={(st) => [st.pressed && { transform: [{ scale: 0.95 }], opacity: 0.85 }, style]}>
      {fremhevet && !disabled ? (
        <View style={[s.tekst, { backgroundColor: colors.accent }]}>{etikett}</View>
      ) : (
        <Glass radius={RUND} style={{ height: KNAPP }}>
          <View style={s.tekst} pointerEvents="none">{etikett}</View>
        </Glass>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  rund: { width: KNAPP, height: KNAPP },
  midt: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  kapsel: { height: KNAPP },
  rad: { flexDirection: 'row', alignItems: 'center', height: KNAPP, paddingHorizontal: KAPSEL_KANT },
  kapselKnapp: { width: KAPSEL_KNAPP_B, height: KNAPP, alignItems: 'center', justifyContent: 'center' },
  tekst: { height: KNAPP, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
