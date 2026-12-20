import { useEffect, useRef, useState, type ReactNode } from 'react';
import Svg, { Path, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SymbolView, type SFSymbol } from 'expo-symbols';
import { LinearGradient } from 'expo-linear-gradient';
import { ipadTopp } from '../sidepanelLogikk';
import { Animated, Platform, useWindowDimensions, PanResponder, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { animerOppsett, FJAER, KURVE_INN, KURVE_UT, NATIVE, OPPSETT_INN, reduserBevegelse, VARIGHET } from '../bevegelse';
import { colors } from '../theme';
import { Glass, GlassTrykk, hasLiquidGlass } from './Glass';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

// Bibliotek og Samlinger veksler mellom et flytende fanefelt og sidepanelet.
// Bevegelsen (verdiene i bevegelse.ts): sidepanelet folder seg ut (PanelSpor) eller glir inn (PanelOver), fanekapselen glir inn
// og ut når panelet skjules og vises, og seksjonene folder seg. Liquid Glass tåler ikke at en forelder har
// opasitet under 1 (da tegnes glasset flatt), så på iOS 26 toner glasset selv, og bare innholdet inni får opasitet.

/** Målene (punkter). */
export const FILER = {
  /** Bredden på sidepanelet. */
  panel: 284,
  /** Høyden på knappene i toppfeltet. */
  knapp: 44,
  /** Høyden på kapselen øverst i sidepanelet. */
  panelKnapp: 44,
  /** Høyden på en rad i sidepanelet. */
  rad: 46,
  /** Fra radkanten inn til ikonet. */
  innrykk: 16,
  /** Bredden på ikonkolonnen, så teksten starter på samme linje i alle rader. */
  ikon: 22,
  /** Luften mellom ikonet og teksten. */
  ikonTekst: 12,
  /** Sidemargen i toppfeltet. */
  marg: 20,
  /** Luften over toppfeltet. Kapselen i sidepanelet står på samme midtlinje. */
  toppOver: 10,
  /** Luften under toppfeltet, ned til innholdet. */
  toppUnder: 8,
};

/** Hele høyden toppfeltet tar, med luften over og under. */
export const TOPPFELT_H = FILER.toppOver + FILER.knapp + FILER.toppUnder;

/** «#rrggbb» med gjennomsiktighet. */
function rgba(hex: string, a: number): string {
  const h = hex.replace('#', '');
  if (h.length !== 6) return hex;
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Fyllet bak den valgte raden i sidepanelet: lysere enn glasset (mørkere i lyst tema). */
const holdFyll = () => rgba(colors.text, 0.06);

const midt: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

// ---------- Toppfeltet ----------

export type Fane = { id: string; label: string; icon: IconName; on: boolean; onPress: () => void };

export interface ToppfeltProps {
  bibliotek?: boolean;
  tittel?: string;
  undertittel?: string;
  kanTilbake: boolean;
  kanFrem: boolean;
  onTilbake: () => void;
  onFrem: () => void;
  /** Fanekapselen i midten. Null når sidepanelet vises (da forsvinner den, som i Filer). */
  faner: Fane[] | null;
  /** Sidepanelknappen først i fanekapselen. */
  onPanel: () => void;
  velg?: { onPress: () => void; aktiv?: boolean };
  ikoner?: { icon: IconName; label: string; onPress: () => void; aktiv?: boolean }[];
  ekstra?: ReactNode;
  fri?: ReactNode;
  onSok: () => void;
  sokAktiv?: boolean;
}

/** Tittelen og handlingene blir stående mens bildene ruller under toppfeltet. */
export function Toppfelt(p: ToppfeltProps) {
  const k = FILER.knapp;
  const { width } = useWindowDimensions();
  const { toRader, hoyde } = ipadTopp(width, !p.faner);
  const midtstilt = !toRader && width >= 1080;
  const faner = <FaneKapsel faner={p.faner} onPanel={p.onPanel} />;
  return (
    <View pointerEvents="box-none" style={{ height: hoyde, zIndex: 20, marginBottom: p.bibliotek ? -hoyde : 0 }}>
      {/* Samme bakgrunn som bak statuslinjen, også når bilder ruller under toppfeltet. */}
      {p.bibliotek && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { bottom: -16, borderTopWidth: 8, borderTopColor: colors.bg }]}>
          <LinearGradient colors={[colors.bg, rgba(colors.bg, 0.66), rgba(colors.bg, 0)]}
            locations={[0, 0.65, 1]} style={{ flex: 1 }} />
        </View>
      )}
      <View pointerEvents="box-none" style={{ height: 72, paddingHorizontal: FILER.marg, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {p.kanTilbake || p.kanFrem ? (
            <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
              <Pressable onPress={p.onTilbake} disabled={!p.kanTilbake} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Tilbake" accessibilityState={{ disabled: !p.kanTilbake }}>
                <Icon name="chevronLeft" size={22} color={p.kanTilbake ? colors.text : colors.faint} strokeWidth={2.1} />
              </Pressable>
              <Pressable onPress={p.onFrem} disabled={!p.kanFrem} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Frem" accessibilityState={{ disabled: !p.kanFrem }}>
                <Icon name="chevronRight" size={22} color={p.kanFrem ? colors.text : colors.faint} strokeWidth={2.1} />
              </Pressable>
            </Glass>
          ) : null}
          {p.tittel ? (
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <T weight="extrabold" size={p.bibliotek ? 32 : 25} numberOfLines={1} adjustsFontSizeToFit style={{ letterSpacing: -0.8 }} accessibilityRole="header">{p.tittel}</T>
              {p.undertittel ? <T size={14} weight="semibold" numberOfLines={1}>{p.undertittel}</T> : null}
            </View>
          ) : null}
        </View>
        {!toRader && !midtstilt && faner}
        <View style={{ flexGrow: midtstilt ? 1 : 0, flexBasis: midtstilt ? 0 : 'auto', flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
          {p.ikoner && p.ikoner.length ? (
            <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
              {p.ikoner.map((x) => (
                <Pressable key={x.label} onPress={x.onPress} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel={x.label} accessibilityState={{ selected: Boolean(x.aktiv) }}>
                  <Icon name={x.icon} size={21} color={x.aktiv ? colors.gold : colors.text} />
                </Pressable>
              ))}
            </Glass>
          ) : null}
          {p.velg ? (
            <GlassTrykk onPress={p.velg.onPress} radius={k / 2} style={{ height: k }} innhold={[{ height: k, paddingHorizontal: 18 }, midt]} accessibilityRole="button" accessibilityLabel={p.velg.aktiv ? 'Ferdig med å velge' : 'Marker'}>
              <T size={17} weight="semibold" style={knappTekst} color={p.velg.aktiv ? colors.gold : colors.text}>{p.velg.aktiv ? 'Ferdig' : 'Marker'}</T>
            </GlassTrykk>
          ) : null}
          {p.ekstra ? (
            <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1 }}>{p.ekstra}</Glass>
          ) : null}
          <GlassTrykk onPress={p.onSok} radius={k / 2} style={{ width: k, height: k }} innhold={[{ width: k, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Søk" accessibilityState={{ selected: Boolean(p.sokAktiv) }}>
            <Icon name="search" size={21} color={p.sokAktiv ? colors.gold : colors.text} strokeWidth={p.sokAktiv ? 2.2 : 1.9} />
          </GlassTrykk>
          {p.fri}
        </View>
      </View>
      {midtstilt && <View pointerEvents="box-none" style={{ position: 'absolute', top: (72 - k) / 2, alignSelf: 'center' }}>{faner}</View>}
      {toRader && <View style={{ alignSelf: 'center' }}>{faner}</View>}
    </View>
  );
}

/**
 * Toner inn og ut: `vis` styrer, og innholdet blir stående til det har tonet ut.
 * `v` går fra 0 til 1 (native driver). `glass` er det glasset skal vise (iOS 26): byttes en frame etter at det er tegnet,
 * så UIKit får noe å animere fra.
 */
function useToning(vis: boolean) {
  const v = useRef(new Animated.Value(vis ? 1 : 0)).current;
  const [sist, setSist] = useState(vis);
  const [ut, setUt] = useState(false);
  const [glass, setGlass] = useState(vis);
  if (sist !== vis) { setSist(vis); setUt(!vis); }
  useEffect(() => {
    if (vis) {
      const f = requestAnimationFrame(() => setGlass(true));
      Animated.timing(v, { toValue: 1, duration: reduserBevegelse() ? VARIGHET.toning : 490, easing: OPPSETT_INN, useNativeDriver: NATIVE }).start();
      return () => cancelAnimationFrame(f);
    }
    setGlass(false);
    Animated.timing(v, { toValue: 0, duration: reduserBevegelse() ? VARIGHET.toning : 250, easing: KURVE_UT, useNativeDriver: NATIVE }).start(({ finished }) => { if (finished) setUt(false); });
    return undefined;
  }, [vis, v]);
  return { v, med: vis || ut, glass };
}

/** Fanekapselen i midten av toppfeltet. Flytter seg mellom sidepanelet og midten av toppfeltet. */
function FaneKapsel({ faner, onPanel }: { faner: Fane[] | null; onPanel: () => void }) {
  const k = FILER.knapp;
  const t = useToning(Boolean(faner));
  const { width } = useWindowDimensions();
  // Fanene blir stående mens kapselen toner ut.
  const sist = useRef<Fane[]>([]);
  if (faner) sist.current = faner;
  if (!t.med) return null;
  const liste = faner ?? sist.current;
  const aktiv = Boolean(faner);
  const rolig = reduserBevegelse();
  const x = t.v.interpolate({ inputRange: [0, 0.62, 1], outputRange: [(FILER.panel - width) / 2, -48, 0] });
  const synlig = rolig ? t.v : t.v.interpolate({ inputRange: [0, 0.22, 0.7, 1], outputRange: [0, 0, 1, 1] });
  const innhold = (
    <Glass radius={k / 2} interactive synlig={hasLiquidGlass ? t.glass : undefined} style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, gap: 2 }}>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, opacity: hasLiquidGlass ? synlig : 1 }}>
        <Pressable onPress={onPanel} disabled={!aktiv} trykk={!hasLiquidGlass} style={[{ width: 44, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Vis sidepanelet">
          <PanelKnappIkon aapent={false} />
        </Pressable>
        {liste.map((f) => (
          <Pressable key={f.id} hitSlop={{ top: 4, bottom: 4 }} onPress={f.onPress} disabled={!aktiv} trykk={!hasLiquidGlass} accessibilityRole="tab" accessibilityState={{ selected: f.on }} accessibilityLabel={f.label}
            style={[{ height: k - 8, paddingHorizontal: 16, borderRadius: (k - 8) / 2 }, midt, f.on && { backgroundColor: rgba(colors.bgDeep, 0.62) }]}>
            <T size={17} style={[knappTekst, f.on && { fontWeight: '700' }]} weight={f.on ? 'bold' : 'semibold'} color={f.on ? colors.accent : colors.text} numberOfLines={1}>{f.label}</T>
          </Pressable>
        ))}
      </Animated.View>
    </Glass>
  );
  // Behold ekte glass under bevegelsen. Bare etikettene får endret opasitet på iOS 26.
  return (
    <Animated.View style={{ marginHorizontal: 12, opacity: hasLiquidGlass ? 1 : synlig, transform: rolig ? [] : [{ translateX: x }] }} pointerEvents={aktiv ? 'auto' : 'none'}>
      {innhold}
    </Animated.View>
  );
}

/** Satt av vekslePanel: neste endring av det faste panelet skal gli. */
let animerPanel = false;

/**
 * Plassen til det faste sidepanelet (iPad liggende). Panelet folder seg ut fra toppen, og
 * innholdet ved siden av glir med LayoutAnimation (se vekslePanel).
 * Panelet blir stående til det har glidd ut, og tas så bort.
 */
export function PanelSpor({ vis, topp, bunn, children }: { vis: boolean; topp: number; bunn: number; children: ReactNode }) {
  const bredde = FILER.panel;
  const { height } = useWindowDimensions();
  const x = useRef(new Animated.Value(vis ? 0 : 1)).current;
  const [sist, setSist] = useState(vis);
  const [ut, setUt] = useState(false);
  if (sist !== vis) { setSist(vis); setUt(!vis); }
  useEffect(() => {
    const kort = reduserBevegelse();
    // Bare når brukeren viste eller skjulte panelet (vekslePanel). Ellers (vinduet endres, fullskjerm) uten glid.
    const glir = animerPanel;
    animerPanel = false;
    if (!glir) {
      x.setValue(vis ? 0 : 1);
      setUt(false);
      return;
    }
    if (vis) {
      Animated.timing(x, { toValue: 0, duration: kort ? VARIGHET.toning : 460, easing: OPPSETT_INN, useNativeDriver: NATIVE }).start();
      return;
    }
    Animated.timing(x, { toValue: 1, duration: kort ? VARIGHET.toning : 275, easing: OPPSETT_INN, useNativeDriver: NATIVE })
      .start(({ finished }) => { if (finished) setUt(false); });
  }, [vis, x]);
  // To motsatte forskyvninger klipper panelet nedenfra uten å skalere tekst og ikoner.
  const rolig = reduserBevegelse();
  const klipp = x.interpolate({ inputRange: [0, 1], outputRange: [0, rolig ? 0 : -height] });
  const synlig = x.interpolate({ inputRange: [0, 0.65, 1], outputRange: [1, 0.86, 0] });
  return (
    <View pointerEvents={vis ? 'auto' : 'none'} accessibilityElementsHidden={!vis} style={{ width: vis ? bredde : 0, zIndex: 30 }}>
      {vis || ut ? (
        <Animated.View style={{ position: 'absolute', left: 0, top: topp, bottom: bunn, width: bredde,
          overflow: 'hidden', opacity: synlig, transform: [{ translateY: klipp }] }}>
          <Animated.View style={{ flex: 1, transform: [{ translateY: Animated.multiply(klipp, -1) }] }}>
            {children}
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Vis eller skjul det faste sidepanelet, så innholdet glir med (kall denne i stedet for å bytte direkte). */
export function vekslePanel(vis: boolean, bytt: () => void) {
  animerPanel = true;
  animerOppsett(vis ? 'inn' : 'ut');
  bytt();
}

/**
 * Sidepanelet lagt over innholdet (iPad stående): bakgrunnen dempes, panelet glir inn fra venstre.
 * Dra panelet mot venstre for å lukke: det følger fingeren, lukker over 35 % av bredden eller ved et kast,
 * og fjærer tilbake ellers. Trykk på bakgrunnen lukker også.
 */
export function PanelOver({ vis, onLukk, venstre, topp, bunn, slor, children }: {
  vis: boolean; onLukk: () => void; venstre: number; topp: number; bunn: number; slor: string; children: ReactNode;
}) {
  const bredde = FILER.panel + venstre + 40;
  const inn = useRef(new Animated.Value(0)).current;
  const dra = useRef(new Animated.Value(0)).current;
  const [med, setMed] = useState(vis);
  const lukkRef = useRef(onLukk);
  lukkRef.current = onLukk;
  useEffect(() => {
    const kort = reduserBevegelse();
    if (vis) {
      setMed(true);
      dra.setValue(0);
      Animated.timing(inn, { toValue: 1, duration: kort ? VARIGHET.toning : VARIGHET.lang, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
      return;
    }
    Animated.timing(inn, { toValue: 0, duration: kort ? VARIGHET.toning : VARIGHET.langUt, easing: KURVE_UT, useNativeDriver: NATIVE })
      .start(({ finished }) => { if (finished) setMed(false); });
  }, [vis, inn, dra]);
  const pan = useRef(PanResponder.create({
    // Bare tydelige drag mot venstre; loddrett rulling i panelet får være i fred.
    onMoveShouldSetPanResponderCapture: (_, g) => g.dx < -10 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderMove: (_, g) => dra.setValue(g.dx < 0 ? g.dx : g.dx * 0.15),
    onPanResponderRelease: (_, g) => {
      if (g.dx < -FILER.panel * 0.35 || g.vx < -0.5) { lukkRef.current(); return; }
      Animated.spring(dra, { toValue: 0, velocity: g.vx, ...FJAER, useNativeDriver: NATIVE }).start();
    },
    onPanResponderTerminate: () => Animated.spring(dra, { toValue: 0, ...FJAER, useNativeDriver: NATIVE }).start(),
  })).current;
  if (!vis && !med) return null;
  const kort = reduserBevegelse();
  const x = Animated.add(inn.interpolate({ inputRange: [0, 1], outputRange: [kort ? 0 : -bredde, 0] }), dra);
  // Bakgrunnen lysner mens du drar panelet ut.
  const slorOpasitet = Animated.multiply(inn, dra.interpolate({ inputRange: [-FILER.panel, 0], outputRange: [0, 1], extrapolate: 'clamp' }));
  return (
    <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { zIndex: 50 }]} pointerEvents={vis ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: slor, opacity: slorOpasitet }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onLukk} trykk={false} haptikk={false} accessibilityLabel="Lukk sidepanelet" />
      </Animated.View>
      <Animated.View {...pan.panHandlers} style={{ position: 'absolute', left: venstre, top: topp, bottom: bunn, opacity: kort ? inn : 1, transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

// ---------- Sidepanelet ----------

// Bruk systemets symboler på iPad. Nettleserens forhåndsvisning har egne vektorikoner.
const symboler: Partial<Record<IconName, SFSymbol>> = {
  photos: 'photo.on.rectangle', album: 'rectangle.stack', heart: 'heart', upload: 'tray.and.arrow.down',
  map: 'map', video: 'video', screenshot: 'camera.viewfinder', selfie: 'person.crop.square',
  panorama: 'pano', file: 'doc.text', sliders: 'slider.horizontal.3', people: 'person.2',
  live: 'livephoto', trash: 'trash', archive: 'archivebox', settings: 'gearshape', phone: 'iphone',
  sparkle: 'sparkles',
};

const systemFont = Platform.OS === 'ios' ? 'System' : 'system-ui';
const knappTekst = { fontFamily: systemFont, fontWeight: '600', letterSpacing: -0.3 } as const;

// Vindu med gripefelt når panelet er åpent, delt vindu når det er skjult.
function PanelKnappIkon({ aapent }: { aapent: boolean }) {
  return (
    <Svg width={aapent ? 26 : 22} height={aapent ? 22 : 19} viewBox="0 0 26 22">
      <Rect x={1.7} y={2.2} width={22.6} height={17.6} rx={2.6} stroke="#fff" strokeWidth={3.3} fill="none" />
      {aapent
        ? <Path d="M8.2 6.4h9.6" stroke="#fff" strokeWidth={1.7} strokeLinecap="round" />
        : <Path d="M9 3v16 M5.8 7h.1 M5.8 11h.1 M5.8 15h.1" stroke="#fff" strokeWidth={2} strokeLinecap="round" />}
    </Svg>
  );
}

function PanelSymbol({ navn, farge = colors.accent }: { navn: IconName; farge?: string }) {
  const symbol = symboler[navn];
  return Platform.OS === 'ios' && symbol
    ? <SymbolView name={symbol} size={21} weight="medium" tintColor={farge} />
    : <Icon name={navn} size={23} color={farge} strokeWidth={2} />;
}

export function FilerPanel({ children, onMer, onSkjul, topp, bunn }: {
  children: ReactNode; onMer: () => void; onSkjul: () => void; topp?: ReactNode; bunn?: ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const k = FILER.panelKnapp;
  return (
    <View style={{ width: FILER.panel, flex: 1, backgroundColor: colors.bg, paddingTop: top + 8, paddingBottom: Math.max(8, bottom) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10, paddingBottom: 18 }}>
        <View style={{ flex: 1, paddingLeft: 10 }}>{topp}</View>
        <Pressable onPress={onMer} style={[{ width: k, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Flere valg">
          <Icon name="more" size={22} color={colors.text} />
        </Pressable>
        <GlassTrykk onPress={onSkjul} radius={22} style={{ width: k, height: k, borderRadius: k / 2 }} tint="#383d42" innhold={[midt, { width: k, height: k }, !hasLiquidGlass && { backgroundColor: '#383d42' }]}
          accessibilityRole="button" accessibilityLabel="Skjul sidepanelet">
          <PanelKnappIkon aapent />
        </GlassTrykk>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {bunn ? <View style={{ paddingHorizontal: 10, marginTop: 6 }}>{bunn}</View> : null}
    </View>
  );
}

/** En rad i sidepanelet: ikon i aksentfarge (eller `venstre`) og tekst. Den valgte raden er en kapsel med lysere fyll. */
export function PanelRad({ ikon, venstre, tekst, valgt = false, onPress, hoyre, rolle = 'link' }: {
  ikon?: IconName; venstre?: ReactNode; tekst: string; valgt?: boolean; onPress: () => void; hoyre?: ReactNode; rolle?: 'link' | 'button';
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={rolle}
      accessibilityState={{ selected: valgt }}
      accessibilityLabel={tekst}
      style={(st) => [
        { flexDirection: 'row', alignItems: 'center', gap: FILER.ikonTekst, height: FILER.rad, paddingHorizontal: FILER.innrykk, borderRadius: FILER.rad / 2 },
        valgt && { backgroundColor: rgba(colors.bgDeep, 0.62) },
        !valgt && ((st as { hovered?: boolean }).hovered || st.pressed) && { backgroundColor: holdFyll() },
      ]}
    >
      <View style={[{ width: FILER.ikon }, midt]}>
        {venstre ?? (ikon ? <PanelSymbol navn={ikon} /> : null)}
      </View>
      <T size={17} weight={valgt ? 'semibold' : 'medium'} color={colors.accent} numberOfLines={1} style={{ flex: 1, fontFamily: systemFont, fontWeight: valgt ? '600' : '500' }}>{tekst}</T>
      {hoyre}
    </Pressable>
  );
}

/**
 * En seksjon som kan legges sammen: dempet overskrift og en ⌄ til høyre (peker mot høyre når den er lagt sammen).
 * Pilen dreier, radene toner inn og ut, og radene under glir på plass (LayoutAnimation).
 */
export function PanelSeksjon({ tittel, lukket, onVeksle, children }: { tittel: string; lukket: boolean; onVeksle: () => void; children: ReactNode }) {
  const dreid = useRef(new Animated.Value(lukket ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(dreid, { toValue: lukket ? 1 : 0, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
  }, [lukket, dreid]);
  const veksle = () => { animerOppsett('fold'); onVeksle(); };
  return (
    <View style={{ marginTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Pressable onPress={veksle} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', height: 44, paddingHorizontal: FILER.innrykk }}
          accessibilityRole="button" accessibilityState={{ expanded: !lukket }} accessibilityLabel={`${tittel}, ${lukket ? 'vis' : 'skjul'}`}>
          <T size={17} weight="semibold" color="#959a9e" style={{ flex: 1, fontFamily: systemFont, fontWeight: '600' }}>{tittel}</T>
          <Animated.View style={{ transform: [{ rotate: dreid.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-90deg'] }) }] }}>
            <Icon name="chevronDown" size={18} color="#959a9e" strokeWidth={3} />
          </Animated.View>
        </Pressable>
      </View>
      {lukket ? null : children}
    </View>
  );
}

/** Fargeprikken for en etikett. */
export function PanelPrikk({ farge }: { farge: string }) {
  return <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: farge }} />;
}

/** Liten forklaring i en tom seksjon. */
export function PanelHint({ children }: { children: ReactNode }) {
  return <T size={12.5} color={colors.faint} style={{ paddingHorizontal: FILER.innrykk, paddingVertical: 6 }}>{children}</T>;
}

/** Antallet nederst i en liste («11 objekter»), sentrert, med en undertekst. */
export function FilerAntall({ tekst, undertekst }: { tekst: string; undertekst?: string }) {
  return (
    <View style={{ alignItems: 'center', paddingVertical: 18, gap: 2 }}>
      <T size={13} weight="semibold" color={colors.dim}>{tekst}</T>
      {undertekst ? <T size={12} color={colors.faint}>{undertekst}</T> : null}
    </View>
  );
}
