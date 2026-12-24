// Innloggingen til Skjold Bilder etter Studio (Skjold-OS/Studio/Innlogging.html), bygget i React Native.
// Smale skjermer: omslag i appfargen øverst (tre bilder i vifte), så tilbakeknapp, trinnlinje, tittel og skjema.
// Brede skjermer: bildeflaten til venstre og skjemaet til høyre. Lyst og mørkt følger systemet.
// Bakgrunnen går helt ut bak statusfeltet og hjemindikatoren. Innholdet holder seg innenfor de trygge områdene.
// Målene og trinnene ligger i src/innlogging.ts (testet i test/innlogging.test.ts).
//
// Tastaturet: skjermen ligger i en KeyboardAvoidingView (padding, også på Android, der vinduet ikke alltid krymper
// med kant-til-kant-visning) og en ScrollView. Omslaget skjules mens tastaturet er oppe, og feltet du skriver i
// rulles opp over tastaturet.
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, Easing, Image, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StatusBar,
  StyleSheet, Text, TextInput, View, useColorScheme, useWindowDimensions, type TextInputProps, type TextStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BilderMark } from './Brand';
import { SkjoldKontoMerke } from './SkjoldLoginKnapp';
import { Pressable } from './Trykk';
import { autoTap } from '../haptikk';
import { VIFTE, innloggingMaal, kortAdresse, trinnTekst, type Trinn } from '../innlogging';
import { fonts } from '../theme';

/** Appfargen og scenefargen til Bilder i Studio. */
const FARGE = '#e0705a';
const SCENE = '#773536';
const SCENE_DYP = '#2f1c25';
const MAKS_TEKST = 1.6;

export interface STema {
  lys: boolean;
  bg: [string, string];
  tekst: string;
  dempet: string;
  svak: string;
  felt: string;
  feltKant: string;
  knapp: string;
  knappKant: string;
  hoved: string;
  hovedTekst: string;
  tilbake: string;
  tilbakeKant: string;
  prikk: string;
  prikkPaa: string;
  medalje: string;
  feil: string;
  flis: string;
  ok: string;
}

const LYS: STema = {
  lys: true, bg: ['#fffbf7', '#fffbf7'], tekst: '#17171b', dempet: '#615d66', svak: '#8b8791',
  felt: 'rgba(255,255,255,0.86)', feltKant: 'rgba(29,22,34,0.12)', knapp: 'rgba(255,255,255,0.72)', knappKant: 'rgba(34,34,34,0.10)',
  hoved: '#202127', hovedTekst: '#ffffff', tilbake: 'rgba(253,242,239,0.9)', tilbakeKant: 'rgba(22,22,34,0.08)',
  prikk: 'rgba(0,0,0,0.07)', prikkPaa: FARGE, medalje: '#f4c9bf', feil: '#9b2435', flis: 'rgba(136,136,136,0.07)', ok: '#2f8a52',
};
const MORK: STema = {
  lys: false, bg: ['#17171b', '#2b2021'], tekst: '#fafafa', dempet: '#bcbcc6', svak: '#8d8d98',
  felt: '#29292f', feltKant: 'rgba(255,255,255,0.08)', knapp: '#29292f', knappKant: 'rgba(255,255,255,0.08)',
  hoved: '#fafafa', hovedTekst: '#17171b', tilbake: 'rgba(255,255,255,0.06)', tilbakeKant: 'rgba(255,255,255,0.09)',
  prikk: 'rgba(255,255,255,0.13)', prikkPaa: FARGE, medalje: '#f4c9bf', feil: '#ffafa6', flis: 'rgba(136,136,136,0.10)', ok: '#7fc98f',
};

const TemaCtx = createContext<STema>(MORK);
export const useSTema = () => useContext(TemaCtx);

// ---------- ikoner (24 × 24, strek) ----------

const P = {
  back: 'M15 5l-7 7 7 7',
  mail: 'M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7',
  lock: 'M6 10.5h12a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM8 10.5V7.5a4 4 0 0 1 8 0v3',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.6 4.6-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM7.5 7h.01M7.5 17h.01',
  home: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  info: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM12 7.5v6M12 16.5h.01',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z',
  passkey: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 9.5-4.9M17.5 12a2.5 2.5 0 0 0-1 4.8V21l1.2 1 1.3-1.2-1-1 1-1-1-1a2.5 2.5 0 0 0-.5-4.8z',
  key: 'M14.5 4a5.5 5.5 0 1 1-4.9 8L3 18.5V21h3v-2h2v-2h2l1.6-1.6A5.5 5.5 0 0 1 14.5 4zM16 8h.01',
} as const;

export type SIkonNavn = keyof typeof P;

export function SIkon({ navn, size = 20, color, strek = 1.8 }: { navn: SIkonNavn; size?: number; color?: string; strek?: number }) {
  const t = useSTema();
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? t.dempet} strokeWidth={strek} strokeLinecap="round" strokeLinejoin="round">
      <Path d={P[navn]} />
    </Svg>
  );
}

// ---------- tekst ----------

type Vekt = 'regular' | 'medium' | 'semibold' | 'bold';
export function ST({ children, size = 15, vekt = 'regular', color, mono, style, linjer }: { children: ReactNode; size?: number; vekt?: Vekt; color?: string; mono?: boolean; style?: TextStyle | TextStyle[]; linjer?: number }) {
  const t = useSTema();
  return (
    <Text numberOfLines={linjer} maxFontSizeMultiplier={MAKS_TEKST}
      style={[{ fontFamily: mono ? fonts.mono : fonts[vekt], fontSize: size, color: color ?? t.tekst, includeFontPadding: false }, style as TextStyle]}>
      {children}
    </Text>
  );
}

// ---------- omslaget ----------

/** Tre bilder i vifte som svever rolig, som i Studio (320 × 110). Står stille med redusert bevegelse. */
function Vifte({ skala }: { skala: number }) {
  const rolig = useReducedMotion();
  const sving = useRef(VIFTE.map(() => new Animated.Value(0))).current;
  useEffect(() => {
    if (rolig) return;
    const lokker = sving.map((v) => Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 3000, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 0, duration: 3000, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
    ])));
    const ur = lokker.map((l, i) => setTimeout(() => l.start(), i * 450));
    return () => { ur.forEach(clearTimeout); lokker.forEach((l) => l.stop()); };
  }, [rolig, sving]);
  const kilder = [require('./Studio10.jpg'), require('./Studio11.jpg'), require('./Studio14.jpg')];
  const b = 80 * skala;
  const h = 81 * skala;
  return (
    <View style={{ width: 320 * skala, height: 110 * skala }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {VIFTE.map((v, i) => (
        <Animated.View key={i} style={{
          position: 'absolute', left: (120 + v.x) * skala, top: 17 * skala, width: b, height: h,
          transform: [
            { rotate: `${v.vinkel}deg` },
            { translateY: sving[i].interpolate({ inputRange: [0, 1], outputRange: [0, -5 * skala] }) },
            { rotate: sving[i].interpolate({ inputRange: [0, 1], outputRange: ['0deg', '3deg'] }) },
          ],
        }}>
          <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 6 * skala, padding: 4 * skala, paddingBottom: 12 * skala, shadowColor: '#000', shadowOpacity: 0.28, shadowRadius: 10, shadowOffset: { width: 0, height: 5 }, elevation: 5 }}>
            <Image source={kilder[i]} resizeMode="cover" style={{ flex: 1, width: '100%', borderRadius: 2 * skala }} />
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

/** Flaten i appfargen: mørk rødbrun mot dyp natt, varm glød nede til venstre og to tynne ringer. */
function Scene({ bredde, hoyde }: { bredde: number; hoyde: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={[SCENE, SCENE_DYP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <Svg width={bredde} height={hoyde} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="glod" cx="40%" cy="105%" rx="76%" ry="76%" gradientUnits="objectBoundingBox">
            <Stop offset="0" stopColor={FARGE} stopOpacity="1" />
            <Stop offset="1" stopColor={FARGE} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect width={bredde} height={hoyde} fill="url(#glod)" />
      </Svg>
      <View style={[s.ring, { left: -bredde * 0.25, right: -bredde * 0.25, top: hoyde * 0.2, bottom: -hoyde * 0.25, transform: [{ rotate: '-16deg' }] }]} />
      <View style={[s.ring, { left: -bredde * 0.2, right: -bredde * 0.2, top: hoyde * 0.1, bottom: -hoyde * 0.45, transform: [{ rotate: '19deg' }] }]} />
    </View>
  );
}

/** Appens merke og navn. Over omslaget ligger det i en mørk pille. */
function Identitet({ pille }: { pille: boolean }) {
  const t = useSTema();
  return (
    <View style={[s.identitet, pille && s.identitetPille]} accessibilityRole="header" accessibilityLabel="Skjold Bilder">
      <BilderMark size={pille ? 26 : 32} />
      <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.bold, fontSize: pille ? 17 : 21, letterSpacing: -0.8, color: pille ? '#fff' : t.tekst }}>Bilder</Text>
    </View>
  );
}

// ---------- skjermen ----------

type ViewRef = ComponentRef<typeof View>;
interface Rulling { vis: (felt: ViewRef | null) => void }
const RullingCtx = createContext<Rulling>({ vis: () => undefined });

/**
 * Hele innloggingsskjermen. `trinn` gir linja «Server · 1 av 2» og prikkene. `medalje` er det runde ikonet over
 * tittelen. Innholdet ruller, og ingenting havner bak tastaturet.
 */
export function InnloggingSkjerm({ tilbake, trinn, medalje, tittel, tekst, children }: {
  tilbake?: () => void;
  trinn?: Trinn | null;
  medalje?: SIkonNavn;
  tittel?: string;
  tekst?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  // Lyst eller mørkt følger systemet, også på web. Ingen egen bryter overstyrer.
  const lys = useColorScheme() === 'light';
  const t = lys ? LYS : MORK;
  const rolig = useReducedMotion();
  const [tastatur, setTastatur] = useState(false);
  const maal = innloggingMaal(width, height, fontScale, tastatur);
  const rull = useRef<ComponentRef<typeof ScrollView>>(null);
  const innhold = useRef<ViewRef>(null);
  const aktivt = useRef<ViewRef | null>(null);

  const visAktivt = () => {
    const felt = aktivt.current;
    const inni = innhold.current;
    if (!felt || !inni) return;
    // Rull så feltet står et stykke over tastaturet (det som er under, kan du rulle til selv).
    felt.measureLayout(inni, (_x: number, y: number) => rull.current?.scrollTo({ y: Math.max(0, y - 120), animated: true }), () => rull.current?.scrollToEnd({ animated: true }));
  };

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const vis = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const skjul = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(vis, () => { setTastatur(true); setTimeout(visAktivt, Platform.OS === 'ios' ? 300 : 120); });
    const b = Keyboard.addListener(skjul, () => setTastatur(false));
    return () => { a.remove(); b.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rulling = useMemo<Rulling>(() => ({
    vis: (felt) => {
      aktivt.current = felt;
      // Tastaturet er kanskje alt oppe (du bytter felt): rull med en gang.
      if (Keyboard.isVisible?.()) setTimeout(visAktivt, 60);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  // Hver side kommer mykt inn (220 ms), som i Studio. Ingen bevegelse når den er redusert.
  const inn = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (rolig) { inn.setValue(1); return; }
    inn.setValue(0);
    Animated.timing(inn, { toValue: 1, duration: 220, easing: Easing.out(Easing.ease), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [tittel, inn, rolig]);

  const side = (
    <Animated.View style={{ opacity: inn, transform: [{ translateY: inn.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
      {tilbake ? (
        <Pressable onPress={() => { autoTap(); tilbake(); }} accessibilityRole="button" accessibilityLabel="Tilbake" hitSlop={6}
          style={({ pressed }) => [s.tilbake, { backgroundColor: t.tilbake, borderColor: t.tilbakeKant }, pressed && { opacity: 0.7 }]}>
          <SIkon navn="back" size={19} color={t.tekst} strek={2.2} />
          <ST size={14} vekt="bold">Tilbake</ST>
        </Pressable>
      ) : null}
      {trinn ? (
        <>
          <ST size={12} vekt="bold" color={t.dempet} style={{ letterSpacing: 0.5, marginBottom: 10 }}>{trinnTekst(trinn)}</ST>
          <View style={s.prikker} accessibilityRole="progressbar" accessibilityLabel={`Trinn ${trinn.nr} av ${trinn.av}`} accessibilityValue={{ min: 0, max: trinn.av, now: trinn.nr }}>
            {Array.from({ length: trinn.av }, (_, i) => <View key={i} style={[s.prikk, { backgroundColor: i < trinn.nr ? t.prikkPaa : t.prikk }]} />)}
          </View>
        </>
      ) : null}
      {medalje ? (
        <View style={[s.medalje, { backgroundColor: t.medalje }]}><SIkon navn={medalje} size={32} color="#15141a" strek={2} /></View>
      ) : null}
      {tittel ? <ST vekt="bold" size={maal.delt ? 36 : 31} style={{ letterSpacing: -1.6, lineHeight: maal.delt ? 41 : 36 }}>{tittel}</ST> : null}
      {tekst ? <ST size={15} color={t.dempet} style={{ lineHeight: 23, marginTop: 10 }}>{tekst}</ST> : null}
      <View style={{ gap: 11, marginTop: tittel || tekst ? 20 : 0 }}>{children}</View>
    </Animated.View>
  );

  const bunn = insets.bottom + 28;
  const venstre = Math.max(insets.left, 0);
  const hoyre = Math.max(insets.right, 0);

  return (
    <TemaCtx.Provider value={t}>
      <View style={{ flex: 1, backgroundColor: t.bg[0] }}>
        <StatusBar barStyle={lys && (maal.delt || !maal.omslag) ? 'dark-content' : 'light-content'} />
        <LinearGradient colors={t.bg} locations={[0.45, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} pointerEvents="none" />
        <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1, flexDirection: maal.delt ? 'row' : 'column' }}>
          {maal.delt ? (
            <View style={{ width: width / 2, overflow: 'hidden', paddingTop: insets.top + 40, paddingBottom: insets.bottom + 32, paddingLeft: venstre + 36, paddingRight: 36, justifyContent: 'space-between' }}>
              <Scene bredde={width / 2} hoyde={height} />
              <View>
                <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: fonts.bold, color: '#fff', fontSize: Math.min(54, width * 0.05), letterSpacing: -2, lineHeight: Math.min(60, width * 0.056) }}>{'Dine minner\nsamlet'}</Text>
                <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.regular, color: 'rgba(255,255,255,0.82)', fontSize: 16, lineHeight: 24, marginTop: 14, maxWidth: 380 }}>Finn igjen favorittene dine og ta vare på originalene.</Text>
              </View>
              <View style={{ alignItems: 'center' }}><Vifte skala={Math.min((width / 2 - 72) / 320, (height * 0.42) / 110, 1.7)} /></View>
            </View>
          ) : null}
          <ScrollView
            ref={rull}
            style={{ flex: 1 }}
            contentContainerStyle={{ flexGrow: 1, paddingBottom: bunn, alignItems: 'center', justifyContent: maal.delt ? 'center' : 'flex-start' }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            showsVerticalScrollIndicator={false}
          >
            {maal.delt ? (
              <View style={{ alignSelf: 'stretch', paddingTop: insets.top + 24, paddingHorizontal: 32, paddingRight: hoyre + 32, marginBottom: 28 }}><Identitet pille={false} /></View>
            ) : maal.omslag ? (
              <View style={{ alignSelf: 'stretch', height: maal.omslag + insets.top, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, overflow: 'hidden', marginBottom: 18, alignItems: 'center', justifyContent: 'flex-end' }}>
                <Scene bredde={width} hoyde={maal.omslag + insets.top} />
                <Vifte skala={Math.min(width / 320, (maal.omslag * 0.78) / 110)} />
                <View style={{ position: 'absolute', left: venstre + 18, top: insets.top + 12 }}><Identitet pille /></View>
              </View>
            ) : (
              <View style={{ alignSelf: 'stretch', paddingTop: insets.top + 14, paddingLeft: venstre + 22, marginBottom: 18 }}><Identitet pille={false} /></View>
            )}
            <RullingCtx.Provider value={rulling}>
              <View ref={innhold} style={{ width: maal.felt }}>{side}</View>
            </RullingCtx.Provider>
          </ScrollView>
        </KeyboardAvoidingView>
      </View>
    </TemaCtx.Provider>
  );
}

// ---------- byggeklosser ----------

/** Felt med etikett over. Rød ramme når `feil`. Passordfelt får øye-knapp. `kode` gir store, spredte tegn. `foran` står fast foran teksten. */
export function SFelt({ etikett, feil, passord, kode, foran, ...rest }: TextInputProps & { etikett: string; feil?: boolean; passord?: boolean; kode?: boolean; /** Fast tekst foran, f.eks. «https://». */ foran?: string }) {
  const t = useSTema();
  const [fokus, setFokus] = useState(false);
  const [vis, setVis] = useState(false);
  const ramme = useRef<ViewRef>(null);
  const { vis: visFelt } = useContext(RullingCtx);
  return (
    <View style={{ gap: 7 }}>
      <ST size={13} vekt="bold">{etikett}</ST>
      <View ref={ramme} style={[s.felt, { backgroundColor: t.felt, borderColor: t.feltKant }, fokus && { borderColor: FARGE, borderWidth: 2, paddingHorizontal: 17 }, feil && { borderColor: t.feil }]}>
        {foran ? <ST size={16} vekt="semibold" color={t.svak} style={{ marginRight: -7 }}>{foran}</ST> : null}
        <TextInput
          keyboardAppearance={t.lys ? 'light' : 'dark'}
          placeholderTextColor={t.svak}
          selectionColor={FARGE}
          accessibilityLabel={etikett}
          maxFontSizeMultiplier={MAKS_TEKST}
          {...rest}
          secureTextEntry={passord ? !vis : rest.secureTextEntry}
          onFocus={(e) => { setFokus(true); visFelt(ramme.current); rest.onFocus?.(e); }}
          onBlur={(e) => { setFokus(false); rest.onBlur?.(e); }}
          style={[s.input, { color: t.tekst }, kode && { fontSize: 24, letterSpacing: 8, textAlign: 'center' }, Platform.OS === 'web' && ({ outlineStyle: 'none' } as object)]}
        />
        {passord ? (
          <Pressable onPress={() => setVis((v) => !v)} hitSlop={10} accessibilityRole="button" accessibilityLabel={vis ? 'Skjul passord' : 'Vis passord'}>
            <SIkon navn={vis ? 'eyeOff' : 'eye'} size={20} />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** Feillinja under feltene. Leses opp av skjermleseren. */
export function SFeil({ melding }: { melding?: string | null }) {
  const t = useSTema();
  if (!melding) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <SIkon navn="info" size={17} color={t.feil} />
      <ST size={14} vekt="bold" color={t.feil} style={{ flex: 1, lineHeight: 20 }}>{melding}</ST>
    </View>
  );
}

type Variant = 'hoved' | 'skjold' | 'vanlig' | 'valg' | 'tekst';
/**
 * Knappene i Studio: `hoved` (mørk pille, lys i mørkt tema), `skjold` (hovedknappen med Skjold-kontomerket),
 * `vanlig` (lys flate), `valg` (venstrestilt med › til høyre) og `tekst` (stille lenke).
 */
export function SKnapp({ tittel, onPress, opptatt, deaktivert, variant = 'hoved', ikon, hint, fyll }: {
  tittel: string; onPress: () => void; opptatt?: boolean; deaktivert?: boolean; variant?: Variant; ikon?: SIkonNavn; hint?: string;
  /** I en rad: del plassen likt med de andre. */
  fyll?: boolean;
}) {
  const t = useSTema();
  const av = !!deaktivert || !!opptatt;
  const fremhevet = variant === 'hoved' || variant === 'skjold';
  const farge = fremhevet ? t.hovedTekst : variant === 'tekst' ? t.dempet : t.tekst;
  return (
    <Pressable onPress={() => { autoTap(); onPress(); }} disabled={av} accessibilityRole="button" accessibilityLabel={tittel} accessibilityHint={hint}
      accessibilityState={{ disabled: av, busy: !!opptatt }}
      style={({ pressed }) => [
        s.knapp,
        // I en rad: del plassen, men bryt til ny linje framfor å kutte teksten.
        fyll && { flexGrow: 1, flexShrink: 0, flexBasis: 'auto', paddingHorizontal: 10, gap: 7 },
        fremhevet && [s.hoved, { backgroundColor: t.hoved, shadowColor: FARGE }],
        (variant === 'vanlig' || variant === 'valg') && { backgroundColor: t.knapp, borderWidth: 1, borderColor: t.knappKant },
        variant === 'valg' && { justifyContent: 'flex-start', paddingHorizontal: 19 },
        variant === 'tekst' && s.tekstknapp,
        { opacity: deaktivert ? 0.45 : pressed ? 0.8 : 1 },
        pressed && { transform: [{ scale: 0.97 }] },
      ]}>
      {opptatt ? <ActivityIndicator size="small" color={farge} /> : (
        <>
          {variant === 'skjold' ? <SkjoldKontoMerke hoyde={17} farge={t.hovedTekst} midt={t.lys ? '#F0C46A' : '#D9A441'} /> : null}
          {ikon ? <SIkon navn={ikon} size={19} color={farge} /> : null}
          <ST size={fremhevet ? 16 : variant === 'tekst' ? 14 : 14.5} vekt="bold" color={farge} linjer={variant === 'valg' ? 2 : 1} style={variant === 'valg' ? { flex: 1 } : { flexShrink: fyll ? 0 : 1 }}>{tittel}</ST>
          {variant === 'valg' ? <ST size={22} color={t.dempet} style={{ lineHeight: 24 }}>›</ST> : null}
        </>
      )}
    </Pressable>
  );
}

/** Knapper side om side (passkey, QR-kode, passord). Brytes til flere linjer med stor tekst. */
export function SRad({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>{children}</View>;
}

/** Liten, sentrert hjelpetekst mellom delene av skjemaet. */
export function SHint({ children }: { children: ReactNode }) {
  const t = useSTema();
  return <ST size={13} color={t.dempet} style={{ textAlign: 'center', lineHeight: 19, marginVertical: 3 }}>{children}</ST>;
}

/** Serverbrikken: grønn prikk, adressen, versjonen og «Bytt». */
export function SServer({ adresse, versjon, onBytt }: { adresse: string; versjon?: string; onBytt?: () => void }) {
  const t = useSTema();
  const kort = kortAdresse(adresse);
  return (
    <Pressable onPress={onBytt} disabled={!onBytt} accessibilityRole="button" accessibilityLabel={`Server ${kort}${onBytt ? '. Bytt server' : ''}`}
      style={[s.brikke, { backgroundColor: t.flis }]}>
      <View style={[s.okPrikk, { backgroundColor: t.ok }]} />
      <ST size={13.5} mono linjer={1} style={{ flexShrink: 1 }}>{kort}</ST>
      {versjon ? <ST size={12} mono color={t.svak}>v{versjon}</ST> : null}
      {onBytt ? <ST size={13} vekt="bold" color={t.lys ? '#b6493a' : FARGE} style={{ marginLeft: 'auto' }}>Bytt</ST> : null}
    </Pressable>
  );
}

/** Det automatiske søket på hjemmenettet, med serverne som ble funnet. */
export function SSok({ soker, funnet, valgt, onVelg }: {
  soker: boolean; funnet: { url: string; versjon?: string }[]; valgt: string; onVelg: (url: string) => void;
}) {
  const t = useSTema();
  return (
    <View style={[s.sok, { backgroundColor: t.flis }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
        {soker ? <ActivityIndicator size="small" color={FARGE} /> : <SIkon navn={funnet.length ? 'check' : 'home'} size={17} color={funnet.length ? t.ok : t.dempet} />}
        <ST size={13.5} vekt="semibold" color={t.dempet} style={{ flex: 1 }}>
          {soker ? 'Søker i hjemmet ditt …' : funnet.length ? `Fant ${funnet.length === 1 ? 'serveren' : `${funnet.length} servere`} på hjemmenettet` : 'Fant ingen server på hjemmenettet'}
        </ST>
      </View>
      {funnet.map((f) => (
        <Pressable key={f.url} onPress={() => onVelg(f.url)} accessibilityRole="radio" accessibilityState={{ checked: valgt === f.url }}
          style={[s.funnet, { backgroundColor: t.knapp, borderColor: valgt === f.url ? FARGE : t.knappKant }]}>
          <SIkon navn="server" size={17} />
          <ST size={14} mono style={{ flex: 1 }} linjer={1}>{kortAdresse(f.url)}</ST>
          {f.versjon ? <ST size={12} mono color={t.svak}>v{f.versjon}</ST> : null}
          {valgt === f.url ? <SIkon navn="check" size={17} color={t.ok} strek={2.6} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Laster: et lite hjul og en linje. */
export function SLaster({ tekst }: { tekst: string }) {
  const t = useSTema();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 28 }} accessibilityRole="progressbar" accessibilityLabel={tekst}>
      <ActivityIndicator color={FARGE} />
      <ST size={15} color={t.dempet}>{tekst}</ST>
    </View>
  );
}

const s = StyleSheet.create({
  ring: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', borderRadius: 9999 },
  identitet: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  identitetPille: { backgroundColor: 'rgba(9,9,22,0.66)', borderRadius: 40, paddingVertical: 6, paddingLeft: 9, paddingRight: 14 },
  tilbake: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingLeft: 12, paddingRight: 16, borderRadius: 24, borderWidth: 1, marginBottom: 14 },
  prikker: { flexDirection: 'row', gap: 5, marginBottom: 17 },
  prikk: { flex: 1, height: 4, borderRadius: 5 },
  medalje: { width: 66, height: 66, borderRadius: 33, alignItems: 'center', justifyContent: 'center', marginBottom: 20 },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 54, paddingHorizontal: 18, borderRadius: 16, borderWidth: 1 },
  input: { flex: 1, minHeight: 52, minWidth: 0, fontFamily: fonts.semibold, fontSize: 16, paddingVertical: 0 },
  knapp: { minHeight: 52, borderRadius: 28, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 17, paddingVertical: 10 },
  hoved: { minHeight: 56, borderRadius: 40, shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: 6 }, elevation: 3 },
  tekstknapp: { minHeight: 44, paddingVertical: 5, paddingHorizontal: 8 },
  brikke: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 44, paddingHorizontal: 14, borderRadius: 15 },
  okPrikk: { width: 8, height: 8, borderRadius: 4 },
  sok: { gap: 8, padding: 13, borderRadius: 18 },
  funnet: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 13, borderRadius: 14, borderWidth: 1 },
});
