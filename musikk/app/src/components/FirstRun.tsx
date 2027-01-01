import { Kontoramme, skrivebord } from './Kontoramme';
// Velkomst og «Logg inn med Skjold» etter Studio-fasiten (Velkomst.html og Innlogging.html), bygget i React Native.
// Bakgrunnen går helt ut under statusfeltet og hjemindikatoren. Innholdet holder seg innenfor trygge områder.
// Appen sender aldri passord: brukeren godkjenner i Skjold OS med en kode (src/innlogging).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState, ActivityIndicator, Animated, Easing, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StatusBar,
  Text, TextInput, View, useColorScheme, useWindowDimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient as Forlop, Path, Stop } from 'react-native-svg';
import { AppMark } from './AppMark';
import { oppstart } from '../oppstart';
import { innlogging } from '../innlogging';
import { BOLGE, dratt, farger, feiltekst, lesbarKode, type Farger } from '../inngang';
import { colors, fonts } from '../theme';

const title = 'Musikk';
const NATT = '#202127';
const GULL = '#FFCA58';

/** Plata fra Studio: riller, glans og rød etikett. Snurrer rolig når bevegelse er tillatt. */
function Plate({ size, rolig }: { size: number; rolig: boolean }) {
  const snurr = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (rolig) return;
    const l = Animated.loop(Animated.timing(snurr, { toValue: 1, duration: 13000, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    l.start();
    return () => l.stop();
  }, [rolig, snurr]);
  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate: snurr.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Defs>
          <Forlop id="glans" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#10101A" />
            <Stop offset="0.3" stopColor="#494656" />
            <Stop offset="0.5" stopColor="#12131B" />
            <Stop offset="0.72" stopColor="#AF8393" />
            <Stop offset="1" stopColor="#0C0D14" />
          </Forlop>
        </Defs>
        <Circle cx={50} cy={50} r={49.5} fill="url(#glans)" stroke="#FFFFFF44" strokeWidth={1} />
        {Array.from({ length: 16 }, (_, i) => <Circle key={i} cx={50} cy={50} r={14 + i * 2.2} fill="none" stroke="#FFFFFF22" strokeWidth={0.35} />)}
        <Circle cx={50} cy={50} r={11.5} fill="#FF6856" />
        <Circle cx={50} cy={50} r={1.6} fill="#121117" />
      </Svg>
    </Animated.View>
  );
}

/** Lydbølgen foran plata. Stolpene pulserer i utakt, og står stille ved redusert bevegelse. */
function Bolge({ hoyde, rolig }: { hoyde: number; rolig: boolean }) {
  const takt = useRef(BOLGE.map(() => new Animated.Value(1))).current;
  useEffect(() => {
    if (rolig) return;
    const l = takt.map((v, i) => Animated.loop(Animated.sequence([
      Animated.delay((i * 200) % 770),
      Animated.timing(v, { toValue: 0.28, duration: 770, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 1, duration: 770, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }),
    ])));
    l.forEach((x) => x.start());
    return () => l.forEach((x) => x.stop());
  }, [rolig, takt]);
  const bredde = hoyde * 0.1;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: bredde * 0.65, height: hoyde }}>
      {BOLGE.map((h, i) => <Animated.View key={i} style={{ width: bredde, height: hoyde * h, borderRadius: bredde, backgroundColor: '#FFFFFF', transform: [{ scaleY: takt[i]! }] }} />)}
    </View>
  );
}

/** Skjold-merket: fem stolper, den midterste i gull. */
function Stolper({ hoyde }: { hoyde: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: hoyde * 0.16, height: hoyde }}>
      {[0.5, 0.77, 1, 0.77, 0.5].map((h, i) => <View key={i} style={{ width: hoyde * 0.18, height: hoyde * h, borderRadius: hoyde, backgroundColor: i === 2 ? GULL : '#111219' }} />)}
    </View>
  );
}

export function Pil({ farge, storrelse = 18, venstre = false }: { farge: string; storrelse?: number; venstre?: boolean }) {
  return (
    <Svg width={storrelse} height={storrelse} viewBox="0 0 24 24" style={venstre ? { transform: [{ rotate: '180deg' }] } : undefined}>
      <Path d="M4 12h15M13 6l6 6-6 6" stroke={farge} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
}

/** Toppflaten med merke, plate og lydbølge. Går ut under statusfeltet. */
export function Topp({ hoyde, bredde, topp, lav, rolig, demo, opptatt }: { hoyde: number; bredde: number; topp: number; lav: boolean; rolig: boolean; demo?: () => void; opptatt?: boolean }) {
  const plate = lav ? Math.min(bredde * 0.48, 260) : Math.min(bredde * 0.64, hoyde - topp - 96, 340);
  return (
    <LinearGradient
      colors={lav ? ['#2A0D16', '#7D2A30', '#C9564C'] : [colors.accent, '#D9534B', '#B8403A']}
      start={{ x: lav ? 0.9 : 0.1, y: 0 }} end={{ x: lav ? 0.1 : 0.9, y: 1 }}
      style={{ height: hoyde, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, overflow: 'hidden' }}
    >
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, top: lav ? topp + 34 : topp + 68, alignItems: 'center' }}>
        <Plate size={plate} rolig={rolig} />
        <View style={{ position: 'absolute', top: plate * (lav ? 0.3 : 0.62) }}><Bolge hoyde={plate * 0.34} rolig={rolig} /></View>
      </View>
      <View style={{ position: 'absolute', top: topp + 12, left: 20, right: 20, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View accessibilityRole="header" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#1D1A22', borderRadius: 24, paddingVertical: 8, paddingHorizontal: 12, minHeight: 44 }}>
          <AppMark size={24} />
          <Text maxFontSizeMultiplier={1.4} style={{ color: '#FFFFFF', fontFamily: fonts.bold, fontSize: 17 }}>{title}</Text>
        </View>
        {demo ? (
          <Pressable accessibilityRole="button" disabled={opptatt} onPress={demo} hitSlop={6}
            style={({ pressed }) => ({ backgroundColor: '#1D1A22', borderRadius: 24, paddingVertical: 8, paddingHorizontal: 15, minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <Text maxFontSizeMultiplier={1.4} style={{ color: '#FFFFFF', fontFamily: fonts.semibold, fontSize: 15 }}>Prøv demo</Text>
          </Pressable>
        ) : null}
      </View>
    </LinearGradient>
  );
}

/** Skyveknappen fra Studio. Den kan dras eller trykkes, og skjermlesere får en vanlig knapp. */
function Skyv({ onFerdig, rolig }: { onFerdig: () => void; rolig: boolean }) {
  const [bredde, setBredde] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const hint = useRef(new Animated.Value(0)).current;
  const bane = Math.max(0, bredde * 0.28 - 10);
  const ferdig = useRef(onFerdig);
  ferdig.current = onFerdig;
  useEffect(() => {
    if (rolig) return;
    const l = Animated.loop(Animated.timing(hint, { toValue: 1, duration: 2300, easing: Easing.inOut(Easing.ease), useNativeDriver: Platform.OS !== 'web' }));
    l.start();
    return () => l.stop();
  }, [rolig, hint]);
  const tilbake = () => Animated.spring(x, { toValue: 0, useNativeDriver: Platform.OS !== 'web', bounciness: 4 }).start();
  const dra = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => x.setValue(Math.max(0, Math.min(bane, g.dx))),
    onPanResponderRelease: (_, g) => { if (dratt(g.dx, bane)) ferdig.current(); tilbake(); },
    onPanResponderTerminate: tilbake,
  }), [bane]);
  return (
    <View onLayout={(e) => setBredde(e.nativeEvent.layout.width)} {...dra.panHandlers}
      style={{ minHeight: 66, borderRadius: 33, backgroundColor: NATT, padding: 5, justifyContent: 'center' }}>
      <View accessible={false} importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', right: 22, flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2].map((i) => (
          <Animated.View key={i} style={{ opacity: rolig ? 1 - i * 0.28 : hint.interpolate({ inputRange: [0, 0.15 + i * 0.12, 0.45 + i * 0.12, 1], outputRange: [0.35, 1, 0.35, 0.35] }) }}>
            <Svg width={14} height={18} viewBox="0 0 14 18"><Path d="M3 2l8 7-8 7" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" fill="none" /></Svg>
          </Animated.View>
        ))}
      </View>
      <Animated.View style={{ width: '72%', transform: [{ translateX: x }] }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Logg inn med Skjold" onPress={onFerdig}
          style={({ pressed }) => ({ minHeight: 56, borderRadius: 28, backgroundColor: skrivebord ? '#ff7866' : '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, paddingHorizontal: 12, opacity: pressed ? 0.9 : 1 })}>
          <Stolper hoyde={20} />
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3} style={{ color: '#101014', fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 }}>Logg inn med Skjold</Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

function Hovedknapp({ f, tekst, onPress, opptatt, pil }: { f: Farger; tekst: string; onPress: () => void; opptatt?: boolean; pil?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ busy: !!opptatt, disabled: !!opptatt }} disabled={opptatt} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 58, borderRadius: 29, backgroundColor: f.knapp, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 10, opacity: pressed ? 0.85 : 1 })}>
      {opptatt ? <ActivityIndicator color={f.knappTekst} /> : null}
      <Text maxFontSizeMultiplier={1.6} style={{ color: f.knappTekst, fontFamily: fonts.semibold, fontSize: 17, textAlign: 'center', flexShrink: 1 }}>{tekst}</Text>
      {pil && !opptatt ? <Pil farge={f.knappTekst} /> : null}
    </Pressable>
  );
}

function Lenke({ f, tekst, onPress, deaktivert, dempet }: { f: Farger; tekst: string; onPress: () => void; deaktivert?: boolean; dempet?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={deaktivert} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, opacity: pressed || deaktivert ? 0.6 : 1 })}>
      <Text maxFontSizeMultiplier={1.6} style={{ color: dempet ? f.dempet : f.blekk, fontFamily: dempet ? fonts.medium : fonts.semibold, fontSize: dempet ? 14 : 15, textAlign: 'center' }}>{tekst}</Text>
    </Pressable>
  );
}

type Steg = 'velkomst' | 'valg' | 'adresse' | 'kode';

/** Et valg med pil til høyre, som i Studio («Velg innlogging»). */
function Valg({ f, tekst, onPress }: { f: Farger; tekst: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ minHeight: 56, borderRadius: 18, borderWidth: 1, borderColor: f.kant, backgroundColor: f.felt, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 19, paddingVertical: 12, opacity: pressed ? 0.75 : 1 })}>
      <Text maxFontSizeMultiplier={1.6} style={{ color: f.blekk, fontFamily: fonts.semibold, fontSize: 16, flexShrink: 1 }}>{tekst}</Text>
      <Text accessible={false} style={{ color: f.blekk, fontFamily: fonts.regular, fontSize: 22, lineHeight: 24 }}>›</Text>
    </Pressable>
  );
}

function Tilbake({ f, onPress }: { f: Farger; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 16, borderRadius: 22, borderWidth: 1, borderColor: f.kant, backgroundColor: f.pille, opacity: pressed ? 0.7 : 1 })}>
      <Pil farge={f.blekk} venstre />
      <Text maxFontSizeMultiplier={1.5} style={{ color: f.blekk, fontFamily: fonts.semibold, fontSize: 15 }}>Tilbake</Text>
    </Pressable>
  );
}

/** `login` åpner serversteget i app/login.tsx. `lokal` styrer Skjold-enheter på samme nett uten konto. */
export function FirstRun({ done, login, lokal, start = 'velkomst', utlopt }: { name: string; done: () => void; login?: () => void; lokal?: () => void; start?: 'velkomst' | 'valg' | 'adresse'; utlopt?: boolean }) {
  const mork = useColorScheme() !== 'light' || skrivebord;
  const f = farger(mork);
  const rolig = useReducedMotion();
  const safe = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [steg, setSteg] = useState<Steg>(start);
  const [server, setServer] = useState('');
  const [feil, setFeil] = useState(utlopt ? 'Tilkoblingen til Skjold OS er utløpt. Logg inn med Skjold for å koble til på nytt.' : '');
  const [opptatt, setOpptatt] = useState(false);
  const [kode, setKode] = useState<{ kode: string; base: string; aapnet: boolean } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const svar = useRef<((ok: boolean) => void) | null>(null);
  useEffect(() => () => { pending.current?.abort(); svar.current?.(false); }, []);
  // Skjold-domenet skrives én gang på enheten. Det leses før første side tegnes (høyst to sekunder), og på nytt når
  // appen kommer tilbake på skjermen. Finnes det alt, hopper appen over domenefeltet.
  const [domene, setDomene] = useState<string | null>(null);
  const [klar, setKlar] = useState(Platform.OS === 'web');
  const naa = useRef({ domene, server });
  useEffect(() => { naa.current = { domene, server }; }, [domene, server]);
  useEffect(() => {
    let lever = true;
    const les = async () => {
      // Aldri mens en innlogging pågår.
      if (pending.current) return;
      const d = await innlogging.domene();
      if (!lever || pending.current) return;
      const { domene: kjent, server: skrevet } = naa.current;
      if (d && d !== kjent) {
        setDomene(d);
        // Har brukeren begynt å skrive, får teksten stå.
        if (!skrevet || skrevet === kjent) setServer(d);
        if (!kjent && !skrevet) setSteg((s) => (s === 'adresse' ? 'valg' : s));
      }
    };
    void les().finally(() => { if (lever) setKlar(true); });
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void les(); });
    return () => { lever = false; sub.remove(); };
  }, []);

  // Myk overgang mellom stegene. Ved redusert bevegelse byttes det uten animasjon.
  const inn = useRef(new Animated.Value(1)).current;
  const bytt = (neste: Steg) => {
    setFeil('');
    setSteg(neste);
    if (rolig) return;
    inn.setValue(0);
    Animated.timing(inn, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  };

  const avbryt = () => {
    pending.current?.abort();
    pending.current = null;
    svar.current?.(false);
    svar.current = null;
    setOpptatt(false);
    setKode(null);
  };
  const demo = async () => {
    avbryt();
    try { await innlogging.demo(); } catch { setFeil('Kunne ikke starte demo.'); }
  };
  const utenServer = async () => {
    avbryt();
    try { await innlogging.utenServer(); } catch { setFeil('Kunne ikke lagre valget. Prøv igjen.'); }
  };
  // F5: lagrer domenet og går videre til innloggingsvalgene.
  const lagre = async () => {
    if (opptatt) return;
    setFeil('');
    setOpptatt(true);
    try {
      setDomene(await innlogging.settDomene(server));
      bytt('valg');
    } catch (e) {
      setFeil(feiltekst(e));
    } finally {
      setOpptatt(false);
    }
  };
  // F1: paring med Skjold OS på det lagrede domenet. Feil vises på skjermen brukeren startet fra.
  const koble = async () => {
    if (pending.current) return;
    const fra = steg === 'velkomst' ? 'velkomst' : 'valg';
    const controller = new AbortController();
    pending.current = controller;
    setFeil('');
    setOpptatt(true);
    try {
      const ok = await innlogging.medSkjold(controller.signal, (k, vert) => new Promise<boolean>((resolve) => {
        svar.current = resolve;
        setKode({ kode: k, base: vert, aapnet: false });
        setOpptatt(false);
        bytt('kode');
      }));
      if (ok) done();
    } catch (e) {
      if (!controller.signal.aborted) {
        setKode(null);
        bytt(fra);
        setFeil(feiltekst(e));
      }
    } finally {
      if (pending.current === controller) { pending.current = null; setOpptatt(false); }
    }
  };
  const medSkjold = () => (paaWeb ? login!() : domene ? void koble() : bytt('adresse'));
  const aapne = () => {
    svar.current?.(true);
    svar.current = null;
    setKode((k) => (k ? { ...k, aapnet: true } : k));
  };

  // Nettversjonen står alt på Musikk-serveren. Der fortsetter «Logg inn med Skjold» i serverens egen innlogging.
  const paaWeb = Platform.OS === 'web' && !!login;
  const lav = steg !== 'velkomst';
  const brett = width >= 760;
  const kolonne = Math.min(width - safe.left - safe.right, 520);
  const toppHoyde = lav ? safe.top + (height < 620 ? 120 : 190) : Math.max(safe.top + 250, Math.min(height * 0.5, 520));
  const overskrift = { color: f.blekk, fontFamily: fonts.bold, letterSpacing: -1 } as const;
  const brod = { color: f.dempet, fontFamily: fonts.regular, fontSize: 16, lineHeight: 23 } as const;

  useEffect(() => { if (klar) oppstart.meldKlar(); }, [klar]);
  if (!klar) return <View style={{ flex: 1, backgroundColor: f.ark }} />;
  return (
    <View style={{ flex: 1, backgroundColor: f.ark }}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentInsetAdjustmentBehavior="never" bounces={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: skrivebord ? 0 : safe.bottom + 16 }}>
          {!skrivebord && <View style={brett ? { width: kolonne, alignSelf: 'center', marginTop: safe.top + 24, borderRadius: 36, overflow: 'hidden' } : undefined}>
            <Topp hoyde={brett ? toppHoyde - safe.top : toppHoyde} bredde={brett ? kolonne : width} topp={brett ? 0 : safe.top} lav={lav} rolig={rolig} demo={steg === 'velkomst' && Platform.OS === 'web' ? () => void demo() : undefined} opptatt={opptatt} />
          </View>}
          <Kontoramme demo={() => void demo()} opptatt={opptatt} lokal={lokal}
            aktiv="meny" login={login} meny={() => bytt('valg')} server={() => bytt('adresse')}>
          <Animated.View style={{ ...(skrivebord ? {} : { flexGrow: 1, width: kolonne, alignSelf: 'center' as const, paddingHorizontal: 24, paddingLeft: 24 + (brett ? 0 : safe.left), paddingRight: 24 + (brett ? 0 : safe.right), paddingTop: lav ? 22 : 30 }), gap: 14, opacity: inn, transform: [{ translateY: inn.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
            {steg === 'velkomst' ? (
              <>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={{ ...overskrift, fontSize: skrivebord ? 44 : 32, lineHeight: skrivebord ? 52 : 38 }}>Din musikk overalt</Text>
                <Text maxFontSizeMultiplier={1.8} style={brod}>Samle album, spillelister og podkaster i ett bibliotek.</Text>
                {feil ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger, fontFamily: fonts.medium, fontSize: 14 }}>{feil}</Text> : null}
                <View style={{ flexGrow: 1, minHeight: 24 }} />
                 {skrivebord ? <Valg f={f} tekst="Logg inn med Skjold" onPress={medSkjold} /> : <Skyv onFerdig={medSkjold} rolig={rolig} />}
                {domene || paaWeb ? <Lenke f={f} tekst="Andre måter å komme i gang på" onPress={() => bytt('valg')} /> : null}
                {/* Demo: én diskret lenke nederst på første skjerm, bare på iPhone og iPad. Nettversjonen har den i toppen. */}
                {innlogging.kanUtenServer ? <Lenke f={f} tekst="Bruk uten server" onPress={() => void utenServer()} /> : null}
                {Platform.OS === 'ios' ? <Lenke f={f} tekst="Prøv demo" onPress={() => void demo()} dempet /> : null}
              </>
            ) : null}
            {steg === 'valg' ? (
              <>
                <Tilbake f={f} onPress={() => bytt('velkomst')} />
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={{ ...overskrift, fontSize: 28, lineHeight: 34 }}>Velg innlogging</Text>
                <Text maxFontSizeMultiplier={1.8} style={brod}>{domene ? 'Skjold ' + title + ' på ' + domene + '.' : 'Velg hvordan du vil koble til Skjold ' + title + '.'}</Text>
                {feil ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger, fontFamily: fonts.medium, fontSize: 14 }}>{feil}</Text> : null}
                <Valg f={f} tekst={opptatt ? 'Kobler til …' : 'Logg inn med Skjold'} onPress={medSkjold} />
                <Valg f={f} tekst="Finn eller bytt server" onPress={() => { avbryt(); bytt('adresse'); }} />
                <Valg f={f} tekst="Opprett konto" onPress={() => void innlogging.opprettKonto().then((ok) => { if (!ok) bytt('adresse'); }).catch((e) => setFeil(feiltekst(e)))} />
                {innlogging.kanUtenServer ? <Valg f={f} tekst="Bruk uten server" onPress={() => void utenServer()} /> : null}
                {lokal ? <Valg f={f} tekst="Fortsett lokalt" onPress={lokal} /> : null}
              </>
            ) : null}
            {steg === 'adresse' ? (
              <>
                <Tilbake f={f} onPress={() => { avbryt(); bytt(domene ? 'valg' : 'velkomst'); }} />
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={{ ...overskrift, fontSize: 28, lineHeight: 34 }}>Finn din Skjold Cloud</Text>
                <Text maxFontSizeMultiplier={1.8} style={brod}>Skriv inn domenet du fikk av servereieren. Skjold-appene på enheten husker det.</Text>
                <Text maxFontSizeMultiplier={1.6} style={{ color: f.blekk, fontFamily: fonts.semibold, fontSize: 14, marginTop: 4 }}>Skjold-domene</Text>
                <View style={{ minHeight: 56, borderRadius: 18, borderWidth: 1, borderColor: feil ? colors.danger : f.kant, backgroundColor: f.felt, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 }}>
                  <Text accessible={false} maxFontSizeMultiplier={1.6} style={{ color: f.dempet, fontFamily: fonts.semibold, fontSize: 17 }}>https://</Text>
                  <TextInput accessibilityLabel="Skjold-domene" placeholder="eksempel.no" placeholderTextColor={f.dempet}
                    value={server} onChangeText={(t) => { setServer(t); if (feil) setFeil(''); }} autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={160}
                    keyboardAppearance={mork ? 'dark' : 'light'} returnKeyType="go" onSubmitEditing={() => void lagre()} editable={!opptatt} maxFontSizeMultiplier={1.6}
                    style={{ flex: 1, color: f.blekk, fontFamily: fonts.semibold, fontSize: 17, paddingVertical: 14 }} />
                </View>
                {feil ? <Text accessibilityLiveRegion="polite" style={{ color: colors.danger, fontFamily: fonts.medium, fontSize: 14 }}>{feil}</Text> : null}
                <Hovedknapp f={f} tekst="Fortsett" onPress={() => void lagre()} opptatt={opptatt} pil />
                {login && !opptatt ? <Lenke f={f} tekst="Bruk lokal server" onPress={login} /> : null}
                {lokal && !domene && !opptatt ? <Lenke f={f} tekst="Fortsett lokalt" onPress={lokal} /> : null}
              </>
            ) : null}
            {steg === 'kode' && kode ? (
              <>
                <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={{ ...overskrift, fontSize: 28, lineHeight: 34 }}>{kode.aapnet ? 'Venter på godkjenning' : 'Godkjenn i Skjold OS'}</Text>
                <Text maxFontSizeMultiplier={1.8} style={brod}>Skriv inn koden på {kode.base}, og kom tilbake hit. Koden er gyldig i tre minutter.</Text>
                <View accessible accessibilityLabel={'Koden din er ' + kode.kode.split('').join(' ')}
                  style={{ borderRadius: 22, borderWidth: 1, borderColor: f.kant, backgroundColor: f.felt, paddingVertical: 20, alignItems: 'center' }}>
                  <Text maxFontSizeMultiplier={1.3} adjustsFontSizeToFit numberOfLines={1} style={{ color: f.blekk, fontFamily: fonts.mono, fontSize: 40, letterSpacing: 5 }}>{lesbarKode(kode.kode)}</Text>
                </View>
                {kode.aapnet
                  ? <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, minHeight: 58 }}><ActivityIndicator color={f.blekk} /><Text maxFontSizeMultiplier={1.6} style={{ ...brod, color: f.blekk }}>Venter på Skjold OS …</Text></View>
                  : <Hovedknapp f={f} tekst="Åpne Skjold OS" onPress={aapne} pil />}
                <Lenke f={f} tekst="Avbryt" onPress={() => { avbryt(); bytt('valg'); }} />
              </>
            ) : null}
          </Animated.View>
          </Kontoramme>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
