// Velkomsten til Skjold Bilder på mobil, etter Studio (Skjold-OS/Studio/Velkomst.html): mørk og lys utgave.
// Bakgrunnen går helt ut bak statusfeltet og hjemindikatoren. Innholdet holder seg innenfor de trygge områdene.
// Målene og dra-knappens logikk ligger i src/velkomst.ts (testet i test/velkomst.test.ts).
import React, { useState } from 'react';
import {
  Alert, Image, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View,
  useColorScheme, useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS, useAnimatedStyle, useFrameCallback, useReducedMotion, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BilderMark, SkjoldMark } from './Brand';
import { innlogging } from '../innloggingslag';
import { fonts } from '../theme';
import { FULLFORT, hakk, klem, kunstSkala, pil, pilHint, velkomstMaal } from '../velkomst';

const title = 'Bilder';
const lines = 'Dine|minner|samlet'.split('|');
const beskrivelse = 'Finn igjen favorittene dine og ta vare på originalene.';
/** Appfargen og scenefargen til Bilder i Studio. */
const farge = '#e0705a';
const scene = '#773536';
const natt = '#090b14';
const ark = '#fffcf8';
const blekk = '#141419';
const MAKS_TEKST = 1.3;

/** Fram og tilbake mellom 0 og 1, mykt i begge ender (som «ease-in-out alternate» i Studio). */
function pendel(ms: number, varighet: number) {
  'worklet';
  return 0.5 - 0.5 * Math.cos((Math.PI * ms) / varighet);
}

function vibrer(sterk: boolean) {
  if (Platform.OS === 'web') return;
  (sterk ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium) : Haptics.selectionAsync()).catch(() => undefined);
}

/** De to bildene som svever: 68 × 61 hundredeler i Studio, krympet når høyden er knapp. */
function Bilder({ u, skala, klokke, rolig }: { u: number; skala: number; klokke: SharedValue<number>; rolig: boolean }) {
  const stil = useAnimatedStyle(() => {
    const p = rolig ? 0.5 : pendel(klokke.value, 5000);
    return { transform: [{ translateY: (2 - 4 * p) * u * skala }, { rotate: -4 + 7 * p + 'deg' }, { scale: skala }] };
  });
  const ramme = {
    position: 'absolute', width: 48 * u, height: 56 * u, borderRadius: 5 * u, backgroundColor: 'white',
    shadowColor: '#000', shadowOpacity: 0.4, shadowRadius: 6 * u, shadowOffset: { width: 0, height: 7 * u }, elevation: 10,
  } as const;
  const bilde = { width: '100%', height: '100%', borderWidth: 1.3 * u, borderColor: 'white', borderRadius: 5 * u } as const;
  return (
    <Animated.View accessible={false} importantForAccessibility="no-hide-descendants" style={[{ width: 68 * u, height: 61 * u }, stil]}>
      <View style={[ramme, { left: 0, top: 0, transform: [{ rotate: '-13deg' }] }]}><Image source={require('./Studio10.jpg')} resizeMode="cover" style={bilde} /></View>
      <View style={[ramme, { left: 22 * u, top: 6 * u, transform: [{ rotate: '11deg' }] }]}><Image source={require('./Studio14.jpg')} resizeMode="cover" style={bilde} /></View>
    </Animated.View>
  );
}

/** Det varme lyset bak bildene i mørk utgave. Det puster sakte. */
function Lys({ klokke, rolig }: { klokke: SharedValue<number>; rolig: boolean }) {
  const { width, height } = useWindowDimensions();
  const stil = useAnimatedStyle(() => {
    const p = rolig ? 0 : pendel(klokke.value, 7000);
    return { opacity: 1 - 0.27 * p, transform: [{ translateX: -0.07 * width * p }, { translateY: 0.05 * height * p }, { scale: 1 + 0.13 * p }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, stil]}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id="varme" cx="60%" cy="62%" rx="44%" ry="46%">
            <Stop offset={0} stopColor={farge} stopOpacity={0.52} />
            <Stop offset={1} stopColor={farge} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#varme)" />
      </Svg>
    </Animated.View>
  );
}

function Pil({ nr, u, andel, klokke, rolig, tegn }: { nr: number; u: number; andel: SharedValue<number>; klokke: SharedValue<number>; rolig: boolean; tegn: string }) {
  const stil = useAnimatedStyle(() => {
    const a = andel.value;
    if (a > 0) {
      const p = pil(a, nr, u);
      return { opacity: p.synlig, transform: [{ translateX: p.flytt }, { rotate: '45deg' }, { scale: p.skala }] };
    }
    return { opacity: rolig ? 1 : pilHint(klokke.value, nr), transform: [{ translateX: 0 }, { rotate: '45deg' }, { scale: 1 }] };
  });
  return <Animated.View style={[{ width: 2.6 * u, height: 2.6 * u, borderTopWidth: 0.68 * u, borderRightWidth: 0.68 * u, borderColor: tegn }, stil]} />;
}

/** «Logg inn med Skjold»: dra knappen mot pilene, eller trykk. Skjermlesere får en vanlig knapp. */
function DraKnapp({ u, bredde, lys, klokke, rolig, onApne }: { u: number; bredde: number; lys: boolean; klokke: SharedValue<number>; rolig: boolean; onApne: () => void }) {
  const andel = useSharedValue(0);
  const sisteHakk = useSharedValue(0);
  const kant = 1.2 * u;
  const knapp = (bredde - 2 * kant) * 0.72;
  const vei = bredde - 2 * kant - knapp;
  const slipp = () => {
    'worklet';
    sisteHakk.value = 0;
    andel.value = rolig ? 0 : withTiming(0, { duration: 240 });
  };
  const dra = Gesture.Pan().minDistance(5).activeOffsetX([-5, 5]).failOffsetY([-18, 18])
    .onUpdate((e) => {
      const a = klem(e.translationX / vei);
      const h = hakk(a);
      if (h > sisteHakk.value) runOnJS(vibrer)(h === 3);
      sisteHakk.value = h;
      andel.value = a;
    })
    .onEnd((e) => {
      const framme = e.translationX >= vei * FULLFORT;
      if (framme && sisteHakk.value < 3) runOnJS(vibrer)(true);
      slipp();
      if (framme) runOnJS(onApne)();
    })
    .onFinalize((_e, ok) => { if (!ok) slipp(); });
  const trykk = Gesture.Tap().maxDistance(8).onEnd((_e, ok) => { if (ok) runOnJS(onApne)(); });
  const knappStil = useAnimatedStyle(() => ({ transform: [{ translateX: andel.value * vei }] }));
  const sporStil = useAnimatedStyle(() => ({ borderColor: andel.value >= FULLFORT ? '#ffffff85' : '#ffffff00' }));
  const tegn = 'white';
  return (
    <GestureDetector gesture={Gesture.Race(dra, trykk)}>
      <Animated.View accessible accessibilityRole="button" accessibilityLabel="Logg inn med Skjold"
        accessibilityHint="Åpner innloggingen" accessibilityActions={[{ name: 'activate' }]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === 'activate') onApne(); }} onAccessibilityTap={onApne}
        style={[{ width: bredde, height: 17 * u, minHeight: 56, padding: kant - 2, borderWidth: 2, borderRadius: 20 * u,
          backgroundColor: lys ? '#202127' : '#ffffff32', flexDirection: 'row', alignItems: 'center' }, sporStil]}>
        <Animated.View style={[{ width: knapp, height: '100%', borderRadius: 12 * u, backgroundColor: 'white', flexDirection: 'row',
          alignItems: 'center', justifyContent: 'center', gap: 2 * u, paddingHorizontal: 2 * u, zIndex: 1 }, knappStil]}>
          <SkjoldMark size={7.5 * u * (117.65 / 169.12)} color="#111219" accent="#f0c46a" />
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={MAKS_TEKST}
            style={{ flexShrink: 1, fontFamily: fonts.bold, fontSize: 4.25 * u, letterSpacing: -0.04 * 4.25 * u, color: '#101014' }}>
            Logg inn med Skjold
          </Text>
        </Animated.View>
        <View pointerEvents="none" style={{ position: 'absolute', right: 5.5 * u, flexDirection: 'row', gap: 2.7 * u }}>
          {[0, 1, 2].map((nr) => <Pil key={nr} nr={nr} u={u} andel={andel} klokke={klokke} rolig={rolig} tegn={tegn} />)}
        </View>
      </Animated.View>
    </GestureDetector>
  );
}

function Brikke({ u, bred, tegn, bakgrunn }: { u: number; bred?: boolean; tegn: string; bakgrunn: string }) {
  return (
    <View accessible={false} importantForAccessibility="no" style={{ height: 13 * u, minWidth: 13 * u, width: bred ? 31 * u : undefined, paddingHorizontal: 2 * u, borderRadius: 18 * u, backgroundColor: bakgrunn, alignItems: 'center', justifyContent: 'center' }}>
      <Text allowFontScaling={false} style={{ fontFamily: fonts.extrabold, fontSize: 9 * u, lineHeight: 12 * u, color: '#11131a', includeFontPadding: false }}>{tegn}</Text>
    </View>
  );
}

export function FirstRun({ login }: { name: string; done: () => void; /** Går videre: til domenefeltet uten lagret Skjold-domene, ellers til innloggingsvalgene. */ login: () => void }) {
  const safe = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const lys = useColorScheme() === 'light';
  const rolig = useReducedMotion();
  const klokke = useSharedValue(0);
  useFrameCallback((f) => { klokke.value = f.timeSinceFirstFrame; }, !rolig);
  const { kolonne, u, felt } = velkomstMaal(width - safe.left - safe.right, height, lys);
  const [plass, setPlass] = useState(0);
  const tekst = lys ? blekk : 'white';
  const dempet = lys ? '#535362' : '#ffffffd9';

  const demo = () => { try { innlogging.demo(); } catch { Alert.alert('Kunne ikke starte demo'); } };

  const lenke = { fontFamily: fonts.bold, fontSize: Math.max(14, 3.7 * u), color: tekst, textAlign: 'center' } as const;
  const merke = (pille: boolean) => (
    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 2 * u, flexShrink: 1 },
      pille && { backgroundColor: '#111321eb', borderRadius: 18 * u, paddingVertical: 1.6 * u, paddingLeft: 2 * u, paddingRight: 3.5 * u }]}>
      <BilderMark size={(pille ? 7 : 9) * u / 1.28} />
      <Text numberOfLines={1} maxFontSizeMultiplier={MAKS_TEKST} accessibilityRole="header"
        style={{ fontFamily: fonts.extrabold, fontSize: (pille ? 4.5 : 5.6) * u, letterSpacing: -0.05 * 5 * u, color: pille ? 'white' : tekst }}>{title}</Text>
    </View>
  );
  // Demo (kontraktens punkt 9): én diskret tekstlenke nederst, bare på iPhone og iPad. Ikke på Android.
  const demoLenke = innlogging.harDemo ? (
    <Pressable accessibilityRole="button" onPress={demo} hitSlop={6}
      style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Text maxFontSizeMultiplier={MAKS_TEKST} style={{ fontFamily: fonts.regular, fontSize: 14, textAlign: 'center', color: lys ? '#535362' : '#ffffffb3' }}>Prøv demo</Text>
    </Pressable>
  ) : null;
  const topprad = (overBilde: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>{merke(overBilde)}</View>
  );
  const andre = (
    <Pressable accessibilityRole="button" onPress={() => login()} style={({ pressed }) => ({ padding: 2.5 * u, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Text maxFontSizeMultiplier={MAKS_TEKST} style={[lenke, !lys && { textShadowColor: '#000', textShadowRadius: 5, textShadowOffset: { width: 0, height: 1 } }]}>Andre måter å komme i gang på</Text>
    </Pressable>
  );
  const draKnapp = <DraKnapp u={u} bredde={kolonne - 12 * u} lys={lys} klokke={klokke} rolig={rolig} onApne={() => login()} />;
  const kolonneStil = { width: kolonne, alignSelf: 'center', paddingHorizontal: 6 * u } as const;

  const morkt = (
    <View style={[kolonneStil, { flexGrow: 1, paddingTop: safe.top + 8 * u, paddingBottom: Math.max(safe.bottom + 4 * u, 12 * u) }]}>
      {topprad(false)}
      <View accessible accessibilityRole="header" accessibilityLabel={lines.join(' ')} style={{ marginTop: 7 * u, gap: u }}>
        {lines.map((line, i) => (
          <View key={line} style={{ flexDirection: 'row', alignItems: 'center', gap: 3 * u, height: 15 * u }}>
            {i === 1 && <Brikke u={u} tegn="✳" bakgrunn={farge} />}
            <Text numberOfLines={1} allowFontScaling={false} style={{ fontFamily: fonts.extrabold, fontSize: 14 * u, lineHeight: 16.5 * u, letterSpacing: -0.068 * 14 * u, color: 'white', includeFontPadding: false }}>{line}</Text>
            {i === 0 && <Brikke u={u} bred tegn="◉" bakgrunn="#ffdfa2" />}
          </View>
        ))}
      </View>
      <View onLayout={(e) => setPlass(e.nativeEvent.layout.height)} style={{ flexGrow: 1, flexBasis: 26 * u, minHeight: 26 * u, alignItems: 'center', justifyContent: 'center', overflow: 'visible' }}>
        <Bilder u={u} skala={kunstSkala(plass - 6 * u, u)} klokke={klokke} rolig={rolig} />
      </View>
      {andre}
      <View style={{ height: 2 * u }} />
      {draKnapp}
      {demoLenke}
    </View>
  );

  const lyst = (
    <View style={{ flexGrow: 1 }}>
      <View style={{ height: felt + safe.top, borderBottomLeftRadius: 9 * u, borderBottomRightRadius: 9 * u, overflow: 'hidden' }}>
        <LinearGradient colors={[farge, '#b6584c']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="glans" cx="45%" cy="75%" rx="51%" ry="69%">
              <Stop offset={0} stopColor="#fff" stopOpacity={0.32} />
              <Stop offset={1} stopColor="#fff" stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#glans)" />
        </Svg>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: safe.top + 14 * u }}>
          <Bilder u={u} skala={kunstSkala(felt - 22 * u, u)} klokke={klokke} rolig={rolig} />
        </View>
        <View style={[kolonneStil, { position: 'absolute', top: safe.top + 5 * u }]}>{topprad(true)}</View>
      </View>
      <View style={[kolonneStil, { flexGrow: 1, paddingTop: 7 * u, paddingBottom: Math.max(safe.bottom + 2 * u, 5 * u) }]}>
        <Text accessibilityRole="header" maxFontSizeMultiplier={MAKS_TEKST} style={{ fontFamily: fonts.extrabold, fontSize: 8.5 * u, lineHeight: 8.5 * u * 1.08, letterSpacing: -0.05 * 8.5 * u, color: blekk }}>{lines.join(' ')}</Text>
        <Text style={{ fontFamily: fonts.regular, fontSize: Math.max(15, 3.7 * u), lineHeight: Math.max(15, 3.7 * u) * 1.45, color: dempet, marginVertical: 3 * u }}>{beskrivelse}</Text>
        <View style={{ flexGrow: 1, minHeight: 4 * u }} />
        {draKnapp}
        {andre}
        {demoLenke}
      </View>
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: lys ? ark : natt }}>
      {!lys && <LinearGradient colors={[natt, scene, natt]} locations={[0, 0.65, 1]} start={{ x: 0.41, y: 0 }} end={{ x: 0.59, y: 1 }} style={StyleSheet.absoluteFill} />}
      {!lys && <Lys klokke={klokke} rolig={rolig} />}
      <StatusBar barStyle="light-content" />
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, paddingLeft: safe.left, paddingRight: safe.right }}>
          {lys ? lyst : morkt}
        </ScrollView>
    </View>
  );
}
