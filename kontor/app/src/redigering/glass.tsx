import type { ReactNode } from 'react';
import { Platform, View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassView } from 'expo-glass-effect';
import { Pressable } from '../components/Trykk';
import { colors, currentScheme } from '../theme';
import { harGlass } from '../ui';
import { RIkon } from './ikoner';
import type { IkonId } from '../logikk/redigering';

// Glassflatene i redigeringen. iOS 26: Liquid Glass (expo-glass-effect). Eldre iOS: en mørk, nesten tett flate med
// tynn kant (materialet). Android: en hevet Material-flate med skygge.

/** Flaten under en gruppe knapper, en meny eller en beskjed. */
export function Glass({ children, style, interaktiv, rund }: { children: ReactNode; style?: StyleProp<ViewStyle>; interaktiv?: boolean; rund?: number }) {
  const r = rund ?? 22;
  if (harGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interaktiv} colorScheme={currentScheme()} style={[{ borderRadius: r, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  const reserve: ViewStyle = Platform.OS === 'android'
    ? { backgroundColor: colors.card2, elevation: 6 }
    : { backgroundColor: currentScheme() === 'dark' ? 'rgba(30,30,33,0.96)' : 'rgba(255,255,255,0.97)', borderWidth: 0.5, borderColor: colors.lineStrong, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } };
  return <View style={[{ borderRadius: r }, reserve, style]}>{children}</View>;
}

/** Én knapp i en glasskapsel (toppfeltet og formatlinja). */
export function KapselKnapp({ ikon, etikett, onPress, aktiv, av, bredde = 44 }: {
  ikon: IkonId; etikett: string; onPress: () => void; aktiv?: boolean; av?: boolean; bredde?: number;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={av}
      accessibilityRole="button"
      accessibilityLabel={etikett}
      accessibilityState={{ selected: aktiv, disabled: av }}
      hitSlop={2}
      style={(s) => [{ width: bredde, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, opacity: av ? 0.35 : 1 }, s.pressed && { opacity: 0.6 }]}
    >
      <View style={[{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }, aktiv && { backgroundColor: colors.accentSoft }]}>
        <RIkon navn={ikon} size={22} color={aktiv ? colors.accent : colors.text} />
      </View>
    </Pressable>
  );
}

/** Rund glassknapp (Del i menyen, tilbake). */
export function RundGlass({ ikon, etikett, onPress, size = 40 }: { ikon: IkonId; etikett: string; onPress: () => void; size?: number }) {
  return (
    <Glass interaktiv rund={size / 2} style={{ width: size, height: size }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} hitSlop={4} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <RIkon navn={ikon} size={size * 0.5} />
      </Pressable>
    </Glass>
  );
}
