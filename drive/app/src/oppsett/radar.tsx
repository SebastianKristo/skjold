import { fjordLayout } from './fjordLayout';
import { FjordBakgrunn, FjordPanel } from '../components/Fjord';
// Oppsett og innlogging i «radar-stilen», felles for Skjold-appene (Skjold Drive, Skjold Bilder; Skjold Musikk har
// samme uttrykk i musikk/app/app/login.tsx). Skjold-merket i pulserende sirkler øverst, stor tittel, felt med ikon
// foran, serverbrikke med adresse, versjon og «Bytt», og «Logg inn med Skjold» som førstevalg.
//
// Filen er lik i drive/app/src/oppsett/ og bilder/app/src/oppsett/. Endrer du den ene, kopier til den andre.
// Den har egne farger (alltid mørk, lilla mot svart) og egne ikoner, så den ikke avhenger av appens tema.
// Hver app gir sin aksentfarge med `aksent`.
//
// Tastaturet: skjermen ligger i en KeyboardAvoidingView (padding, også på Android, der vinduet ikke alltid krymper
// med kant-til-kant-visning) og en ScrollView. Radaren skjules mens tastaturet er oppe, og feltet du skriver i
// rulles opp over tastaturet.

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, Easing, Keyboard, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text,
  TextInput, View, useWindowDimensions, type TextInputProps, type TextStyle,
} from 'react-native';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Pressable } from '../components/Trykk';
import { autoTap } from '../haptikk';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { SkjoldLoginKnapp } from '../components/SkjoldLoginKnapp';

/** Fargene i oppsettet. Alltid mørkt: lilla glød mot svart. */
export const R = {
  bg: '#09070d',
  lilla: '#9b5cf6',
  gull: '#f0c46a',
  gullDyp: '#d9a441',
  tekst: '#f4f2f7',
  dempet: 'rgba(244,242,247,0.64)',
  svak: 'rgba(244,242,247,0.42)',
  fyll: 'rgba(255,255,255,0.06)',
  strek: 'rgba(255,255,255,0.11)',
  ok: '#7fc98f',
  feil: '#ff6b5e',
};

const F = {
  regular: 'Sora_400Regular',
  semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
  extrabold: 'Sora_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
};

// ---------- ikoner (24×24, strek) ----------

const P = {
  meny: 'M5 8h14M5 16h14',
  lukk: 'M6 6l12 12M6 18L18 6',
  person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20.5a7.5 7.5 0 0 1 15 0',
  mail: 'M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7',
  lock: 'M6 10.5h12a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8.5a1 1 0 0 1 1-1zM8 10.5V7.5a4 4 0 0 1 8 0v3',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.6 6.6C4 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.6 4.6-1.4M9.9 9.9a3 3 0 0 0 4.2 4.2',
  server: 'M4 4h16v6H4zM4 14h16v6H4zM7.5 7h.01M7.5 17h.01',
  home: 'M3.5 11 12 4l8.5 7M6 9.5V20h12V9.5',
  globe: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM2.5 12h19M12 2.5c2.5 2.6 3.8 5.8 3.8 9.5s-1.3 6.9-3.8 9.5c-2.5-2.6-3.8-5.8-3.8-9.5S9.5 5.1 12 2.5z',
  key: 'M14.5 4a5.5 5.5 0 1 1-4.9 8L3 18.5V21h3v-2h2v-2h2l1.6-1.6A5.5 5.5 0 0 1 14.5 4zM16 8h.01',
  info: 'M12 21.5a9.5 9.5 0 1 0 0-19 9.5 9.5 0 0 0 0 19zM12 7.5v6M12 16.5h.01',
  back: 'M15 5l-7 7 7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  gear: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7.5 7.5 0 0 1-2 1.2l-.3 2h-4l-.3-2a7.5 7.5 0 0 1-2-1.2l-1.9.7-2-3.4 1.6-1.2a7.6 7.6 0 0 1 0-3l-1.6-1.2 2-3.4 1.9.7a7.5 7.5 0 0 1 2-1.2l.3-2h4l.3 2a7.5 7.5 0 0 1 2 1.2l1.9-.7 2 3.4-1.6 1.2a7.6 7.6 0 0 1 0 3z',
  qr: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2zM16 16h2v2h-2z',
  passkey: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20a6 6 0 0 1 9.5-4.9M17.5 12a2.5 2.5 0 0 0-1 4.8V21l1.2 1 1.3-1.2-1-1 1-1-1-1a2.5 2.5 0 0 0-.5-4.8z',
} as const;

export type RIkonNavn = keyof typeof P;

export function RIkon({ navn, size = 20, color = R.dempet, strek = 1.8 }: { navn: RIkonNavn; size?: number; color?: string; strek?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strek} strokeLinecap="round" strokeLinejoin="round">
      <Path d={P[navn]} />
    </Svg>
  );
}

/** Skjold-merket: fem staver fra en felles topplinje, den midterste i gull. */
export function SkjoldMerke({ size = 16, color = R.tekst, midt = R.gullDyp }: { size?: number; color?: string; midt?: string }) {
  const staver: [number, number][] = [[0, 58.82], [36.76, 88.24], [73.53, 117.65], [110.29, 88.24], [147.06, 58.82]];
  return (
    <Svg width={(size * 169.12) / 117.65} height={size} viewBox="0 0 169.12 117.65">
      {staver.map(([x, h], i) => <Rect key={x} x={x} y={0} width={22.06} height={h} rx={11.03} fill={i === 2 ? midt : color} />)}
    </Svg>
  );
}

// ---------- tekst ----------

type Vekt = 'regular' | 'semibold' | 'bold' | 'extrabold';
export function RT({ children, size = 15, vekt = 'regular', color = R.tekst, mono, style, linjer }: { children: ReactNode; size?: number; vekt?: Vekt; color?: string; mono?: boolean; style?: TextStyle | TextStyle[]; linjer?: number }) {
  return (
    <Text numberOfLines={linjer} style={[{ fontFamily: mono ? (vekt === 'regular' ? F.mono : F.monoMedium) : F[vekt], fontSize: size, color, includeFontPadding: false }, style as TextStyle]}>
      {children}
    </Text>
  );
}

// ---------- radaren ----------

/** Skjold-merket i sirkler som brer seg utover i en rolig løkke, i gull, appens aksent og lilla. */
export function Radar({ size, aksent }: { size: number; aksent: string }) {
  const bolger = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  useEffect(() => {
    const lokker = bolger.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(i * 1100),
          Animated.timing(v, { toValue: 1, duration: 3300, easing: Easing.out(Easing.quad), useNativeDriver: Platform.OS !== 'web' }),
          Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: Platform.OS !== 'web' }),
        ]),
      ),
    );
    lokker.forEach((l) => l.start());
    return () => lokker.forEach((l) => l.stop());
  }, [bolger]);
  const farger = [R.gull, aksent, R.lilla];
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* Faste, svake ringer under de som pulserer */}
      {[1, 0.7, 0.42].map((k) => (
        <View key={k} style={[s.ring, { width: size * k, height: size * k, borderRadius: (size * k) / 2, borderColor: 'rgba(255,255,255,0.06)', borderWidth: 1 }]} />
      ))}
      {bolger.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            s.ring,
            {
              width: size, height: size, borderRadius: size / 2, borderColor: farger[i],
              opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.7, 0] }),
              transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }) }],
            },
          ]}
        />
      ))}
      <View style={[s.merkeFlis, { width: size * 0.3, height: size * 0.3, borderRadius: size * 0.15, shadowColor: aksent }]}>
        <SkjoldMerke size={size * 0.1} />
      </View>
    </View>
  );
}

// ---------- skjermen ----------

const glass = Platform.OS === 'ios' && isLiquidGlassAvailable();

/** UIKit håndterer selve glasset. Trykk gir haptikk også med redusert bevegelse. */
export function Toppknapp({ ikon, etikett, onPress }: { ikon: RIkonNavn; etikett: string; onPress: () => void }) {
  const knapp = (
    <Pressable onPress={onPress} trykk={!glass} style={s.treff} accessibilityRole="button"
      accessibilityLabel={etikett} hitSlop={6}>
      <RIkon navn={ikon} size={22} color={R.tekst} strek={2} />
    </Pressable>
  );
  return glass ? (
    <GlassView isInteractive glassEffectStyle="regular" colorScheme="dark" style={s.glass}>{knapp}</GlassView>
  ) : <View style={[s.glass, s.reserve]}>{knapp}</View>;
}

type ViewRef = ComponentRef<typeof View>;

interface Rulling { vis: (felt: ViewRef | null) => void }
const RullingCtx = createContext<Rulling>({ vis: () => undefined });

/**
 * Hele oppsettskjermen: bakgrunnen, radaren øverst, tilbakeknapp (og eventuelt en knapp oppe til høyre),
 * og innholdet under. Innholdet ruller, og ingenting havner bak tastaturet.
 */
export function RadarSkjerm({ aksent, children, tilbake, hoyre, radar = true, stor = false }: {
  aksent: string;
  children: ReactNode;
  /** Tilbakeknappen oppe til venstre. */
  tilbake?: () => void;
  /** En rund knapp oppe til høyre (f.eks. tannhjulet for serveradressene). */
  hoyre?: { ikon: RIkonNavn; etikett: string; onPress: () => void };
  /** Vis radaren (skjules uansett mens tastaturet er oppe på smale skjermer). */
  radar?: boolean;
  /** Større radar (velkomst). */
  stor?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();
  const { delt: bred, kant, mellom, kolonne, polstring } = fjordLayout(width, height, fontScale, Platform.OS === 'ios' && Platform.isPad);
  const [tastatur, setTastatur] = useState(false);
  const rull = useRef<ComponentRef<typeof ScrollView>>(null);
  const innhold = useRef<ViewRef>(null);
  const aktivt = useRef<ViewRef | null>(null);

  const visAktivt = () => {
    const felt = aktivt.current;
    const inni = innhold.current;
    if (!felt || !inni) return;
    // Rull så feltet står et stykke over tastaturet (det som er under, kan du rulle til selv).
    felt.measureLayout(inni, (_x: number, y: number) => rull.current?.scrollTo({ y: Math.max(0, y - 140), animated: true }), () => rull.current?.scrollToEnd({ animated: true }));
  };

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const vis = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const skjul = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const a = Keyboard.addListener(vis, () => {
      setTastatur(true);
      setTimeout(visAktivt, Platform.OS === 'ios' ? 300 : 120);
    });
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

  // La skjemaet få plass først. Tilpass illustrasjonen ved rotasjon og større tekst.
  const [panelH, setPanelH] = useState(0);
  const topp = insets.top + (tilbake || hoyre ? 68 : 28);
  const bunn = insets.bottom + 22;
  const ledig = height - topp - bunn - panelH - 10;
  const radarStr = Math.min(bred ? kolonne - 26 : ledig, bred ? 380 : width * (stor ? 0.74 : 0.56), height * (stor ? 0.4 : 0.3), stor ? 400 : 300);
  const visRadar = radar && radarStr >= 100 && !(tastatur && !bred);
  const panelB = bred ? kolonne : Math.min(width - 40, 460);

  return (
    <View style={s.rot}>
      <FjordBakgrunn delt={bred} />
      <KeyboardAvoidingView behavior={Platform.OS === 'web' ? undefined : 'padding'} style={{ flex: 1 }}>
        <ScrollView
          ref={rull}
          contentContainerStyle={[
            s.rull,
            bred && [s.rullBred, { gap: mellom, paddingHorizontal: kant }],
            { paddingTop: topp, paddingBottom: bunn },
            tastatur && !bred && { justifyContent: 'flex-start' },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          showsVerticalScrollIndicator={false}
        >
          {(bred || visRadar) && <View style={[s.helt, bred && { flex: 1 }]}>
            {visRadar && <Radar size={radarStr} aksent={aksent} />}
          </View>}
          <RullingCtx.Provider value={rulling}>
            <View ref={innhold} onLayout={e => setPanelH(Math.ceil(e.nativeEvent.layout.height))} style={{ width: panelB }}>
              <FjordPanel polstring={polstring}>{children}</FjordPanel>
            </View>
          </RullingCtx.Provider>
        </ScrollView>
      </KeyboardAvoidingView>
      {tilbake ? (
        <View style={[s.toppknapp, { left: 16, top: insets.top + 8 }]}>
          <Toppknapp ikon="back" etikett="Tilbake" onPress={tilbake} />
        </View>
      ) : null}
      {hoyre ? (
        <View style={[s.toppknapp, { right: 16, top: insets.top + 8 }]}>
          <Toppknapp {...hoyre} />
        </View>
      ) : null}
    </View>
  );
}

// ---------- byggeklosser ----------

export function RTittel({ tittel, undertittel }: { tittel: string; undertittel?: string }) {
  return (
    <View style={{ marginBottom: 6 }}>
      <RT vekt="extrabold" size={32} style={{ letterSpacing: -1, lineHeight: 38 }}>{tittel}</RT>
      {undertittel ? <RT size={15} color={R.dempet} style={{ marginTop: 8, lineHeight: 22 }}>{undertittel}</RT> : null}
    </View>
  );
}

/** Liten etikett over et felt, f.eks. «LOKAL ADRESSE (HJEMME)». */
export function REtikett({ children }: { children: string }) {
  return <RT size={11.5} mono vekt="semibold" color={R.svak} style={{ letterSpacing: 1, marginTop: 4, marginBottom: -4, marginLeft: 4 }}>{children.toUpperCase()}</RT>;
}

/** Felt med ikon foran. Rød ramme når `feil`. Passordfelt får øye-knapp. */
export function RFelt({ ikon, feil, aksent, passord, ...rest }: TextInputProps & { ikon: RIkonNavn; feil?: boolean; aksent: string; passord?: boolean }) {
  const [fokus, setFokus] = useState(false);
  const [vis, setVis] = useState(false);
  const ramme = useRef<ViewRef>(null);
  const { vis: visFelt } = useContext(RullingCtx);
  return (
    <View ref={ramme} style={[s.felt, fokus && { borderColor: aksent, backgroundColor: 'rgba(255,255,255,0.08)' }, feil && s.feltFeil]}>
      <RIkon navn={ikon} size={19} color={feil ? R.feil : fokus ? aksent : R.svak} />
      <TextInput
        keyboardAppearance="dark"
        placeholderTextColor={R.svak}
        selectionColor={aksent}
        {...rest}
        secureTextEntry={passord ? !vis : rest.secureTextEntry}
        onFocus={(e) => { setFokus(true); visFelt(ramme.current); rest.onFocus?.(e); }}
        onBlur={(e) => { setFokus(false); rest.onBlur?.(e); }}
        style={s.input}
      />
      {passord ? (
        <Pressable onPress={() => setVis((v) => !v)} hitSlop={8} accessibilityRole="button" accessibilityLabel={vis ? 'Skjul passord' : 'Vis passord'}>
          <RIkon navn={vis ? 'eyeOff' : 'eye'} size={19} color={R.dempet} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Rød feillinje med ⓘ. */
export function RFeil({ melding }: { melding?: string | null }) {
  if (!melding) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', paddingHorizontal: 4 }} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <RIkon navn="info" size={17} color={R.feil} />
      <RT size={14} color={R.feil} style={{ flex: 1, lineHeight: 20 }}>{melding}</RT>
    </View>
  );
}

// skjold / skjold-sekundaer: den felles «Logg inn med Skjold»-knappen (components/SkjoldLoginKnapp.tsx)
type Variant = 'hoved' | 'sekundaer' | 'skjold' | 'skjold-sekundaer';
/** Knappene: hoved (gradient i gull og aksent), sekundær (glass) og «Logg inn med Skjold» (gull, med merket). */
export function RKnapp({ tittel, onPress, opptatt, deaktivert, variant = 'hoved', aksent, ikon, hint }: {
  tittel: string; onPress: () => void; opptatt?: boolean; deaktivert?: boolean; variant?: Variant; aksent: string; ikon?: RIkonNavn; hint?: string;
}) {
  if (variant === 'skjold' || variant === 'skjold-sekundaer') {
    return <SkjoldLoginKnapp tittel={tittel} onPress={() => { autoTap(); onPress(); }} laster={opptatt} deaktivert={deaktivert} hint={hint} variant={variant === 'skjold' ? 'primaer' : 'sekundaer'} />;
  }
  const av = deaktivert || opptatt;
  const innhold = opptatt ? (
    <ActivityIndicator color={variant === 'sekundaer' ? R.tekst : R.bg} />
  ) : (
    <>
      {ikon ? <RIkon navn={ikon} size={18} color={R.tekst} /> : null}
      <RT vekt={variant === 'sekundaer' ? 'bold' : 'extrabold'} size={variant === 'sekundaer' ? 15 : 16.5} color={variant === 'sekundaer' ? R.tekst : R.bg}>{tittel}</RT>
    </>
  );
  return (
    <Pressable onPress={onPress} disabled={av} accessibilityRole="button" accessibilityLabel={tittel} accessibilityHint={hint} accessibilityState={{ disabled: !!av, busy: !!opptatt }}
      style={({ pressed }) => [{ opacity: deaktivert ? 0.45 : 1 }, pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 }]}>
      {variant === 'hoved' ? (
        <LinearGradient colors={[R.gull, aksent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.knapp}>{innhold}</LinearGradient>
      ) : (
        <View style={[s.knapp, s.knappGlass]}>{innhold}</View>
      )}
    </Pressable>
  );
}

/** En stille lenke under knappene («Tilbake til innlogging», «Logg inn med passkey» …). */
export function RLenke({ tittel, onPress, ikon }: { tittel: string; onPress: () => void; ikon?: RIkonNavn }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ alignSelf: 'center', padding: 8, flexDirection: 'row', alignItems: 'center', gap: 8 }, pressed && { opacity: 0.6 }]} accessibilityRole="button">
      {ikon ? <RIkon navn={ikon} size={16} color={R.dempet} /> : null}
      <RT size={13.5} vekt="semibold" color={R.dempet}>{tittel}</RT>
    </Pressable>
  );
}

export function REller({ tekst = 'eller med brukernavn og passord' }: { tekst?: string }) {
  return (
    <View style={s.eller}>
      <View style={s.ellerStrek} />
      <RT size={12} vekt="semibold" color={R.svak}>{tekst}</RT>
      <View style={s.ellerStrek} />
    </View>
  );
}

/** Serverbrikken: grønn prikk, adressen, versjonen og «Bytt». */
export function RServerBrikke({ adresse, versjon, onBytt, aksent }: { adresse: string; versjon?: string; onBytt?: () => void; aksent: string }) {
  const kort = adresse.replace(/^https?:\/\//, '').replace(/\/$/, '');
  return (
    <Pressable onPress={onBytt} disabled={!onBytt} style={s.brikke} accessibilityRole="button" accessibilityLabel={`Server ${kort}${onBytt ? '. Bytt server' : ''}`}>
      <View style={s.okPrikk} />
      <RT size={13} mono vekt="semibold" linjer={1} style={{ flexShrink: 1 }}>{kort}</RT>
      {versjon ? <RT size={12} mono color={R.svak}>v{versjon}</RT> : null}
      {onBytt ? <RT size={12.5} vekt="bold" color={aksent}>Bytt</RT> : null}
    </Pressable>
  );
}

/** Det automatiske søket på hjemmenettet, med serverne som ble funnet. */
export function RSok({ soker, funnet, valgt, onVelg, aksent }: {
  soker: boolean; funnet: { url: string; versjon?: string }[]; valgt: string; onVelg: (url: string) => void; aksent: string;
}) {
  return (
    <View style={s.sokBoks}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {soker ? <ActivityIndicator size="small" color={aksent} /> : <RIkon navn={funnet.length ? 'check' : 'home'} size={16} color={funnet.length ? R.ok : R.dempet} />}
        <RT size={13} vekt="semibold" color={R.dempet}>
          {soker ? 'Søker i hjemmet ditt …' : funnet.length ? `Fant ${funnet.length === 1 ? 'serveren' : `${funnet.length} servere`} på hjemmenettet` : 'Fant ingen server på hjemmenettet'}
        </RT>
      </View>
      {funnet.map((f) => (
        <Pressable key={f.url} onPress={() => onVelg(f.url)} style={[s.funnet, valgt === f.url && s.funnetValgt]} accessibilityRole="radio" accessibilityState={{ checked: valgt === f.url }}>
          <SkjoldMerke size={11} />
          <RT size={14} mono vekt="semibold" style={{ flex: 1 }} linjer={1}>{f.url.replace(/^https?:\/\//, '')}</RT>
          {f.versjon ? <RT size={12} mono color={R.svak}>v{f.versjon}</RT> : null}
          {valgt === f.url ? <RIkon navn="check" size={16} color={R.ok} strek={2.6} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** Laster: et lite hjul og en linje. */
export function RLaster({ tekst }: { tekst: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 24, justifyContent: 'center' }} accessibilityRole="progressbar">
      <ActivityIndicator color={R.tekst} />
      <RT size={15} color={R.dempet}>{tekst}</RT>
    </View>
  );
}

const s = StyleSheet.create({
  rot: { flex: 1, backgroundColor: R.bg },
  rull: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20, gap: 8 },
  rullBred: { flexDirection: 'row', gap: 64, paddingHorizontal: 64, maxWidth: 1200, alignSelf: 'center', width: '100%' },
  helt: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 2 },
  merkeFlis: { backgroundColor: '#15111c', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)', shadowOpacity: 0.6, shadowRadius: 40, shadowOffset: { width: 0, height: 0 }, elevation: 12 },
  toppknapp: { position: 'absolute', zIndex: 2 },
  glass: { width: 44, height: 44, borderRadius: 22 },
  treff: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  reserve: { backgroundColor: 'rgba(255,255,255,0.10)', borderWidth: 1, borderColor: R.strek },
  felt: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 18, borderRadius: 18, backgroundColor: R.fyll, borderWidth: 1, borderColor: R.strek },
  feltFeil: { borderColor: 'rgba(255,107,94,0.7)', backgroundColor: 'rgba(255,107,94,0.07)' },
  input: { flex: 1, minHeight: 54, color: R.tekst, fontFamily: F.semibold, fontSize: 16, paddingVertical: 0 },
  knapp: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10, paddingHorizontal: 20 },
  knappGlass: { height: 52, borderRadius: 26, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' },
  // 16 luft over og under (skjermene har gap 12), som i docs/logg-inn-med-skjold.md
  eller: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 },
  ellerStrek: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.18)' },
  brikke: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginTop: 10, height: 34, paddingHorizontal: 13, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: R.strek, maxWidth: '100%' },
  okPrikk: { width: 8, height: 8, borderRadius: 4, backgroundColor: R.ok },
  sokBoks: { gap: 8, padding: 12, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.06)' },
  funnet: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 42, paddingHorizontal: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)' },
  funnetValgt: { backgroundColor: 'rgba(127,201,143,0.14)' },
});
