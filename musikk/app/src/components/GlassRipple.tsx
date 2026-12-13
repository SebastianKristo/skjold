import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Platform, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Pressable } from './Trykk';
import { Icon } from './Icon';
import { DUR, KURVE, NATIVE, useReduceMotion } from '../motion';

// Glass-ripple på store omslag: trykk = spill av / pause.
// En myk ring av hvitt glass (med en svak gyllen kjerne) brer seg ut fra der fingeren traff,
// og et lite spill- eller pauseikon i en glassbrikke toner inn og ut midt i bølgen.
// Med «Reduser bevegelse» vokser ingenting: omslaget får bare en kort, rolig toning og ikonet.
// Se docs/bevegelse.md.

/** Hvor lenge bølgen brer seg ut. */
const BOLGE = 620;
/** Glassbrikken med ikonet. */
const BRIKKE = 64;
/** Mykere enn KURVE.inn, så ringen glir ut i stedet for å smelle ut. */
const SPREDNING = Easing.bezier(0.25, 0.55, 0.3, 1);

type Props = {
  size: number;
  rounded: number;
  playing: boolean;
  onToggle: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

export function GlassRipple({ size, rounded, playing, onToggle, children, style }: Props) {
  const rolig = useReduceMotion();
  const bolge = useRef(new Animated.Value(0)).current;
  const kjerne = useRef(new Animated.Value(0)).current;
  const ikon = useRef(new Animated.Value(0)).current;
  const punkt = useRef<{ x: number; y: number } | null>(null);
  // Teller per trykk: et nytt trykk starter en ny bølge der fingeren er nå.
  const [trykk, setTrykk] = useState<{ n: number; x: number; y: number; vis: 'play' | 'pause' } | null>(null);

  const inn = useCallback((e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    punkt.current = Number.isFinite(locationX) && Number.isFinite(locationY) ? { x: locationX, y: locationY } : null;
  }, []);

  const klikk = useCallback(() => {
    // Ikonet viser det som skjer nå: spilte den, pauses den.
    const vis = playing ? 'pause' : 'play';
    const p = punkt.current;
    punkt.current = null;
    // Tastatur og skjermleser har ikke noe punkt: da kommer bølgen fra midten.
    const klem = (v: number) => Math.min(Math.max(v, 0), size);
    const x = p ? klem(p.x) : size / 2;
    const y = p ? klem(p.y) : size / 2;
    setTrykk((f) => ({ n: (f?.n ?? 0) + 1, x, y, vis }));

    onToggle();
  }, [onToggle, playing, size]);

  // Bølgen startes etter at laget er tegnet. Da overlever den at spilleren tegner seg på nytt
  // (tidslinja oppdateres hvert sekund, og spill/pause bytter ikon).
  const n = trykk?.n ?? 0;
  useEffect(() => {
    if (!n) return;
    for (const v of [bolge, kjerne, ikon]) { v.stopAnimation(); v.setValue(0); }
    if (rolig) {
      Animated.sequence([
        Animated.timing(ikon, { toValue: 1, duration: DUR.kort, useNativeDriver: NATIVE }),
        Animated.delay(320),
        Animated.timing(ikon, { toValue: 2, duration: DUR.middels, useNativeDriver: NATIVE }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(bolge, { toValue: 1, duration: BOLGE, easing: SPREDNING, useNativeDriver: NATIVE }),
        Animated.timing(kjerne, { toValue: 1, duration: BOLGE * 0.8, easing: SPREDNING, useNativeDriver: NATIVE }),
        Animated.sequence([
          Animated.timing(ikon, { toValue: 1, duration: DUR.toning, easing: KURVE.inn, useNativeDriver: NATIVE }),
          Animated.delay(260),
          Animated.timing(ikon, { toValue: 2, duration: DUR.middels, easing: KURVE.ut, useNativeDriver: NATIVE }),
        ]),
      ]).start();
    }
  }, [n]); // eslint-disable-line react-hooks/exhaustive-deps

  // Bølgen må nå det hjørnet som er lengst unna trykkpunktet.
  const x = trykk?.x ?? size / 2;
  const y = trykk?.y ?? size / 2;
  const radius = Math.hypot(Math.max(x, size - x), Math.max(y, size - y)) + 8;
  const d = radius * 2;
  // Ikonet står i bølgens midte, men holdes helt inne på omslaget.
  const ix = Math.min(Math.max(x, BRIKKE / 2 + 10), size - BRIKKE / 2 - 10);
  const iy = Math.min(Math.max(y, BRIKKE / 2 + 10), size - BRIKKE / 2 - 10);

  // Interpolasjonene lages én gang. Nye noder ved hver tegning ville koblet fra verdiene og stoppet bølgen.
  const a = useMemo(() => ({
    ringSkala: bolge.interpolate({ inputRange: [0, 1], outputRange: [0.06, 1] }),
    ringLys: bolge.interpolate({ inputRange: [0, 0.12, 1], outputRange: [0, 1, 0] }),
    kjerneSkala: kjerne.interpolate({ inputRange: [0, 1], outputRange: [0.04, 0.62] }),
    kjerneLys: kjerne.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
    ikonLys: ikon.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 1, 0] }),
    ikonSkala: ikon.interpolate({ inputRange: [0, 1, 2], outputRange: rolig ? [1, 1, 1] : [0.82, 1, 1.08] }),
    roligLys: ikon.interpolate({ inputRange: [0, 1, 2], outputRange: [0, 0.9, 0] }),
  }), [bolge, ikon, kjerne, rolig]);

  return (
    <Pressable
      trykk={false}
      haptikk
      onPressIn={inn}
      onPress={klikk}
      style={[Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null, style]}
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Pause' : 'Spill av'}
      accessibilityHint="Trykk på omslaget for å spille av eller pause"
    >
      {children}
      {trykk ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: rounded, overflow: 'hidden' }]}>
          {rolig ? (
            // Rolig: hele omslaget får et svakt glasslag som toner inn og ut, uten bevegelse.
            <Animated.View style={[StyleSheet.absoluteFill, s.roligLag, { opacity: a.roligLys }]} />
          ) : (
            <>
              {/* Glassringen: hvit, halvgjennomsiktig flate med lys kant, som brer seg ut. */}
              <Animated.View
                style={[s.ring, { width: d, height: d, borderRadius: radius, left: x - radius, top: y - radius, opacity: a.ringLys, transform: [{ scale: a.ringSkala }] }]}
              />
              {/* Gyllen kjerne som henger litt etter, så bølgen får dybde. */}
              <Animated.View
                style={[s.kjerne, { width: d, height: d, borderRadius: radius, left: x - radius, top: y - radius, opacity: a.kjerneLys, transform: [{ scale: a.kjerneSkala }] }]}
              />
            </>
          )}
          <Animated.View style={[s.brikke, { left: ix - BRIKKE / 2, top: iy - BRIKKE / 2, opacity: a.ikonLys, transform: [{ scale: a.ikonSkala }] }]}>
            <View style={s.brikkeGlans} />
            <Icon name={trykk.vis} size={26} color="#fff" />
          </Animated.View>
        </View>
      ) : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  ring: {
    position: 'absolute',
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  kjerne: {
    position: 'absolute',
    // Skjold-gull (colors.gold, #FFC247) med lav opasitet.
    backgroundColor: 'rgba(255,194,71,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,194,71,0.35)',
  },
  roligLag: { backgroundColor: 'rgba(255,255,255,0.08)' },
  brikke: {
    position: 'absolute',
    width: BRIKKE,
    height: BRIKKE,
    borderRadius: BRIKKE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(11,11,12,0.38)',
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: 'rgba(255,255,255,0.45)',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(14px) saturate(140%)', WebkitBackdropFilter: 'blur(14px) saturate(140%)' } as object) : null),
  },
  // Lys øverst i brikken, som på glass.
  brikkeGlans: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: BRIKKE / 2,
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
});
