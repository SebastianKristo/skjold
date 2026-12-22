import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState, type ComponentType } from 'react';
import { Platform, StyleSheet, Text, useColorScheme, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { VARIGHET, UT, fase, myk, skala } from '../oppstart';

export type LogoProps = { tid: SharedValue<number>; redusert: boolean };
type Props = { navn: string; aksent: string; Logo: ComponentType<LogoProps> };

// Én gang per JS-oppstart, også når ruteren monterer roten på nytt.
let startet = false;

export function SkjoldOppstart({ navn, aksent, Logo }: Props) {
  const [vis, settVis] = useState(!startet);
  const [klar, settKlar] = useState(false);
  const mørk = useColorScheme() === 'dark';
  const redusert = useReducedMotion();
  const tid = useSharedValue(0);

  useEffect(() => {
    if (!klar || !vis) return;
    // Ruteren kan vente på pålogging. Vis første ferdige ramme med en gang.
    if (Platform.OS !== 'web') SplashScreen.hide();
    startet = true;
    tid.set(
      withTiming(
        VARIGHET,
        { duration: redusert ? 180 : VARIGHET, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
        (ferdig) => {
          if (ferdig) scheduleOnRN(settVis, false);
        },
      ),
    );
    return () => cancelAnimation(tid);
  }, [klar, vis, tid, redusert]);

  const flate = useAnimatedStyle(() => ({ opacity: 1 - myk(fase(tid.get(), redusert ? 0 : UT, VARIGHET)) }));
  const merke = useAnimatedStyle(() => ({ transform: [{ scale: redusert ? 1 : skala(tid.get()) }] }));
  const tittel = useAnimatedStyle(() => {
    const p = redusert ? 1 : myk(fase(tid.get(), 520, 830));
    return { opacity: p, transform: [{ translateY: 10 * (1 - p) }] };
  });

  if (!vis) return null;
  return (
    <Animated.View
      pointerEvents="none"
      aria-hidden
      onLayout={() => settKlar(true)}
      style={[StyleSheet.absoluteFill, styles.senter, { backgroundColor: mørk ? '#0C0C0E' : '#ffffff' }, flate]}
    >
      <View style={styles.senter}>
        <Animated.View style={[styles.senter, merke]}>
          <Svg width={286} height={286} style={{ position: 'absolute' }}>
            <Defs>
              <RadialGradient id="glod" cx="50%" cy="50%" r="50%">
                <Stop offset="0" stopColor={aksent} stopOpacity={mørk ? 0.19 : 0.14} />
                <Stop offset="1" stopColor={aksent} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Circle cx={143} cy={143} r={143} fill="url(#glod)" />
          </Svg>
          <Logo tid={tid} redusert={redusert} />
        </Animated.View>
        <Animated.Text style={[styles.tekst, { color: mørk ? '#f5f5f7' : '#19191c' }, tittel]}>
          SKJOLD <Text style={{ color: aksent }}>{navn}</Text>
        </Animated.Text>
      </View>
    </Animated.View>
  );
}
const styles = StyleSheet.create({
  senter: { alignItems: 'center', justifyContent: 'center' },
  tekst: { marginTop: 16, fontSize: 24, fontWeight: '800', letterSpacing: -0.7 },
});
