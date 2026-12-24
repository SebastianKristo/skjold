import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Easing, Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
  useColorScheme, useWindowDimensions, type TextInputProps,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Path, RadialGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VARIANT } from '../variant';
import { STUDIO, bland, merkeXml, sceneXml } from '../logikk/studio';

// Delene alle trinnene i innloggingen er bygget av (Skjold-OS/Studio/Innlogging.html): rammen med illustrasjonen,
// knappene og feltene. Brukes av Innlogging.tsx (Skjold OS) og DriveInnlogging.tsx (de andre innloggingsvalgene).

export const D = STUDIO[VARIANT.id];
export const MERKE = merkeXml(D);
const SCENE = sceneXml(VARIANT.id);
export const SKRIFT = { fet: 'Sora_800ExtraBold', halvfet: 'Sora_700Bold', middels: 'Sora_600SemiBold', vanlig: 'Sora_500Medium' } as const;

/** Bevegelse som går fram og tilbake så lenge skjermen vises. Står stille med «Reduser bevegelse». */
export function usePendel(ms: number): Animated.Value {
  const redusert = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (redusert) { v.setValue(0.5); return; }
    const løkke = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    løkke.start();
    return () => løkke.stop();
  }, [ms, redusert, v]);
  return v;
}

// ── Innloggingen ──────────────────────────────────────────────────────────────────────────────────────────────────

const FARGER = {
  lys: { bak: '#fffbf7', tekst: '#17171b', dempet: '#615d66', flate: '#ffffff90', kant: '#22222211', felt: '#ffffffdc', hoved: '#202127', hovedTekst: 'white', feil: '#9b2435', tilbake: bland('#ffffff', D.farge, 0.09) },
  mørk: { bak: '#17171b', tekst: '#ffffff', dempet: '#bcbcc6', flate: '#29292f', kant: '#ffffff14', felt: '#29292f', hoved: '#fafafa', hovedTekst: '#17171b', feil: '#ffafa6', tilbake: '#ffffff10' },
};
export const useFarger = () => FARGER[useColorScheme() === 'light' ? 'lys' : 'mørk'];

/** Rammen rundt hvert trinn: illustrasjonen øverst, navnet på appen, Tilbake, overskrift, tekst og innholdet. */
export function Ramme({ tittel, tekst, merke, melding, tilbake, children }: { tittel: string; tekst: string; merke?: 'varsel'; melding: string; tilbake: () => void; children: ReactNode }) {
  const f = useFarger();
  const mørkt = useColorScheme() !== 'light';
  const inn = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const bredde = Math.min(width - inn.left - inn.right, 460);
  const u = bredde / 100;
  const sveve = usePendel(3000);
  const [skriver, settSkriver] = useState(false);
  useEffect(() => {
    const vis = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => settSkriver(true));
    const skjul = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => settSkriver(false));
    return () => { vis.remove(); skjul.remove(); };
  }, []);
  // Illustrasjonen viker for tastaturet og på lave skjermer (liggende telefon), så feltet og knappene får plass.
  const dekke = skriver || height < 520 ? 0 : Math.max(168, Math.min(260, 54 * u));
  const stor = Math.max(27, Math.min(35, 7.6 * u));
  return (
    <View style={{ flex: 1, backgroundColor: f.bak }}>
      <StatusBar barStyle={dekke || mørkt ? 'light-content' : 'dark-content'} />
      {mørkt && <LinearGradient colors={['#17171b', bland('#17171b', D.farge, 0.1)]} locations={[0.45, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1, paddingBottom: inn.bottom + 24 }}>
          {dekke > 0 ? (
            <View style={{ height: dekke + inn.top, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden', marginBottom: 22 }}>
              <LinearGradient colors={[D.bakgrunn, bland(D.bakgrunn, '#0d101d', 0.68)]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.7 }} style={StyleSheet.absoluteFill} />
              <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
                <Defs><RadialGradient id="lys" cx="40%" cy="105%" rx="76%" ry="76%">
                  <Stop offset="0" stopColor={D.farge} stopOpacity={1} /><Stop offset="1" stopColor={D.farge} stopOpacity={0} />
                </RadialGradient></Defs>
                <Rect width="100%" height="100%" fill="url(#lys)" />
              </Svg>
              <Animated.View accessible={false} importantForAccessibility="no-hide-descendants"
                style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingTop: inn.top, transform: [{ translateY: sveve.interpolate({ inputRange: [0, 1], outputRange: [3, -3] }) }] }}>
                <SvgXml xml={SCENE} width={Math.min(bredde, (dekke - 20) * (320 / 110))} height={dekke - 20} />
              </Animated.View>
              <View style={[s.rad, { position: 'absolute', top: inn.top + 15, left: Math.max(inn.left, (width - bredde) / 2) + 5 * u, gap: 9, backgroundColor: '#090916a8', borderRadius: 40, paddingVertical: 6, paddingLeft: 9, paddingRight: 14 }]}>
                <SvgXml xml={MERKE} width={28} height={28} />
                <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: SKRIFT.fet, fontSize: 17, letterSpacing: -0.85, color: 'white' }}>{D.navn}</Text>
              </View>
            </View>
          ) : <View style={{ height: inn.top + 12 }} />}
          <View style={{ width: bredde * 0.88, alignSelf: 'center' }}>
            <Pressable accessibilityRole="button" onPress={tilbake} hitSlop={6}
              style={({ pressed }) => [s.rad, { alignSelf: 'flex-start', gap: 9, minHeight: 44, paddingLeft: 12, paddingRight: 16, borderRadius: 24, borderWidth: 1, borderColor: f.kant, backgroundColor: f.tilbake, marginBottom: 12, transform: [{ scale: pressed ? 0.96 : 1 }] }]}>
              <Svg width={19} height={19} viewBox="0 0 24 24"><Path d="M20 12H4m7-7-7 7 7 7" fill="none" stroke={f.tekst} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" /></Svg>
              <Text style={{ fontFamily: SKRIFT.halvfet, fontSize: 14, color: f.tekst }}>Tilbake</Text>
            </Pressable>
            {merke && !skriver && (
              <View style={[s.midt, { flex: 0, width: 66, height: 66, borderRadius: 33, backgroundColor: bland(D.farge, '#ffffff', 0.62), marginBottom: 20 }]}>
                <Svg width={34} height={34} viewBox="0 0 24 24"><Path d="M12 4v10M12 19v1" fill="none" stroke="#15141a" strokeWidth={1.8} strokeLinecap="round" /></Svg>
              </View>
            )}
            <Text accessibilityRole="header" style={{ fontFamily: SKRIFT.fet, fontSize: skriver ? 25 : stor, lineHeight: (skriver ? 25 : stor) * 1.12, letterSpacing: -1.2, color: f.tekst }}>{tittel}</Text>
            <Text style={{ fontFamily: SKRIFT.vanlig, fontSize: 15, lineHeight: 23, color: f.dempet, marginTop: 8, marginBottom: 16 }}>{tekst}</Text>
            <View style={{ gap: 9 }}>
              {children}
              {!!melding && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={{ fontFamily: SKRIFT.halvfet, fontSize: 14, color: f.feil }}>{melding}</Text>}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

export function Hoved({ tittel, trykk, av }: { tittel: string; trykk: () => void; av?: boolean }) {
  const f = useFarger();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!av }} disabled={av} onPress={trykk}
      style={({ pressed }) => [s.midt, { flex: 0, minHeight: 52, borderRadius: 28, paddingHorizontal: 18, backgroundColor: f.hoved, opacity: av ? 0.6 : 1, transform: [{ scale: pressed ? 0.98 : 1 }], shadowColor: D.farge, shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }]}>
      <Text style={{ fontFamily: SKRIFT.halvfet, fontSize: 15, color: f.hovedTekst }}>{tittel}</Text>
    </Pressable>
  );
}

export function Valg({ tittel, trykk }: { tittel: string; trykk: () => void }) {
  const f = useFarger();
  return (
    <Pressable accessibilityRole="button" onPress={trykk}
      style={({ pressed }) => [s.rad, { minHeight: 52, borderRadius: 28, paddingVertical: 12, paddingHorizontal: 19, justifyContent: 'space-between', gap: 12, backgroundColor: f.flate, borderWidth: 1, borderColor: f.kant, opacity: pressed ? 0.7 : 1 }]}>
      <Text style={{ fontFamily: SKRIFT.halvfet, fontSize: 15, color: f.tekst, flex: 1 }}>{tittel}</Text>
      <Text allowFontScaling={false} style={{ fontSize: 22, lineHeight: 24, color: f.tekst }}>›</Text>
    </Pressable>
  );
}

export function Lenke({ tittel, trykk }: { tittel: string; trykk: () => void }) {
  const f = useFarger();
  return (
    <Pressable accessibilityRole="button" onPress={trykk} hitSlop={4} style={({ pressed }) => [s.midt, { flex: 0, minHeight: 44, opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ fontFamily: SKRIFT.halvfet, fontSize: 14, color: f.tekst, textAlign: 'center' }}>{tittel}</Text>
    </Pressable>
  );
}

/** Et felt i skjemaet. `foran` står fast foran det du skriver («https://» i .domainBox). */
export function Felt({ etikett, foran, send, ...felt }: TextInputProps & { etikett: string; foran?: string; send?: () => void }) {
  const f = useFarger();
  const [fokus, settFokus] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ fontFamily: SKRIFT.halvfet, fontSize: 13, color: f.tekst }}>{etikett}</Text>
      <View style={[s.rad, { borderRadius: 17, borderWidth: fokus ? 2 : 1, borderColor: fokus ? D.farge : '#88888844', backgroundColor: '#88888811', paddingHorizontal: fokus ? 13 : 14, gap: 3 }]}>
        {!!foran && <Text style={{ fontFamily: SKRIFT.middels, fontSize: 16, color: f.tekst, opacity: 0.65 }}>{foran}</Text>}
        <TextInput accessibilityLabel={etikett} autoCapitalize="none" autoCorrect={false} placeholderTextColor={f.dempet} maxLength={200} {...felt}
          onSubmitEditing={send} onFocus={() => settFokus(true)} onBlur={() => settFokus(false)}
          // På web tegner nettleseren sin egen fokusramme innenfor vår; den slås av der.
          style={[{ flex: 1, minWidth: 0, paddingVertical: 15, fontFamily: SKRIFT.middels, fontSize: 16, color: f.tekst }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null]} />
      </View>
    </View>
  );
}


export const s = StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center' },
  midt: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
