import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Animated, Easing, Keyboard, KeyboardAvoidingView, PanResponder, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, TextInput,
  View, useColorScheme, useWindowDimensions, type TextStyle, type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Defs, Path, RadialGradient, Rect, Stop, SvgXml } from 'react-native-svg';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Haptics } from '../haptikk';
import { SkjoldKontoMerke } from '../components/SkjoldLoginKnapp';
import { VARIANT } from '../variant';
import { DRA_FERDIG, STUDIO, bland, draPil, draTrinn, gjenstår, medAlfa, merkeXml, sceneXml } from '../logikk/studio';
import { D, Felt, Hoved, Lenke, MERKE, Ramme, SKRIFT, Valg, s, useFarger, usePendel } from './deler';
import { DriveInnlogging, type DriveStart } from './DriveInnlogging';
import { innlogging, type Paring } from '../innlogging/lag';
import { FEIL, InnloggingFeil, førsteSteg, type FeilSlag } from '../logikk/innlogging';
import { FEILTEKST } from './tekster';

// Velkomsten og innloggingen fra Studio (Skjold-OS/Studio/Velkomst.html og Innlogging.html), bygget i React Native for
// Skjold Kontor, Dokument, Regneark og Presentasjon. Hver app har sine egne ord, farger og sin egen illustrasjon
// (src/logikk/studio.ts). Bakgrunnen går helt ut bak statusfeltet og hjemindikatoren; innholdet holder seg innenfor.
// Innloggingen er paringen mot Skjold OS (./paring.ts): adressen, koden i appen, godkjenning i systemnettleseren.

const MØRK = '#11131a';
/** Overskriften på én linje (lyst utseende og skjermleser): «Skriv, del og skap», «Se tallene klart». */
const TITTEL = D.ord.join(' ').replace('Skriv del', 'Skriv, del');

type Steg = 'velkomst' | 'server' | 'metoder' | 'gjenoppta' | 'venter' | FeilSlag;

export interface Props {
  /** Ferdig innlogget. */
  done: () => void;
  /** Start rett i de andre innloggingsvalgene (ruten /login, og lenker fra Skjold Drive). */
  drive?: DriveStart;
}

export function StudioInnlogging({ done, drive }: Props) {
  const [steg, sett] = useState<Steg>('velkomst');
  const [andre, settAndre] = useState<DriveStart | null>(drive ?? null);
  const andreValg = (valg: DriveStart) => { stopp(); settMelding(''); settAndre(valg); };
  const [vert, settVert] = useState('');
  const [konto, settKonto] = useState(false);
  const [paring, settParing] = useState<Paring | null>(null);
  const [opptatt, settOpptatt] = useState(false);
  const [melding, settMelding] = useState('');
  const avbryt = useRef<AbortController | null>(null);

  // Domenet skrives én gang: finnes det i lageret Skjold-appene deler, hopper appen over domenefeltet.
  useEffect(() => {
    void innlogging.husketDomene().then((v) => settVert((nå) => nå || v));
    void innlogging.harKonto().then(settKonto);
  }, []);
  useEffect(() => () => avbryt.current?.abort(), []);

  const stopp = () => { avbryt.current?.abort(); avbryt.current = null; settOpptatt(false); settParing(null); };
  const gå = (til: Steg) => { stopp(); settMelding(''); sett(til); };

  /** Starter paringen mot adressen, viser koden og venter på godkjenningen. */
  async function koble(adresse: string) {
    if (avbryt.current) return;
    Keyboard.dismiss();
    const styring = new AbortController();
    avbryt.current = styring;
    settOpptatt(true);
    settMelding('');
    try {
      const p = await innlogging.startGodkjenning(adresse, styring.signal);
      if (styring.signal.aborted) return;
      settParing(p);
      sett('venter');
      await innlogging.ventPåGodkjenning(p, styring.signal);
      if (styring.signal.aborted) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      done();
    } catch (e) {
      if (styring.signal.aborted) return;
      settParing(null);
      sett(e instanceof InnloggingFeil ? e.slag : 'ingen-kontakt');
    } finally {
      if (avbryt.current === styring) { avbryt.current = null; settOpptatt(false); }
    }
  }

  const feilside = (e: unknown) => { stopp(); sett(e instanceof InnloggingFeil ? e.slag : 'ingen-kontakt'); };
  const velgServer = async () => {
    Keyboard.dismiss();
    try {
      settVert(await innlogging.settDomene(vert));
      gå('metoder');
    } catch (e) {
      if (e instanceof InnloggingFeil && e.slag === 'ugyldig-adresse') settMelding('Skriv et domene uten sti, for eksempel sky.eksempel.no.');
      else feilside(e);
    }
  };
  const loggInn = () => gå(førsteSteg({ domene: vert, konto }));
  const opprettKonto = () => void innlogging.opprettKonto().catch(feilside);
  const demo = async () => { try { await innlogging.startDemo(); } catch { settMelding('Kunne ikke starte demoen.'); } };

  if (andre) return <DriveInnlogging start={andre} tilbake={() => settAndre(null)} />;
  if (steg === 'velkomst') return <Velkomst loggInn={loggInn} demo={innlogging.harDemo() ? demo : null} />;

  const k = D.navn;
  const prøvIgjen = <Hoved tittel="Prøv igjen" trykk={() => (vert ? (sett('metoder'), void koble(vert)) : gå('server'))} />;
  type Side = { tittel: string; tekst: string; merke?: 'varsel'; tilbake: Steg; innhold: ReactNode };
  const sider: Record<Exclude<Steg, 'velkomst'>, Side> = {
    server: {
      tittel: 'Finn din Skjold Cloud', tekst: 'Skriv inn adressen du fikk av servereieren. Appen husker den til neste gang.', tilbake: 'velkomst',
      innhold: <>
        <Felt etikett="Skjold-domene" foran="https://" value={vert} onChangeText={settVert} send={() => void velgServer()}
          placeholder="sky.eksempel.no" keyboardType="url" returnKeyType="go" autoComplete="off" maxLength={160} />
        <Hoved tittel="Fortsett" trykk={() => void velgServer()} />
        <Lenke tittel="Bruk lokal server" trykk={() => andreValg({ lokal: true })} />
      </>,
    },
    metoder: {
      tittel: 'Hvordan vil du logge inn?', tekst: vert, tilbake: 'velkomst',
      innhold: <>
        <Hoved tittel={opptatt ? 'Kobler til …' : 'Godkjenn i Skjold OS'} trykk={() => void koble(vert)} av={opptatt} />
        {/* Valg som mangler rute hos Skjold (src/innlogging/plassholder.ts), vises ikke. */}
        {innlogging.har('F2') ? <Valg tittel="Bruk passnøkkel" trykk={() => andreValg({ skjold: true, metode: 'passkey' })} /> : null}
        {innlogging.har('F3') ? <Valg tittel="Skann QR-kode" trykk={() => andreValg({ skjold: true, metode: 'qr' })} /> : null}
        {innlogging.har('F4') ? <Lenke tittel="Bruk passord og kode" trykk={() => andreValg({ skjold: true, metode: 'passord' })} /> : null}
        {innlogging.har('F7') ? <Lenke tittel="Glemt passordet?" trykk={() => andreValg({ skjold: true, metode: 'reset' })} /> : null}
        {innlogging.har('F6') ? <Lenke tittel="Opprett konto" trykk={opprettKonto} /> : null}
        <Lenke tittel="Finn eller bytt server" trykk={() => gå('server')} />
      </>,
    },
    gjenoppta: {
      tittel: 'Velkommen tilbake', tekst: `Skjold ${k} kan bruke kontoen fra ${vert}.`, tilbake: 'velkomst',
      innhold: <>
        <Hoved tittel={opptatt ? 'Kobler til …' : 'Fortsett'} trykk={() => void koble(vert)} av={opptatt} />
        <Lenke tittel="Bruk en annen konto" trykk={() => { void innlogging.glemKonto(); settKonto(false); gå('metoder'); }} />
      </>,
    },
    venter: {
      tittel: 'Godkjenn i Skjold OS', tekst: 'Åpne Skjold OS, logg inn og skriv inn koden. Kom så tilbake hit.', tilbake: 'metoder',
      innhold: paring ? <>
        <Kode p={paring} />
        <Hoved tittel="Åpne Skjold OS" trykk={() => void innlogging.åpneGodkjenning(paring, k).catch(() => settMelding('Kunne ikke åpne nettleseren.'))} />
        <Lenke tittel="Avbryt" trykk={() => gå('metoder')} />
      </> : null,
    },
    // Hver feil fra innloggingslaget har sin egen side og melding (src/studio/tekster.ts).
    ...(Object.fromEntries(FEIL.map((slag) => [slag, {
      ...FEILTEKST[slag], merke: 'varsel' as const, tilbake: (slag === 'ugyldig-adresse' || !vert ? 'server' : 'metoder') as Steg,
      innhold: slag === 'ingen-kontakt' || slag === 'utløpt' || slag === 'for-mange-forsøk'
        ? <>{prøvIgjen}<Lenke tittel="Bytt server" trykk={() => gå('server')} /></>
        : <><Valg tittel="Bytt server" trykk={() => gå('server')} />{prøvIgjen}</>,
    }])) as Record<FeilSlag, Side>),
  };
  const side = sider[steg];
  return (
    <Ramme tittel={side.tittel} tekst={side.tekst} merke={side.merke} melding={melding} tilbake={() => gå(side.tilbake)}>
      {side.innhold}
    </Ramme>
  );
}

// ── Velkomsten ────────────────────────────────────────────────────────────────────────────────────────────────────

function Velkomst({ loggInn, demo }: { loggInn: () => void; demo: (() => void) | null }) {
  const lys = useColorScheme() === 'light';
  const inn = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  // Enheten i Studio er hundredeler av bredden på telefonen (cqw). På brede skjermer holder innholdet telefonbredde,
  // mens bakgrunnen fyller hele skjermen.
  const bredde = Math.min(width - inn.left - inn.right, 480);
  const u = bredde / 100;
  const pust = usePendel(7000);
  const kort = height < 150 * u;

  const merke = (
    <View style={[lys ? { backgroundColor: '#111321eb', borderRadius: 18 * u, paddingVertical: 1.6 * u, paddingLeft: 2 * u, paddingRight: 3.5 * u } : null, s.rad, { gap: 2 * u, alignSelf: 'flex-start' }]}>
      <SvgXml xml={MERKE} width={(lys ? 7 : 9) * u} height={(lys ? 7 : 9) * u} />
      <Text maxFontSizeMultiplier={1.3} style={{ fontFamily: SKRIFT.fet, fontSize: (lys ? 4.5 : 5.6) * u, letterSpacing: -0.05 * 5 * u, color: 'white' }}>{D.navn}</Text>
    </View>
  );
  const bunn = (
    <View style={{ gap: (lys ? 2 : 3) * u, flexDirection: lys ? 'column-reverse' : 'column' }}>
      {/* Én diskret lenke til demoen, bare her og bare der plattformen har demo (iPhone og iPad; ikke Android). */}
      {demo ? (
        <Pressable accessibilityRole="button" onPress={demo} style={{ alignSelf: 'center', paddingVertical: 2.5 * u, paddingHorizontal: 3 * u, minHeight: 44, justifyContent: 'center' }}>
          <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: SKRIFT.halvfet, fontSize: Math.max(13, 3.5 * u), textAlign: 'center', color: lys ? '#14141999' : '#ffffff99' }}>Prøv demo</Text>
        </Pressable>
      ) : null}
      <Glidebryter u={u} lys={lys} ferdig={loggInn} />
    </View>
  );

  if (lys) {
    const til = bland(D.farge, D.bakgrunn, 0.4);
    return (
      <View style={{ flex: 1, backgroundColor: '#fffcf8' }}>
        <StatusBar barStyle="light-content" />
        <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1 }} contentInsetAdjustmentBehavior="never">
          <LinearGradient colors={[D.farge, til]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={{ height: Math.min(110 * u, height * 0.52) + inn.top, borderBottomLeftRadius: 9 * u, borderBottomRightRadius: 9 * u, overflow: 'hidden', alignItems: 'center' }}>
            <View style={{ width: bredde, flex: 1, paddingTop: inn.top + 5 * u, paddingHorizontal: 6 * u }}>
              {merke}
              <View style={s.midt}><Ark u={u * (kort ? 0.8 : 1)} /></View>
            </View>
          </LinearGradient>
          <View style={{ width: bredde, alignSelf: 'center', flexGrow: 1, paddingHorizontal: 6 * u, paddingTop: 7 * u, paddingBottom: inn.bottom + 4 * u, justifyContent: 'space-between', gap: 5 * u }}>
            <View>
              <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={{ fontFamily: SKRIFT.fet, fontSize: 8.5 * u, lineHeight: 8.5 * u * 1.08, letterSpacing: -0.05 * 8.5 * u, color: '#141419' }}>{TITTEL}</Text>
              <Text maxFontSizeMultiplier={1.6} style={{ fontFamily: SKRIFT.vanlig, fontSize: Math.max(14, 3.7 * u), lineHeight: Math.max(14, 3.7 * u) * 1.45, color: '#535362', marginTop: 3 * u }}>{D.beskrivelse}</Text>
            </View>
            {bunn}
          </View>
        </ScrollView>
      </View>
    );
  }

  const stor = 14 * u;
  const linje: TextStyle = { fontFamily: SKRIFT.fet, fontSize: stor, lineHeight: stor * 1.07, letterSpacing: -0.068 * stor, color: 'white' };
  const brikke = (tegn: string, bred: boolean) => (
    <View style={{ height: 13 * u, minWidth: 13 * u, width: bred ? 31 * u : undefined, paddingHorizontal: 2 * u, borderRadius: 18 * u, backgroundColor: bred ? '#f8f6ff' : D.farge, alignItems: 'center', justifyContent: 'center' }}>
      <Text allowFontScaling={false} style={{ fontFamily: SKRIFT.fet, fontSize: 9 * u, letterSpacing: -0.06 * 9 * u, color: MØRK }}>{tegn}</Text>
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: '#090b14' }}>
      <StatusBar barStyle="light-content" />
      <LinearGradient colors={['#090b14', D.bakgrunn, '#090b14']} locations={[0, 0.65, 1]} start={{ x: 0.42, y: 0 }} end={{ x: 0.58, y: 1 }} style={StyleSheet.absoluteFill} />
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
        opacity: pust.interpolate({ inputRange: [0, 1], outputRange: [1, 0.73] }),
        transform: [
          { translateX: pust.interpolate({ inputRange: [0, 1], outputRange: [0, -0.07 * width] }) },
          { translateY: pust.interpolate({ inputRange: [0, 1], outputRange: [0, 0.05 * height] }) },
          { scale: pust.interpolate({ inputRange: [0, 1], outputRange: [1, 1.13] }) },
        ],
      }]}>
        <Svg width="100%" height="100%">
          <Defs><RadialGradient id="glo" cx="60%" cy="62%" rx="52%" ry="52%">
            <Stop offset="0" stopColor={D.farge} stopOpacity={0.52} /><Stop offset="1" stopColor={D.farge} stopOpacity={0} />
          </RadialGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#glo)" />
        </Svg>
      </Animated.View>
      <ScrollView bounces={false} contentInsetAdjustmentBehavior="never" contentContainerStyle={{ flexGrow: 1, alignItems: 'center' }}>
        <View style={{ width: bredde, flexGrow: 1, paddingTop: inn.top + (kort ? 4 : 8) * u, paddingBottom: inn.bottom + (kort ? 5 : 12) * u, paddingHorizontal: 6 * u }}>
          {merke}
          <View accessible accessibilityRole="header" accessibilityLabel={TITTEL} style={{ marginTop: (kort ? 4 : 7) * u }}>
            <View style={[s.rad, { gap: 3 * u }]}><Text allowFontScaling={false} style={linje}>{D.ord[0]}</Text>{brikke(D.brikker[0], true)}</View>
            <View style={[s.rad, { gap: 3 * u }]}>{brikke(D.brikker[1], false)}<Text allowFontScaling={false} style={linje}>{D.ord[1]}</Text></View>
            <Text allowFontScaling={false} style={linje}>{D.ord[2]}</Text>
          </View>
          <View style={[s.midt, { minHeight: 46 * u }]}><Ark u={u * (kort ? 0.72 : 1)} /></View>
          {bunn}
        </View>
      </ScrollView>
    </View>
  );
}

/** Arket som svever (.float og .paper i Velkomst.html). */
function Ark({ u }: { u: number }) {
  const sveve = usePendel(5000);
  const rader: ViewStyle = { marginTop: 4 * u, height: 2.5 * u, borderRadius: 4 * u, backgroundColor: '#19172631' };
  return (
    <Animated.View accessible={false} importantForAccessibility="no-hide-descendants" style={{
      width: 68 * u, height: 61 * u,
      transform: [
        { translateY: sveve.interpolate({ inputRange: [0, 1], outputRange: [2 * u, -2 * u] }) },
        { rotate: sveve.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '3deg'] }) },
      ],
    }}>
      <View style={{ position: 'absolute', left: 6 * u, top: 3 * u, width: 55 * u, height: 54 * u, transform: [{ rotate: '-8deg' }] }}>
        <View style={[StyleSheet.absoluteFill, { backgroundColor: medAlfa(D.farge, 0.24), borderRadius: 5 * u, transform: [{ rotate: '17deg' }] }]} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: 'white', borderRadius: 5 * u, padding: 6 * u, elevation: 6, shadowColor: '#000', shadowOpacity: 0.34, shadowRadius: 5 * u, shadowOffset: { width: 0, height: 6 * u } }]}>
          <Text allowFontScaling={false} style={{ fontFamily: SKRIFT.fet, fontSize: 6 * u, letterSpacing: -0.04 * 6 * u, color: '#161728' }}>{D.ark}</Text>
          {['100%', '77%', '100%', '55%'].map((w, i) => <View key={i} style={[rader, { width: w as `${number}%` }]} />)}
        </View>
      </View>
    </Animated.View>
  );
}

/** «Logg inn med Skjold»: dra knappen mot høyre, eller trykk. Tre små dunk underveis, det siste kraftigere. */
function Glidebryter({ u, lys, ferdig }: { u: number; lys: boolean; ferdig: () => void }) {
  const redusert = useReducedMotion();
  const høyde = Math.max(56, 17 * u);
  const pute = 1.2 * u;
  const [spor, settSpor] = useState(0);
  const [andel, settAndel] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const trinn = useRef(0);
  const vei = Math.max(1, spor - 2 * pute - spor * 0.72);
  const tilstand = useRef({ vei, ferdig });
  tilstand.current = { vei, ferdig };
  const hint = usePendel(1150);

  const respons = useMemo(() => {
    const flytt = (dx: number) => {
      const a = Math.max(0, Math.min(1, dx / tilstand.current.vei));
      x.setValue(a * tilstand.current.vei);
      settAndel(a);
      const t = draTrinn(a);
      if (t > trinn.current) {
        trinn.current = t;
        void Haptics.impactAsync(t === 3 ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
      }
    };
    const slipp = (dx: number) => {
      const fullført = dx >= tilstand.current.vei * DRA_FERDIG || Math.abs(dx) <= 5;
      trinn.current = 0;
      settAndel(0);
      Animated.timing(x, { toValue: 0, duration: redusert ? 0 : 240, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
      if (fullført) tilstand.current.ferdig();
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderGrant: () => { trinn.current = 0; },
      onPanResponderMove: (_, g) => flytt(g.dx),
      onPanResponderRelease: (_, g) => slipp(g.dx),
      onPanResponderTerminate: () => slipp(-99),
    });
  }, [redusert, x]);

  return (
    <View {...respons.panHandlers} accessible accessibilityRole="button" accessibilityLabel="Logg inn med Skjold"
      accessibilityActions={[{ name: 'activate' }]} onAccessibilityAction={() => ferdig()} onAccessibilityTap={ferdig}
      onLayout={(e) => settSpor(e.nativeEvent.layout.width)}
      style={{ height: høyde, padding: pute, borderRadius: 20 * u, backgroundColor: lys ? '#202127' : '#ffffff32', justifyContent: 'center', borderWidth: andel >= DRA_FERDIG ? 2 : 0, borderColor: '#ffffff85' }}>
      <View pointerEvents="none" style={[s.rad, { position: 'absolute', right: 5.5 * u, gap: 2.7 * u }]}>
        {[0, 1, 2].map((i) => {
          const p = draPil(andel, i);
          const hvile = andel > 0 || redusert ? 1 : hint.interpolate({ inputRange: [0, 0.2 + i * 0.16, 0.6 + i * 0.16, 1].map((v) => Math.min(1, v)), outputRange: [0.42, 1, 0.42, 0.42] });
          return (
            <Animated.View key={i} style={{ opacity: andel > 0 ? p.alfa : hvile, transform: [{ translateX: p.flytt * u }, { scale: p.skala }] }}>
              <Svg width={3.4 * u} height={4.6 * u} viewBox="0 0 10 14"><Path d="M2 1.5 8 7 2 12.5" fill="none" stroke="white" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" /></Svg>
            </Animated.View>
          );
        })}
      </View>
      <Animated.View pointerEvents="none" style={[s.rad, { width: '72%', height: '100%', backgroundColor: 'white', borderRadius: 12 * u, justifyContent: 'center', gap: 2 * u, transform: [{ translateX: x }] }]}>
        <SkjoldKontoMerke hoyde={5.2 * u} farge="#111219" />
        <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.2} style={{ fontFamily: SKRIFT.halvfet, fontSize: Math.max(14, 4.25 * u), letterSpacing: -0.04 * 4.25 * u, color: '#101014', flexShrink: 1 }}>Logg inn med Skjold</Text>
      </Animated.View>
    </View>
  );
}

/** Koden du skriver inn på Skjold OS (.matchCode), og hvor lenge den gjelder. */
function Kode({ p }: { p: Paring }) {
  const f = useFarger();
  const [nå, settNå] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => settNå(Date.now()), 500); return () => clearInterval(t); }, []);
  return (
    <View style={{ gap: 9 }}>
      <View accessible accessibilityLabel={'Koden din er ' + p.kode.split('').join(' ')}
        style={[s.midt, { flex: 0, minHeight: 122, borderRadius: 24, borderWidth: 1, borderColor: '#88888844', backgroundColor: medAlfa(D.farge, 0.2) }]}>
        <Text selectable adjustsFontSizeToFit numberOfLines={1} maxFontSizeMultiplier={1.2} style={{ fontFamily: SKRIFT.fet, fontSize: 52, letterSpacing: 6, color: f.tekst, fontVariant: ['tabular-nums'] }}>{p.kode}</Text>
      </View>
      <Text style={{ fontFamily: SKRIFT.vanlig, fontSize: 13, color: f.dempet, textAlign: 'center' }}>{p.domene} · gyldig i {gjenstår(p.frist, nå)}</Text>
      {p.kjennemerke ? (
        <Text selectable accessibilityLabel={'Serverens kjennemerke ' + p.kjennemerke} style={{ fontFamily: SKRIFT.middels, fontSize: 13, color: f.dempet, textAlign: 'center' }}>Serverens kjennemerke: {p.kjennemerke}</Text>
      ) : null}
    </View>
  );
}

