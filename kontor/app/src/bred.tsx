import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Linking, Modal, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from './components/Trykk';
import { api } from './api';
import { useApi } from './hooks';
import { getJson, setJson } from './storage';
import { Glass, indreFlate } from './redigering/glass';
import { FilIkon, harGlass, Ikon, Initialer, KontorMerke, T, useGlass, type Ikonnavn } from './ui';
import { colors, currentScheme, themed } from './theme';
import { VARIANT } from './variant';
import { VARIANTER, type AppId } from './logikk/variant';
import { skjoldAppAdresser } from './skjoldApper';
import { påloggingTekst, STOLPE_BREDDE, visStolpe, type Stolpevalg } from './logikk/bred';
import type { Entry } from './drive';

// Det brede oppsettet (iPad, nettbrett og brede vinduer): sidestolpe til venstre som kan skjules, faner i toppfeltet
// når den er skjult, aktivitetsfeeden og banneret når økten er utløpt. Telefonen har bunnmenyen (Skall i
// komponenter.tsx) og ser ut som før. iOS 26: flatene er ekte Liquid Glass (Glass), ellers materialet som reserve.
// Sidestolpen flyter i glass over bakgrunnen (som i iPadOS 26), og arkene er systemets egne ark på iOS.

// ---------- sidestolpen: vist, skjult eller automatisk (huskes) ----------
const STOLPE_NØKKEL = 'kontor.sidestolpe';
let stolpevalg: Stolpevalg = 'auto';
const lyttere = new Set<() => void>();
void getJson<Stolpevalg>(STOLPE_NØKKEL, 'auto').then((v) => {
  stolpevalg = v === 'vis' || v === 'skjul' ? v : 'auto';
  lyttere.forEach((l) => l());
}).catch(() => undefined);

/** Vises sidestolpen nå, og en funksjon som viser eller skjuler den. */
export function useStolpe(): [boolean, (vis: boolean) => void] {
  const valg = useSyncExternalStore((l) => { lyttere.add(l); return () => { lyttere.delete(l); }; }, () => stolpevalg);
  const { width } = useWindowDimensions();
  const sett = (vis: boolean) => {
    stolpevalg = vis ? 'vis' : 'skjul';
    lyttere.forEach((l) => l());
    void setJson(STOLPE_NØKKEL, stolpevalg);
  };
  return [visStolpe(width, valg), sett];
}

// ---------- fanene ----------
type Mål = '/' | '/maler' | '/drive' | '/sok';
const VALG: { href: Mål; navn: string; ikon: Ikonnavn }[] = [
  { href: '/sok', navn: 'Søk', ikon: 'søk' },
  { href: '/', navn: 'Hjem', ikon: 'hjem' },
  { href: '/maler', navn: 'Nytt', ikon: 'nyfil' },
  { href: '/drive', navn: 'Åpne', ikon: 'mappe' },
];
const erAktiv = (sti: string, href: Mål) => (href === '/' ? sti === '/' : sti.startsWith(href));

/**
 * Fanen som er valgt. Ligger en fil eller et ark over, er stien deres, men fanen under er den samme. Uten dette fikk
 * Hjem fanekapselen to ganger mens en fil åpnet seg eller et ark lå over.
 */
function useFanesti(): string {
  const sti = usePathname();
  const erFane = VALG.some((v) => sti === v.href);
  const [fane, setFane] = useState(erFane ? sti : '/');
  if (erFane && sti !== fane) setFane(sti);
  return erFane ? sti : fane;
}

/** Rund glassknapp med et av appens egne ikoner (sidestolpe, varsler, lukk). */
export function RundKnapp({ ikon, etikett, onPress, size = 52 }: { ikon: Ikonnavn; etikett: string; onPress: () => void; size?: number }) {
  return (
    <Glass interaktiv rund={size / 2} style={{ width: size, height: size }}>
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={etikett} hitSlop={4}
        style={(p) => [{ flex: 1, alignItems: 'center', justifyContent: 'center' }, p.pressed && { opacity: 0.6 }]}>
        <Ikon navn={ikon} size={size * 0.46} strek={1.8} />
      </Pressable>
    </Glass>
  );
}

/**
 * Fanene i toppfeltet når sidestolpen er skjult: [sidestolpe | Hjem | Nytt | Åpne | søk] i én glasskapsel. Den valgte
 * fanen har en lysere flate og gull tekst.
 */
export function FaneKapsel({ onVisStolpe }: { onVisStolpe: () => void }) {
  const sti = useFanesti();
  const knapp = (innhold: ReactNode, etikett: string, onPress: () => void, på = false, bredde?: number) => (
    <Pressable key={etikett} onPress={onPress} accessibilityRole={bredde ? 'button' : 'tab'} accessibilityLabel={etikett} accessibilityState={{ selected: på }}
      style={(p) => [{ height: 48, minWidth: bredde ?? 72, paddingHorizontal: bredde ? 0 : 16, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
        på && { backgroundColor: indreFlate() }, p.pressed && { opacity: 0.6 }]}>
      {innhold}
    </Pressable>
  );
  return (
    <Glass interaktiv rund={28} style={{ flexDirection: 'row', alignItems: 'center', padding: 4, height: 56 }}>
      {knapp(<Ikon navn="sidestolpe" size={24} />, 'Vis sidestolpen', onVisStolpe, false, 52)}
      {VALG.filter((v) => v.href !== '/sok').map((v) => {
        const på = erAktiv(sti, v.href);
        return knapp(<T size={16.5} weight={på ? 'bold' : 'semibold'} color={på ? colors.accent : colors.text}>{v.navn}</T>, v.navn, () => router.navigate(v.href), på);
      })}
      {knapp(<Ikon navn="søk" size={23} strek={2.1} color={erAktiv(sti, '/sok') ? colors.accent : colors.text} />, 'Søk', () => router.navigate('/sok'), erAktiv(sti, '/sok'), 52)}
    </Glass>
  );
}

/** Sidestolpen: kontoen øverst, Søk, Hjem, Nytt og Åpne, og Skjold-apper, Hjelp og Innstillinger nederst. */
function Sidestolpe({ onSkjul }: { onSkjul: () => void }) {
  const inn = useSafeAreaInsets();
  const sti = useFanesti();
  const [ark, setArk] = useState<'apper' | 'hjelp' | null>(null);
  const navn = api.user?.name || api.user?.username || '';
  const epost = api.user?.email || api.serverUrl.replace(/^https?:\/\//, '');
  const rad = (ikon: Ikonnavn, tekst: string, onPress: () => void, på = false, nede = false) => (
    <Pressable key={tekst} onPress={onPress} accessibilityRole={nede ? 'button' : 'tab'} accessibilityLabel={tekst} accessibilityState={{ selected: på }}
      style={(p) => [st().rad, nede && { height: 50 }, på && { backgroundColor: colors.accent },
        !på && (p as { hovered?: boolean }).hovered && { backgroundColor: indreFlate() }, p.pressed && !på && { backgroundColor: indreFlate() }]}>
      <Ikon navn={ikon} size={25} color={på ? colors.onAccent : nede ? colors.text : colors.accent} strek={1.8} />
      <T size={17.5} weight={på ? 'semibold' : 'medium'} color={på ? colors.onAccent : colors.text} numberOfLines={1} style={{ flex: 1 }}>{tekst}</T>
    </Pressable>
  );
  const glass = useGlass();
  // iOS 26: en flytende glassflate med luft rundt og runde hjørner (sidestolpen i iPadOS 26). Ellers en flate i full høyde.
  const flate = glass
    ? { flex: 1, paddingTop: Math.max(inn.top - 10, 8) + 4, paddingBottom: Math.max(inn.bottom - 10, 0) + 12, paddingLeft: 10, paddingRight: 10 }
    : { width: STOLPE_BREDDE, paddingTop: inn.top + 8, paddingBottom: inn.bottom + 18, paddingLeft: Math.max(inn.left, 0) + 14, paddingRight: 14 };
  const innhold = (
    <>
      <View style={{ height: 60, alignItems: 'flex-end', justifyContent: 'center' }}>
        {glass ? (
          // Inni glasset er knappen uten egen glassflate (glass skal ikke ligge på glass).
          <Pressable onPress={onSkjul} accessibilityRole="button" accessibilityLabel="Skjul sidestolpen" hitSlop={4}
            style={(p) => [{ width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' }, p.pressed && { backgroundColor: indreFlate() }]}>
            <Ikon navn="sidestolpe" size={24} strek={1.8} />
          </Pressable>
        ) : <RundKnapp ikon="sidestolpe" etikett="Skjul sidestolpen" onPress={onSkjul} />}
      </View>
      <Pressable onPress={() => router.push('/meg')} accessibilityRole="button" accessibilityLabel={`Konto: ${navn || 'ikke logget inn'}. Bytt konto eller server`}
        style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 4, marginTop: 14, borderRadius: 18 }, p.pressed && { backgroundColor: indreFlate() }]}>
        <Initialer navn={navn || '?'} size={50} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={17} weight="semibold" numberOfLines={1}>{navn || 'Konto'}</T>
          <T size={13.5} color={colors.dim} numberOfLines={1}>{epost}</T>
        </View>
        <Ikon navn="ned" size={20} color={colors.dim} />
      </Pressable>
      <View accessibilityRole="tablist" style={{ marginTop: 16, gap: 4 }}>
        {VALG.map((v) => rad(v.ikon, v.navn, () => router.navigate(v.href), erAktiv(sti, v.href)))}
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ gap: 2 }}>
        {rad('apper', 'Skjold-apper', () => setArk('apper'), false, true)}
        {rad('hjelp', 'Hjelp', () => setArk('hjelp'), false, true)}
        {rad('innstillinger', 'Innstillinger', () => router.push('/meg'), false, true)}
      </View>
      <AppVelger åpen={ark === 'apper'} onLukk={() => setArk(null)} />
      <Hjelp åpen={ark === 'hjelp'} onLukk={() => setArk(null)} />
    </>
  );
  // iOS 26: sidestolpen er Liquid Glass som flyter over bakgrunnen. Ellers en flate litt lysere enn bakgrunnen.
  if (glass) {
    return (
      <View style={{ width: STOLPE_BREDDE, paddingTop: Math.max(inn.top, 10), paddingBottom: Math.max(inn.bottom, 10), paddingLeft: Math.max(inn.left, 0) + 10, paddingRight: 4 }}>
        <Glass rund={30} style={flate}>{innhold}</Glass>
      </View>
    );
  }
  return <View style={[flate, st().stolpe]}>{innhold}</View>;
}

/**
 * Skallet i det brede oppsettet: sidestolpen (eller fanene øverst når den er skjult) og innholdet. Hjem lager sitt
 * eget toppfelt (tittel, Nylige/Favoritter/Delt og varsler); de andre fanene får fanekapselen over seg.
 */
export function BredSkall({ children }: { children: ReactNode }) {
  useApi();
  const inn = useSafeAreaInsets();
  const sti = useFanesti();
  const [stolpe, settStolpe] = useStolpe();
  const egenTopp = sti === '/';
  const kapsel = !stolpe && !egenTopp;
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      {stolpe ? <Sidestolpe onSkjul={() => settStolpe(false)} /> : null}
      <View style={{ flex: 1 }}>
        {/* Kapselen ligger over skjermen, og skjermen får høyden dens lagt til øverst, så gløden går helt opp. */}
        <SafeAreaInsetsContext.Provider value={kapsel ? { ...inn, top: inn.top + 72 } : stolpe ? { ...inn, left: 0 } : inn}>
          {children}
        </SafeAreaInsetsContext.Provider>
        {kapsel ? (
          <View pointerEvents="box-none" style={{ position: 'absolute', top: inn.top + 8, left: 0, right: 0, alignItems: 'center' }}>
            <FaneKapsel onVisStolpe={() => settStolpe(true)} />
          </View>
        ) : null}
        {api.utløpt ? <PåloggingBanner /> : null}
      </View>
    </View>
  );
}

/** Banneret nederst når økten er utløpt: «Logg på kari@eksempel.no-kontoen.» og «Logg på». */
function PåloggingBanner() {
  const inn = useSafeAreaInsets();
  const glass = useGlass();
  const mørk = currentScheme() === 'dark';
  const loggPå = async () => {
    const server = api.serverUrl;
    await api.logout();
    setTimeout(() => router.replace({ pathname: '/login', params: { server } }), 0);
  };
  const innhold = (
    <>
      <T size={16} color={glass ? colors.text : colors.accent} numberOfLines={2} style={{ flex: 1 }}>{påloggingTekst(api.user)}</T>
      <Pressable onPress={() => void loggPå()} accessibilityRole="button" accessibilityLabel="Logg på" hitSlop={10} style={(p) => [p.pressed && { opacity: 0.6 }]}>
        <T size={16.5} weight="bold" color={colors.accent}>Logg på</T>
      </Pressable>
    </>
  );
  const form = { width: '100%' as const, maxWidth: 780, minHeight: 60, paddingHorizontal: 22, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 16 };
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 24, right: 24, bottom: inn.bottom + 22, alignItems: 'center' }}>
      {/* iOS 26: banneret flyter i glass over innholdet. Ellers en tett, gyllen flate. */}
      {glass ? <Glass interaktiv rund={30} style={form}><View accessibilityRole="alert" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16 }}>{innhold}</View></Glass> : (
        <View accessibilityRole="alert" style={[form, { borderRadius: 16,
          backgroundColor: mørk ? '#2b2414' : '#f6ead0', borderWidth: StyleSheet.hairlineWidth, borderColor: mørk ? '#5a4a26' : '#e2cf9f',
          shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 }, elevation: 6 }]}>
          {innhold}
        </View>
      )}
    </View>
  );
}

// ---------- ark (aktivitetsfeed, Skjold-apper, hjelp) ----------
/**
 * Et ark midt på skjermen: tittel i midten, rund X til høyre. iOS: systemets ark (formSheet, native), som har Liquid
 * Glass på iOS 26 og kan dras ned for å lukkes. Android og web: vårt eget ark over en mørk bakgrunn.
 */
export function GlassArk({ tittel, åpen, onLukk, children, høyde }: { tittel: string; åpen: boolean; onLukk: () => void; children: ReactNode; høyde?: number }) {
  const { width, height } = useWindowDimensions();
  const topp = (
    <View style={{ height: 76, alignItems: 'center', justifyContent: 'center' }}>
      <T size={18} weight="bold" accessibilityRole="header">{tittel}</T>
      <View style={{ position: 'absolute', right: 16, top: 12 }}><RundKnapp ikon="lukk" etikett="Lukk" onPress={onLukk} size={52} /></View>
    </View>
  );
  if (Platform.OS === 'ios') {
    return (
      <Modal visible={åpen} presentationStyle="formSheet" animationType="slide" onRequestClose={onLukk} supportedOrientations={['portrait', 'landscape']}
        backdropColor={harGlass ? colors.card + 'e6' : colors.bg}>
        <View style={{ flex: 1 }}>{topp}{children}</View>
      </Modal>
    );
  }
  return (
    <Modal visible={åpen} transparent animationType="fade" onRequestClose={onLukk} supportedOrientations={['portrait', 'landscape']}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Pressable onPress={onLukk} accessibilityLabel="Lukk" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
        <Glass rund={34} style={{ width: Math.min(760, width - 80), height: høyde ? Math.min(høyde, height - 80) : Math.min(height - 140, 920), overflow: 'hidden' }}>
          {topp}
          {children}
        </Glass>
      </View>
    </Modal>
  );
}

/** Aktivitetsfeeden bak varselknappen. Drive har ingen strøm av hendelser til appen ennå, så den er tom. */
export function Aktivitetsfeed({ åpen, onLukk }: { åpen: boolean; onLukk: () => void }) {
  return (
    <GlassArk tittel="Aktivitetsfeed" åpen={åpen} onLukk={onLukk}>
      <TomTilstand ikon="klokke" tekst="Ingen aktiviteter er tilgjengelige." stor />
    </GlassArk>
  );
}

/** Skjold Drive-appen hvis den er installert (skjolddrive://, src/skjoldApper.ts), ellers null. */
async function driveApp(): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  for (const url of skjoldAppAdresser('drive')) {
    try {
      if (await Linking.canOpenURL(url)) return url;
    } catch { /* prøv neste */ }
  }
  return null;
}

/** Appvelgeren («Skjold-apper»): de andre Kontor-appene og Skjold Drive (appen hvis den er installert, ellers nettleseren). */
function AppVelger({ åpen, onLukk }: { åpen: boolean; onLukk: () => void }) {
  const [melding, setMelding] = useState('');
  const [drive, setDrive] = useState<string | null>(null);
  useEffect(() => { if (!åpen) setMelding(''); else void driveApp().then(setDrive); }, [åpen]);
  const åpneDrive = () => {
    const nett = () => Linking.openURL(api.serverUrl).catch(() => undefined);
    void (drive ? Linking.openURL(drive).catch(nett) : nett());
    onLukk();
  };
  const apper = (['dokument', 'regneark', 'presentasjon', 'kontor'] as AppId[]).filter((a) => a !== VARIANT.id);
  const åpneApp = (a: AppId) => {
    const v = VARIANTER[a];
    Linking.openURL(`${v.skjema}://`).then(onLukk).catch(() => setMelding(`${v.navn} er ikke installert på denne enheten.`));
  };
  return (
    <GlassArk tittel="Skjold-apper" åpen={åpen} onLukk={onLukk} høyde={560}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingBottom: 24, gap: 8 }}>
        {apper.map((a) => (
          <Pressable key={a} onPress={() => åpneApp(a)} accessibilityRole="button" accessibilityLabel={`Åpne ${VARIANTER[a].navn}`}
            style={(p) => [st().appRad, p.pressed && { opacity: 0.7 }]}>
            <KontorMerke app={a} size={46} />
            <View style={{ flex: 1 }}>
              <T size={16.5} weight="semibold">{VARIANTER[a].navn}</T>
              <T size={13.5} color={colors.dim} numberOfLines={1}>{VARIANTER[a].tittel}</T>
            </View>
            <Ikon navn="pil" size={18} color={colors.faint} />
          </Pressable>
        ))}
        <Pressable onPress={åpneDrive} accessibilityRole="button" accessibilityLabel={drive ? 'Åpne Skjold Drive' : 'Åpne Skjold Drive i nettleseren'}
          style={(p) => [st().appRad, p.pressed && { opacity: 0.7 }]}>
          <View style={{ width: 46, height: 46, borderRadius: 12, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ikon navn="mappe" size={24} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <T size={16.5} weight="semibold">Skjold Drive</T>
            <T size={13.5} color={colors.dim} numberOfLines={1}>{drive ? 'Åpnes i appen' : 'Åpnes i nettleseren'}</T>
          </View>
          <Ikon navn="pil" size={18} color={colors.faint} />
        </Pressable>
        {melding ? <T size={13.5} color={colors.danger} style={{ marginTop: 6 }}>{melding}</T> : null}
        {Platform.OS === 'android' ? (
          <T size={13} color={colors.dim} style={{ marginTop: 6, lineHeight: 19 }}>De andre Skjold-appene for Android installerer du fra Skjold Torget.</T>
        ) : null}
      </ScrollView>
    </GlassArk>
  );
}

/** «Hjelp og tilbakemelding»: korte svar på det folk lurer på, og hvor du sier fra. */
function Hjelp({ åpen, onLukk }: { åpen: boolean; onLukk: () => void }) {
  const punkt: [string, string][] = [
    ['Trenger appen nett?', 'Ja. Redigeringen skjer i Skjold Kontor på serveren din, så uten nett kan du ikke redigere.'],
    ['Hvor lagres filene?', '«Lagre i Skjold Drive» i «…» lagrer fortløpende i Drive. Slår du den av, lagres filen bare når du trykker «Lagre». «Lagre en kopi på enheten» legger en kopi der du vil.'],
    ['Hvordan deler jeg?', 'Trykk på del-knappen øverst når filen er åpen, eller del den fra Skjold Drive.'],
    ['Tilbakemelding', 'Si fra til den som driver Skjold-serveren din. Skriv hva du gjorde og hva som skjedde.'],
  ];
  return (
    <GlassArk tittel="Hjelp og tilbakemelding" åpen={åpen} onLukk={onLukk} høyde={640}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 28, paddingBottom: 28, gap: 18 }}>
        {punkt.map(([q, a]) => (
          <View key={q} style={{ gap: 4 }}>
            <T size={16} weight="semibold">{q}</T>
            <T size={14.5} color={colors.dim} style={{ lineHeight: 21 }}>{a}</T>
          </View>
        ))}
        <Pressable onPress={() => void Linking.openURL(api.serverUrl)} accessibilityRole="link" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <T size={15} weight="semibold" color={colors.accent}>Åpne Skjold Drive i nettleseren</T>
          <Ikon navn="pil" size={16} color={colors.accent} />
        </Pressable>
      </ScrollView>
    </GlassArk>
  );
}

// ---------- delene av Hjem ----------
/** Tom tilstand: stort ikon og en linje tekst midt på. */
export function TomTilstand({ ikon, tekst, under, stor }: { ikon: Ikonnavn; tekst: string; under?: string; stor?: boolean }) {
  return (
    <View style={{ flex: 1, minHeight: 360, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 24 }}>
      <Ikon navn={ikon} size={stor ? 150 : 128} color={stor ? colors.dim : colors.faint} strek={stor ? 2 : 1.1} />
      <View style={{ alignItems: 'center', gap: 6 }}>
        <T size={18} weight="medium" style={{ textAlign: 'center' }}>{tekst}</T>
        {under ? <T size={14} color={colors.dim} style={{ textAlign: 'center' }}>{under}</T> : null}
      </View>
    </View>
  );
}

/** Seksjonsoverskrift med sorteringsknapp til høyre («Nylige», «Delt med meg», «Favoritter»). */
export function Seksjonstopp({ tittel, sortering, onSorter, stor }: { tittel: string; sortering?: string; onSorter?: () => void; stor?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
      <T size={stor ? 21 : 17.5} weight={stor ? 'bold' : 'semibold'} accessibilityRole="header" style={stor ? { letterSpacing: -0.4 } : undefined}>{tittel}</T>
      {onSorter ? (
        <Pressable onPress={onSorter} accessibilityRole="button" accessibilityLabel={`Sorter: ${sortering ?? ''}`} hitSlop={10}
          style={(p) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }, p.pressed && { opacity: 0.6 }]}>
          {sortering ? <T size={13} color={colors.dim}>{sortering}</T> : null}
          <Ikon navn="sorter" size={24} color={colors.dim} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Miniatyren fra Drive som fyller flaten (toppen av siden), med filikonet under som reserve. */
function Forhåndsvisning({ fil, høyde }: { fil: Entry; høyde: number }) {
  const [feil, setFeil] = useState(false);
  const kilde = api.serverUrl && api.loggedIn && !feil ? { uri: api.client.thumbUrl({ id: fil.id }, 1024), headers: api.client.authHeaders } : null;
  return (
    <View style={{ height: høyde, backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <FilIkon navn={fil.name} size={64} />
      {kilde ? <Image source={kilde} onError={() => setFeil(true)} contentFit="cover" contentPosition="top" transition={150} accessibilityIgnoresInvertColors style={StyleSheet.absoluteFill} /> : null}
    </View>
  );
}

/** Kortene under «Anbefalt»: filikon på en flate med «…», og «Du redigerte» og navnet under. */
export function AnbefaltKort({ fil, grunn, ikon, onÅpne, onMer }: { fil: Entry; grunn: string; ikon: Ikonnavn; onÅpne: () => void; onMer: () => void }) {
  return (
    <Pressable onPress={onÅpne} accessibilityRole="button" accessibilityLabel={`${grunn}: ${fil.name}`}
      style={(p) => [st().kort, { flex: 1 }, p.pressed && { opacity: 0.8 }]}>
      <View style={{ height: 150, backgroundColor: colors.card2, alignItems: 'center', justifyContent: 'center' }}>
        <FilIkon navn={fil.name} size={56} />
        <Pressable onPress={onMer} accessibilityRole="button" accessibilityLabel={`Mer for ${fil.name}`} hitSlop={6}
          style={(p) => [st().mer, p.pressed && { opacity: 0.6 }]}>
          <Ikon navn="mer" size={22} strek={3} />
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 16 }}>
        <Ikon navn={ikon} size={24} color={colors.dim} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16} weight="semibold" numberOfLines={1}>{grunn}</T>
          <T size={14} color={colors.dim} numberOfLines={1}>{fil.name.replace(/\.[^.]+$/, '')}</T>
        </View>
      </View>
    </Pressable>
  );
}

/** De store kortene i «Nylige»: hvem og når øverst, miniatyren i midten og filen med plasseringen nederst. */
export function StortKort({ fil, bredde, hvem, topp, dato, plass, onÅpne }: {
  fil: Entry; bredde: number; hvem: string; topp: string; dato: string; plass: string; onÅpne: () => void;
}) {
  return (
    <Pressable onPress={onÅpne} accessibilityRole="button" accessibilityLabel={`${fil.name}, ${plass}`}
      style={(p) => [st().kort, { width: bredde }, p.pressed && { opacity: 0.85 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
        <Initialer navn={hvem || '?'} size={46} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16.5} weight="semibold" numberOfLines={1}>{topp}</T>
          <T size={14} color={colors.dim} numberOfLines={1}>{dato}</T>
        </View>
      </View>
      <Forhåndsvisning fil={fil} høyde={Math.round(bredde * 0.56)} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 }}>
        <FilIkon navn={fil.name} size={42} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={16.5} weight="semibold" numberOfLines={1}>{fil.name.replace(/\.[^.]+$/, '')}</T>
          <T size={13.5} color={colors.dim} numberOfLines={1}>{plass}</T>
        </View>
      </View>
    </Pressable>
  );
}

/** Valgene bak «…» på et anbefalt kort. */
export function FilValg({ fil, onLukk, valg }: { fil: Entry | null; onLukk: () => void; valg: { tekst: string; ikon: Ikonnavn; onPress: () => void }[] }) {
  return (
    <GlassArk tittel={fil ? fil.name.replace(/\.[^.]+$/, '') : ''} åpen={Boolean(fil)} onLukk={onLukk} høyde={110 + valg.length * 62}>
      <View style={{ paddingHorizontal: 18, gap: 6 }}>
        {valg.map((v) => (
          <Pressable key={v.tekst} onPress={() => { onLukk(); v.onPress(); }} accessibilityRole="button" accessibilityLabel={v.tekst}
            style={(p) => [st().appRad, { minHeight: 56 }, p.pressed && { opacity: 0.7 }]}>
            <Ikon navn={v.ikon} size={22} color={colors.accent} />
            <T size={16.5} weight="medium">{v.tekst}</T>
          </Pressable>
        ))}
      </View>
    </GlassArk>
  );
}

const st = themed(() => StyleSheet.create({
  // Sidestolpen: en flate litt lysere enn bakgrunnen, med en tynn kant mot innholdet (som sidestolpen i iPadOS).
  stolpe: { backgroundColor: colors.card, borderRightWidth: StyleSheet.hairlineWidth, borderRightColor: colors.line },
  rad: { flexDirection: 'row', alignItems: 'center', gap: 16, height: 56, borderRadius: 28, paddingHorizontal: 18 },
  appRad: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 12, borderRadius: 18, backgroundColor: indreFlate() },
  kort: { borderRadius: 18, overflow: 'hidden', backgroundColor: colors.card, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.lineStrong },
  mer: { position: 'absolute', top: 12, right: 12, width: 44, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card3 },
}));
