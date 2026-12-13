import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Animated, Modal, PanResponder, Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SvgXml } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FJÆR, INN, UT, VARIGHET, useReduserBevegelse } from '../bevegelse';
import { Haptics } from '../haptikk';
import { fonts, WIDE } from '../theme';
// Logikken og tegningene deles med Drive-appen (drive/app/src/core, se metro.config.js).
import { NYHETSTEGNINGER } from '../../../../drive/app/src/core/nyhetstegninger';
import type { Nyhet, Nyhetslager, Plattform } from '../../../../drive/app/src/core/nyheter';
import { Pressable } from './Trykk';

// «Hva er nytt»-arket i Expo-appene. Samme fil i Skjold Drive (drive/app) og Skjold Kontor (kontor/app); bare importen av
// bevegelsen (navnene) er ulik. Lista og lagringen står i src/nyheter.ts i hver app, logikken i drive/app/src/core/nyheter.ts.
// Forbildet er Skjold Notat (notat/src/Nyheter.jsx):
// - Telefon: arket legger seg nederst i nesten full høyde og glir opp. Dra det ned for å lukke.
// - iPad, nettbrett og web: arket står midt på skjermen og vokser fra 0,96.
// - Flere nyheter: bla med fingeren (motstand i endene), med prikkene eller med «Neste». Den siste har «Fortsett».
// - Alltid mørk flate med Skjold-gull og Sora. «Reduser bevegelse»: bare korte toninger.
// Arket vises aldri under innlogging eller oppsett: verten får `aktiv` bare når brukeren er inne i appen.

const MØRK = '#141415', TEKST = '#f2f2ee', DEMPET = '#a3a39e', GULL = '#F0C46A', GULL2 = '#D9A441', SVART = '#0B0B0C';
const MERKE = `<svg viewBox="0 0 169.12 117.65"><rect x="0" width="22.06" height="58.82" rx="11.03" fill="#fff"/><rect x="36.76" width="22.06" height="88.24" rx="11.03" fill="#fff"/><rect x="73.53" width="22.06" height="117.65" rx="11.03" fill="${GULL2}"/><rect x="110.29" width="22.06" height="88.24" rx="11.03" fill="#fff"/><rect x="147.06" width="22.06" height="58.82" rx="11.03" fill="#fff"/></svg>`;
/** Motstand: jo lenger du drar forbi enden, jo mindre følger innholdet med. */
const gummi = (d: number, grense: number) => (d * grense) / (d + grense);

// «Hva er nytt» i innstillingene ber verten vise hele lista.
let alleForespurt = 0;
const lyttere = new Set<() => void>();
/** Viser hele lista igjen, også nyhetene som er sett. */
export function visAlleNyheter() {
  alleForespurt++;
  lyttere.forEach((l) => l());
}
const useAlleForespurt = () => useSyncExternalStore((l) => { lyttere.add(l); return () => { lyttere.delete(l); }; }, () => alleForespurt, () => alleForespurt);

export const plattform = (): Plattform => (Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web');

/**
 * Verten (én gang, i rotoppsettet). `klar`: appen vet om brukeren var logget inn da den startet (api.ready).
 * `innlogget`: brukeren er logget inn nå. `aktiv`: brukeren er inne i selve appen (ikke innlogging, oppsett eller et
 * fullskjermsark), så arket kan vises.
 */
export function NyheterHost({ app, lager, klar, innlogget, aktiv }: { app: string; lager: Nyhetslager; klar: boolean; innlogget: boolean; aktiv: boolean }) {
  const [liste, setListe] = useState<Nyhet[] | null>(null);
  const [startet, setStartet] = useState(lager.klar);
  const vist = useRef(false);
  const alle = useAlleForespurt();
  const førsteAlle = useRef(alle);

  // Én gang: var brukeren logget inn da appen startet? Det avgjør om dette er en oppdatering eller en ny installasjon.
  useEffect(() => {
    if (!klar || startet) return;
    void lager.start(innlogget).then(() => setStartet(true));
  }, [klar]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!startet || !aktiv || vist.current) return;
    vist.current = true;
    const u = lager.usette(plattform());
    if (!u.length) return;
    const t = setTimeout(() => setListe(u), 700);
    return () => clearTimeout(t);
  }, [startet, aktiv]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (alle === førsteAlle.current) return;
    setListe(lager.alle(plattform()));
  }, [alle]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!liste?.length) return null;
  return <NyheterArk app={app} nyheter={liste} onFerdig={(ids) => { void lager.merkSett(ids); setListe(null); }} />;
}

function NyheterArk({ app, nyheter, onFerdig }: { app: string; nyheter: Nyhet[]; onFerdig: (ids: string[]) => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const redusert = useReduserBevegelse();
  const bredt = width >= WIDE;
  const [i, setI] = useState(0);
  const iRef = useRef(0);
  iRef.current = i;
  const ute = useRef(false);

  const inn = useRef(new Animated.Value(0)).current; // 0 = borte, 1 = inne
  const dy = useRef(new Animated.Value(0)).current; // arket dratt ned (telefon)
  const dx = useRef(new Animated.Value(0)).current; // innholdet dratt sideveis
  const sideX = useRef(new Animated.Value(0)).current; // den nye nyheten glir inn fra siden
  const sideO = useRef(new Animated.Value(1)).current;

  const arkH = bredt ? Math.min(680, height - 48) : height - insets.top - 14 - Math.max(8, insets.bottom);

  useEffect(() => {
    Animated.timing(inn, { toValue: 1, duration: redusert ? VARIGHET.kort : bredt ? VARIGHET.middels : VARIGHET.lang, easing: INN, useNativeDriver: true }).start();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lukk = (fart = 0) => {
    if (ute.current) return;
    ute.current = true;
    const ferdig = () => onFerdig(nyheter.map((n) => n.id));
    if (redusert || bredt) {
      Animated.timing(inn, { toValue: 0, duration: redusert ? 100 : 160, easing: UT, useNativeDriver: true }).start(ferdig);
      return;
    }
    // Med farten fra fingeren går et kast fortere ut.
    const ms = fart > 0 ? Math.max(120, Math.min(240, arkH / fart)) : 240;
    Animated.timing(inn, { toValue: 0, duration: ms, easing: fart > 0 ? INN : UT, useNativeDriver: true }).start(ferdig);
  };
  const lukkRef = useRef(lukk);
  lukkRef.current = lukk;

  const bla = (d: number) => {
    const ny = Math.max(0, Math.min(nyheter.length - 1, iRef.current + d));
    if (ny === iRef.current) return;
    void Haptics.selectionAsync();
    const retning = ny > iRef.current ? 1 : -1;
    setI(ny);
    dx.setValue(0);
    if (redusert) {
      sideX.setValue(0);
      sideO.setValue(0);
      Animated.timing(sideO, { toValue: 1, duration: VARIGHET.kort, useNativeDriver: true }).start();
      return;
    }
    sideX.setValue(retning * 36);
    sideO.setValue(0);
    Animated.parallel([
      Animated.timing(sideX, { toValue: 0, duration: VARIGHET.middels, easing: INN, useNativeDriver: true }),
      Animated.timing(sideO, { toValue: 1, duration: VARIGHET.middels, easing: INN, useNativeDriver: true }),
    ]).start();
  };
  const blaRef = useRef(bla);
  blaRef.current = bla;
  const bredtRef = useRef(bredt);
  bredtRef.current = bredt;

  // Den første bevegelsen avgjør: sideveis blar, ned lukker (bare på telefon).
  const modus = useRef<'bla' | 'lukk' | null>(null);
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => {
      if (Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy)) { modus.current = 'bla'; return true; }
      if (!bredtRef.current && g.dy > 8 && g.dy > Math.abs(g.dx)) { modus.current = 'lukk'; return true; }
      return false;
    },
    onPanResponderMove: (_, g) => {
      if (modus.current === 'bla') {
        const i0 = iRef.current;
        const kant = (g.dx > 0 && i0 === 0) || (g.dx < 0 && i0 >= nyheter.length - 1);
        dx.setValue(kant ? Math.sign(g.dx) * gummi(Math.abs(g.dx), 50) : g.dx);
      } else dy.setValue(g.dy >= 0 ? g.dy : -gummi(-g.dy, 30));
    },
    onPanResponderRelease: (_, g) => {
      if (modus.current === 'bla') {
        const i0 = iRef.current, siste = i0 >= nyheter.length - 1;
        const d = (g.dx < -60 || g.vx < -0.45) && !siste ? 1 : (g.dx > 60 || g.vx > 0.45) && i0 > 0 ? -1 : 0;
        if (d) blaRef.current(d);
        else Animated.spring(dx, { toValue: 0, velocity: g.vx, ...FJÆR, useNativeDriver: true }).start();
        return;
      }
      if (g.dy > Math.min(140, arkH * 0.3) || (g.vy > 0.55 && g.dy > 10)) lukkRef.current(g.vy);
      else Animated.spring(dy, { toValue: 0, velocity: g.vy, ...FJÆR, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => {
      Animated.spring(dx, { toValue: 0, ...FJÆR, useNativeDriver: true }).start();
      Animated.spring(dy, { toValue: 0, ...FJÆR, useNativeDriver: true }).start();
    },
  })).current;

  const n = nyheter[Math.min(i, nyheter.length - 1)]!;
  const siste = i >= nyheter.length - 1;
  const tegning = (n.illustrasjon && NYHETSTEGNINGER[n.illustrasjon]) || null;

  const plass = bredt
    ? { width: Math.min(440, width - 32), height: arkH, borderRadius: 28 }
    : { position: 'absolute' as const, left: Math.max(8, (width - 560) / 2), right: Math.max(8, (width - 560) / 2), top: insets.top + 14, bottom: Math.max(8, insets.bottom), borderRadius: 36 };
  const bevegelse = redusert
    ? { opacity: inn }
    : bredt
      ? { opacity: inn, transform: [{ scale: inn.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }
      : { transform: [{ translateY: Animated.add(inn.interpolate({ inputRange: [0, 1], outputRange: [arkH + 40, 0] }), dy) }] };
  const innholdBevegelse = {
    opacity: Animated.multiply(sideO, dx.interpolate({ inputRange: [-400, 0, 400], outputRange: [0.5, 1, 0.5], extrapolate: 'clamp' })),
    transform: [{ translateX: Animated.add(dx, sideX) }],
  };

  return (
    <Modal transparent visible animationType="none" statusBarTranslucent onRequestClose={() => lukk()}>
      <View style={[StyleSheet.absoluteFill, bredt && s.midt]}>
        <Animated.View style={[StyleSheet.absoluteFill, s.tone, { opacity: inn }]}>
          <Pressable style={StyleSheet.absoluteFill} trykk={false} haptikk={false} onPress={() => lukk()} accessibilityLabel="Lukk" />
        </Animated.View>
        <Animated.View accessibilityViewIsModal accessibilityLabel={`Nytt i ${app}`} style={[s.ark, plass, bevegelse]} {...pan.panHandlers}>
          <Animated.View style={[s.innhold, innholdBevegelse]}>
            <LinearGradient colors={['#f6d78f', '#e9b85a', '#c98a2c']} locations={[0, 0.45, 1]} start={{ x: 0.2, y: 0 }} end={{ x: 0.8, y: 1 }} style={[s.bilde, { borderRadius: bredt ? 20 : 28 }]}>
              {tegning
                ? <SvgXml xml={tegning} width="70%" height="80%" />
                : <View style={s.stortMerke}><SvgXml xml={MERKE} width={52} height={36} /></View>}
              <View style={s.merke}>
                <View style={s.logo}><SvgXml xml={MERKE} width={13} height={9} /></View>
                <Text style={s.merkeTekst} numberOfLines={1}>Nytt i {app}{n.versjon ? ` ${n.versjon}` : ''}</Text>
              </View>
            </LinearGradient>
            <View style={s.tekst}>
              <Text style={[s.tittel, bredt && { fontSize: 22 }]} accessibilityRole="header">{n.tittel}</Text>
              <Text style={[s.brødtekst, bredt && { fontSize: 15 }]}>{n.tekst}</Text>
            </View>
          </Animated.View>
          {nyheter.length > 1 && (
            <View style={s.prikker}>
              {nyheter.map((x, k) => (
                <Pressable key={x.id} trykk={false} haptikk={false} onPress={() => bla(k - i)} hitSlop={6} accessibilityRole="button"
                  accessibilityLabel={`Nyhet ${k + 1} av ${nyheter.length}`} accessibilityState={{ selected: k === i }} style={s.prikkFlate}>
                  <View style={[s.prikk, k === i && s.prikkValgt]} />
                </Pressable>
              ))}
            </View>
          )}
          <View style={s.bunn}>
            <Pressable onPress={() => (siste ? lukk() : bla(1))} accessibilityRole="button" style={[s.knapp, bredt && { height: 46, borderRadius: 23 }]}>
              <LinearGradient colors={[GULL, GULL2]} style={StyleSheet.absoluteFill} />
              <Text style={[s.knappTekst, bredt && { fontSize: 15 }]}>{siste ? 'Fortsett' : 'Neste'}</Text>
            </Pressable>
          </View>
          <Pressable onPress={() => lukk()} accessibilityRole="button" accessibilityLabel="Lukk" hitSlop={8} style={s.lukk}>
            <Text style={s.lukkTegn}>✕</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  midt: { alignItems: 'center', justifyContent: 'center' },
  tone: { backgroundColor: 'rgba(0,0,0,0.55)' },
  ark: { backgroundColor: MØRK, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)', shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 25, shadowOffset: { width: 0, height: -10 }, elevation: 24 },
  innhold: { flex: 1, minHeight: 0 },
  bilde: { flex: 1, minHeight: 150, margin: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  stortMerke: { width: 112, height: 112, borderRadius: 56, backgroundColor: '#141416', alignItems: 'center', justifyContent: 'center' },
  merke: { position: 'absolute', left: 18, top: 16, right: 60, flexDirection: 'row', alignItems: 'center', gap: 8 },
  logo: { width: 26, height: 26, borderRadius: 13, backgroundColor: '#141416', alignItems: 'center', justifyContent: 'center' },
  merkeTekst: { flexShrink: 1, color: '#2a1d06', fontSize: 13, fontFamily: fonts.semibold, letterSpacing: 0.3 },
  tekst: { paddingHorizontal: 28, paddingTop: 14 },
  tittel: { color: TEKST, fontSize: 24, lineHeight: 29, fontFamily: fonts.bold, marginBottom: 10, letterSpacing: -0.2 },
  brødtekst: { color: DEMPET, fontSize: 16.5, lineHeight: 24, fontFamily: fonts.regular },
  prikker: { flexDirection: 'row', justifyContent: 'center', paddingTop: 12 },
  prikkFlate: { width: 21, height: 21, alignItems: 'center', justifyContent: 'center' },
  prikk: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#3a3a3c' },
  prikkValgt: { backgroundColor: TEKST, transform: [{ scale: 1.25 }] },
  bunn: { paddingHorizontal: 22, paddingTop: 16, paddingBottom: 18 },
  knapp: { height: 54, borderRadius: 27, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: GULL2 },
  knappTekst: { color: SVART, fontSize: 17, fontFamily: fonts.semibold },
  lukk: { position: 'absolute', right: 20, top: 20, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(20,20,22,0.82)', alignItems: 'center', justifyContent: 'center' },
  lukkTegn: { color: TEKST, fontSize: 14, fontFamily: fonts.semibold },
});
