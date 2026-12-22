import { androidOppsett, foldBredde, navigasjonsmål } from '../core/material';
import { ProfilKnapp, ProfilMeny } from './ProfilMeny';
import { FJAER_MYK, reduserBevegelse } from '../bevegelse';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import { Stack, router, useGlobalSearchParams, usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { isMine, newProject, openEntry } from '../actions';
import { useFremTilbake, useToppvalg, ToppfeltAktiv, type ToppIkon } from '../toppfelt';
import { LABELS } from '../core/color';
import { cleanPath } from '../core/paths';
import type { Entry, Project } from '../core/types';
import { useApiVersion, useIsWide, useQuery } from '../hooks';
import { sidepanel, useSidepanel } from '../sidepanel';
import { useSelection } from '../store';
import { colors, currentScheme, fonts, themed, tint } from '../theme';
import { addMenu } from './AddSheet';
import { Fab } from './Fab';
import { FileIcon } from './FileIcon';
import { choose } from './Dialog';
import { openDisk } from './Disks';
import { FILER, FilerPanel, PanelHint, PanelOver, PanelPrikk, PanelRad, PanelSeksjon, PanelSpor, Toppfelt, vekslePanel, type Fane } from './FilerOppsett';
import { GlassIconButton } from './Glass';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { StorageMeter } from './StorageMeter';
import { UploadPanel } from './UploadPanel';
import { FoldMeny, FoldTopp } from './Fold';
import { BottomInset, FoldLayout, ipadOppsettMulig, NativeTabsAktiv, nativeTabsMulig, SidebarLayout, SidepanelPlass, useNativeTabs } from './layout';
import { T } from './ui';

export { NativeTabsAktiv, nativeTabsMulig };

// Skallet.
// - iPhone (og iPad i smalt vindu, Split View): systemets egen fanelinje (NativeTabs = UITabBarController) med Hjem,
//   Filer, Delt og Meg. iOS 26 tegner den i Liquid Glass og krymper den når du ruller ned.
//   «+» er en handling, ikke et sted å gå, så den står som en glassknapp øverst på Hjem og i Filer (Apple: fanelinja er
//   for navigasjon, handlinger hører hjemme i verktøylinja/navigasjonslinja).
// - iPad i bred visning: oppsettet fra Filer-appen i iPadOS 26 (NettbrettShell): sidepanel i glass til venstre (kan
//   skjules) og et toppfelt i flytende glass med frem/tilbake, tittel, faner (når panelet er skjult), Velg, Ny, Visning og søk.
// - Android-telefon: flytende navigasjon med aktiv markør og «Ny» på Hjem og Filer (Fab.tsx).
// - Web på smal skjerm: bunnmeny med en stor + i midten. Brede skjermer (web og nettbrett): sidestolpe.
// Hver fane har sin egen Stack (mappene (hjem), (filer), (delt) og (meg)), så sidene du åpner blir i fanen.

type Nav = { href: string; label: string; icon: IconName; match: (p: string, q: Record<string, string>) => boolean; dot?: string };

const at = (...xs: string[]) => (p: string) => xs.some((x) => p === x || p.startsWith(`${x}/`));

const HOME: Nav = { href: '/', label: 'Hjem', icon: 'home', match: (p) => p === '/' };
const FILES: Nav = { href: '/filer', label: 'Filer', icon: 'folder', match: at('/filer', '/sok', '/disk') };
const SHARED: Nav = { href: '/delt', label: 'Delt', icon: 'users', match: at('/delt') };
const ME: Nav = { href: '/meg', label: 'Meg', icon: 'person', match: at('/meg', '/skybackup', '/innstillinger', '/godkjenn', '/offline', '/aktivitet', '/stjernemerket', '/papirkurv', '/prosjekter', '/prosjekt', '/etiketter', '/nylige') };

const WIDE_MAIN: Nav[] = [HOME, { ...FILES, label: 'Min Drive', icon: 'drive' }, { ...SHARED, label: 'Delt' }, { ...ME, match: at('/meg', '/skybackup', '/innstillinger', '/godkjenn', '/offline') }];
const WIDE_MORE: Nav[] = [
  { href: '/prosjekter', label: 'Prosjekter', icon: 'project', match: at('/prosjekter', '/prosjekt') },
  { href: '/aktivitet', label: 'Aktivitet', icon: 'activity', match: at('/aktivitet') },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: at('/nylige') },
  { href: '/stjernemerket', label: 'Stjernemerket', icon: 'star', match: at('/stjernemerket') },
  { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: at('/papirkurv') },
];

const TAB_H = 64;
/** Mappen «+» legger ting i: mappen du står i under Filer, ellers Min Drive. */
export function useAddDir(): string {
  const path = usePathname();
  const q = useGlobalSearchParams<{ path?: string; id?: string }>();
  return path === '/filer' && q.path && !q.id ? cleanPath(String(q.path)) : '/';
}

/** Fanene på iOS. Ikonene er SF Symbols (fylte, som Apple anbefaler); egne ikoner brukes på Android og web. */
export function NativeShell() {
  const picking = useSelection().length > 0;
  return (
    <NativeTabs
      minimizeBehavior="onScrollDown"
      tintColor={colors.accent}
      // Bred iPad har vårt eget sidepanel (NettbrettShell); hit kommer bare iPhone og iPad i smalt vindu.
      // Fanelinja skjules under flervalg, så handlingslinja får plassen.
      hidden={picking}
      // Lys eller mørk etter valget i appen (Meg → Innstillinger → Utseende), også når det er ulikt systemet.
      unstable_nativeProps={{ colorScheme: currentScheme() }}
    >
      <NativeTabs.Trigger name="(hjem)" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="house.fill" />
        <NativeTabs.Trigger.Label>Hjem</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(filer)" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="folder.fill" />
        <NativeTabs.Trigger.Label>Filer</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(delt)" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="person.2.fill" />
        <NativeTabs.Trigger.Label>Delt</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(meg)" disableAutomaticContentInsets>
        <NativeTabs.Trigger.Icon sf="person.crop.circle.fill" />
        <NativeTabs.Trigger.Label>Meg</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

/**
 * Stacken i hver fane. På iOS ligger fanen inne i UITabBarController: en egen SafeAreaProvider her måler da
 * fanens trygge område (statuslinja øverst, fanelinja og hjemlinja nederst). Sidene legger luft nederst etter det,
 * så innholdet kan rulle under glasset og fortsatt nås. Systemet tegner selv kanteffekten (scroll edge) under fanelinja.
 */
export function TabStack() {
  const nativeTabs = useNativeTabs();
  const stack = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: nativeTabs ? 'default' : 'fade' }} />
  );
  if (!nativeTabs) return stack;
  return (
    <SafeAreaProvider style={{ flex: 1, backgroundColor: colors.bg }}>
      <TabInsets>
        {stack}
        <UploadPanel />
      </TabInsets>
    </SafeAreaProvider>
  );
}

function TabInsets({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <BottomInset.Provider value={insets.bottom}>{children}</BottomInset.Provider>;
}

/** «+» øverst på iOS: last opp, ta bilde, skann, ny mappe eller nytt prosjekt, i mappen du står i. */
export function AddButton() {
  const dir = useAddDir();
  return <GlassIconButton icon="plus" label="Legg til: last opp, ta bilde, skann, ny mappe eller nytt prosjekt" onPress={() => addMenu(dir)} />;
}

/** iPad i bred visning, Android og web. Brede skjermer: sidepanelet på iPad, sidestolpen på web og Android. */
export function Shell({ children }: { children: ReactNode }) {
  const wide = useIsWide();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'android') {
    const oppsett = androidOppsett(width - insets.left - insets.right, height);
    if (oppsett !== 'nettbrett') return <AndroidShell fold={oppsett === 'fold'}>{children}</AndroidShell>;
  }
  if (wide) return ipadOppsettMulig ? <NettbrettShell>{children}</NettbrettShell> : <SidestolpeShell>{children}</SidestolpeShell>;
  return <PhoneShell>{children}</PhoneShell>;
}

/** Sidene med flytende «+» på Android: Hjem og Filer (ikke søk og ikke delte mapper fra andre). */
function useShowsFab(): boolean {
  const path = usePathname();
  const q = useGlobalSearchParams<{ id?: string }>();
  return path === '/' || (path === '/filer' && !q.id);
}

const faner = [HOME, FILES, SHARED, ME];

/** Flytende navigasjon. Valgverktøyene overtar plassen ved flervalg. */
function AndroidShell({ children, fold }: { children: ReactNode; fold: boolean }) {
  const s = S();
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const path = usePathname();
  const dir = useAddDir();
  const picking = useSelection().length > 0;
  const fab = useShowsFab() && !picking && !fold;
  useApiVersion();
  const bredde = width - insets.left - insets.right;
  const { høyde, vedSiden, linje, plass, kant, steg, ekstra } = navigasjonsmål(bredde, fontScale, fab);
  const venstre = insets.left + (bredde - linje - (vedSiden ? 68 : 0)) / 2;
  const bunn = insets.bottom + 10;
  const valgt = faner.findIndex(t => t.match(path, {}));
  const posisjon = useRef(new Animated.Value(Math.max(0, valgt))).current;
  useEffect(() => {
    if (valgt < 0) return;
    if (reduserBevegelse()) return posisjon.setValue(valgt);
    const flytt = Animated.spring(posisjon, { toValue: valgt, ...FJAER_MYK, useNativeDriver: true });
    flytt.start();
    return () => flytt.stop();
  }, [valgt, posisjon]);
  const natt = currentScheme() === 'dark';
  return (
    <View style={[{ flex: 1, backgroundColor: colors.bg }, fold && {
      backgroundColor: colors.card2, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right,
    }]}>
      {fold && <FoldTopp />}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {fold && <FoldMeny bunn={insets.bottom} />}
        <View style={[{ flex: 1 }, fold && { borderTopLeftRadius: 24, overflow: 'hidden', backgroundColor: colors.bg }]}>
          <FoldLayout.Provider value={fold}>
            <SidebarLayout.Provider value={fold}>
              <SidepanelPlass.Provider value={fold ? foldBredde + insets.left + insets.right : 0}>
                <BottomInset.Provider value={insets.bottom + (picking || fold ? 0 : plass)}>
                  {children}
                  <UploadPanel />
                </BottomInset.Provider>
              </SidepanelPlass.Provider>
            </SidebarLayout.Provider>
          </FoldLayout.Provider>
        </View>
      </View>
      {!fold && !picking && <View style={[s.m3Bar, { bottom: bunn, left: venstre, height: høyde, width: linje }]} accessibilityRole="tablist">
        {valgt >= 0 && <Animated.View pointerEvents="none" style={[s.m3Pill, { width: steg + ekstra, transform: [{ translateX: Animated.multiply(posisjon, steg) }] }]} />}
        {faner.map((t, i) => {
          const on = i === valgt;
          const farge = on ? (natt ? '#ff8476' : colors.accent) : (natt ? '#c6c6c9' : colors.dim);
          return (
            <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} style={[s.m3Tab, { width: valgt < 0 ? (linje - 12) / faner.length : steg + (on ? ekstra : 0) }]}
              accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              {on && <Icon name={t.icon} size={21} color={farge} strokeWidth={2.3} />}
              <T size={14} style={{ flexShrink: 1 }} maxFontSizeMultiplier={1.4} numberOfLines={1} adjustsFontSizeToFit weight="semibold" color={farge}>{t.label}</T>
            </Pressable>
          );
        })}
      </View>}
      {fab && <Fab dir={dir} bottom={vedSiden ? bunn + (høyde - 60) / 2 : bunn + høyde + 12}
        right={vedSiden ? insets.right + venstre - insets.left : insets.right + kant} />}
    </View>
  );
}

function PhoneShell({ children }: { children: ReactNode }) {
  const s = S();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const dir = useAddDir();
  const picking = useSelection().length > 0;
  useApiVersion();
  const bottom = Math.max(insets.bottom, 8);
  const tab = (t: Nav) => {
    const on = t.match(path, {});
    return (
      <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} style={s.tab} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
        <View style={[s.tabPill, on && s.tabPillOn]}>
          {t === ME ? <MeAvatar size={26} background={colors.card} /> : <Icon name={t.icon} size={22} color={on ? colors.accentText : colors.dim} strokeWidth={on ? 2.1 : 1.8} />}
        </View>
        <T size={10.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.text : colors.dim}>{t.label}</T>
      </Pressable>
    );
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BottomInset.Provider value={TAB_H + bottom}>
        {children}
        <UploadPanel />
      </BottomInset.Provider>
      <View style={[s.tabbar, { paddingBottom: bottom, height: TAB_H + bottom }, picking && { opacity: 0.35 }]} accessibilityRole="tablist" pointerEvents={picking ? 'none' : 'auto'}>
        {tab(HOME)}
        {tab(FILES)}
        <View style={s.tab}>
          <Pressable onPress={() => addMenu(dir)} style={(p) => [s.plus, p.pressed && { transform: [{ scale: 0.94 }] }]} accessibilityRole="button" accessibilityLabel="Legg til: last opp, ta bilde, skann, ny mappe eller nytt prosjekt">
            <Icon name="plus" size={28} color={colors.onAccent} strokeWidth={2.4} />
          </Pressable>
        </View>
        {tab(SHARED)}
        {tab(ME)}
      </View>
    </View>
  );
}

function SideItem({ n, path, dot, indent }: { n: Nav; path: string; dot?: string; indent?: boolean }) {
  const s = S();
  const on = n.match(path, {});
  return (
    <Pressable onPress={() => router.navigate(n.href as never)} accessibilityRole="link" accessibilityState={{ selected: on }} style={(st) => [s.side, on && s.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }, indent && { height: Platform.OS === 'android' ? 44 : 36 }]}>
      {dot ? <View style={{ width: 20, alignItems: 'center' }}><View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: dot }} /></View> : <Icon name={n.icon} size={20} color={on ? colors.accentText : colors.dim} />}
      <T size={indent ? 13.5 : 14.5} weight={on ? 'semibold' : 'medium'} color={indent && !on ? colors.dim : colors.text}>{n.label}</T>
    </Pressable>
  );
}

/** Bredden sidestolpen tar (web og Android), med luften rundt. Sidene regner innholdsbredden ut fra den. */
const SIDESTOLPE_PLASS = 300;

/** Brede skjermer på web og Android: sidestolpen til venstre og innholdet i et kort til høyre. */
function SidestolpeShell({ children }: { children: ReactNode }) {
  const s = S();
  const [profil, visProfil] = useState(false);
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const q = useGlobalSearchParams<{ label?: string }>();
  const dir = useAddDir();
  useApiVersion();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      {profil && <ProfilMeny lukk={() => visProfil(false)} />}
      <View style={[s.sidebar, { paddingBottom: insets.bottom + 12 }]}>
        <Pressable onPress={() => router.navigate('/' as never)} style={s.brand} accessibilityRole="link" accessibilityLabel="Skjold Drive, til Hjem">
          <Wordmark size={20} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
          <Pressable onPress={() => addMenu(dir)} style={(p) => [s.newBtn, (p as { hovered?: boolean }).hovered && { opacity: 0.9 }, p.pressed && { transform: [{ scale: 0.97 }] }]} accessibilityRole="button" accessibilityLabel="Ny: last opp, skann, ny mappe eller prosjekt">
            <Icon name="plus" size={20} color={colors.onPill} strokeWidth={2.4} />
            <T size={14.5} weight="semibold" color={colors.onPill}>Ny</T>
          </Pressable>
          <Pressable onPress={() => router.navigate('/sok' as never)} style={(p) => [s.search, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="search" accessibilityLabel="Søk i Drive">
            <Icon name="search" size={18} color={colors.dim} />
            <T size={14} color={colors.dim}>Søk</T>
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
          {WIDE_MAIN.map((n) => <SideItem key={n.href} n={n} path={path} />)}
          <T style={s.group}>MER</T>
          {WIDE_MORE.map((n) => <SideItem key={n.href} n={n} path={path} />)}
          <T style={s.group}>ETIKETTER</T>
          {LABELS.map((l) => (
            <SideItem key={l.key} indent dot={l.color} path={path} n={{ href: `/etiketter?label=${l.key}`, label: l.name, icon: 'tag', match: (p) => p === '/etiketter' && q.label === l.key }} />
          ))}
          <T style={s.group}>LAGRING</T>
          <View style={{ paddingHorizontal: 12 }}><StorageMeter /></View>
        </ScrollView>
        {api.user ? (
          <Pressable onPress={() => Platform.OS === 'android' ? visProfil(true) : router.navigate('/innstillinger' as never)} style={(p) => [s.me, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="link" accessibilityLabel="Innstillinger og konto">
            <MeAvatar size={38} background={colors.card} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13} weight="medium" numberOfLines={1}>{api.user.name || api.user.username}</T>
              <T size={11} color={colors.dim} numberOfLines={1} mono>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
            <Icon name="settings" size={18} color={colors.dim} />
          </Pressable>
        ) : null}
      </View>
      <View style={[s.main, { marginBottom: Math.max(insets.bottom, 8) }]}>
        <SidebarLayout.Provider value>
          <SidepanelPlass.Provider value={SIDESTOLPE_PLASS}>
            <BottomInset.Provider value={0}>
              {children}
              <UploadPanel />
            </BottomInset.Provider>
          </SidepanelPlass.Provider>
        </SidebarLayout.Provider>
      </View>
    </View>
  );
}

// ---------- iPad: sidepanel og toppfelt i glass, som Filer-appen i iPadOS 26 (FilerOppsett.tsx) ----------

/** Bredden på sidepanelet på iPad. */
export const SIDEPANEL_BREDDE = FILER.panel;

/** Fra denne bredden står sidepanelet fast ved siden av innholdet (iPad liggende). Smalere: det legges over. */
const PANEL_FAST = 1024;

type Sted = { href: string; params?: Record<string, string>; label: string; icon: IconName; match: (p: string) => boolean };

const gå = (n: Sted) => router.navigate((n.params ? { pathname: n.href, params: n.params } : n.href) as never);

/** Øverst i sidepanelet, uten overskrift (som Nylige og Delt i Filer). */
const PANEL_TOPP: Sted[] = [
  { href: '/', label: 'Hjem', icon: 'home', match: (p) => p === '/' },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: at('/nylige') },
  { href: '/delt', label: 'Delt', icon: 'users', match: at('/delt') },
  { href: '/stjernemerket', label: 'Stjernemerket', icon: 'star', match: at('/stjernemerket') },
];

/** «Mer» nederst i sidepanelet. */
const PANEL_MER: Sted[] = [
  { href: '/aktivitet', label: 'Aktivitet', icon: 'activity', match: at('/aktivitet') },
  { href: '/meg', label: 'Meg', icon: 'person', match: at('/meg', '/godkjenn') },
  { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: at('/innstillinger') },
];

/** Fanene i midten av toppfeltet når sidepanelet er skjult (Nylige, Delt og Bla gjennom i Filer; Drive har også Hjem). */
const FANER: Sted[] = [
  { href: '/', label: 'Hjem', icon: 'home', match: (p) => p === '/' },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: at('/nylige') },
  { href: '/delt', label: 'Delt', icon: 'users', match: at('/delt') },
  { href: '/filer', label: 'Bla gjennom', icon: 'folder', match: at('/filer', '/disk') },
];

/** Lite ikon for et prosjekt: prosjektikonet i prosjektets farge. */
function ProsjektIkon({ p }: { p: Project }) {
  const farge = p.color || colors.goldDeep;
  return (
    <View style={{ width: FILER.ikon, height: FILER.ikon, borderRadius: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(farge, 0.2) }}>
      <Icon name="project" size={14} color={farge} strokeWidth={2} />
    </View>
  );
}

/** «⋯» øverst i sidepanelet: det som før sto som knapper i panelet (Ny, søk) og snarveier. */
async function panelMeny(dir: string) {
  const v = await choose('Skjold Drive', [
    { value: 'ny', label: 'Legg til', subtitle: 'Last opp, ta bilde, skann eller ny mappe', icon: 'plus' },
    { value: 'prosjekt', label: 'Nytt prosjekt', icon: 'project' },
    { value: 'sok', label: 'Søk i Drive', icon: 'search' },
    { value: 'aktivitet', label: 'Aktivitet', icon: 'activity' },
    { value: 'innstillinger', label: 'Innstillinger', icon: 'settings' },
  ]);
  if (v === 'ny') addMenu(dir);
  else if (v === 'prosjekt') { const p = await newProject(); if (p) router.push({ pathname: '/prosjekt', params: { id: p.id } }); }
  else if (v === 'sok') router.navigate('/sok' as never);
  else if (v === 'aktivitet') router.navigate('/aktivitet' as never);
  else if (v === 'innstillinger') router.navigate('/innstillinger' as never);
}

/**
 * Sidepanelet på iPad, bygd som Filer-appen: Hjem, Nylige, Delt og Stjernemerket øverst, så seksjonene Plasseringer
 * (Min Drive, diskene, mapper andre har delt med deg, Offline og Papirkurv), Festet, Prosjekter, Etiketter og Mer.
 * Seksjonene kan legges sammen. Kontoen og lagringen står nederst. «⋯» har Legg til, Nytt prosjekt, søk og innstillinger.
 */
function Sidepanel({ path, onSkjul }: { path: string; onSkjul: () => void }) {
  const s = N();
  const ver = useApiVersion();
  const v = useSidepanel();
  const q = useGlobalSearchParams<{ path?: string; id?: string; label?: string }>();
  const dir = useAddDir();
  const pins = useQuery(() => api.client.pins(), [ver], api.loggedIn);
  const prosjekter = useQuery(() => api.client.projects(), [ver], api.loggedIn);
  const disker = useQuery(() => api.client.disks(), [ver], api.loggedIn);
  const delte = useQuery(() => api.client.sharedWithMe(), [ver], api.loggedIn);
  const lukket = (id: string) => v.lukket.includes(id);
  const veksle = (id: string) => () => sidepanel.veksleSeksjon(id);
  const rad = (n: Sted) => <PanelRad key={`${n.href}|${n.label}`} ikon={n.icon} tekst={n.label} valgt={n.match(path)} onPress={() => gå(n)} />;
  const egenMappe = (e: Entry) => e.type === 'folder' && path === '/filer' && (isMine(e) ? cleanPath(String(q.path ?? '/')) === cleanPath(e.path) : q.id === e.id);
  const liste = prosjekter.data ?? [];
  const delteMapper = (delte.data ?? []).filter((e) => e.type === 'folder').slice(0, 6);
  return (
    <FilerPanel
      onMer={() => void panelMeny(dir)}
      onSkjul={onSkjul}
      topp={<Wordmark size={15} />}
      bunn={api.user ? (
        <ProfilKnapp style={s.konto}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <MeAvatar size={32} background={colors.bg} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13.5} weight="semibold" numberOfLines={1}>{api.user.name || api.user.username}</T>
              <T size={11} color={colors.dim} numberOfLines={1} mono>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
          </View>
          <StorageMeter compact />
        </ProfilKnapp>
      ) : null}
    >
      {PANEL_TOPP.map(rad)}

      <PanelSeksjon tittel="Plasseringer" lukket={lukket('plasseringer')} onVeksle={veksle('plasseringer')}>
        <PanelRad ikon="drive" tekst="Min Drive" valgt={path === '/filer' && !q.id} onPress={() => router.navigate('/filer' as never)} />
        {(disker.data ?? []).map((d) => (
          <PanelRad key={d.id} ikon="disk" tekst={d.name} valgt={path === '/disk' && q.id === d.id} onPress={() => openDisk(d)}
            hoyre={<View style={[s.status, { backgroundColor: d.online ? colors.ok : colors.faint }]} />} />
        ))}
        {delteMapper.map((e) => <PanelRad key={e.id} ikon="users" tekst={e.name} valgt={egenMappe(e)} onPress={() => openEntry(e)} />)}
        {rad({ href: '/offline', label: 'Offline', icon: 'offline', match: at('/offline') })}
        {rad({ href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: at('/papirkurv') })}
      </PanelSeksjon>

      <PanelSeksjon tittel="Festet" lukket={lukket('festet')} onVeksle={veksle('festet')}>
        {(pins.data ?? []).slice(0, 10).map((e) => (
          <PanelRad key={e.id} tekst={e.name} valgt={egenMappe(e)} onPress={() => openEntry(e)} venstre={<FileIcon entry={e} size={20} rounded={5} />} />
        ))}
        {pins.data && !pins.data.length ? <PanelHint>Fest mapper og filer på Hjem, så står de her.</PanelHint> : null}
      </PanelSeksjon>

      <PanelSeksjon tittel="Prosjekter" lukket={lukket('prosjekter')} onVeksle={veksle('prosjekter')}>
        {liste.slice(0, 8).map((p) => (
          <PanelRad key={p.id} tekst={p.name} valgt={path === '/prosjekt' && q.id === p.id} onPress={() => router.navigate({ pathname: '/prosjekt', params: { id: p.id } } as never)} venstre={<ProsjektIkon p={p} />} />
        ))}
        {rad({ href: '/prosjekter', label: liste.length ? 'Alle prosjekter' : 'Prosjekter', icon: 'project', match: at('/prosjekter') })}
        <PanelRad ikon="plus" tekst="Nytt prosjekt" rolle="button" farge={colors.gold}
          onPress={() => { void newProject().then((p) => { if (p) router.push({ pathname: '/prosjekt', params: { id: p.id } }); }); }} />
      </PanelSeksjon>

      <PanelSeksjon tittel="Etiketter" lukket={lukket('etiketter')} onVeksle={veksle('etiketter')}>
        {LABELS.map((l) => (
          <PanelRad key={l.key} tekst={l.name} valgt={path === '/etiketter' && q.label === l.key}
            onPress={() => router.navigate({ pathname: '/etiketter', params: { label: l.key } } as never)} venstre={<PanelPrikk farge={l.color} />} />
        ))}
      </PanelSeksjon>

      <PanelSeksjon tittel="Mer" lukket={lukket('mer')} onVeksle={veksle('mer')}>
        {PANEL_MER.map(rad)}
      </PanelSeksjon>
    </FilerPanel>
  );
}

/**
 * iPad i bred visning, som Filer-appen i iPadOS 26: sidepanelet til venstre (kan skjules) og toppfeltet i flytende
 * glass over innholdet: frem/tilbake og tittelen, fanekapselen i midten når panelet er skjult, og Velg, ikonkapselen
 * (Ny og Visning) og søk til høyre. Sidene sier selv hva som står i toppfeltet (useToppfelt i toppfelt.ts).
 * På iPad stående (smalere enn PANEL_FAST) er panelet skjult; knappen i fanekapselen legger det over innholdet.
 * Blir vinduet smalt (Split View), tar systemets fanelinje over.
 */
function NettbrettShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const v = useSidepanel();
  const { width } = useWindowDimensions();
  const [over, setOver] = useState(false);
  const topp = useToppvalg();
  const ft = useFremTilbake();
  const dir = useAddDir();
  useApiVersion();
  useEffect(() => { setOver(false); }, [path]);
  const fast = width >= PANEL_FAST;
  const visPanel = fast && !v.skjult;
  const ny: ToppIkon = { icon: 'folderPlus', label: 'Ny: mappe, last opp, ta bilde eller skann', onPress: () => addMenu(dir) };
  const faner: Fane[] | null = visPanel ? null : FANER.map((f) => ({ id: f.href, label: f.label, icon: f.icon, on: f.match(path), onPress: () => gå(f) }));
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingLeft: insets.left, paddingRight: insets.right }}>
      {fast ? (
        <PanelSpor vis={visPanel} topp={insets.top + FILER.panelOver} bunn={Math.max(insets.bottom, FILER.kant)}>
          <Sidepanel path={path} onSkjul={() => vekslePanel(false, () => sidepanel.vis(false))} />
        </PanelSpor>
      ) : null}
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <Toppfelt
          tittel={topp.tittel}
          undertittel={topp.undertittel}
          kanTilbake={ft.kanTilbake}
          kanFrem={ft.kanFrem}
          onTilbake={ft.tilbake}
          onFrem={ft.frem}
          faner={faner}
          onPanel={() => (fast ? vekslePanel(true, () => sidepanel.vis(true)) : setOver(true))}
          velg={topp.velg}
          ikoner={[ny, ...(topp.ikoner ?? [])]}
          ekstra={topp.ekstra}
          fri={topp.fri}
          onSok={() => router.navigate('/sok' as never)}
          sokAktiv={path.startsWith('/sok')}
        />
        <View style={{ flex: 1 }}>
          <ToppfeltAktiv.Provider value>
            <SidebarLayout.Provider value>
              <SidepanelPlass.Provider value={visPanel ? SIDEPANEL_BREDDE + FILER.kant + insets.left : insets.left + insets.right}>
                <BottomInset.Provider value={Math.max(insets.bottom, 8)}>
                  {children}
                  <UploadPanel />
                </BottomInset.Provider>
              </SidepanelPlass.Provider>
            </SidebarLayout.Provider>
          </ToppfeltAktiv.Provider>
        </View>
      </View>
      {!fast ? (
        <PanelOver vis={over} onLukk={() => setOver(false)} venstre={insets.left} topp={insets.top + FILER.panelOver} bunn={Math.max(insets.bottom, FILER.kant)} slor={colors.overlay}>
          <Sidepanel path={path} onSkjul={() => setOver(false)} />
        </PanelOver>
      ) : null}
    </View>
  );
}

/** Stilene for iPad-skallet. Følger appens lyse eller mørke tema. */
const N = themed(() => StyleSheet.create({
  // Kortet står like langt inn som radene, så teksten følger ikonkolonnen over.
  konto: { gap: 10, paddingVertical: 12, paddingHorizontal: FILER.innrykk, borderRadius: 18, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  status: { width: 8, height: 8, borderRadius: 4 },
}));

const S = themed(() => StyleSheet.create({
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingTop: 7, backgroundColor: colors.tabbar, borderTopWidth: 1, borderTopColor: colors.line },
  tab: { flex: 1, alignItems: 'center', gap: 3 },
  tabPill: { width: 54, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  tabPillOn: { backgroundColor: colors.accentSoft },
  plus: {
    width: 58, height: 58, borderRadius: 29, marginTop: -22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
    borderWidth: 4, borderColor: colors.bg,
    shadowColor: colors.accent, shadowOpacity: 0.45, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  m3Bar: { position: 'absolute', flexDirection: 'row', padding: 6, borderRadius: 60, backgroundColor: currentScheme() === 'dark' ? '#2b2b2d' : colors.tabbar, elevation: 5 },
  m3Tab: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 4 },
  m3Pill: { position: 'absolute', left: 6, top: 6, bottom: 6, borderRadius: 48, backgroundColor: currentScheme() === 'dark' ? '#482c29' : colors.accentSoft },
  sidebar: { width: Platform.OS === 'web' ? 280 : 270, paddingHorizontal: 12, paddingBottom: 12 },
  brand: { height: 72, justifyContent: 'center', paddingHorizontal: 12 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: colors.pill },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12, height: Platform.OS === 'android' ? 50 : 42, paddingHorizontal: 12, borderRadius: Platform.OS === 'android' ? 28 : 10, marginBottom: 2 },
  sideOn: { backgroundColor: colors.accentSoft },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: 20, marginBottom: 8, paddingHorizontal: 12 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: Platform.OS === 'android' ? 28 : 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: 8 },
}));
