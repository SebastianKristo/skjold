import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { animerOppsett, FJAER, KURVE_INN, KURVE_UT, NATIVE, OPPSETT_INN, OPPSETT_UT, reduserBevegelse, SKALA_FRA, VARIGHET } from '../bevegelse';
import { colors } from '../theme';
import { Glass, GlassTrykk, hasLiquidGlass } from './Glass';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { T } from './ui';

// iPad-oppsettet med Liquid Glass, bygd som Filer-appen i iPadOS 26, men med Skjold-farger, -ikoner og -navn:
// - Toppfeltet: flytende glass uten flate bak. Frem/tilbake og en fet tittel til venstre, fanekapselen i midten
//   (bare når sidepanelet er skjult), og «Velg», ikonkapselen og en rund søkeknapp til høyre. Alt er 44 pt høyt.
// - Sidepanelet: et flytende glasspanel (265 pt) som går helt ned, med «⋯» og sidepanelknappen i en kapsel
//   øverst til høyre, rader på 36 pt og seksjoner som kan legges sammen.
// Samme fil i Skjold Drive og Skjold Bilder, så de to appene ser like ut. Aksentfargen er Skjold-gull.
// Bevegelsen (verdiene i bevegelse.ts): sidepanelet glir inn og ut (PanelSpor, PanelOver), fanekapselen toner inn
// og ut når panelet skjules og vises, og seksjonene folder seg. Liquid Glass tåler ikke at en forelder har
// opasitet under 1 (da tegnes glasset flatt), så på iOS 26 toner glasset selv, og bare innholdet inni får opasitet.

/** Målene (punkter). */
export const FILER = {
  /** Bredden på sidepanelet. */
  panel: 265,
  /** Luften rundt sidepanelet, og fra panelkanten inn til radene. */
  kant: 8,
  /** Høyden på knappene i toppfeltet. */
  knapp: 44,
  /** Høyden på kapselen øverst i sidepanelet. */
  panelKnapp: 40,
  /** Høyden på en rad i sidepanelet. */
  rad: 36,
  /** Fra radkanten inn til ikonet. */
  innrykk: 10,
  /** Bredden på ikonkolonnen, så teksten starter på samme linje i alle rader. */
  ikon: 22,
  /** Luften mellom ikonet og teksten. */
  ikonTekst: 10,
  /** Sidemargen i toppfeltet. */
  marg: 16,
  /** Luften over toppfeltet. Kapselen i sidepanelet står på samme midtlinje. */
  toppOver: 10,
  /** Luften under toppfeltet, ned til innholdet. */
  toppUnder: 8,
  /** Luften over sidepanelet (panelet starter litt høyere enn toppfeltet, som i Filer). */
  panelOver: 6,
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
const valgtFyll = () => rgba(colors.text, 0.13);
const holdFyll = () => rgba(colors.text, 0.06);

const midt: ViewStyle = { alignItems: 'center', justifyContent: 'center' };

// ---------- Toppfeltet ----------

export type Fane = { id: string; label: string; icon: IconName; on: boolean; onPress: () => void };

export interface ToppfeltProps {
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

/**
 * Toppfeltet. Venstre og høyre side er like brede (flex 1), så fanekapselen står midt i innholdet.
 * Blir det trangt, kortes tittelen av.
 */
export function Toppfelt(p: ToppfeltProps) {
  const k = FILER.knapp;
  return (
    <View style={{ height: k, marginTop: FILER.toppOver, marginBottom: FILER.toppUnder, paddingHorizontal: FILER.marg, flexDirection: 'row', alignItems: 'center', zIndex: 20 }}>
      <View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
          <Pressable onPress={p.onTilbake} disabled={!p.kanTilbake} trykk={!hasLiquidGlass} style={[{ width: 42, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Tilbake" accessibilityState={{ disabled: !p.kanTilbake }}>
            <Icon name="chevronLeft" size={22} color={p.kanTilbake ? colors.text : colors.faint} strokeWidth={2.1} />
          </Pressable>
          <Pressable onPress={p.onFrem} disabled={!p.kanFrem} trykk={!hasLiquidGlass} style={[{ width: 42, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Frem" accessibilityState={{ disabled: !p.kanFrem }}>
            <Icon name="chevronRight" size={22} color={p.kanFrem ? colors.text : colors.faint} strokeWidth={2.1} />
          </Pressable>
        </Glass>
        {p.tittel ? (
          <View style={{ flexShrink: 1, minWidth: 0 }}>
            {p.undertittel ? <T size={11.5} weight="medium" color={colors.dim} numberOfLines={1}>{p.undertittel}</T> : null}
            <T weight="bold" size={p.undertittel ? 18 : 21} numberOfLines={1} style={{ letterSpacing: -0.4 }} accessibilityRole="header">{p.tittel}</T>
          </View>
        ) : null}
      </View>

      <FaneKapsel faner={p.faner} onPanel={p.onPanel} />

      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        {p.velg ? (
          <GlassTrykk onPress={p.velg.onPress} radius={k / 2} style={{ height: k }} innhold={[{ height: k, paddingHorizontal: 18 }, midt]} accessibilityRole="button" accessibilityLabel={p.velg.aktiv ? 'Ferdig med å velge' : 'Velg'}>
            <T size={15} weight="semibold" color={p.velg.aktiv ? colors.gold : colors.text}>{p.velg.aktiv ? 'Ferdig' : 'Velg'}</T>
          </GlassTrykk>
        ) : null}
        {p.ikoner && p.ikoner.length ? (
          <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
            {p.ikoner.map((x) => (
              <Pressable key={x.label} onPress={x.onPress} trykk={!hasLiquidGlass} style={[{ width: 42, height: k }, midt]} accessibilityRole="button" accessibilityLabel={x.label} accessibilityState={{ selected: Boolean(x.aktiv) }}>
                <Icon name={x.icon} size={21} color={x.aktiv ? colors.gold : colors.text} />
              </Pressable>
            ))}
          </Glass>
        ) : null}
        {p.ekstra ? (
          <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 1 }}>{p.ekstra}</Glass>
        ) : null}
        {p.fri}
        <GlassTrykk onPress={p.onSok} radius={k / 2} style={{ width: k, height: k }} innhold={[{ width: k, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Søk" accessibilityState={{ selected: Boolean(p.sokAktiv) }}>
          <Icon name="search" size={21} color={p.sokAktiv ? colors.gold : colors.text} strokeWidth={p.sokAktiv ? 2.2 : 1.9} />
        </GlassTrykk>
      </View>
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
      Animated.timing(v, { toValue: 1, duration: VARIGHET.middels, easing: KURVE_INN, useNativeDriver: NATIVE }).start();
      return () => cancelAnimationFrame(f);
    }
    setGlass(false);
    Animated.timing(v, { toValue: 0, duration: VARIGHET.middelsUt, easing: KURVE_UT, useNativeDriver: NATIVE }).start(({ finished }) => { if (finished) setUt(false); });
    return undefined;
  }, [vis, v]);
  return { v, med: vis || ut, glass };
}

/** Fanekapselen i midten av toppfeltet. Toner inn (og vokser fra 0,96) når sidepanelet skjules, og ut når det vises. */
function FaneKapsel({ faner, onPanel }: { faner: Fane[] | null; onPanel: () => void }) {
  const k = FILER.knapp;
  const t = useToning(Boolean(faner));
  // Fanene blir stående mens kapselen toner ut.
  const sist = useRef<Fane[]>([]);
  if (faner) sist.current = faner;
  if (!t.med) return null;
  const liste = faner ?? sist.current;
  const aktiv = Boolean(faner);
  const skala = reduserBevegelse() ? 1 : t.v.interpolate({ inputRange: [0, 1], outputRange: [SKALA_FRA, 1] });
  const innhold = (
    <Glass radius={k / 2} interactive synlig={hasLiquidGlass ? t.glass : undefined} style={{ height: k, flexDirection: 'row', alignItems: 'center', padding: 4, gap: 2 }}>
      <Animated.View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, opacity: hasLiquidGlass ? t.v : 1 }}>
        <Pressable onPress={onPanel} disabled={!aktiv} trykk={!hasLiquidGlass} style={[{ width: 40, height: k - 8 }, midt]} accessibilityRole="button" accessibilityLabel="Vis sidepanelet">
          <Icon name="sidebar" size={20} color={colors.text} />
        </Pressable>
        {liste.map((f) => (
          <Pressable key={f.id} onPress={f.onPress} disabled={!aktiv} trykk={!hasLiquidGlass} accessibilityRole="tab" accessibilityState={{ selected: f.on }} accessibilityLabel={f.label}
            style={[{ height: k - 8, paddingHorizontal: 16, borderRadius: (k - 8) / 2 }, midt, f.on && { backgroundColor: rgba(colors.bgDeep, 0.62) }]}>
            <T size={14.5} weight={f.on ? 'semibold' : 'medium'} color={f.on ? colors.gold : colors.text} numberOfLines={1}>{f.label}</T>
          </Pressable>
        ))}
      </Animated.View>
    </Glass>
  );
  // iOS 26: glasset toner selv (se over). Ellers toner og vokser hele kapselen.
  if (hasLiquidGlass) return <View style={{ marginHorizontal: 12 }} pointerEvents={aktiv ? 'auto' : 'none'}>{innhold}</View>;
  return (
    <Animated.View style={{ marginHorizontal: 12, opacity: t.v, transform: [{ scale: skala }] }} pointerEvents={aktiv ? 'auto' : 'none'}>
      {innhold}
    </Animated.View>
  );
}

/** Satt av vekslePanel: neste endring av det faste panelet skal gli. */
let animerPanel = false;

/**
 * Plassen til det faste sidepanelet (iPad liggende). `vis` endres: panelet glir inn fra venstre (eller ut), og
 * innholdet ved siden av glir med, fordi plassen endres med LayoutAnimation i samme tempo (se `veksle`).
 * Panelet blir stående til det har glidd ut, og tas så bort.
 */
export function PanelSpor({ vis, topp, bunn, children }: { vis: boolean; topp: number; bunn: number; children: ReactNode }) {
  const bredde = FILER.panel + FILER.kant;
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
      Animated.timing(x, { toValue: 0, duration: kort ? VARIGHET.toning : VARIGHET.lang, easing: OPPSETT_INN, useNativeDriver: NATIVE }).start();
      return;
    }
    Animated.timing(x, { toValue: 1, duration: kort ? VARIGHET.toning : VARIGHET.langUt, easing: OPPSETT_UT, useNativeDriver: NATIVE })
      .start(({ finished }) => { if (finished) setUt(false); });
  }, [vis, x]);
  const glid = reduserBevegelse()
    ? { opacity: x.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : { transform: [{ translateX: x.interpolate({ inputRange: [0, 1], outputRange: [0, -(bredde + 40)] }) }] };
  return (
    <View style={{ width: vis ? bredde : 0 }}>
      {vis || ut ? (
        <Animated.View style={[{ position: 'absolute', left: FILER.kant, top: topp, bottom: bunn, width: FILER.panel }, glid]}>
          {children}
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
  const [sist, setSist] = useState(false);
  const [med, setMed] = useState(false);
  if (sist !== vis) { setSist(vis); if (vis) setMed(true); }
  const lukkRef = useRef(onLukk);
  lukkRef.current = onLukk;
  useEffect(() => {
    const kort = reduserBevegelse();
    if (vis) {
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
  if (!med) return null;
  const kort = reduserBevegelse();
  const x = Animated.add(inn.interpolate({ inputRange: [0, 1], outputRange: [kort ? 0 : -bredde, 0] }), dra);
  // Bakgrunnen lysner mens du drar panelet ut.
  const slorOpasitet = Animated.multiply(inn, dra.interpolate({ inputRange: [-FILER.panel, 0], outputRange: [0, 1], extrapolate: 'clamp' }));
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={vis ? 'auto' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: slor, opacity: slorOpasitet }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onLukk} trykk={false} haptikk={false} accessibilityLabel="Lukk sidepanelet" />
      </Animated.View>
      <Animated.View {...pan.panHandlers} style={{ position: 'absolute', left: venstre + FILER.kant, top: topp, bottom: bunn, opacity: kort ? inn : 1, transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

// ---------- Sidepanelet ----------

/**
 * Det flytende glasspanelet til venstre. Øverst til høyre: en kapsel med «⋯» (`onMer`) og knappen som skjuler panelet.
 * `topp` står til venstre for kapselen (f.eks. ordmerket), `bunn` under radene (f.eks. lagring og konto).
 */
export function FilerPanel({ children, onMer, onSkjul, topp, bunn }: { children: ReactNode; onMer: () => void; onSkjul: () => void; topp?: ReactNode; bunn?: ReactNode }) {
  const k = FILER.panelKnapp;
  return (
    <Glass radius={26} style={{ width: FILER.panel, flex: 1, paddingHorizontal: FILER.kant, paddingBottom: FILER.kant }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingTop: FILER.toppOver + (FILER.knapp - k) / 2 - FILER.panelOver, paddingBottom: 10 }}>
        <View style={{ flex: 1, minWidth: 0, paddingLeft: FILER.innrykk - 2 }}>{topp}</View>
        <Glass radius={k / 2} interactive style={{ height: k, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 }}>
          <Pressable onPress={onMer} trykk={!hasLiquidGlass} style={[{ width: 40, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Flere valg">
            <Icon name="more" size={20} color={colors.text} />
          </Pressable>
          <Pressable onPress={onSkjul} trykk={!hasLiquidGlass} style={[{ width: 40, height: k }, midt]} accessibilityRole="button" accessibilityLabel="Skjul sidepanelet">
            <Icon name="sidebar" size={20} color={colors.text} />
          </Pressable>
        </Glass>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
      {bunn}
    </Glass>
  );
}

/** En rad i sidepanelet: ikon i aksentfarge (eller `venstre`) og tekst. Den valgte raden er en kapsel med lysere fyll. */
export function PanelRad({ ikon, venstre, tekst, valgt = false, onPress, hoyre, rolle = 'link', farge }: {
  ikon?: IconName; venstre?: ReactNode; tekst: string; valgt?: boolean; onPress: () => void; hoyre?: ReactNode; rolle?: 'link' | 'button'; farge?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={rolle}
      accessibilityState={{ selected: valgt }}
      accessibilityLabel={tekst}
      style={(st) => [
        { flexDirection: 'row', alignItems: 'center', gap: FILER.ikonTekst, height: FILER.rad, paddingHorizontal: FILER.innrykk, borderRadius: FILER.rad / 2 },
        valgt && { backgroundColor: valgtFyll() },
        !valgt && ((st as { hovered?: boolean }).hovered || st.pressed) && { backgroundColor: holdFyll() },
      ]}
    >
      <View style={[{ width: FILER.ikon }, midt]}>
        {venstre ?? (ikon ? <Icon name={ikon} size={19} color={colors.gold} strokeWidth={valgt ? 2.1 : 1.9} /> : null)}
      </View>
      <T size={15} weight={valgt ? 'semibold' : 'medium'} color={farge ?? colors.text} numberOfLines={1} style={{ flex: 1 }}>{tekst}</T>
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
      <Pressable onPress={veksle} style={{ flexDirection: 'row', alignItems: 'center', height: 30, paddingHorizontal: FILER.innrykk }}
        accessibilityRole="button" accessibilityState={{ expanded: !lukket }} accessibilityLabel={`${tittel}, ${lukket ? 'vis' : 'skjul'}`}>
        <T size={13.5} weight="semibold" color={colors.dim} style={{ flex: 1 }}>{tittel}</T>
        <Animated.View style={{ transform: [{ rotate: dreid.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-90deg'] }) }] }}>
          <Icon name="chevronDown" size={15} color={colors.dim} strokeWidth={2.2} />
        </Animated.View>
      </Pressable>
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
