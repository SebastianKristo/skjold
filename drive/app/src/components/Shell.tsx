import { type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import { Stack, router, useGlobalSearchParams, usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { LABELS } from '../core/color';
import { cleanPath } from '../core/paths';
import { useApiVersion, useIsWide } from '../hooks';
import { useSelection } from '../store';
import { colors, currentScheme, fonts, themed, tint } from '../theme';
import { addMenu } from './AddSheet';
import { Fab } from './Fab';
import { GlassIconButton } from './Glass';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { MeAvatar } from './SkjoldRing';
import { StorageMeter } from './StorageMeter';
import { UploadPanel } from './UploadPanel';
import { BottomInset, nativeTabs, SidebarLayout } from './layout';

export { nativeTabs };
import { T } from './ui';

// Skallet.
// - iPhone og iPad: systemets egen fanelinje (NativeTabs = UITabBarController) med Hjem, Filer, Delt og Meg. iOS 26
//   tegner den i Liquid Glass og krymper den når du ruller ned. På iPad står fanelinja øverst, slik iPadOS gjør det.
//   «+» er en handling, ikke et sted å gå, så den står som en glassknapp øverst på Hjem og i Filer (Apple: fanelinja er
//   for navigasjon, handlinger hører hjemme i verktøylinja/navigasjonslinja).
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
      // Fanelinja kan bli sidepanel der det er plass (iPad, Mac, brettbar iPhone utbrettet), som Apple anbefaler.
      // Systemet bytter selv mellom fanelinje og sidepanel når vinduet endrer bredde, uten å miste sidene du har åpne.
      sidebarAdaptable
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

/** Android og web. */
export function Shell({ children }: { children: ReactNode }) {
  if (useIsWide()) return <WideShell>{children}</WideShell>;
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

function WideShell({ children }: { children: ReactNode }) {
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
          <BottomInset.Provider value={0}>
            {children}
            <UploadPanel />
          </BottomInset.Provider>
        </SidebarLayout.Provider>
      </View>
    </View>
  );
}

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
