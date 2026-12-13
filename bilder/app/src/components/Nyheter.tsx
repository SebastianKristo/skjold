import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Modal, PanResponder, Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FJAER, KURVE_INN, KURVE_UT, NATIVE, VARIGHET, reduserBevegelse } from '../bevegelse';
import { Haptics } from '../haptikk';
import { NYHETER, forEnhet, medSett, plattformerFor, startSett, usette, type Nyhet } from '../nyheter';
import { getJson, setJson } from '../storage';
import { skalLukke } from '../sveip';
import { colors } from '../theme';
import { BilderMark } from './Brand';
import { NyheterTegning } from './NyheterTegning';
import { Pressable } from './Trykk';
import { T } from './ui';

// «Hva er nytt i Skjold Bilder»: arket som forteller om nyhetene etter en oppdatering. Listen står i nyheter.ts.
// Forbildet er Skjold Notat (notat/src/Nyheter.jsx): nederst i nesten full høyde på telefon, midt på skjermen på
// brede skjermer. Tegning på en gyllen flate øverst, tittel og tekst, prikker og «Neste» / «Skjønner».
// Bla med fingeren (motstand i endene) eller med knappen. Dra arket ned for å lukke (telefon).
// Bevegelse: verdiene i bevegelse.ts (docs/bevegelse.md). «Reduser bevegelse»: bare toning.
//
// NyheterVert ligger i rotoppsettet. Den viser arket én gang etter en oppdatering med nyheter brukeren ikke har sett,
// aldri på en ny installasjon og aldri under innlogging. visAlleNyheter() viser hele listen igjen (Innstillinger → Om).

const NOKKEL = 'nyheter-sett';
const PLATTFORMER = plattformerFor(Platform.OS, Platform.OS === 'ios' && Boolean((Platform as { isPad?: boolean }).isPad));

// Arket som vises nå (null = ingen). `merk`: lagre dem som sett når arket lukkes.
type Vist = { nyheter: Nyhet[]; merk: boolean } | null;
let vist: Vist = null;
const lyttere = new Set<() => void>();
const settVist = (v: Vist) => { vist = v; lyttere.forEach((l) => l()); };
const abonner = (l: () => void) => { lyttere.add(l); return () => { lyttere.delete(l); }; };
const hent = () => vist;

/** Vis alle nyhetene for denne enheten, også de som er sett. */
export function visAlleNyheter() {
  const alle = forEnhet(PLATTFORMER, NYHETER);
  if (alle.length) settVist({ nyheter: alle, merk: true });
}

export function NyheterVert({ klar, innlogget, tillatt }: {
  /** Innloggingen er lest inn (api.ready). */
  klar: boolean;
  innlogget: boolean;
  /** Ikke på innloggings- og oppsettsidene. */
  tillatt: boolean;
}) {
  const v = useSyncExternalStore(abonner, hent, hent);
  const [lagret, setLagret] = useState<string[] | null | undefined>(undefined);
  const startet = useRef(false);
  const vistEtterOppdatering = useRef(false);

  // Første gang: ny installasjon eller oppdatering? Avgjøres før noen rekker å logge inn.
  useEffect(() => {
    if (!klar || startet.current) return;
    startet.current = true;
    void (async () => {
      const r = await getJson<unknown>(NOKKEL, null);
      let l = Array.isArray(r) ? r.filter((x): x is string => typeof x === 'string') : null;
      const ny = startSett(l, innlogget);
      if (ny) { await setJson(NOKKEL, ny); l = ny; }
      setLagret(l);
    })();
  }, [klar, innlogget]);

  // Etter en oppdatering: vis de usette, litt etter at appen har tegnet seg.
  useEffect(() => {
    if (lagret === undefined || !innlogget || !tillatt || vistEtterOppdatering.current || hent()) return;
    const nye = usette(lagret, PLATTFORMER);
    if (!nye.length) return;
    const t = setTimeout(() => {
      if (hent()) return;
      vistEtterOppdatering.current = true;
      settVist({ nyheter: nye, merk: true });
    }, 900);
    return () => clearTimeout(t);
  }, [lagret, innlogget, tillatt]);

  // Logget ut mens arket står: lukk uten å merke.
  useEffect(() => { if ((!innlogget || !tillatt) && hent()) settVist(null); }, [innlogget, tillatt]);

  if (!v) return null;
  const ferdig = () => {
    const ids = v.nyheter.map((n) => n.id);
    settVist(null);
    if (!v.merk) return;
    void (async () => {
      const r = await getJson<unknown>(NOKKEL, null);
      const neste = medSett(Array.isArray(r) ? (r as string[]) : null, ids);
      await setJson(NOKKEL, neste);
      setLagret(neste);
    })();
  };
  return <NyheterArk key={v.nyheter.map((n) => n.id).join()} nyheter={v.nyheter} onFerdig={ferdig} />;
}

/** Gummi: jo lenger du drar forbi kanten, jo mindre flytter det seg. */
const gummi = (d: number, maks: number) => maks * (1 - 1 / (d / maks + 1));

export function NyheterArk({ nyheter, onFerdig }: { nyheter: Nyhet[]; onFerdig: () => void }) {
  const insets = useSafeAreaInsets();
  const win = useWindowDimensions();
  const bredt = win.width >= 700 && win.height >= 560;
  const [i, setI] = useState(0);
  const iRef = useRef(0);
  iRef.current = i;
  const [synlig, setSynlig] = useState(true);
  const redusert = reduserBevegelse();

  const inn = useRef(new Animated.Value(0)).current;
  const dra = useRef(new Animated.Value(0)).current; // ned (lukk)
  const bla = useRef(new Animated.Value(0)).current; // sideveis (bla)
  const side = useRef(new Animated.Value(1)).current; // ny side inn
  const retning = useRef(0);
  const hoyde = useRef(600);
  const lukker = useRef(false);

  useEffect(() => {
    Animated.timing(inn, { toValue: 1, duration: VARIGHET.lang, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, [inn]);

  const lukk = () => {
    if (lukker.current) return;
    lukker.current = true;
    Animated.timing(inn, { toValue: 0, duration: VARIGHET.langUt, easing: KURVE_UT, useNativeDriver: NATIVE }).start(() => {
      setSynlig(false);
      onFerdig();
    });
  };
  const lukkRef = useRef(lukk);
  lukkRef.current = lukk;

  const gaaTil = (ny: number) => {
    const n = Math.max(0, Math.min(nyheter.length - 1, ny));
    if (n === iRef.current) return false;
    retning.current = n > iRef.current ? 1 : -1;
    iRef.current = n;
    setI(n);
    Haptics.selectionAsync().catch(() => undefined);
    side.setValue(0);
    Animated.timing(side, { toValue: 1, duration: VARIGHET.lang, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
    return true;
  };
  const gaaTilRef = useRef(gaaTil);
  gaaTilRef.current = gaaTil;

  const bredtRef = useRef(bredt);
  bredtRef.current = bredt;
  const antallRef = useRef(nyheter.length);
  antallRef.current = nyheter.length;

  // Én håndtering for begge retninger: den første bevegelsen avgjør om det er bla (sideveis) eller lukk (ned).
  const modus = useRef<'bla' | 'lukk' | null>(null);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.hypot(g.dx, g.dy) > 8,
    onPanResponderGrant: (_, g) => {
      modus.current = Math.abs(g.dx) > Math.abs(g.dy) ? 'bla' : (!bredtRef.current && g.dy > 0 ? 'lukk' : null);
    },
    onPanResponderMove: (_, g) => {
      if (modus.current === 'bla') {
        const siste = iRef.current >= antallRef.current - 1;
        const kant = (g.dx > 0 && iRef.current === 0) || (g.dx < 0 && siste);
        bla.setValue(kant ? Math.sign(g.dx) * gummi(Math.abs(g.dx), 50) : g.dx);
      } else if (modus.current === 'lukk') {
        dra.setValue(g.dy >= 0 ? g.dy : -gummi(-g.dy, 30));
      }
    },
    onPanResponderRelease: (_, g) => {
      const m = modus.current;
      modus.current = null;
      if (m === 'bla') {
        const d = g.dx < -60 || g.vx < -0.45 ? 1 : g.dx > 60 || g.vx > 0.45 ? -1 : 0;
        const byttet = d !== 0 && gaaTilRef.current(iRef.current + d);
        if (byttet) bla.setValue(0);
        else Animated.spring(bla, { toValue: 0, velocity: g.vx, ...FJAER, useNativeDriver: NATIVE }).start();
      } else if (m === 'lukk') {
        if (skalLukke(Math.max(0, g.dy), g.vy, hoyde.current)) lukkRef.current();
        else Animated.spring(dra, { toValue: 0, velocity: g.vy, ...FJAER, useNativeDriver: NATIVE }).start();
      }
    },
    onPanResponderTerminate: () => {
      modus.current = null;
      Animated.spring(bla, { toValue: 0, ...FJAER, useNativeDriver: NATIVE }).start();
      Animated.spring(dra, { toValue: 0, ...FJAER, useNativeDriver: NATIVE }).start();
    },
  })).current;

  const n = nyheter[Math.min(i, nyheter.length - 1)]!;
  const siste = i >= nyheter.length - 1;

  // Arket: glir opp nedenfra (telefon) eller vokser fra 0,96 (bredt). Redusert bevegelse: bare toning.
  const arkFlytt = redusert
    ? []
    : bredt
      ? [{ scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }]
      : [{ translateY: Animated.add(inn.interpolate({ inputRange: [0, 1], outputRange: [win.height, 0] }), dra) }];
  const arkToning = redusert || bredt ? inn : 1;
  // Innholdet: følger fingeren sideveis, og den nye siden glir inn fra riktig side.
  const innholdFlytt = redusert
    ? []
    : [{ translateX: Animated.add(bla, side.interpolate({ inputRange: [0, 1], outputRange: [retning.current * 48, 0] })) }];
  const innholdToning = Animated.multiply(side, bla.interpolate({ inputRange: [-400, 0, 400], outputRange: [0.5, 1, 0.5], extrapolate: 'clamp' }));

  const plass = bredt
    ? { width: Math.min(440, win.width - 32), height: Math.min(720, win.height - 64), alignSelf: 'center' as const }
    : { position: 'absolute' as const, left: 8, right: 8, top: insets.top + 14, bottom: Math.max(8, insets.bottom) };
  const tegnBredde = Math.min(260, (bredt ? 440 : win.width - 16) * 0.66);

  return (
    <Modal transparent visible={synlig} animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={lukk}
      supportedOrientations={['portrait', 'portrait-upside-down', 'landscape', 'landscape-left', 'landscape-right']}>
      <Animated.View style={[StyleSheet.absoluteFill, s.bak, { opacity: inn }]}>
        <Pressable style={StyleSheet.absoluteFill} trykk={false} haptikk={false} onPress={lukk} accessibilityRole="button" accessibilityLabel="Lukk" />
      </Animated.View>
      <View style={[StyleSheet.absoluteFill, bredt && s.midt]} pointerEvents="box-none">
        <Animated.View
          style={[s.ark, plass, { opacity: arkToning, transform: arkFlytt }]}
          onLayout={(e: LayoutChangeEvent) => { hoyde.current = e.nativeEvent.layout.height; }}
          accessibilityViewIsModal
          accessibilityLabel="Hva er nytt i Skjold Bilder"
          {...pan.panHandlers}
        >
          <Animated.View style={[s.innhold, { opacity: innholdToning, transform: innholdFlytt }]}>
            <LinearGradient colors={['#f6d58a', colors.gold, colors.goldDeep]} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={s.flate}>
              <NyheterTegning navn={n.illustrasjon} bredde={tegnBredde} />
              <View style={s.merke}>
                <View style={s.merkeRund}><BilderMark size={11} /></View>
                <T size={13} weight="semibold" color="#2a1d06">{`Nytt i Skjold Bilder${n.versjon ? ` ${n.versjon}` : ''}`}</T>
              </View>
            </LinearGradient>
            <View style={s.tekst}>
              <T size={24} weight="bold" style={{ lineHeight: 30, marginBottom: 10 }} accessibilityRole="header">{n.tittel}</T>
              <T size={17} color={colors.dim} style={{ lineHeight: 25 }}>{n.tekst}</T>
            </View>
          </Animated.View>
          {nyheter.length > 1 ? (
            <View style={s.prikker} accessibilityRole="adjustable" accessibilityLabel={`Nyhet ${i + 1} av ${nyheter.length}`}
              accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
              onAccessibilityAction={(e) => { gaaTil(i + (e.nativeEvent.actionName === 'increment' ? 1 : -1)); }}>
              {nyheter.map((x, k) => (
                <Pressable key={x.id} trykk={false} haptikk={false} onPress={() => gaaTil(k)} hitSlop={8} accessibilityElementsHidden>
                  <View style={[s.prikk, k === i && s.prikkNa]} />
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={s.knappPlass}>
            <Pressable onPress={() => (siste ? lukk() : gaaTil(i + 1))} accessibilityRole="button" accessibilityLabel={siste ? 'Skjønner' : 'Neste'} style={s.knappYtre}>
              <LinearGradient colors={[colors.gold, colors.goldDeep]} style={s.knapp}>
                <T size={17} weight="semibold" color="#0b0b0c">{siste ? 'Skjønner' : 'Neste'}</T>
              </LinearGradient>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  bak: { backgroundColor: 'rgba(0,0,0,0.5)' },
  midt: { alignItems: 'center', justifyContent: 'center' },
  ark: {
    borderRadius: 40, backgroundColor: colors.card, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 50, shadowOffset: { width: 0, height: -10 }, elevation: 24,
  },
  innhold: { flex: 1, minHeight: 0 },
  flate: { flex: 1, minHeight: 160, margin: 10, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  merke: { position: 'absolute', left: 20, top: 18, flexDirection: 'row', alignItems: 'center', gap: 8 },
  merkeRund: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#141416', alignItems: 'center', justifyContent: 'center' },
  tekst: { paddingHorizontal: 28, paddingTop: 14 },
  prikker: { flexDirection: 'row', justifyContent: 'center', gap: 9, paddingTop: 18 },
  prikk: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.lineStrong },
  prikkNa: { backgroundColor: colors.text, transform: [{ scale: 1.25 }] },
  knappPlass: { paddingHorizontal: 22, paddingTop: 22, paddingBottom: 18 },
  knappYtre: { borderRadius: 28, overflow: 'hidden' },
  knapp: { height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center' },
});
