import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { GlassView } from 'expo-glass-effect';
import { Pressable } from './components/Trykk';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from './api';
import { SLAG, type Slag } from './logikk/filtyper';
import type { Mal } from './logikk/maler';
import { malBilde } from './kontor';
import { FilIkon, harGlass, Ikon, Initialer, MappeIkon, Ordmerke, T, type Ikonnavn } from './ui';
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
 * Bunnmeny på telefon, skinne til venstre på brede skjermer (som startvinduet på Mac og Windows). Lik på alle
 * plattformer. iOS 26: linja er ekte Liquid Glass og ligger over innholdet (det ruller under glasset); formen, plassen
 * og innholdet er de samme. Skjermene har nok luft nederst (minst 120) til at ingenting blir liggende under linja.
 */
export function Skall({ children }: { children: ReactNode }) {
  const s = S();
  const sti = usePathname();
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const aktiv = (f: Fane) => (f.href === '/' ? sti === '/' : sti.startsWith(f.href));
  if (width >= WIDE) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
        <View style={[s.skinne, { paddingTop: inn.top + 16 }]}>
          <Pressable onPress={() => router.push('/meg')} accessibilityRole="button" accessibilityLabel="Konto"><Initialer navn={api.user?.name || api.user?.username || '?'} size={40} /></Pressable>
          <T size={11.5} weight="semibold" numberOfLines={1} style={{ marginBottom: 12 }}>{(api.user?.name || api.user?.username || '').split(' ')[0]}</T>
          {FANER.map((f) => (
            <Pressable key={f.href} onPress={() => router.navigate(f.href)} accessibilityRole="tab" accessibilityState={{ selected: aktiv(f) }}
              style={[s.skinneKnapp, aktiv(f) && s.skinneAktiv]}>
              <Ikon navn={f.ikon} size={22} color={aktiv(f) ? colors.accent : colors.dim} />
              <T size={11.5} color={aktiv(f) ? colors.text : colors.dim}>{f.navn}</T>
            </Pressable>
          ))}
        </View>
        <View style={{ flex: 1 }}>{children}</View>
      </View>
    );
  }
  const knapper = FANER.map((f) => (
    <Pressable key={f.href} onPress={() => router.navigate(f.href)} accessibilityRole="tab" accessibilityLabel={f.navn} accessibilityState={{ selected: aktiv(f) }} style={s.bunnKnapp}>
      <Ikon navn={f.ikon} size={23} color={aktiv(f) ? colors.accent : colors.dim} />
      <T size={11} weight={aktiv(f) ? 'semibold' : 'regular'} color={aktiv(f) ? colors.text : colors.dim} allowFontScaling={false}>{f.navn}</T>
    </Pressable>
  ));
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1 }}>{children}</View>
      {harGlass ? (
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

/** Siden i en fane: rulling, luft til statuslinja og under fanelinja (iOS 26: glasslinja ligger over innholdet). */
export function Side({ children, tittel, høyre, oppdater }: { children: ReactNode; tittel?: ReactNode; høyre?: ReactNode; oppdater?: ReactNode }) {
  const inn = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.bg }} contentInsetAdjustmentBehavior="never" refreshControl={oppdater as never}
      contentContainerStyle={{ paddingTop: inn.top + 10, paddingBottom: inn.bottom + (harGlass ? 96 : 24), paddingHorizontal: width >= WIDE ? 32 : 18, maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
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
  skinne: { width: 88, alignItems: 'center', gap: 6, paddingHorizontal: 8, backgroundColor: colors.card, borderRightWidth: 1, borderRightColor: colors.line },
  skinneKnapp: { alignSelf: 'stretch', alignItems: 'center', gap: 4, paddingVertical: 10, borderRadius: 12 },
  skinneAktiv: { backgroundColor: colors.card3 },
  bunn: { flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line, paddingTop: 8 },
  // iOS 26: glasset er flaten, så linja får ingen egen farge, og den ligger nederst over innholdet.
  bunnGlass: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: 'transparent' },
  bunnKnapp: { flex: 1, alignItems: 'center', gap: 3, minHeight: 48, justifyContent: 'center' },
}));
