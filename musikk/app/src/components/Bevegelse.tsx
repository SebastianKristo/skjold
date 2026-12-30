import { lagStil, useFarger } from '../tema';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { DUR, FJAER, KURVE, NATIVE, fart, fjaer, gummi, reduceMotion, useReduceMotion } from '../motion';
import { gestureTick, select, success, warning } from '../haptics';
import { Icon, type IconName } from './Icon';
import { T } from './ui';

// Små byggeklosser for bevegelse: rader som toner inn, skjeletter mens noe lastes, og sveip på rader.

/**
 * Toner inn og glir 8 pt opp første gang den vises. `i` gir en liten forsinkelse (25 ms per element),
 * og bare de første 8 venter, så lange lister ikke henger etter.
 */
export function Inn({ i = 0, av, children, style }: { i?: number; /** Vis med en gang (samme omslag, så raden ikke monteres på nytt). */ av?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(av ? 1 : 0)).current;
  const rolig = useReduceMotion();
  useEffect(() => {
    if (av) return;
    const a = Animated.timing(v, { toValue: 1, duration: rolig ? DUR.kort : DUR.middels, delay: Math.min(i, 8) * 25, easing: KURVE.inn, useNativeDriver: NATIVE });
    a.start();
    return () => a.stop();
    // Bare ved første visning.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Animated.View style={[style, { opacity: v, transform: rolig ? [] : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// Én felles puls for alle skjelettene (ikke én animasjon per flate).
const puls = new Animated.Value(0);
let brukere = 0;
let løkke: Animated.CompositeAnimation | null = null;
function startPuls() {
  brukere++;
  if (løkke) return;
  løkke = Animated.loop(Animated.sequence([
    Animated.timing(puls, { toValue: 1, duration: 700, easing: KURVE.inn, useNativeDriver: NATIVE }),
    Animated.timing(puls, { toValue: 0, duration: 700, easing: KURVE.inn, useNativeDriver: NATIVE }),
  ]));
  løkke.start();
}
function stoppPuls() {
  brukere = Math.max(0, brukere - 1);
  if (!brukere && løkke) { løkke.stop(); løkke = null; puls.setValue(0); }
}

/** Grå flate som puster mykt mens innholdet lastes (i stedet for en spinner der formen er kjent). */
export function Skjelett({ style }: { style?: StyleProp<ViewStyle> }) {
  const colors = useFarger();
  const rolig = useReduceMotion();
  useEffect(() => {
    if (rolig) return;
    startPuls();
    return stoppPuls;
  }, [rolig]);
  return <Animated.View style={[{ backgroundColor: colors.surface3, borderRadius: 8 }, style, { opacity: rolig ? 0.7 : puls.interpolate({ inputRange: [0, 1], outputRange: [0.5, 0.9] }) }]} />;
}

/** Skjelett for en liste med sanger (omslag, tittel, artist). Vises etter 120 ms, så raske svar ikke blinker. */
export function SkjelettRader({ antall = 8, omslag = true }: { antall?: number; omslag?: boolean }) {
  const sk = useSkStil();
  return (
    <Forsinket>
      <View accessibilityLabel="Laster" accessibilityRole="progressbar">
        {Array.from({ length: antall }, (_, i) => (
          <View key={i} style={sk.rad}>
            {omslag ? <Skjelett style={{ width: 48, height: 48 }} /> : <Skjelett style={{ width: 20, height: 12, borderRadius: 4 }} />}
            <View style={{ flex: 1, gap: 8 }}>
              <Skjelett style={{ height: 12, width: `${62 - (i % 3) * 12}%`, borderRadius: 4 }} />
              <Skjelett style={{ height: 10, width: `${38 - (i % 2) * 8}%`, borderRadius: 4 }} />
            </View>
          </View>
        ))}
      </View>
    </Forsinket>
  );
}

/** Skjelett for et rutenett med omslag (album eller artister). */
export function SkjelettRutenett({ kolonner, flis, rund, gap = 12 }: { kolonner: number; flis: number; rund?: boolean; gap?: number }) {
  return (
    <Forsinket>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} accessibilityLabel="Laster" accessibilityRole="progressbar">
        {Array.from({ length: kolonner * 3 }, (_, i) => (
          <View key={i} style={{ width: flis, gap: 6, alignItems: rund ? 'center' : 'flex-start' }}>
            <Skjelett style={{ width: flis, height: flis, borderRadius: rund ? flis / 2 : 8 }} />
            <Skjelett style={{ height: 11, width: '70%', borderRadius: 4 }} />
            <Skjelett style={{ height: 9, width: '45%', borderRadius: 4, marginBottom: 12 }} />
          </View>
        ))}
      </View>
    </Forsinket>
  );
}

/** Viser innholdet først etter en kort pause og toner det inn (ingen blink når svaret kommer fort). */
export function Forsinket({ ms = 120, children }: { ms?: number; children: ReactNode }) {
  const [vis, setVis] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setVis(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return vis ? <Inn>{children}</Inn> : null;
}

export type SveipHandling = {
  ikon: IconName; tekst: string; farge: string; gjør: () => void;
  /** Raden glir helt ut før handlingen (f.eks. «Fjern»). Gir advarsels-dunk i stedet for suksess. */
  bort?: boolean;
};

const TERSKEL = 84;
/**
 * Sveip på en rad (bare iPhone/iPad og Android): følger fingeren 1:1, gir motstand forbi terskelen,
 * og fjærer tilbake når du slipper. Utløses når du drar langt nok eller fort nok.
 * Android gir ett klikk idet handlingen blir tilgjengelig, også ved korte kast.
 */
export function Sveip({ hoyre, venstre, av, children }: { hoyre?: SveipHandling; venstre?: SveipHandling; av?: boolean; children: ReactNode }) {
  const sk = useSkStil();
  const colors = useFarger();
  const x = useRef(new Animated.Value(0)).current;
  const forbi = useRef(false);
  const [retning, setRetning] = useState<0 | 1 | -1>(0);
  const h = useRef({ hoyre, venstre });
  h.current = { hoyre, venstre };
  const pan = useMemo(
    () =>
      PanResponder.create({
        // Bare tydelig sidelengs bevegelse: loddrett rulling og trykk går som før.
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.8 && Boolean(g.dx > 0 ? h.current.hoyre : h.current.venstre),
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: (_e, g) => { forbi.current = false; setRetning(g.dx > 0 ? 1 : -1); },
        onPanResponderMove: (_e, g) => {
          const lov = g.dx > 0 ? h.current.hoyre : h.current.venstre;
          if (!lov) { x.setValue(gummi(g.dx, 24)); return; }
          const a = Math.abs(g.dx);
          // 1:1 til terskelen, så motstand.
          x.setValue(a <= TERSKEL ? g.dx : Math.sign(g.dx) * (TERSKEL + gummi(a - TERSKEL, 80)));
          const nå = a > TERSKEL;
          if (Platform.OS === 'android') {
            if (nå && !forbi.current) { forbi.current = true; gestureTick(); }
          } else if (nå !== forbi.current) { forbi.current = nå; select(); }
          setRetning((r) => (r === (g.dx > 0 ? 1 : -1) ? r : g.dx > 0 ? 1 : -1));
        },
        onPanResponderRelease: (_e, g) => {
          const lov = g.dx > 0 ? h.current.hoyre : h.current.venstre;
          const fort = Math.abs(g.vx) > 0.9 && Math.abs(g.dx) > 40 && Math.sign(g.vx) === Math.sign(g.dx);
          if (lov && (Math.abs(g.dx) > TERSKEL || fort)) {
            if (Platform.OS === 'android' && !forbi.current) gestureTick();
            if (lov.bort) {
              if (Platform.OS !== 'android') warning();
              // Ut av skjermen i samme retning og fart, så tas den bort (naboene glir på plass).
              fjaer(x, Math.sign(g.dx) * 520, fart(g.vx), { ...FJAER.slipp, damping: 40 }).start(() => lov.gjør());
              return;
            }
            if (Platform.OS !== 'android') success();
            lov.gjør();
          }
          fjaer(x, 0, fart(g.vx), FJAER.slipp).start(() => setRetning(0));
        },
        onPanResponderTerminate: () => fjaer(x, 0).start(() => setRetning(0)),
      }),
    [x],
  );
  if (av || Platform.OS === 'web' || (!hoyre && !venstre)) return <>{children}</>;
  const hvem = retning > 0 ? hoyre : retning < 0 ? venstre : undefined;
  const synlig = x.interpolate({ inputRange: [-TERSKEL, -24, 0, 24, TERSKEL], outputRange: [1, 0.35, 0, 0.35, 1], extrapolate: 'clamp' });
  const skala = reduceMotion() ? 1 : x.interpolate({ inputRange: [-TERSKEL - 1, -TERSKEL, -24, 0, 24, TERSKEL, TERSKEL + 1], outputRange: [1.12, 1.12, 0.8, 0.8, 0.8, 1.12, 1.12], extrapolate: 'clamp' });
  return (
    <View>
      {hvem?.bort ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sk.fjernFelt, {
          alignItems: retning > 0 ? 'flex-start' : 'flex-end', opacity: synlig,
        }]}>
          <Animated.View style={[sk.fjern, { transform: [{ translateX: x.interpolate({
            inputRange: [-TERSKEL, 0, TERSKEL], outputRange: [0, -retning * TERSKEL, 0], extrapolate: 'clamp',
          }) }] }]}>
            <Icon name={hvem.ikon} size={17} color={colors.onDangerSurface} />
            <T size={12} weight="bold" numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1 }} color={colors.onDangerSurface}>{hvem.tekst}</T>
          </Animated.View>
        </Animated.View>
      ) : hvem ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, sk.bak, { backgroundColor: hvem.farge, opacity: synlig, justifyContent: retning > 0 ? 'flex-start' : 'flex-end' }]}>
          <Animated.View style={{ alignItems: 'center', gap: 2, transform: [{ scale: skala }] }}>
            <Icon name={hvem.ikon} size={22} color="#0B0B0C" />
            <T size={11} weight="bold" color="#0B0B0C">{hvem.tekst}</T>
          </Animated.View>
        </Animated.View>
      ) : null}
      <Animated.View {...pan.panHandlers} style={{ backgroundColor: retning && !hvem?.bort ? colors.bg : undefined, transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

const useSkStil = lagStil(colors => StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 62 },
  fjernFelt: { justifyContent: 'center', overflow: 'hidden' },
  fjern: { width: TERSKEL - 4, height: 42, borderRadius: 21, backgroundColor: colors.dangerSurface,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 8 },
  bak: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 24 },
}));
