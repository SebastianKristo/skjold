import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Modal, PanResponder, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FJAER, KURVE_INN, KURVE_UT, NATIVE, VARIGHET } from '../bevegelse';
import { skalLukke, sveipRetning } from '../sveip';
import { Glass } from './Glass';
import { Pressable } from './Trykk';

// Ark som glir opp fra bunnen (f.eks. «+» på Bilder-skjermen). Glass med håndtak øverst og runde hjørner øverst,
// mørk bakgrunn bak som lukker ved trykk, dra ned for å lukke, og tilbakeknappen på Android lukker.
// Glasset er Liquid Glass på iOS 26, ellers uskarphet (se Glass.tsx).
//
// `children` får `lukk(etter?)`: arket glir ned og forsvinner helt før `etter` kjøres. Det er viktig når handlingen
// åpner en dialog (som «Nytt album»): iOS viser ikke en ny modal mens en annen er på vei ut.

const INN_MS = VARIGHET.lang;
const UT_MS = VARIGHET.langUt;
const native = NATIVE;

export function Ark({ apen, onLukk, etikett, children, lag = false }: {
  apen: boolean;
  /**
   * Tegn arket som et lag i skjermen i stedet for <Modal>. Brukes inne i en modal skjerm (bildevisningen på iOS),
   * der iOS ikke viser en ny modal (se Dialog.tsx).
   */
  lag?: boolean;
  onLukk: () => void;
  /** Leses av skjermleseren, f.eks. «Legg til». */
  etikett: string;
  children: (lukk: (etter?: () => void) => void) => ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [vis, setVisState] = useState(false);
  const visRef = useRef(false);
  const setVis = (v: boolean) => { visRef.current = v; setVisState(v); };
  const inn = useRef(new Animated.Value(0)).current;
  const dra = useRef(new Animated.Value(0)).current;
  const hoyde = useRef(420);
  const [malt, setMalt] = useState(420);
  const lukker = useRef(false);
  const etter = useRef<(() => void) | undefined>(undefined);
  const ferdigRef = useRef<() => void>(() => undefined);
  const onLukkRef = useRef(onLukk);
  onLukkRef.current = onLukk;

  // Ferdig lukket: si fra til forelderen, og kjør handlingen. Bare én gang per lukking.
  const ferdig = () => {
    if (!lukker.current) return;
    lukker.current = false;
    const f = etter.current;
    etter.current = undefined;
    onLukkRef.current();
    f?.();
  };
  ferdigRef.current = ferdig;

  const lukk = (f?: () => void) => {
    if (lukker.current) return;
    lukker.current = true;
    etter.current = f;
    Animated.timing(inn, { toValue: 0, duration: UT_MS, easing: KURVE_UT, useNativeDriver: native }).start(() => {
      setVis(false);
      // iOS melder fra med onDismiss når modalen er borte. Reserve i tilfelle den ikke kommer.
      setTimeout(() => ferdigRef.current(), Platform.OS === 'ios' && !lag ? 450 : 0);
    });
  };
  const lukkRef = useRef(lukk);
  lukkRef.current = lukk;

  useEffect(() => {
    if (apen && !visRef.current) {
      lukker.current = false;
      dra.setValue(0);
      inn.setValue(0);
      setVis(true);
      Animated.timing(inn, { toValue: 1, duration: INN_MS, easing: KURVE_INN, useNativeDriver: native }).start();
    } else if (!apen && visRef.current) {
      lukk();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apen]);

  // Dra ned for å lukke. Lages én gang; leser høyden og lukk fra ref-ene.
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => sveipRetning(g.dx, g.dy) === 'ned',
    onPanResponderMove: (_, g) => dra.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_, g) => {
      if (skalLukke(Math.max(0, g.dy), g.vy, hoyde.current)) lukkRef.current();
      else Animated.spring(dra, { toValue: 0, velocity: g.vy, ...FJAER, useNativeDriver: native }).start();
    },
    onPanResponderTerminate: () => Animated.spring(dra, { toValue: 0, ...FJAER, useNativeDriver: native }).start(),
  })).current;

  const maal = (e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    hoyde.current = h;
    setMalt((m) => (Math.abs(m - h) < 1 ? m : h));
  };

  const glid = Animated.add(inn.interpolate({ inputRange: [0, 1], outputRange: [malt + 40, 0] }), dra);

  // Tilbakeknappen på Android lukker også når arket er et lag (en <Modal> gjør det med onRequestClose).
  useEffect(() => {
    if (!lag || !vis || Platform.OS !== 'android') return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { lukkRef.current(); return true; });
    return () => h.remove();
  }, [lag, vis]);


  const innhold = (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, s.bak, { opacity: inn }]}>
        <Pressable style={StyleSheet.absoluteFill} trykk={false} haptikk={false} onPress={() => lukk()} accessibilityRole="button" accessibilityLabel="Lukk" />
      </Animated.View>
      <View style={[s.plass, Platform.OS === 'android' && { paddingHorizontal: 0 }]} pointerEvents="box-none">
        <Animated.View style={[s.bredde, { transform: [{ translateY: glid }] }]} onLayout={maal} {...pan.panHandlers}>
          <ArkFlate bunn={insets.bottom + 12}>
            <View accessibilityViewIsModal accessibilityLabel={etikett}>
              <View style={s.grepPlass}><View style={s.grep} /></View>
              {children(lukk)}
            </View>
          </ArkFlate>
        </Animated.View>
      </View>
    </>
  );

  if (lag) {
    if (!vis) return null;
    return <View style={s.lag}>{innhold}</View>;
  }
  return (
    <Modal
      transparent
      visible={vis}
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => lukk()}
      onDismiss={() => ferdigRef.current()}
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}
    >
      {innhold}
    </Modal>
  );
}

function ArkFlate({ bunn, children }: { bunn: number; children: ReactNode }) {
  const style = [s.ark, { paddingBottom: bunn }];
  if (Platform.OS === 'android') {
    return <View style={[style, { backgroundColor: '#282629', borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' }]}>{children}</View>;
  }
  return <Glass strong radius={28} style={style}>{children}</Glass>;
}

const s = StyleSheet.create({
  bak: { backgroundColor: 'rgba(7,7,8,0.55)' },
  lag: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 200, elevation: 200 },
  plass: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', paddingHorizontal: 8 },
  bredde: { width: '100%', maxWidth: 560 },
  ark: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0, paddingTop: 8 },
  grepPlass: { alignItems: 'center', paddingTop: 2, paddingBottom: 10 },
  grep: { width: 40, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.28)' },
});
