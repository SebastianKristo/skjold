import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { FJÆR, forsinkelse, KURVE, LISTE, ut, VARIGHET } from './logikk/bevegelse';
import { colors } from './theme';

// Animasjonene i Skjold Kontor, med de felles verdiene fra src/logikk/bevegelse.ts (se docs/bevegelse.md).
// Bare transform og opasitet animeres, og alt går på native driver (UI-tråden), så lister tegnes ikke på nytt per frame.
// «Reduser bevegelse» på: ingen flytting eller skalering, bare en kort toning.

export { FJÆR, VARIGHET, ut } from './logikk/bevegelse';

/** Kurvene: inn (decelerate) for det som kommer, ut (accelerate) for det som går. */
export const INN = Easing.bezier(...KURVE.inn);
export const UT = Easing.bezier(...KURVE.ut);

// ---------- «Reduser bevegelse» ----------
let redusert = false;
const lyttere = new Set<() => void>();
const sett = (v: boolean) => { if (v !== redusert) { redusert = v; lyttere.forEach((l) => l()); } };
try {
  void AccessibilityInfo.isReduceMotionEnabled().then(sett).catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', sett);
} catch { /* web uten støtte: full bevegelse */ }

/** Sant når «Reduser bevegelse» er på (lest én gang og fulgt etterpå). Til bruk utenfor komponenter. */
export const reduserBevegelse = () => redusert;
/** Sant når «Reduser bevegelse» er på. Tegner på nytt når innstillingen endres. */
export const useReduserBevegelse = () => useSyncExternalStore((l) => { lyttere.add(l); return () => { lyttere.delete(l); }; }, () => redusert, () => redusert);

/** Fjæren til Animated.spring, med farten fra fingeren (punkter per ms). */
export const fjær = (toValue: number, velocity = 0) => ({ toValue, velocity, ...FJÆR, useNativeDriver: true, overshootClamping: false, restDisplacementThreshold: 0.5, restSpeedThreshold: 0.5 });

/** Inn med decelerate-kurven. */
export const tonInn = (v: Animated.Value, varighet: number = VARIGHET.middels, toValue = 1) =>
  Animated.timing(v, { toValue, duration: reduserBevegelse() ? VARIGHET.kort : varighet, easing: INN, useNativeDriver: true });
/** Ut med accelerate-kurven (ca. 70 % av inn). */
export const tonUt = (v: Animated.Value, inn: number = VARIGHET.middels, toValue = 0) =>
  Animated.timing(v, { toValue, duration: reduserBevegelse() ? VARIGHET.kort : ut(inn), easing: UT, useNativeDriver: true });

/**
 * Hold på det siste som ble vist en stund etter at det er borte (`null`), så det kan animeres ut før det fjernes.
 * Gir verdien som skal tegnes, og om den er på vei ut.
 */
export function useBeholdt<T>(verdi: T | null | undefined | false, ms: number): [T | null, boolean] {
  const [sist, setSist] = useState<T | null>(verdi || null);
  useEffect(() => {
    if (verdi) { setSist(verdi); return; }
    const t = setTimeout(() => setSist(null), reduserBevegelse() ? VARIGHET.kort : ms);
    return () => clearTimeout(t);
  }, [verdi, ms]);
  if (verdi) return [verdi, false];
  return [sist, sist !== null];
}

/**
 * Toner barna inn og ut (og fjerner dem når de er borte). `løft`: glir også litt opp når de kommer.
 * Brukes til lag som kommer og går (ventingen, formatlinja, dialogene).
 */
export function Toning({ vis, children, style, pointerEvents = 'box-none', varighet = VARIGHET.middels, løft = 0 }: {
  vis: boolean; children: ReactNode; style?: StyleProp<ViewStyle>; pointerEvents?: 'box-none' | 'none' | 'auto'; varighet?: number; løft?: number;
}) {
  const v = useRef(new Animated.Value(vis ? 1 : 0)).current;
  const [med, setMed] = useState(vis);
  const reduser = useReduserBevegelse();
  useEffect(() => {
    if (vis) { setMed(true); tonInn(v, varighet).start(); return; }
    tonUt(v, varighet).start(({ finished }) => { if (finished) setMed(false); });
  }, [vis]);
  if (!med) return null;
  const flytt = løft && !reduser ? [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [løft, 0] }) }] : [];
  return (
    <Animated.View pointerEvents={vis ? pointerEvents : 'none'} style={[style, { opacity: v, transform: flytt }]}>
      {children}
    </Animated.View>
  );
}

/** Ett element i en liste som toner inn og glir 7 punkter opp, litt etter det forrige (nr. `i`). */
export function TonInn({ i = 0, children, style, avstand = LISTE.avstand }: { i?: number; children: ReactNode; style?: StyleProp<ViewStyle>; avstand?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduser = useReduserBevegelse();
  useEffect(() => {
    Animated.sequence([Animated.delay(reduser ? 0 : forsinkelse(i)), tonInn(v, VARIGHET.middels)]).start();
  }, []);
  const flytt = reduser || !avstand ? [] : [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [avstand, 0] }) }];
  return <Animated.View style={[style, { opacity: v, transform: flytt }]}>{children}</Animated.View>;
}

/** Myk puls (0,45 ↔ 1) for skjeletter. Stille med «Reduser bevegelse». */
function usePuls() {
  const v = useRef(new Animated.Value(1)).current;
  const reduser = useReduserBevegelse();
  useEffect(() => {
    if (reduser) { v.setValue(0.7); return; }
    const løkke = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 0.45, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]));
    løkke.start();
    return () => løkke.stop();
  }, [reduser]);
  return v;
}

/** Skjelettet av fillista mens den lastes: rader med ikon, navn og dato som puster svakt (samme høyde som radene). */
export function Skjelett({ rader = 5 }: { rader?: number }) {
  const puls = usePuls();
  const flate = colors.card3;
  return (
    <View accessibilityLabel="Laster" accessibilityRole="progressbar" style={{ borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
      <Animated.View style={{ opacity: puls }}>
        {Array.from({ length: rader }, (_, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 62, borderBottomWidth: i < rader - 1 ? StyleSheet.hairlineWidth : 0, borderBottomColor: colors.line }}>
            <View style={{ width: 32, height: 40, borderRadius: 6, backgroundColor: flate }} />
            <View style={{ flex: 1, gap: 7 }}>
              <View style={{ height: 12, width: `${62 - (i % 3) * 12}%`, borderRadius: 6, backgroundColor: flate }} />
              <View style={{ height: 9, width: '34%', borderRadius: 5, backgroundColor: flate }} />
            </View>
            <View style={{ height: 9, width: 44, borderRadius: 5, backgroundColor: flate }} />
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

/**
 * Innhold som byttes ut (en underside, fanene i stedet for verktøyene): toner inn og glir 24 punkter sidelengs fra
 * `retning` (1: fra høyre, -1: fra venstre, 0: bare toning). Gi den en ny `key` for hvert bytte.
 */
export function Glid({ retning = 1, stille, children, style }: { retning?: number; stille?: boolean; children: ReactNode; style?: StyleProp<ViewStyle> }) {
  // `stille`: står bare der (første gang noe vises).
  const v = useRef(new Animated.Value(stille ? 1 : 0)).current;
  const reduser = useReduserBevegelse();
  useEffect(() => { if (!stille) tonInn(v, VARIGHET.middels).start(); }, []);
  const flytt = reduser || !retning ? [] : [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [24 * retning, 0] }) }];
  return <Animated.View style={[style, { opacity: v, transform: flytt }]}>{children}</Animated.View>;
}

/**
 * Den valgte flaten i en segmentert velger, som glir til det valgte segmentet i stedet for å hoppe. Legg den først
 * i velgeren (som har `position: relative`); segmentene må være like brede (flex: 1). `innrykk` er velgerens padding.
 */
export function Glidepille({ antall, valgt, innrykk, farge, rund }: { antall: number; valgt: number; innrykk: number; farge: string; rund: number }) {
  const [bredde, setBredde] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const første = useRef(true);
  const segment = antall > 0 ? bredde / antall : 0;
  useEffect(() => {
    if (!segment || valgt < 0) return;
    if (første.current) { første.current = false; x.setValue(valgt * segment); return; }
    tonInn(x, VARIGHET.middels, valgt * segment).start();
  }, [valgt, segment]);
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: innrykk, right: innrykk, top: innrykk, bottom: innrykk }}
      onLayout={(e) => setBredde(e.nativeEvent.layout.width)}>
      {segment && valgt >= 0 ? (
        <Animated.View style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: segment, borderRadius: rund, backgroundColor: farge, transform: [{ translateX: x }] }} />
      ) : null}
    </View>
  );
}
