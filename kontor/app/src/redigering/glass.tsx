import type { ReactNode } from 'react';
import { Platform, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { GlassContainer, GlassView } from 'expo-glass-effect';
import { Pressable } from '../components/Trykk';
import { Glidepille } from '../bevegelse';
import { Haptics } from '../haptikk';
import { colors, currentScheme } from '../theme';
import { Ikon, T, useGlass, type Ikonnavn } from '../ui';
import { RIkon } from './ikoner';
import type { IkonId } from '../logikk/redigering';

// Glassflatene i navigasjonslaget (verktøylinjer, flytende knapper, menyer, ark og beskjeder), slik Apple sier det
// skal brukes: aldri på innholdet (dokumentet, listene og kortene). iOS 26: ekte Liquid Glass (expo-glass-effect).
// «Reduser gjennomsiktighet» eller «Øk kontrast» på, eller eldre iOS: en tett flate med tynn kant (materialet).
// Android: en hevet Material-flate med skygge.

/** Flaten under en gruppe knapper, en meny, et ark eller en beskjed. `farge` toner glasset (bare hovedhandlingen). */
export function Glass({ children, style, interaktiv, rund, farge, tett }: { children: ReactNode; style?: StyleProp<ViewStyle>; interaktiv?: boolean; rund?: number; farge?: string; tett?: boolean }) {
  const glass = useGlass();
  const r = rund ?? 22;
  if (glass && !tett) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive={interaktiv} tintColor={farge} colorScheme={currentScheme()} style={[{ borderRadius: r, overflow: 'hidden' }, style]}>
        {children}
      </GlassView>
    );
  }
  const reserve: ViewStyle = Platform.OS === 'android'
    ? { backgroundColor: colors.card2, elevation: 6 }
    : { backgroundColor: currentScheme() === 'dark' ? '#1e1e21' : '#ffffff', borderWidth: 0.5, borderColor: colors.lineStrong, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 18, shadowOffset: { width: 0, height: 8 } };
  return <View style={[{ borderRadius: r }, reserve, farge ? { backgroundColor: farge } : null, style]}>{children}</View>;
}

/**
 * Glass som ligger tett sammen (knappene i toppfeltet, søkefeltet med pilene og X): i én GlassContainer på iOS 26, så
 * glasset tegnes som én flate, smelter sammen når delene kommer nærmere enn `spacing` og deles igjen, slik Apple gjør.
 * Ellers en vanlig rad.
 */
export function GlassGruppe({ children, style, spacing = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; spacing?: number }) {
  const glass = useGlass();
  if (glass) return <GlassContainer spacing={spacing} style={style}>{children}</GlassContainer>;
  return <View style={style}>{children}</View>;
}

/** En ikonknapp uten egen flate, til bruk inni en glassflate (glass skal ikke ligge på glass). */
export function FlatKnapp({ ikon, etikett, onPress, size = 44, strek, farge }: { ikon: IkonId; etikett: string; onPress: () => void; size?: number; strek?: number; farge?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} hitSlop={4}
      style={(s) => [{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }, s.pressed && { backgroundColor: indreFlate() }]}>
      <RIkon navn={ikon} size={size * 0.52} color={farge ?? colors.text} strek={strek} />
    </Pressable>
  );
}

/** En svak flate inne i glasset (kortene i arkene, valgt segment). */
export const indreFlate = () => (currentScheme() === 'dark' ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.055)');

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

/**
 * Rund glassknapp (Ferdig, X i arkene). `farge` gir ikonet en egen farge. `hoved`: hovedhandlingen, som får glass tonet
 * i Skjold-gull og mørkt ikon (som de fremhevede knappene i iOS 26). Bare én slik knapp om gangen.
 */
export function RundGlass({ ikon, etikett, hint, onPress, size = 44, farge, strek, hoved }: {
  ikon: IkonId; etikett: string; hint?: string; onPress: () => void; size?: number; farge?: string; strek?: number; hoved?: boolean;
}) {
  return (
    <Glass interaktiv rund={size / 2} farge={hoved ? colors.accent : undefined} style={{ width: size, height: size }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} accessibilityHint={hint} hitSlop={4} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <RIkon navn={ikon} size={size * 0.5} color={hoved ? colors.onAccent : farge ?? colors.text} strek={strek} />
      </Pressable>
    </Glass>
  );
}

/**
 * Segmentert velger i én glasskapsel (Nylige / Favoritter / Delt). Det valgte segmentet får en lysere flate inni
 * glasset, som i iOS 26. Brukes også på Android og web (med materialet som reserve).
 */
export function GlassSegment<T extends string>({ valg, verdi, onEndre }: {
  valg: { id: T; tittel: string; ikon?: Ikonnavn }[]; verdi: T; onEndre: (v: T) => void;
}) {
  return (
    <Glass interaktiv rund={28} style={{ flexDirection: 'row', padding: 4, height: 56 }}>
      {/* Den valgte flaten glir til segmentet du velger. */}
      <Glidepille antall={valg.length} valgt={valg.findIndex((v) => v.id === verdi)} innrykk={4} farge={indreFlate()} rund={24} />
      {valg.map((v) => {
        const på = v.id === verdi;
        return (
          <Pressable key={v.id} onPress={() => { if (!på) void Haptics.selectionAsync(); onEndre(v.id); }} accessibilityRole="tab" accessibilityState={{ selected: på }} accessibilityLabel={v.tittel}
            style={(s) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 24, paddingHorizontal: 6 },
              s.pressed && { opacity: 0.7 }]}>
            {v.ikon ? <Ikon navn={v.ikon} size={18} color={på ? colors.text : colors.dim} /> : null}
            <T size={14.5} weight={på ? 'semibold' : 'medium'} color={på ? colors.text : colors.dim} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{v.tittel}</T>
          </Pressable>
        );
      })}
    </Glass>
  );
}

/** Kategoripillene i «Ny» (Alle, Anbefalt, Brev …): den valgte i glass, de andre som ren tekst. Ruller sidelengs. */
export function Piller<T extends string>({ valg, verdi, onEndre, kant = 18 }: {
  valg: { id: T; tittel: string }[]; verdi: T; onEndre: (v: T) => void; kant?: number;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: kant, gap: 6, alignItems: 'center' }}>
      {valg.map((v) => {
        const på = v.id === verdi;
        const tekst = <T size={16} weight={på ? 'bold' : 'semibold'} color={på ? colors.text : colors.dim}>{v.tittel}</T>;
        return (
          <Pressable key={v.id} onPress={() => { if (!på) void Haptics.selectionAsync(); onEndre(v.id); }} accessibilityRole="tab" accessibilityState={{ selected: på }} accessibilityLabel={v.tittel}
            style={(s) => [s.pressed && { opacity: 0.7 }]}>
            {på ? <Glass interaktiv rund={22} style={{ height: 44, paddingHorizontal: 18, justifyContent: 'center' }}>{tekst}</Glass>
              : <View style={{ height: 44, paddingHorizontal: 12, justifyContent: 'center' }}>{tekst}</View>}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
