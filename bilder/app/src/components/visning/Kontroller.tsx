import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from '../Trykk';
import { colors } from '../../theme';
import { Glass } from '../Glass';
import { Icon, type IconName } from '../Icon';
import { T } from '../ui';

// Glasskontrollene som ligger over bildet i visningen og redigeringen: runde knapper, kapsler med flere ikoner
// og tekstkapsler (Avbryt, Ferdig). Liquid Glass på iOS 26, uskarphet ellers (se Glass.tsx).
// På iOS 26 er glasset uklippet og har radius lik halve høyden: da tegner systemet en ekte kapsel med kant og lys.

export const KNAPP = 46;
const RUND = KNAPP / 2;

/** Rund glassknapp med ett ikon. */
export function GlassKnapp({ icon, label, onPress, color = '#fff', fill, size = 21, style, disabled }: {
  icon: IconName; label: string; onPress?: () => void; color?: string; fill?: string; size?: number; style?: StyleProp<ViewStyle>; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} hitSlop={6}
      style={(st) => [st.pressed && { transform: [{ scale: 0.94 }] }, disabled && { opacity: 0.4 }, style]}>
      <Glass interactive radius={RUND} klipp={false} style={s.rund}>
        <View style={s.midt}><Icon name={icon} size={size} color={color} fill={fill} /></View>
      </Glass>
    </Pressable>
  );
}

/** Kapsel i glass med plass til flere knapper ved siden av hverandre. */
export function GlassKapsel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <Glass interactive radius={RUND} klipp={false} style={[s.kapsel, style]}>
      <View style={s.rad}>{children}</View>
    </Glass>
  );
}

/** Ikonknapp inne i en kapsel. */
export function KapselKnapp({ icon, label, onPress, color = '#fff', fill, aktiv }: { icon: IconName; label: string; onPress?: () => void; color?: string; fill?: string; aktiv?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: aktiv }} hitSlop={4}
      style={(st) => [s.kapselKnapp, st.pressed && { opacity: 0.6 }]}>
      <Icon name={icon} size={21} color={aktiv ? colors.accent : color} fill={fill} />
    </Pressable>
  );
}

/**
 * Tekst i en glasskapsel (Avbryt, Ferdig). `fremhevet`: fylt med aksentfargen.
 * Glasset er bare pynt her (ikke «interactive»): da tar Pressable alltid trykket selv, og knappen svarer med en gang.
 */
export function TekstKapsel({ tekst, onPress, fremhevet, disabled, style }: { tekst: string; onPress?: () => void; fremhevet?: boolean; disabled?: boolean; style?: StyleProp<ViewStyle> }) {
  const fg = disabled ? 'rgba(242,242,238,0.4)' : fremhevet ? colors.bgDeep : '#fff';
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={tekst} accessibilityState={{ disabled }} hitSlop={10}
      style={(st) => [st.pressed && { transform: [{ scale: 0.95 }], opacity: 0.85 }, style]}>
      {fremhevet && !disabled ? (
        <View style={[s.tekst, { backgroundColor: colors.accent }]}><T weight="semibold" size={15} color={fg}>{tekst}</T></View>
      ) : (
        <Glass radius={RUND} klipp={false} style={{ height: KNAPP }}>
          <View style={s.tekst} pointerEvents="none"><T weight="semibold" size={15} color={fg}>{tekst}</T></View>
        </Glass>
      )}
    </Pressable>
  );
}

const s = StyleSheet.create({
  rund: { width: KNAPP, height: KNAPP },
  midt: { width: KNAPP, height: KNAPP, alignItems: 'center', justifyContent: 'center' },
  kapsel: { height: KNAPP },
  rad: { flexDirection: 'row', alignItems: 'center', height: KNAPP, paddingHorizontal: 6 },
  kapselKnapp: { width: 48, height: KNAPP, alignItems: 'center', justifyContent: 'center' },
  tekst: { height: KNAPP, paddingHorizontal: 20, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
