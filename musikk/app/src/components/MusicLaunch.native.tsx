import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, useColorScheme, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import Animated, { cancelAnimation, Easing, ReduceMotion, useFrameCallback, useAnimatedStyle,
  useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Defs, Path, RadialGradient, Stop, SvgXml } from 'react-native-svg';
import { MUSIC_START } from '../logos';
import { oppstart } from '../oppstart';
import { glod, INN, myk, plassering, ROLIG_UT, skala, tekst, UT } from '../startanimasjon';
import { bredde, musikk, skjold } from '../starttekst';

const lineær = { easing: Easing.linear, reduceMotion: ReduceMotion.Never };
const aksent = '#ff6b5a';

function Lag({ i, ms }: { i: number; ms: SharedValue<number> }) {
  const stil = useAnimatedStyle(() => plassering(ms.value, i));
  return <Animated.View style={[StyleSheet.absoluteFill, stil]}>
    <SvgXml width={136} height={136} xml={'<svg viewBox="0 0 100 100">' + MUSIC_START[i] + '</svg>'} />
  </Animated.View>;
}

export function MusicLaunch() {
  const [synlig, vis] = useState(() => !oppstart.ferdig());
  const ferdig = useCallback(() => { oppstart.meldFerdig(); vis(false); }, []);
  return synlig ? <Start ferdig={ferdig} /> : null;
}

function Start({ ferdig }: { ferdig: () => void }) {
  const mørk = useColorScheme() === 'dark';
  const rolig = useReducedMotion();
  const ms = useSharedValue(rolig ? INN : 0);
  const ut = useSharedValue(0);
  const klar = useSharedValue(false);
  const montert = useSharedValue(false);
  const starttid = useSharedValue(-1);
  const ferdigmeldt = useSharedValue(false);
  const førsteBilde = useSharedValue(-1);

  useEffect(() => {
    const meld = () => { klar.value = true; };
    const avmeld = oppstart.abonner(meld);
    if (oppstart.klar()) meld();
    const frist = setTimeout(meld, 5000);
    return () => {
      avmeld();
      clearTimeout(frist);
      cancelAnimation(ms);
      cancelAnimation(ut);
    };
  }, [klar, ms, ut]);

  const start = useCallback(() => {
    if (montert.value) return;
    SplashScreen.hide();
    montert.value = true;
  }, [montert]);

  // Første montering av navigasjonen kan blokkere flere bilder. Hold da
  // systemets første motiv i ro, så pilen og bølgene ikke hoppes over.
  useFrameCallback(({ timestamp, timeSincePreviousFrame }) => {
    if (!montert.value || !klar.value || ferdigmeldt.value) return;
    if (starttid.value < 0) {
      if (førsteBilde.value < 0) førsteBilde.value = timestamp;
      if (timestamp - førsteBilde.value < 120 && (timeSincePreviousFrame === null || timeSincePreviousFrame > 34)) return;
      starttid.value = timestamp;
    }
    const tid = timestamp - starttid.value;
    if (!rolig && tid < INN) {
      ms.value = tid;
      return;
    }
    ms.value = INN;
    ferdigmeldt.value = true;
    ut.value = withTiming(1, { ...lineær, duration: rolig ? ROLIG_UT : UT }, ok => {
      if (ok) scheduleOnRN(ferdig);
    });
  });
  const scene = useAnimatedStyle(() => ({ opacity: 1 - myk(ut.value) }));
  const merke = useAnimatedStyle(() => ({ transform: [{ scale: rolig ? 1 : skala(ms.value, ut.value) }] }));
  const navn = useAnimatedStyle(() => {
    const p = tekst(ms.value);
    return { opacity: p, transform: [{ translateY: 9 * (1 - p) }] };
  });
  const blekk = mørk ? '#ffffff' : '#151519';
  return <Animated.View onLayout={start} testID="skjold-launch" accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, {
      backgroundColor: mørk ? '#0c0c0e' : '#ffffff', alignItems: 'center', justifyContent: 'center',
      overflow: 'hidden', zIndex: 10000,
    }, scene]}>
    <View style={{ width: 380, height: 380, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={380} height={380} style={StyleSheet.absoluteFill}>
        <Defs><RadialGradient id="lys" cx="50%" cy="50%" rx="50%" ry="50%">
          {glod.map((v, i) => <Stop key={i} offset={i / 100} stopColor={aksent} stopOpacity={v * (mørk ? .18 : .12)} />)}
        </RadialGradient></Defs>
        <Circle cx={190} cy={190} r={190} fill="url(#lys)" />
      </Svg>
      <Animated.View style={[{ width: 136, height: 136 }, merke]}>
        {MUSIC_START.map((_, i) => <Lag key={i} i={i} ms={ms} />)}
      </Animated.View>
      <Animated.View accessible accessibilityLabel="Skjold Musikk" style={[{ position: 'absolute', top: 270 }, navn]}>
        <Svg width={bredde} height={23}>
          <Path d={skjold} fill={blekk} stroke={blekk} strokeWidth={.5} />
          <Path d={musikk} fill={aksent} stroke={aksent} strokeWidth={.5} />
        </Svg>
      </Animated.View>
    </View>
  </Animated.View>;
}
