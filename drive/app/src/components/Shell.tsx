import { useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import { Stack, router, useGlobalSearchParams, usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { isMine, newProject, openEntry } from '../actions';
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
import { Glass, GlassIconButton, GlassTrykk, hasLiquidGlass } from './Glass';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { StorageMeter } from './StorageMeter';
import { UploadPanel } from './UploadPanel';
import { BottomInset, ipadOppsettMulig, NativeTabsAktiv, nativeTabsMulig, SidebarLayout, SidepanelPlass, useNativeTabs } from './layout';
import { T } from './ui';

export { NativeTabsAktiv, nativeTabsMulig };

// Skallet.
// - iPhone (og iPad i smalt vindu, Split View): systemets egen fanelinje (NativeTabs = UITabBarController) med Hjem,
//   Filer, Delt og Meg. iOS 26 tegner den i Liquid Glass og krymper den når du ruller ned.
//   «+» er en handling, ikke et sted å gå, så den står som en glassknapp øverst på Hjem og i Filer (Apple: fanelinja er
//   for navigasjon, handlinger hører hjemme i verktøylinja/navigasjonslinja).
// - iPad i bred visning: sidepanel til venstre (kan skjules) og innholdet kant til kant, som Skjold Bilder. Er panelet
//   skjult, ligger en flytende glasskapsel nederst (NettbrettShell).
// - Android-telefon: Material 3-navigasjonslinje (ikon over etikett, aktiv fane med pille bak ikonet) og flytende
//   knapper nederst til høyre på Hjem og Filer (Fab.tsx).
// - Web på smal skjerm: bunnmeny med en stor + i midten. Brede skjermer (web og nettbrett): sidestolpe.
// Hver fane har sin egen Stack (mappene (hjem), (filer), (delt) og (meg)), så sidene du åpner blir i fanen.

type Nav = { href: string; label: string; icon: IconName; match: (p: string, q: Record<string, string>) => boolean; dot?: string };

const at = (...xs: string[]) => (p: string) => xs.some((x) => p === x || p.startsWith(`${x}/`));

const HOME: Nav = { href: '/', label: 'Hjem', icon: 'home', match: (p) => p === '/' };
const FILES: Nav = { href: '/filer', label: 'Filer', icon: 'folder', match: at('/filer', '/sok') };
const SHARED: Nav = { href: '/delt', label: 'Delt', icon: 'users', match: at('/delt') };
const ME: Nav = { href: '/meg', label: 'Meg', icon: 'person', match: at('/meg', '/innstillinger', '/godkjenn', '/offline', '/aktivitet', '/stjernemerket', '/papirkurv', '/prosjekter', '/prosjekt', '/etiketter', '/nylige') };

const WIDE_MAIN: Nav[] = [HOME, { ...FILES, label: 'Min Drive', icon: 'drive' }, { ...SHARED, label: 'Delt' }, { ...ME, match: at('/meg', '/innstillinger', '/godkjenn', '/offline') }];
const WIDE_MORE: Nav[] = [
  { href: '/prosjekter', label: 'Prosjekter', icon: 'project', match: at('/prosjekter', '/prosjekt') },
  { href: '/aktivitet', label: 'Aktivitet', icon: 'activity', match: at('/aktivitet') },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: at('/nylige') },
  { href: '/stjernemerket', label: 'Stjernemerket', icon: 'star', match: at('/stjernemerket') },
  { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: at('/papirkurv') },
];

const TAB_H = 64;
/** Høyden på Material 3-navigasjonslinja (Android), uten systemets navigasjonsfelt. */
const M3_H = 80;
/** Ekstra luft nederst på sider med flytende knapper, så den siste raden kan rulles fri av dem. */
const FAB_ROOM = 88;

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
  if (wide) return ipadOppsettMulig ? <NettbrettShell>{children}</NettbrettShell> : <SidestolpeShell>{children}</SidestolpeShell>;
  return Platform.OS === 'android' ? <AndroidShell>{children}</AndroidShell> : <PhoneShell>{children}</PhoneShell>;
}

/** Sidene med flytende «+» på Android: Hjem og Filer (ikke søk og ikke delte mapper fra andre). */
function useShowsFab(): boolean {
  const path = usePathname();
  const q = useGlobalSearchParams<{ id?: string }>();
  return path === '/' || (path === '/filer' && !q.id);
}

/** Android-telefon: Material 3-navigasjonslinje og flytende knapper. */
function AndroidShell({ children }: { children: ReactNode }) {
  const s = S();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const dir = useAddDir();
  const picking = useSelection().length > 0;
  const fab = useShowsFab() && !picking;
  useApiVersion();
  const bar = M3_H + insets.bottom;
  const tab = (t: Nav) => {
    const on = t.match(path, {});
    return (
      <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} style={s.m3Tab} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
        <View style={[s.m3Pill, on && s.m3PillOn]}>
          {t === ME ? <MeAvatar size={24} background={colors.card} /> : <Icon name={t.icon} size={24} color={on ? colors.gold : colors.dim} strokeWidth={on ? 2.1 : 1.8} />}
        </View>
        <T size={12} weight={on ? 'semibold' : 'medium'} color={on ? colors.text : colors.dim}>{t.label}</T>
      </Pressable>
    );
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BottomInset.Provider value={bar + (fab ? FAB_ROOM : 0)}>
        {children}
        <UploadPanel />
      </BottomInset.Provider>
      <View style={[s.m3Bar, { paddingBottom: insets.bottom, height: bar }, picking && { opacity: 0.35 }]} accessibilityRole="tablist" pointerEvents={picking ? 'none' : 'auto'}>
        {tab(HOME)}
        {tab(FILES)}
        {tab(SHARED)}
        {tab(ME)}
      </View>
      {fab ? <Fab dir={dir} bottom={bar} /> : null}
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
    <Pressable onPress={() => router.navigate(n.href as never)} accessibilityRole="link" accessibilityState={{ selected: on }} style={(st) => [s.side, on && s.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }, indent && { height: 36 }]}>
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
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const q = useGlobalSearchParams<{ label?: string }>();
  const dir = useAddDir();
  useApiVersion();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={s.sidebar}>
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
          <Pressable onPress={() => router.navigate('/innstillinger' as never)} style={(p) => [s.me, (p as { hovered?: boolean }).hovered && { borderColor: colors.lineStrong }]} accessibilityRole="link" accessibilityLabel="Innstillinger og konto">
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

// ---------- iPad: sidepanel og flytende kapsel (samme oppsett som Skjold Bilder) ----------

/** Målene i sidepanelet: ikonene og teksten står på de samme linjene i alle rader og seksjoner. */
const SP = { bredde: 300, kant: 8, innrykk: 12, ikon: 24, ikonTekst: 12, radStor: 48, radLiten: 40, knapp: 40 };

/** Bredden på sidepanelet på iPad. */
export const SIDEPANEL_BREDDE = SP.bredde;

/** Høyden på kapselen nederst på iPad. */
const BAR_H = 62;

/** Fra denne bredden står sidepanelet fast ved siden av innholdet (iPad liggende). Smalere: det legges over. */
const PANEL_FAST = 1024;

type Sted = { href: string; params?: Record<string, string>; label: string; icon: IconName; match: (p: string) => boolean };

const gå = (n: Sted) => router.navigate((n.params ? { pathname: n.href, params: n.params } : n.href) as never);

/** Ikonkolonnen i sidepanelet: like bred på alle rader, så teksten starter på samme linje. */
function SideIkon({ children }: { children: ReactNode }) {
  return <View style={N().ikonKolonne}>{children}</View>;
}

/** En rad i sidepanelet. Store rader for hovedstedene, små i seksjonene. */
function PanelRad({ n, path, liten, venstre, onPress }: { n: Sted; path: string; liten?: boolean; venstre?: ReactNode; onPress?: () => void }) {
  const s = N();
  const on = n.match(path);
  return (
    <Pressable
      onPress={onPress ?? (() => gå(n))}
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      accessibilityLabel={n.label}
      style={(st) => [s.rad, liten ? s.radLiten : s.radStor, on && s.radPaa, !on && ((st as { hovered?: boolean }).hovered || st.pressed) && { backgroundColor: colors.card2 }]}
    >
      <SideIkon>{venstre ?? <Icon name={n.icon} size={liten ? 20 : 22} color={on ? colors.gold : colors.text} strokeWidth={on ? 2.1 : 1.8} />}</SideIkon>
      <T size={liten ? 15 : 16.5} weight={on ? 'semibold' : 'medium'} numberOfLines={1} style={{ flex: 1 }}>{n.label}</T>
    </Pressable>
  );
}

/** En seksjon i sidepanelet som kan legges sammen (Festet, Prosjekter …), med en pil som peker ned når den er åpen. */
function Seksjon({ id, tittel, children }: { id: string; tittel: string; children: ReactNode }) {
  const s = N();
  const lukket = useSidepanel().lukket.includes(id);
  return (
    <View style={{ marginTop: 14 }}>
      <Pressable onPress={() => sidepanel.veksleSeksjon(id)} style={s.seksjonKnapp} accessibilityRole="button" accessibilityState={{ expanded: !lukket }} accessibilityLabel={`${tittel}, ${lukket ? 'vis' : 'skjul'}`}>
        <T size={17} weight="semibold" color={colors.dim} style={{ flex: 1 }}>{tittel}</T>
        <View style={{ transform: [{ rotate: lukket ? '-90deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={18} color={colors.dim} strokeWidth={2.2} />
        </View>
      </Pressable>
      {lukket ? null : children}
    </View>
  );
}

/** Hovedstedene øverst i sidepanelet (store rader). */
const PANEL_HOVED: Sted[] = [
  { href: '/', label: 'Hjem', icon: 'home', match: (p) => p === '/' },
  { href: '/filer', label: 'Min Drive', icon: 'drive', match: at('/filer', '/disk') },
  { href: '/delt', label: 'Delt med meg', icon: 'users', match: at('/delt') },
  { href: '/nylige', label: 'Nylige', icon: 'clock', match: at('/nylige') },
  { href: '/stjernemerket', label: 'Stjernemerket', icon: 'star', match: at('/stjernemerket') },
];

/** «Mer» nederst i sidepanelet. */
const PANEL_MER: Sted[] = [
  { href: '/aktivitet', label: 'Aktivitet', icon: 'activity', match: at('/aktivitet') },
  { href: '/offline', label: 'Offline', icon: 'offline', match: at('/offline') },
  { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: at('/papirkurv') },
  { href: '/meg', label: 'Meg', icon: 'person', match: at('/meg', '/godkjenn') },
  { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: at('/innstillinger') },
];

/** Lite ikon for et prosjekt: prosjektikonet i prosjektets farge. */
function ProsjektIkon({ p }: { p: Project }) {
  const farge = p.color || colors.goldDeep;
  return (
    <View style={[N().smaIkon, { backgroundColor: tint(farge, 0.2) }]}>
      <Icon name="project" size={15} color={farge} strokeWidth={2} />
    </View>
  );
}

/**
 * Sidepanelet på iPad (oppbygd som sidepanelet i Skjold Bilder, med Drive sitt innhold): «Ny» og knappen som skjuler
 * panelet øverst, søk, Hjem, Min Drive, Delt med meg, Nylige og Stjernemerket, så seksjonene Festet, Prosjekter,
 * Etiketter og Mer, som kan legges sammen. Lagring og kontoen nederst.
 */
function Sidepanel({ path, onSkjul }: { path: string; onSkjul: () => void }) {
  const s = N();
  const ver = useApiVersion();
  const q = useGlobalSearchParams<{ path?: string; id?: string; label?: string }>();
  const dir = useAddDir();
  const pins = useQuery(() => api.client.pins(), [ver], api.loggedIn);
  const prosjekter = useQuery(() => api.client.projects(), [ver], api.loggedIn);
  const pinSted = (e: Entry): Sted => ({
    href: '/filer', label: e.name, icon: 'folder',
    match: (p) => e.type === 'folder' && p === '/filer' && (isMine(e) ? cleanPath(String(q.path ?? '/')) === cleanPath(e.path) : q.id === e.id),
  });
  const prosjektSted = (p: Project): Sted => ({ href: '/prosjekt', params: { id: p.id }, label: p.name, icon: 'project', match: (x) => x === '/prosjekt' && q.id === p.id });
  const liste = prosjekter.data ?? [];
  return (
    <View style={s.panel}>
      <View style={s.panelTopp}>
        <Pressable onPress={() => addMenu(dir)} style={s.nyKnapp} accessibilityRole="button" accessibilityLabel="Ny: last opp, ta bilde, skann, ny mappe eller nytt prosjekt">
          <Icon name="plus" size={19} color={colors.onPill} strokeWidth={2.4} />
          <T size={15} weight="semibold" color={colors.onPill}>Ny</T>
        </Pressable>
        <View style={{ flex: 1 }} />
        <GlassTrykk onPress={onSkjul} accessibilityRole="button" accessibilityLabel="Skjul sidepanelet" radius={SP.knapp / 2} style={s.rundKnapp} innhold={s.midt}>
          <Icon name="sidebar" size={21} color={colors.text} />
        </GlassTrykk>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.navigate('/sok' as never)} style={(st) => [s.sok, ((st as { hovered?: boolean }).hovered || st.pressed) && { borderColor: colors.lineStrong }]} accessibilityRole="search" accessibilityLabel="Søk i Drive">
          <SideIkon><Icon name="search" size={18} color={colors.dim} /></SideIkon>
          <T size={15} color={colors.faint}>Søk</T>
        </Pressable>
        {PANEL_HOVED.map((n) => <PanelRad key={n.href} n={n} path={path} />)}

        <Seksjon id="festet" tittel="Festet">
          {(pins.data ?? []).slice(0, 10).map((e) => (
            <PanelRad key={e.id} n={pinSted(e)} path={path} liten onPress={() => openEntry(e)} venstre={<FileIcon entry={e} size={22} rounded={5} />} />
          ))}
          {pins.data && !pins.data.length ? <T size={13} color={colors.faint} style={s.hint}>Fest mapper og filer på Hjem, så står de her.</T> : null}
        </Seksjon>

        <Seksjon id="prosjekter" tittel="Prosjekter">
          {liste.slice(0, 8).map((p) => <PanelRad key={p.id} n={prosjektSted(p)} path={path} liten venstre={<ProsjektIkon p={p} />} />)}
          <PanelRad n={{ href: '/prosjekter', label: liste.length ? 'Alle prosjekter' : 'Prosjekter', icon: 'project', match: at('/prosjekter') }} path={path} liten />
          <Pressable
            onPress={() => { void newProject().then((p) => { if (p) router.push({ pathname: '/prosjekt', params: { id: p.id } }); }); }}
            style={(st) => [s.rad, s.radLiten, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: colors.card2 }]}
            accessibilityRole="button"
          >
            <SideIkon><Icon name="plus" size={20} color={colors.gold} /></SideIkon>
            <T size={15} weight="medium" color={colors.gold}>Nytt prosjekt</T>
          </Pressable>
        </Seksjon>

        <Seksjon id="etiketter" tittel="Etiketter">
          {LABELS.map((l) => (
            <PanelRad
              key={l.key}
              liten
              path={path}
              n={{ href: '/etiketter', params: { label: l.key }, label: l.name, icon: 'tag', match: (p) => p === '/etiketter' && q.label === l.key }}
              venstre={<View style={[s.prikk, { backgroundColor: l.color }]} />}
            />
          ))}
        </Seksjon>

        <Seksjon id="mer" tittel="Mer">
          {PANEL_MER.map((n) => <PanelRad key={n.href} n={n} path={path} liten />)}
        </Seksjon>
      </ScrollView>
      {api.user ? (
        <Pressable onPress={() => router.navigate('/meg' as never)} style={(st) => [s.konto, ((st as { hovered?: boolean }).hovered || st.pressed) && { borderColor: colors.lineStrong }]} accessibilityRole="link" accessibilityLabel="Meg: konto og lagring">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <MeAvatar size={34} background={colors.bg} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13.5} weight="semibold" numberOfLines={1}>{api.user.name || api.user.username}</T>
              <T size={11} color={colors.dim} numberOfLines={1} mono>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
          </View>
          <StorageMeter compact />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Fanene i kapselen på iPad (samme steder som fanelinja på iPhone). */
const KAPSEL_FANER: Nav[] = [HOME, FILES, SHARED, ME];

/**
 * Den flytende kapselen nederst på iPad når sidepanelet er skjult: knappen som viser panelet igjen, Hjem, Filer,
 * Delt og Meg, og «Ny» (last opp, skann, ny mappe …). En rund søkeknapp står ved siden av.
 */
function NettbrettKapsel({ path, bottom, onPanel }: { path: string; bottom: number; onPanel: () => void }) {
  const s = N();
  const dir = useAddDir();
  const sokPaa = path.startsWith('/sok');
  return (
    <View style={[s.dock, { bottom }]} pointerEvents="box-none" accessibilityRole="tablist">
      <Glass style={s.kapsel} radius={BAR_H / 2} interactive>
        <Pressable onPress={onPanel} trykk={!hasLiquidGlass} style={s.kapselIkon} accessibilityRole="button" accessibilityLabel="Vis sidepanelet">
          <Icon name="sidebar" size={21} color={colors.text} />
        </Pressable>
        {KAPSEL_FANER.map((t) => {
          const on = t.match(path, {}) && !sokPaa;
          return (
            <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} trykk={!hasLiquidGlass} style={[s.fane, on && s.fanePaa]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
              {on ? <Icon name={t.icon} size={19} color={colors.gold} strokeWidth={2.1} /> : null}
              <T size={15} weight={on ? 'semibold' : 'medium'}>{t.label}</T>
            </Pressable>
          );
        })}
        <Pressable onPress={() => addMenu(dir)} trykk={!hasLiquidGlass} style={s.fane} accessibilityRole="button" accessibilityLabel="Ny: last opp, ta bilde, skann, ny mappe eller nytt prosjekt">
          <Icon name="plus" size={19} color={colors.gold} strokeWidth={2.3} />
          <T size={15} weight="medium">Ny</T>
        </Pressable>
      </Glass>
      <GlassTrykk onPress={() => router.navigate('/sok' as never)} trykk={!hasLiquidGlass} radius={BAR_H / 2} style={s.sokKnapp} innhold={[s.midt, sokPaa && { backgroundColor: tint(colors.gold, 0.16), borderRadius: BAR_H / 2 }]} accessibilityRole="button" accessibilityState={{ selected: sokPaa }} accessibilityLabel="Søk">
        <Icon name="search" size={24} color={sokPaa ? colors.gold : colors.text} strokeWidth={sokPaa ? 2.2 : 1.9} />
      </GlassTrykk>
    </View>
  );
}

/**
 * iPad i bred visning: sidepanelet til venstre (kan skjules) og innholdet kant til kant.
 * Er panelet skjult, ligger kapselen nederst i midten. På iPad stående (smalere enn PANEL_FAST) er panelet skjult;
 * knappen i kapselen legger det over innholdet. Blir vinduet smalt (Split View), tar systemets fanelinje over.
 */
function NettbrettShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const v = useSidepanel();
  const picking = useSelection().length > 0;
  const { width } = useWindowDimensions();
  const [over, setOver] = useState(false);
  useApiVersion();
  useEffect(() => { setOver(false); }, [path]);
  const fast = width >= PANEL_FAST;
  const visPanel = fast && !v.skjult;
  const bunn = Math.max(insets.bottom - 6, 14);
  const kapsel = !visPanel;
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingLeft: insets.left, paddingRight: insets.right }}>
      {visPanel ? (
        <View style={{ paddingTop: insets.top + SP.kant, paddingBottom: Math.max(insets.bottom, SP.kant), paddingLeft: SP.kant }}>
          <Sidepanel path={path} onSkjul={() => sidepanel.vis(false)} />
        </View>
      ) : null}
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <SidebarLayout.Provider value>
          <SidepanelPlass.Provider value={visPanel ? SIDEPANEL_BREDDE + SP.kant + insets.left : insets.left + insets.right}>
            <BottomInset.Provider value={kapsel ? BAR_H + bunn + 14 : Math.max(insets.bottom, 8)}>
              {children}
              <UploadPanel />
            </BottomInset.Provider>
          </SidepanelPlass.Provider>
        </SidebarLayout.Provider>
      </View>
      {kapsel && !picking ? <NettbrettKapsel path={path} bottom={bunn} onPanel={() => (fast ? sidepanel.vis(true) : setOver(true))} /> : null}
      {over && !fast ? (
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} onPress={() => setOver(false)} trykk={false} accessibilityLabel="Lukk sidepanelet" />
          <View style={{ position: 'absolute', left: insets.left + SP.kant, top: insets.top + SP.kant, bottom: Math.max(insets.bottom, SP.kant) }}>
            <Sidepanel path={path} onSkjul={() => setOver(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Stilene for iPad-skallet. Følger appens lyse eller mørke tema. */
const N = themed(() => StyleSheet.create({
  panel: { width: SP.bredde, flex: 1, paddingHorizontal: SP.kant, paddingBottom: SP.kant, borderRadius: 24, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  panelTopp: { flexDirection: 'row', alignItems: 'center', paddingVertical: SP.kant, paddingLeft: SP.kant - 4 },
  // Hvit kapselknapp, som «Ny» på web.
  nyKnapp: { flexDirection: 'row', alignItems: 'center', gap: 6, height: SP.knapp, paddingHorizontal: 16, borderRadius: SP.knapp / 2, backgroundColor: colors.pill },
  rundKnapp: { width: SP.knapp, height: SP.knapp },
  midt: { alignItems: 'center', justifyContent: 'center' },
  // Søkefeltet, radene og seksjonsoverskriftene har samme innrykk, så ikonene og teksten står på samme linjer.
  sok: { flexDirection: 'row', alignItems: 'center', gap: SP.ikonTekst, height: SP.knapp, paddingHorizontal: SP.innrykk - 1, borderRadius: SP.knapp / 2, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, marginBottom: 8 },
  rad: { flexDirection: 'row', alignItems: 'center', gap: SP.ikonTekst, paddingHorizontal: SP.innrykk },
  radStor: { height: SP.radStor, borderRadius: SP.radStor / 2 },
  radLiten: { height: SP.radLiten, borderRadius: SP.radLiten / 2 },
  radPaa: { backgroundColor: tint(colors.gold, 0.14) },
  ikonKolonne: { width: SP.ikon, alignItems: 'center', justifyContent: 'center' },
  smaIkon: { width: SP.ikon, height: SP.ikon, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  prikk: { width: 11, height: 11, borderRadius: 6 },
  seksjonKnapp: { flexDirection: 'row', alignItems: 'center', gap: 8, height: SP.radLiten, paddingHorizontal: SP.innrykk },
  hint: { paddingHorizontal: SP.innrykk, paddingVertical: 8 },
  // Kortet står like langt inn som radene, så teksten følger ikonkolonnen over.
  konto: { gap: 10, paddingVertical: 12, paddingHorizontal: SP.innrykk - 1, borderRadius: 16, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  dock: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  kapsel: { flexDirection: 'row', alignItems: 'center', height: BAR_H, padding: 5, gap: 2 },
  kapselIkon: { width: 48, height: BAR_H - 10, alignItems: 'center', justifyContent: 'center' },
  fane: { flexDirection: 'row', alignItems: 'center', gap: 8, height: BAR_H - 10, paddingHorizontal: 18, borderRadius: (BAR_H - 10) / 2 },
  fanePaa: { backgroundColor: tint(colors.gold, 0.16) },
  sokKnapp: { width: BAR_H, height: BAR_H },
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
  // Material 3 (Android): mørk flate, pille 64 × 32 bak ikonet på aktiv fane, i dempet Skjold-gull.
  m3Bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', paddingTop: 12, backgroundColor: colors.tabbar },
  m3Tab: { flex: 1, alignItems: 'center', gap: 4 },
  m3Pill: { width: 64, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  m3PillOn: { backgroundColor: tint(colors.gold, 0.18) },
  sidebar: { width: Platform.OS === 'web' ? 280 : 270, paddingHorizontal: 12, paddingBottom: 12 },
  brand: { height: 72, justifyContent: 'center', paddingHorizontal: 12 },
  newBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: colors.pill },
  search: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  side: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 42, paddingHorizontal: 12, borderRadius: 10, marginBottom: 2 },
  sideOn: { backgroundColor: colors.accentSoft },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: 20, marginBottom: 8, paddingHorizontal: 12 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: 8 },
}));
