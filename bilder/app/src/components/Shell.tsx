import { type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useApiVersion, useIsWide, useQuery } from '../hooks';
import { colors, fonts } from '../theme';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { useSelection } from '../store';
import { focusSearchField } from '../search';
import { Glass } from './Glass';
import { SearchOverlay } from './SearchPanel';
import { MeAvatar } from './SkjoldRing';
import { TopBar } from './TopBar';
import { BottomInset, nativeTabs, SidebarLayout } from './layout';

export { nativeTabs };
import { T } from './ui';

// Skallet rundt hovedsidene.
// - iPhone og iPad: systemets egen fanelinje (NativeTabs = UITabBarController). iOS 26 tegner den i Liquid Glass,
//   krymper den når du ruller ned, og legger Søk (role="search") som egen rund knapp på iPhone. På iPad står
//   fanelinja øverst, slik iPadOS gjør det.
// - Android og web: vår egen glasskapsel nederst på smale skjermer, og sidemeny på brede (der finnes ikke Liquid Glass).
// Hver fane har sin egen Stack (mappene (bilder), (sok), (album) og (bibliotek)), så sidene du åpner blir i fanen.

type Nav = { href: string; label: string; icon: IconName; match: (p: string) => boolean };

const LIB_PATHS = ['/bibliotek', '/favoritter', '/arkiv', '/papirkurv', '/delt', '/videoer', '/levende', '/personer', '/backup', '/innstillinger', '/godkjenn', '/admin', '/kart', '/mapper', '/minner'];

export const TABS: Nav[] = [
  { href: '/', label: 'Bilder', icon: 'photos', match: (p) => p === '/' || p.startsWith('/minne/') },
  { href: '/utforsk', label: 'Søk', icon: 'search', match: (p) => ['/utforsk', '/sted', '/ting', '/sok', '/nylig'].some((x) => p.startsWith(x)) },
  { href: '/album', label: 'Album', icon: 'album', match: (p) => p.startsWith('/album') },
  { href: '/bibliotek', label: 'Bibliotek', icon: 'library', match: (p) => LIB_PATHS.some((x) => p.startsWith(x)) },
];


/**
 * Sidemenyen på brede skjermer: de fire mest brukte øverst (store rader), så «Bibliotek» og «Mer», og lagring og
 * serverstatus nederst. Rekkefølgen følger det folk kjenner fra bildetjenester; utseendet er Skjolds eget.
 */
const SIDE_TOP: Nav[] = [
  TABS[0]!,
  { ...TABS[1]!, label: 'Utforsk', icon: 'compass' },
  { href: '/kart', label: 'Kart', icon: 'map', match: (p) => p.startsWith('/kart') },
  { href: '/delt', label: 'Deling', icon: 'share', match: (p) => p.startsWith('/delt') },
];
const SIDE_LIB: Nav[] = [
  { href: '/favoritter', label: 'Favoritter', icon: 'heart', match: (p) => p.startsWith('/favoritter') },
  TABS[2]!,
  { href: '/personer', label: 'Personer', icon: 'people', match: (p) => p.startsWith('/personer') },
  { href: '/minner', label: 'Minner', icon: 'sparkle', match: (p) => p.startsWith('/minner') },
  { href: '/videoer', label: 'Videoer', icon: 'video', match: (p) => p.startsWith('/videoer') },
  { href: '/levende', label: 'Levende bilder', icon: 'live', match: (p) => p.startsWith('/levende') },
  { href: '/mapper', label: 'Avlukkede mapper', icon: 'lock', match: (p) => p.startsWith('/mapper') || p.startsWith('/mappe/') },
  { href: '/arkiv', label: 'Arkivert', icon: 'archive', match: (p) => p.startsWith('/arkiv') },
  { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: (p) => p.startsWith('/papirkurv') },
];

/** «1,5 TB» */
function bytes(n: number): string {
  const e = ['byte', 'kB', 'MB', 'GB', 'TB', 'PB'];
  let i = 0, v = n;
  while (v >= 1000 && i < e.length - 1) { v /= 1000; i += 1; }
  return `${v.toLocaleString('nb-NO', { maximumFractionDigits: v < 100 && i > 0 ? 1 : 0 })} ${e[i]}`;
}

type Lagring = { used_bytes: number; quota_bytes: number | null; disk_total_bytes?: number; disk_free_bytes?: number };

/** Lagringskortet nederst i sidemenyen: din grense hvis du har en, ellers disken på serveren. Og om serveren svarer. */
function LagringKort() {
  const ver = useApiVersion();
  const st = useQuery(() => api.req<Lagring>('/api/me/storage'), [ver], api.loggedIn);
  const helse = useQuery(() => api.health(api.serverUrl), [api.serverUrl], api.loggedIn);
  const d = st.data;
  let tekst = '', andel: number | null = null;
  if (d && d.quota_bytes) { tekst = `${bytes(d.used_bytes)} av ${bytes(d.quota_bytes)} brukt`; andel = d.used_bytes / d.quota_bytes; }
  else if (d && d.disk_total_bytes) {
    const brukt = d.disk_total_bytes - (d.disk_free_bytes ?? 0);
    tekst = `${bytes(brukt)} av ${bytes(d.disk_total_bytes)} brukt`; andel = brukt / d.disk_total_bytes;
  } else if (d) tekst = `${bytes(d.used_bytes)} brukt`;
  const full = andel != null && andel > 0.9;
  const nett = !helse.error && !!helse.data?.ok;
  return (
    <View style={s.lagring}>
      <T size={13} weight="semibold">{d?.quota_bytes ? 'Din lagringsplass' : 'Lagringsplass'}</T>
      <T size={12} color={colors.dim}>{tekst || 'Henter …'}</T>
      {andel != null ? (
        <View style={s.bar} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(andel * 100) }}>
          <View style={[s.barFyll, { width: `${Math.min(100, Math.max(2, andel * 100))}%`, backgroundColor: full ? colors.danger : colors.accent }]} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
        <View style={[s.prikk, { backgroundColor: helse.loading ? colors.faint : nett ? colors.ok : colors.danger }]} />
        <T size={11.5} color={colors.dim} style={{ flex: 1 }}>{helse.loading ? 'Kobler til …' : nett ? 'Serveren er på nett' : 'Får ikke kontakt'}</T>
        {helse.data?.version ? <T size={11} color={colors.faint} mono>v{helse.data.version}</T> : null}
      </View>
    </View>
  );
}

/** Høyden på fanekapselen, og luften under den. */
const BAR_H = 62;

/** Fanene på iOS. Ikonene er SF Symbols (fylte, som Apple anbefaler); egne ikoner brukes på Android og web. */
export function NativeShell() {
  const sel = useSelection();
  const path = usePathname();
  const searchOn = TABS[1].match(path);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NativeTabs
        minimizeBehavior="onScrollDown"
        tintColor={colors.accent}
        // Fanelinja skjules mens du velger bilder, så handlingslinja får plassen.
        hidden={sel.active}
      >
        <NativeTabs.Trigger name="(bilder)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="photo.on.rectangle.angled.fill" />
          <NativeTabs.Trigger.Label>Bilder</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(album)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="rectangle.stack.fill" />
          <NativeTabs.Trigger.Label>Album</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="(bibliotek)" disableAutomaticContentInsets>
          <NativeTabs.Trigger.Icon sf="books.vertical.fill" />
          <NativeTabs.Trigger.Label>Bibliotek</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="(sok)"
          role="search"
          disableAutomaticContentInsets
          // Søkefeltet er vårt eget (ikke en søkelinje i navigasjonslinja): trykk på Søk mens du står der, setter markøren i det.
          listeners={{ tabPress: () => { if (searchOn) focusSearchField(); } }}
        >
          <NativeTabs.Trigger.Icon sf="magnifyingglass" />
          <NativeTabs.Trigger.Label>Søk</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
      <SearchOverlay />
    </View>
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
      <TabInsets>{stack}</TabInsets>
    </SafeAreaProvider>
  );
}

function TabInsets({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <BottomInset.Provider value={insets.bottom}>{children}</BottomInset.Provider>;
}

/** Android og web. */
export function Shell({ children }: { children: ReactNode }) {
  const wide = useIsWide();
  if (wide) return <WideShell>{children}</WideShell>;
  return <PhoneShell>{children}</PhoneShell>;
}

/**
 * Telefon (Android og web): en flytende glasskapsel nederst med Bilder, Album og Bibliotek, og en egen rund søkeknapp ved siden av
 * (som Bilder-appen i iOS 26). Kapselen skjules mens du velger bilder.
 */
function PhoneShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const sel = useSelection();
  const bottom = Math.max(insets.bottom - 6, 12);
  const [main, search] = [TABS.filter((t) => t.href !== '/utforsk'), TABS.find((t) => t.href === '/utforsk')!];
  const searchOn = search.match(path);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BottomInset.Provider value={BAR_H + bottom + 14}>{children}</BottomInset.Provider>
      {sel.active ? null : (
        <View style={[s.dock, { bottom }]} pointerEvents="box-none" accessibilityRole="tablist">
          <Glass style={s.capsule} interactive>
            {main.map((t) => {
              const on = t.match(path);
              return (
                <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
                  <Icon name={t.icon} size={22} color={on ? colors.accent : colors.text} strokeWidth={on ? 2.1 : 1.8} />
                  <T size={10.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.accent : colors.text}>{t.label}</T>
                </Pressable>
              );
            })}
          </Glass>
          <Glass style={s.searchBtn} interactive>
            <Pressable onPress={() => (searchOn ? focusSearchField() : router.navigate(search.href as never))} style={[s.searchInner, searchOn && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: searchOn }} accessibilityLabel="Søk">
              <Icon name="search" size={24} color={searchOn ? colors.accent : colors.text} strokeWidth={searchOn ? 2.2 : 1.9} />
            </Pressable>
          </Glass>
        </View>
      )}
      <SearchOverlay />
    </View>
  );
}

function SideItem({ n, path, indent }: { n: Nav; path: string; indent?: boolean }) {
  const on = n.match(path);
  return (
    <Pressable
      onPress={() => router.navigate(n.href as never)}
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      style={(st) => [s.side, indent ? s.sideLiten : s.sideStor, on && s.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]}
    >
      <Icon name={n.icon} size={indent ? 19 : 22} color={on ? colors.accent : indent ? colors.dim : colors.text} strokeWidth={on ? 2.1 : 1.8} />
      <T size={indent ? 14 : 15.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.accent : colors.text}>{n.label}</T>
    </Pressable>
  );
}

function WideShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  useApiVersion();
  const extra: Nav[] = [
    { href: '/backup', label: Platform.OS === 'web' ? 'Last opp' : 'Backup', icon: 'backup', match: (p) => p.startsWith('/backup') },
    ...(api.isAdmin ? [{ href: '/admin', label: 'Administrasjon', icon: 'server' as IconName, match: (p: string) => p.startsWith('/admin') }] : []),
    { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: (p) => p.startsWith('/innstillinger') },
  ];
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={s.sidebar}>
        <Pressable onPress={() => router.navigate('/' as never)} style={s.brand} accessibilityRole="link" accessibilityLabel="Skjold Bilder, til tidslinjen">
          <Wordmark size={21} markScale={1.9} />
        </Pressable>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 12 }}>
          {SIDE_TOP.map((t) => <SideItem key={t.href} n={t} path={path} />)}
          <T style={s.group}>BIBLIOTEK</T>
          {SIDE_LIB.map((t) => <SideItem key={t.href} n={t} path={path} indent />)}
          <T style={s.group}>MER</T>
          {extra.map((t) => <SideItem key={t.href} n={t} path={path} indent />)}
        </ScrollView>
        {api.user ? <LagringKort /> : null}
        {api.user ? (
          <Pressable onPress={() => router.navigate('/innstillinger' as never)} style={s.me} accessibilityRole="link">
            <MeAvatar size={38} background={colors.card} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={13} weight="medium" numberOfLines={1}>{api.user.name || api.user.email}</T>
              <T size={11} color={colors.dim} numberOfLines={1} mono>{api.serverUrl.replace(/^https?:\/\//, '')}</T>
            </View>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flex: 1 }}>
        <TopBar />
        <View style={[s.main, { marginBottom: Math.max(insets.bottom, 8) }]}>
          <SidebarLayout.Provider value>
            <BottomInset.Provider value={0}>{children}</BottomInset.Provider>
          </SidebarLayout.Provider>
        </View>
      </View>
      <SearchOverlay />
    </View>
  );
}

const s = StyleSheet.create({
  dock: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  capsule: { flexDirection: 'row', alignItems: 'center', height: BAR_H, padding: 5, gap: 2 },
  tab: { width: 86, height: BAR_H - 10, borderRadius: (BAR_H - 10) / 2, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabOn: { backgroundColor: 'rgba(255,255,255,0.10)' },
  searchBtn: { width: BAR_H, height: BAR_H },
  searchInner: { flex: 1, margin: 5, borderRadius: BAR_H / 2, alignItems: 'center', justifyContent: 'center' },
  sidebar: { width: 300, paddingHorizontal: 12, paddingBottom: 12 },
  brand: { height: 88, justifyContent: 'center', paddingHorizontal: 12 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, marginBottom: 2 },
  sideStor: { height: 48, borderRadius: 24 },
  sideLiten: { height: 40, borderRadius: 20 },
  sideOn: { backgroundColor: colors.accentSoft },
  lagring: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, marginBottom: 8 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.card3, overflow: 'hidden', marginTop: 6 },
  barFyll: { height: 6, borderRadius: 3 },
  prikk: { width: 8, height: 8, borderRadius: 4 },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: 20, marginBottom: 6, paddingHorizontal: 12 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: 14, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: 8 },
});
