import { lagStil, useFarger } from '../tema';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Modal, PanResponder, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';
import { getItem, setItem } from '../storage';
import { DUR, FJAER, NATIVE, fart, fjaer, gummi, inn, reduceMotion, useReduceMotion, utAnim } from '../motion';
import { select } from '../haptics';
import { useIsWide } from '../hooks';
import { forPlattform, lesSett, settVedStart, usette, type Nyhet } from '../nyheter';
import { Pressable } from './Trykk';
import { SkjoldMark } from './SkjoldMark';
import { Glass } from './Glass';
import { T } from './ui';

// «Nytt i Skjold Musikk»: arket som forteller om nyheter etter en oppdatering (listen står i src/nyheter.ts).
// Samme oppførsel som i Skjold Notat:
// - vises én gang etter en oppdatering med nyheter brukeren ikke har sett, aldri på en ny installasjon og aldri
//   under innlogging (NyheterHost får `av` fra roten)
// - «sett» lagres lokalt per id (Keychain/Keystore på telefon, localStorage på web)
// - «Hva er nytt» i Innstillinger → Appen viser hele listen igjen (visNyheter)
// Telefon: arket ligger nederst i nesten full høyde og kan dras ned. Bredt (iPad, Mac, web): midt på skjermen.
// Bla med fingeren (motstand i endene), med prikkene eller med knappen «Neste» / «Fortsett».
// Bevegelse fra src/motion.ts. «Reduser bevegelse»: bare toning.

const NOKKEL = 'klang.nyheterSett';
/** Fantes innloggingen fra før da appen startet? Da er dette en oppdatering, ikke en ny installasjon. */
const DATA = 'klang.token';

type Tilstand = { klar: boolean; sett: string[]; vis: Nyhet[] | null };
let tilstand: Tilstand = { klar: false, sett: [], vis: null };
const lyttere = new Set<() => void>();
const sett = (t: Partial<Tilstand>) => { tilstand = { ...tilstand, ...t }; lyttere.forEach((l) => l()); };

let startet = false;
/** Kalles én gang ved oppstart, før innloggingen kan lagres (i roten, ved siden av api.load()). */
export function startNyheter() {
  if (startet) return;
  startet = true;
  void (async () => {
    const lagret = lesSett(await getItem(NOKKEL).catch(() => null));
    const varIBruk = Boolean(await getItem(DATA).catch(() => null));
    const s = settVedStart(lagret, varIBruk);
    if (!lagret) await setItem(NOKKEL, JSON.stringify(s)).catch(() => undefined);
    sett({ klar: true, sett: s });
  })();
}

function merkSett(ids: string[]) {
  const s = [...new Set([...tilstand.sett, ...ids])];
  sett({ sett: s });
  void setItem(NOKKEL, JSON.stringify(s)).catch(() => undefined);
}

/** «Hva er nytt»: hele listen for denne plattformen, også de som er sett. */
export function visNyheter() {
  const alle = forPlattform(Platform.OS);
  if (alle.length) sett({ vis: alle });
}

const bruk = () => useSyncExternalStore((fn) => { lyttere.add(fn); return () => lyttere.delete(fn); }, () => tilstand, () => tilstand);

/**
 * Ligger i roten. `av` = innlogging, oppsett eller ikke innlogget: da vises arket ikke av seg selv.
 * Etter oppstart venter det litt, så appen rekker å tegne seg først.
 */
export function NyheterHost({ av }: { av: boolean }) {
  const t = bruk();
  useEffect(() => {
    if (!t.klar || av || t.vis) return;
    const nye = usette(t.sett, Platform.OS);
    if (!nye.length) return;
    const id = setTimeout(() => sett({ vis: nye }), 1200);
    return () => clearTimeout(id);
  }, [t.klar, av, t.sett, t.vis]);
  if (!t.vis?.length) return null;
  return <Nyheter nyheter={t.vis} onFerdig={() => { merkSett(t.vis!.map((n) => n.id)); sett({ vis: null }); }} />;
}

function Nyheter({ nyheter, onFerdig }: { nyheter: Nyhet[]; onFerdig: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const bredt = useIsWide();
  const rolig = useReduceMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [ute, setUte] = useState(false);
  const vis = useRef(new Animated.Value(0)).current; // 0 = skjult, 1 = oppe
  const ned = useRef(new Animated.Value(0)).current; // dra ned for å lukke
  const x = useRef(new Animated.Value(0)).current; // innholdet sideveis
  const tone = useRef(new Animated.Value(1)).current; // innholdet ved bla

  const n = nyheter[Math.min(i, nyheter.length - 1)]!;
  const siste = i >= nyheter.length - 1;
  // PanResponder lages én gang; den leser det som gjelder nå fra ref-en.
  const nå = useRef({ i, siste, bredt, antall: nyheter.length, bredde: width });
  nå.current = { i, siste, bredt, antall: nyheter.length, bredde: width };

  useEffect(() => {
    if (reduceMotion()) inn(vis, 1, DUR.kort).start();
    else Animated.spring(vis, { ...FJAER.ark, toValue: 1, useNativeDriver: NATIVE, restDisplacementThreshold: 0.001, restSpeedThreshold: 0.001 }).start();
  }, [vis]);

  const ferdig = () => {
    if (ute) return;
    setUte(true);
    utAnim(vis, 0, DUR.lang).start(() => onFerdig());
  };
  const ferdigRef = useRef(ferdig);
  ferdigRef.current = ferdig;

  /** Til nyhet nummer `ny`. `fra` = siden den nye kommer fra (1 = høyre). */
  const til = (ny: number, fra = ny > nå.current.i ? 1 : -1) => {
    const k = Math.max(0, Math.min(nå.current.antall - 1, ny));
    if (k === nå.current.i) { fjaer(x, 0).start(); return; }
    select();
    setI(k);
    tone.setValue(0);
    if (reduceMotion()) x.setValue(0);
    else { x.setValue(fra * 56); fjaer(x, 0, 0, FJAER.ark).start(); }
    inn(tone, 1, DUR.middels).start();
  };
  const tilRef = useRef(til);
  tilRef.current = til;

  // Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned).
  const modus = useRef<'bla' | 'lukk' | 'av' | null>(null);
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.hypot(g.dx, g.dy) > 8,
      onPanResponderGrant: () => { modus.current = null; },
      onPanResponderMove: (_e, g) => {
        const c = nå.current;
        if (!modus.current) modus.current = Math.abs(g.dx) > Math.abs(g.dy) ? 'bla' : !c.bredt && g.dy > 0 ? 'lukk' : 'av';
        if (modus.current === 'bla') {
          // Motstand når det ikke finnes flere nyheter den veien
          const kant = (g.dx > 0 && c.i === 0) || (g.dx < 0 && c.siste);
          x.setValue(kant ? gummi(g.dx, 50) : g.dx);
        } else if (modus.current === 'lukk') {
          ned.setValue(g.dy >= 0 ? g.dy : gummi(g.dy, 30));
        }
      },
      onPanResponderRelease: (_e, g) => {
        const c = nå.current, m = modus.current;
        modus.current = null;
        if (m === 'bla') {
          const d = (g.dx < -60 || g.vx < -0.45) && !c.siste ? 1 : (g.dx > 60 || g.vx > 0.45) && c.i > 0 ? -1 : 0;
          if (d) tilRef.current(c.i + d, d);
          else fjaer(x, 0, fart(g.vx)).start();
        } else if (m === 'lukk') {
          if (g.dy > 140 || (g.vy > 0.55 && g.dy > 10)) ferdigRef.current();
          else fjaer(ned, 0, fart(g.vy)).start();
        }
      },
      onPanResponderTerminate: () => { modus.current = null; fjaer(x, 0).start(); fjaer(ned, 0).start(); },
    }),
  ).current;

  const plass = bredt
    ? { width: Math.min(440, width - 32), height: Math.min(720, height - 64), left: (width - Math.min(440, width - 32)) / 2, top: (height - Math.min(720, height - 64)) / 2 }
    : { left: 8, right: 8, top: insets.top + 14, bottom: Math.max(8, insets.bottom) };
  // Telefon: glir opp nedenfra. Bredt: vokser litt fra midten. «Reduser bevegelse»: bare toning.
  const flytt = rolig
    ? []
    : bredt
      ? [{ scale: vis.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }]
      : [{ translateY: Animated.add(vis.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }), ned) }];

  return (
    <Modal visible transparent animationType="none" onRequestClose={ferdig} statusBarTranslucent>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.5)', opacity: vis }]}>
        <Pressable trykk={false} haptikk={false} style={StyleSheet.absoluteFill} onPress={ferdig} accessibilityLabel="Lukk" />
      </Animated.View>
      <Animated.View
        {...pan.panHandlers}
        accessibilityViewIsModal
        accessibilityLabel="Nytt i Skjold Musikk"
        style={[s.ark, plass, { opacity: rolig || bredt ? vis : 1, transform: flytt }]}
      >
        <Animated.View style={{ flex: 1, minHeight: 0, opacity: tone, transform: [{ translateX: x }] }}>
          <View style={s.bilde}>
            <LinearGradient colors={['#F6D78F', '#E9B85A', '#C98A2C']} start={{ x: 0.15, y: 0 }} end={{ x: 0.85, y: 1 }} style={StyleSheet.absoluteFill} />
            {/* Egen flate: på nett ble tegningen ellers liggende bak den gylne bakgrunnen. */}
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}><Illustrasjon navn={n.illustrasjon} /></View>
            <Glass radius={16} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(11,11,12,0.55)'} style={s.merke}>
              <View style={s.merkeInne}>
                <SkjoldMark size={11} />
                <T weight="semibold" size={13} color={colors.lys ? colors.text : '#F2F2EE'}>Nytt i Skjold Musikk{n.versjon ? ` ${n.versjon}` : ''}</T>
              </View>
            </Glass>
          </View>
          <View style={{ paddingHorizontal: 28, paddingTop: 14 }}>
            <T weight="bold" size={24} style={{ lineHeight: 30, marginBottom: 10 }} accessibilityRole="header">{n.tittel}</T>
            <T size={17} color={colors.textDim} style={{ lineHeight: 25 }}>{n.tekst}</T>
          </View>
        </Animated.View>
        {nyheter.length > 10 ? (
          <View style={[s.prikker, { alignItems: 'center', gap: 24 }]}>
            <Pressable onPress={() => til(i - 1)} disabled={!i} hitSlop={14} style={{ opacity: i ? 1 : 0.3 }} accessibilityRole="button" accessibilityLabel="Forrige nyhet"><T weight="semibold" size={15}>Forrige</T></Pressable>
            <T size={14} color={colors.textDim}>{i + 1} av {nyheter.length}</T>
            <Pressable onPress={ferdig} hitSlop={14} accessibilityRole="button"><T weight="semibold" size={15}>Lukk</T></Pressable>
          </View>
        ) : nyheter.length > 1 ? (
          <View style={s.prikker}>
            {nyheter.map((p, k) => (
              <Pressable key={p.id} trykk={false} haptikk={false} onPress={() => til(k)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Nyhet ${k + 1} av ${nyheter.length}`} accessibilityState={{ selected: k === i }}>
                <View style={[s.prikk, k === i ? s.prikkPå : null]} />
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={{ padding: 22, paddingBottom: 18 }}>
          <Pressable onPress={() => (siste ? ferdig() : til(i + 1))} accessibilityRole="button" style={s.knapp}>
            <LinearGradient colors={['#F0C46A', '#D9A441']} style={StyleSheet.absoluteFill} />
            <T weight="semibold" size={17} color="#0B0B0C">{siste ? 'Fortsett' : 'Neste'}</T>
          </Pressable>
        </View>
      </Animated.View>
    </Modal>
  );
}

// Tegningene. Egne, enkle motiver i Skjold-stil (mørkt, hvitt og gull på den gylne flaten).
const MORK = '#141416';
const FLATE = '#232325';
const GULL = '#F0C46A';
const LYS = '#F2F2EE';

function Illustrasjon({ navn }: { navn: Nyhet['illustrasjon'] }) {
  const svg = { width: '72%', height: '82%', viewBox: '0 0 240 260' } as const;
  if (navn === 'bevegelse') {
    // Telefonen med spilleren som glir opp fra minispilleren, og fartsstreker.
    return (
      <Svg {...svg} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Rect x={52} y={14} width={136} height={246} rx={26} fill={MORK} />
        <Rect x={58} y={20} width={124} height={234} rx={21} fill={FLATE} />
        {[40, 54, 68].map((y) => <Rect key={y} x={70} y={y} width={y === 40 ? 64 : 92} height={6} rx={3} fill="#3A3A3C" />)}
        {/* Spilleren på vei opp */}
        <Rect x={64} y={92} width={112} height={156} rx={18} fill="#2E2E31" />
        <Rect x={84} y={106} width={72} height={72} rx={12} fill={GULL} />
        <Path d="M112 128v28l22-14z" fill={MORK} />
        <Rect x={80} y={192} width={80} height={6} rx={3} fill={LYS} />
        <Rect x={80} y={206} width={52} height={5} rx={2.5} fill="#8B8B86" />
        <Rect x={80} y={222} width={80} height={3} rx={1.5} fill="#4A4A4D" />
        <Rect x={80} y={222} width={34} height={3} rx={1.5} fill={GULL} />
        <Rect x={108} y={98} width={24} height={4} rx={2} fill="#5A5A5E" />
        {/* Fartsstreker */}
        {[[22, 150, 24], [16, 170, 30], [24, 190, 20], [196, 160, 24], [198, 180, 30]].map(([x0, y0, l]) => (
          <Rect key={`${x0}-${y0}`} x={x0} y={y0} width={4} height={l} rx={2} fill={MORK} opacity={0.35} />
        ))}
      </Svg>
    );
  }
  if (navn === 'ko') {
    // Køen: rader med håndtak, én rad løftet ut og flyttet, og en sveipet rad med «spill neste».
    const rad = (y: number, løftet = false, dx = 0) => (
      <G key={y} x={dx}>
        <Rect x={34} y={y} width={172} height={40} rx={12} fill={løftet ? '#2E2E31' : FLATE} />
        <Rect x={44} y={y + 8} width={24} height={24} rx={6} fill={løftet ? GULL : '#3A3A3C'} />
        <Rect x={78} y={y + 12} width={70} height={6} rx={3} fill={LYS} />
        <Rect x={78} y={y + 24} width={44} height={4} rx={2} fill="#8B8B86" />
        {[0, 6, 12].map((k) => <Rect key={k} x={176} y={y + 13 + k} width={18} height={2.4} rx={1.2} fill={løftet ? GULL : '#6A6A6E'} />)}
      </G>
    );
    return (
      <Svg {...svg} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Rect x={22} y={24} width={196} height={220} rx={24} fill={MORK} />
        {rad(40)}
        {rad(88)}
        {/* Sveipet rad: gull «spill neste» bak */}
        <Rect x={34} y={136} width={172} height={40} rx={12} fill={GULL} />
        <Path d="M46 148v16l12-8zM60 148v16l12-8z" fill={MORK} />
        {rad(136, false, 44)}
        {rad(190, true, -6)}
        <Path d="M214 214c10-6 10-22 0-28" stroke={GULL} strokeWidth={3} fill="none" strokeLinecap="round" />
        <Path d="M209 184l5 2-1 5" stroke={GULL} strokeWidth={3} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
    );
  }
  if (navn === 'adresse') {
    // Telefonen i midten med tre veier til serveren: hjemme, Tailscale og ute. Den beste er gull og har en hake.
    return (
      <Svg {...svg} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Rect x={84} y={150} width={72} height={100} rx={14} fill={MORK} />
        <Rect x={90} y={156} width={60} height={88} rx={10} fill={FLATE} />
        <Rect x={102} y={176} width={36} height={36} rx={8} fill={GULL} />
        <Path d="M110 194l6 6 12-12" stroke={MORK} strokeWidth={4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Path d="M120 150V96" stroke={GULL} strokeWidth={5} strokeLinecap="round" />
        <Path d="M106 152L58 98M134 152l48-54" stroke={MORK} strokeWidth={4} strokeDasharray="2 9" strokeLinecap="round" opacity={0.5} />
        {/* Hjemme (hus), Tailscale (ni prikker), ute (klode) */}
        <Circle cx={54} cy={78} r={26} fill={MORK} opacity={0.75} />
        <Path d="M42 82l12-11 12 11v11H42z" fill={LYS} opacity={0.7} />
        <Circle cx={120} cy={70} r={30} fill={MORK} />
        {[-10, 0, 10].map((dx) => [-10, 0, 10].map((dy) => <Circle key={`${dx}${dy}`} cx={120 + dx} cy={70 + dy} r={3.4} fill={dx === 0 || dy === 0 ? GULL : '#5A5A5E'} />))}
        <Circle cx={186} cy={78} r={26} fill={MORK} opacity={0.75} />
        <Circle cx={186} cy={78} r={12} stroke={LYS} strokeWidth={2.4} fill="none" opacity={0.7} />
        <Path d="M174 78h24M186 66c-6 7-6 17 0 24M186 66c6 7 6 17 0 24" stroke={LYS} strokeWidth={2} fill="none" opacity={0.7} />
      </Svg>
    );
  }
  if (navn === 'ikoner') {
    // Tre app-ikoner side om side: lyst, mørkt og tonet. Motivet er et enkelt notehode med strek.
    const ikon = (x: number, bak: string, motiv: string, kant?: string) => (
      <G key={x}>
        <Rect x={x} y={92} width={64} height={64} rx={16} fill={bak} stroke={kant} strokeWidth={kant ? 1.5 : 0} />
        <Circle cx={x + 27} cy={134} r={9} fill={motiv} />
        <Path d={`M${x + 35} 134V106l12 6`} stroke={motiv} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </G>
    );
    return (
      <Svg {...svg} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Rect x={10} y={60} width={220} height={130} rx={28} fill={MORK} opacity={0.9} />
        {ikon(20, LYS, '#C98A2C')}
        {ikon(88, '#0B0B0C', GULL, '#3A3A3C')}
        {ikon(156, '#000000', '#BDBDB8', '#3A3A3C')}
        {[52, 120, 188].map((cx, k) => <Circle key={cx} cx={cx} cy={176} r={3} fill={k === 1 ? GULL : '#6A6A6E'} />)}
      </Svg>
    );
  }
  return (
    <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: MORK, alignItems: 'center', justifyContent: 'center' }}>
      <SkjoldMark size={40} />
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  ark: {
    position: 'absolute',
    borderRadius: 40,
    backgroundColor: colors.surface,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: `rgba(${colors.blekk},0.08)`,
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 25,
    shadowOffset: { width: 0, height: -10 },
    elevation: 16,
  },
  bilde: { flex: 1, minHeight: 0, margin: 10, borderRadius: 32, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  merke: { position: 'absolute', left: 16, top: 16 },
  merkeInne: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 7 },
  prikker: { flexDirection: 'row', justifyContent: 'center', gap: 9, paddingTop: 18 },
  prikk: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.surface3 },
  prikkPå: { backgroundColor: colors.text, transform: [{ scale: 1.25 }] },
  knapp: { height: 56, borderRadius: 28, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
}));

