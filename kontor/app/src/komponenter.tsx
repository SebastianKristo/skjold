import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GlassView } from 'expo-glass-effect';
import { Pressable } from './components/Trykk';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from './api';
import { BredSkall } from './bred';
import { useApi, useUtløptØkt } from './hooks';
import { SLAG, type Slag } from './logikk/filtyper';
import type { Mal } from './logikk/maler';
import { malBilde } from './kontor';
import { FilIkon, harGlass, Ikon, MappeIkon, Ordmerke, SYSTEMFANER, T, useGlass, type Ikonnavn } from './ui';
import { colors, currentScheme, themed, WIDE } from './theme';
import { ETT_PROGRAM, VARIANT } from './variant';

// Felles deler av skjermene: radene i listene, «Ny»-kortene, malsidene og skallet med fanelinja.

export function FilRad({ navn, under, høyre, mappe, onPress, sist }: { navn: string; under?: string; høyre?: string; mappe?: boolean; onPress: () => void; sist?: boolean }) {
  const s = S();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={navn}
      style={(p) => [s.rad, !sist && s.radLinje, (p as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }, p.pressed && { backgroundColor: colors.card3 }]}>
      {mappe ? <MappeIkon /> : <FilIkon navn={navn} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={15} weight="medium" numberOfLines={1}>{navn}</T>
        {under ? <T size={12.5} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>{under}</T> : null}
      </View>
      {høyre ? <T size={11.5} mono color={colors.dim}>{høyre}</T> : mappe ? <Ikon navn="pil" size={18} color={colors.faint} /> : null}
    </Pressable>
  );
}

export function Seksjon({ tittel, høyre, children }: { tittel: string; høyre?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
        <T size={17} weight="semibold" accessibilityRole="header">{tittel}</T>
        {høyre}
      </View>
      {children}
    </View>
  );
}

export function Kort({ children }: { children: ReactNode }) {
  return <View style={{ borderRadius: 18, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>{children}</View>;
}

/** Teksten på «Ny»-knappene: «Nytt dokument», «Nytt regneark», «Ny presentasjon». */
export const nyTekst = (slag: Slag) => (slag === 'presentasjon' ? 'Ny presentasjon' : `Nytt ${SLAG[slag].navn.toLowerCase()}`);

/**
 * «Ny»-kortene: Dokument, Regneark og Presentasjon i Skjold Kontor. I appene med ett program er det ett bredt kort
 * («Nytt dokument») med de tomme sidene til høyre.
 */
export function NyKort({ mappe = '/' }: { mappe?: string }) {
  if (ETT_PROGRAM) {
    const slag = VARIANT.slag[0]!;
    return (
      <Pressable onPress={() => router.push({ pathname: '/ny', params: { slag, mappe } })} accessibilityRole="button" accessibilityLabel={nyTekst(slag)}
        style={(p) => [{ flexDirection: 'row', alignItems: 'center', borderRadius: 18, padding: 16, gap: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }, p.pressed && { opacity: 0.8 }]}>
        <FilIkon slag={slag} size={48} />
        <View style={{ flex: 1 }}>
          <T size={11} mono color={colors.dim} style={{ letterSpacing: 1 }}>NY</T>
          <T size={16} weight="semibold" numberOfLines={1}>{nyTekst(slag)}</T>
          <T size={12.5} color={colors.dim} numberOfLines={1} style={{ marginTop: 2 }}>Tomt, eller fra en mal</T>
        </View>
        <Ikon navn="pluss" size={22} color={colors.accent} />
      </Pressable>
    );
  }
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {VARIANT.slag.map((slag) => (
        <Pressable key={slag} onPress={() => router.push({ pathname: '/ny', params: { slag, mappe } })} accessibilityRole="button" accessibilityLabel={nyTekst(slag)}
          style={(p) => [{ flex: 1, borderRadius: 18, padding: 14, gap: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line }, p.pressed && { opacity: 0.8 }]}>
          <FilIkon slag={slag} size={40} />
          <View>
            <T size={11} mono color={colors.dim} style={{ letterSpacing: 1 }}>NY</T>
            <T size={13.5} weight="semibold" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{SLAG[slag].navn}</T>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** En mal som en side (A4, presentasjoner 16:9) med navnet under. */
export function MalSide({ mal, valgt, bredde = 112, onPress }: { mal: Mal; valgt?: boolean; bredde?: number; onPress: () => void }) {
  const bilde = malBilde(mal);
  const pres = mal.slag === 'presentasjon';
  const b = pres ? bredde * 1.5 : bredde;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={mal.navn} accessibilityState={{ selected: valgt }} style={{ width: b, gap: 8 }}>
      <View style={{ width: b, aspectRatio: pres ? 16 / 9 : 210 / 297, borderRadius: 10, overflow: 'hidden', backgroundColor: colors.paper,
        borderWidth: valgt ? 3 : 1, borderColor: valgt ? colors.accent : colors.line }}>
        {bilde ? <Image source={{ uri: bilde }} style={{ flex: 1 }} contentFit="cover" contentPosition="top" transition={150} /> : null}
      </View>
      <T size={12.5} weight={valgt ? 'semibold' : 'regular'} color={valgt ? colors.accent : colors.text} numberOfLines={1}>{mal.navn}</T>
    </Pressable>
  );
}

// ---------- skallet med fanelinja (iPhone, iPad, Android og web) ----------
type Fane = { href: '/' | '/maler' | '/drive' | '/sok'; navn: string; ikon: Ikonnavn };
export const FANER: Fane[] = [
  { href: '/', navn: 'Hjem', ikon: 'hjem' },
  { href: '/maler', navn: 'Ny', ikon: 'nyfil' },
  { href: '/drive', navn: 'Åpne', ikon: 'mappe' },
  { href: '/sok', navn: 'Søk', ikon: 'søk' },
];

/**
 * Vår egen bunnmeny (Android, web, eldre iOS og iPad i smalt vindu) og sidestolpen til venstre på brede skjermer (iPad,
 * se BredSkall i bred.tsx). iPhone med iOS 26 bruker systemets fanelinje i stedet (app/(faner)/_layout.tsx). Har iPad-en
 * Liquid Glass, er linja ekte glass og ligger over innholdet (det ruller under glasset); med «Reduser gjennomsiktighet»
 * er den en tett flate. Skjermene har luft nederst (FANELUFT), så ingenting blir liggende under linja.
 */
export function Skall({ children }: { children: ReactNode }) {
  useApi();
  const s = S();
  const glass = useGlass();
  const sti = usePathname();
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const aktiv = (f: Fane) => (f.href === '/' ? sti === '/' : sti.startsWith(f.href));
  const bred = width >= WIDE;
  useUtløptØkt(bred);
  if (bred) return <BredSkall>{children}</BredSkall>;
  const knapper = FANER.map((f) => (
    <Pressable key={f.href} onPress={() => router.navigate(f.href)} accessibilityRole="tab" accessibilityLabel={f.navn} accessibilityState={{ selected: aktiv(f) }} style={s.bunnKnapp}>
      <Ikon navn={f.ikon} size={23} color={aktiv(f) ? colors.accent : colors.dim} />
      <T size={11} weight={aktiv(f) ? 'semibold' : 'regular'} color={aktiv(f) ? colors.text : colors.dim} allowFontScaling={false}>{f.navn}</T>
    </Pressable>
  ));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1 }}>{children}</View>
      {glass ? (
        <GlassView glassEffectStyle="regular" colorScheme={currentScheme()} accessibilityRole="tablist"
          style={[s.bunn, s.bunnGlass, { paddingBottom: Math.max(inn.bottom, 8) }]}>
          {knapper}
        </GlassView>
      ) : (
        <View accessibilityRole="tablist" style={[s.bunn, { paddingBottom: Math.max(inn.bottom, 8) }]}>{knapper}</View>
      )}
    </View>
  );
}

/**
 * Luften nederst i en fane, over `inn.bottom`. Systemets fanelinje (iPhone, iOS 26) er alt med i `inn.bottom`. Vår egen
 * glasslinje ligger over innholdet og trenger plass; den tette linja på Android og eldre iOS står under innholdet.
 */
export const FANELUFT = SYSTEMFANER ? 28 : harGlass ? 96 : 24;

/**
 * Siden i en fane: rulling, luft til statuslinja og under fanelinja (glasslinja ligger over innholdet, som ruller under
 * den). `ark`: siden er et ark (Meg); på iOS 26 har den ingen egen bakgrunn, så systemets glass i arket synes.
 */
export function Side({ children, tittel, høyre, oppdater, ark }: { children: ReactNode; tittel?: ReactNode; høyre?: ReactNode; oppdater?: ReactNode; ark?: boolean }) {
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: ark && harGlass ? 'transparent' : colors.bg }} contentInsetAdjustmentBehavior="never" refreshControl={oppdater as never}
      contentContainerStyle={{ paddingTop: inn.top + 10, paddingBottom: inn.bottom + FANELUFT, paddingHorizontal: width >= WIDE ? 32 : 18, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
        {tittel ?? <Ordmerke size={17} />}
        <View style={{ flexDirection: 'row', gap: 10 }}>{høyre}</View>
      </View>
      {children}
    </ScrollView>
  );
}

const S = themed(() => StyleSheet.create({
  rad: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 62 },
  radLinje: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  bunn: { flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 8 },
  // iOS 26: glasset er flaten, så linja får ingen egen farge, og den ligger nederst over innholdet.
  bunnGlass: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'transparent' },
  bunnKnapp: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48, justifyContent: 'center' },
}));
