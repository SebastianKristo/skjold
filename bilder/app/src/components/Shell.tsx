import { tilBildetoppen } from '../grid';
import { useFarger } from '../Palett';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import Animated, { LinearTransition, ReduceMotion } from 'react-native-reanimated';
import { androidSidebredde, androidFaner, faneAvstand, faneHoyde } from '../android-faner';
import { VARIGHET } from '../bevegelse';
import { Stack, router, usePathname } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { api } from '../api';
import { useApiVersion, useIsWide, useQuery } from '../hooks';
import { colors, fonts, sidepanelMal as sp, space } from '../theme';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { select, useSelection } from '../store';
import { createAlbum } from '../actions';
import { sidepanel, kjenteFestede, useSidepanel } from '../sidepanel';
import type { Album } from '../types';
import { AssetImage } from './Thumb';
import { focusSearchField } from '../search';
import { Glass, hasLiquidGlass } from './Glass';
import { choose } from './Dialog';
import { FILER, FilerPanel, PanelHint, PanelOver, PanelRad, PanelSeksjon, PanelSpor, Toppfelt, vekslePanel, type Fane } from './FilerOppsett';
import { plussGrupper } from '../plussValg';
import { useFremTilbake, useToppvalg, ToppfeltAktiv, type ToppIkon } from '../toppfelt';
import { SearchOverlay } from './SearchPanel';
import { OpplastingStatus, velgOgLastOpp } from '../backup/webOpplasting';
import { TopBar } from './TopBar';
import Svg, { Rect } from 'react-native-svg';
import { androidOppsett as android, BottomInset, ipadOppsettMulig, NativeTabsAktiv, nativeTabsMulig, SidebarLayout, SidepanelPlass, useNativeTabs } from './layout';

export { NativeTabsAktiv, nativeTabsMulig };

/** Bredden på sidepanelet på iPad (265 pt, som i Filer-appen). */
export const SIDEPANEL_BREDDE = FILER.panel;
import { T } from './ui';

// Skallet rundt hovedsidene.
// - iPhone (og iPad i smalt vindu): systemets egen fanelinje (NativeTabs = UITabBarController). iOS 26 tegner den i
//   Liquid Glass, krymper den når du ruller ned, og legger Søk (role="search") som egen rund knapp.
// - iPad: oppsettet fra Filer-appen i iPadOS 26 (WideShell): sidepanel i glass med Album og Festede, og et toppfelt i
//   flytende glass med frem/tilbake, tittel, faner (når panelet er skjult), Velg, Legg til og søk.
// - Android har flytende faner, web har glasskapsel. Begge har sidemeny på brede skjermer.
// Hver fane har sin egen Stack (mappene (bilder), (sok), (album) og (bibliotek)), så sidene du åpner blir i fanen.

type Nav = { href: string; label: string; icon: IconName; match: (p: string) => boolean };

const LIB_PATHS = ['/bibliotek', '/enhet', '/selfier', '/panorama', '/dokumenter', '/favoritter', '/arkiv', '/papirkurv', '/delt', '/videoer', '/levende', '/skjermbilder', '/personer', '/backup', '/innstillinger', '/godkjenn', '/admin', '/kart', '/mapper', '/minner', '/skjermsparere', '/autodeling', '/fotobok'];

export const TABS: Nav[] = [
  { href: '/', label: 'Bilder', icon: 'photos', match: (p) => p === '/' || p.startsWith('/minne/') },
  { href: '/utforsk', label: 'Søk', icon: 'search', match: (p) => ['/utforsk', '/sted', '/ting', '/sok', '/nylig'].some((x) => p.startsWith(x)) },
  { href: '/album', label: 'Album', icon: 'album', match: (p) => p.startsWith('/album') },
  { href: '/bibliotek', label: 'Bibliotek', icon: 'library', match: (p) => LIB_PATHS.some((x) => p.startsWith(x)) },
];


/**
 * Sidemenyen på brede skjermer på web og Android: de fire mest brukte øverst (store rader), så «Bibliotek» og «Mer»,
 * og lagring og serverstatus nederst. Rekkefølgen følger det folk kjenner fra bildetjenester; utseendet er Skjolds eget.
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
  { href: '/skjermbilder', label: 'Skjermbilder', icon: 'screenshot', match: (p) => p.startsWith('/skjermbilder') },
  { href: '/mapper', label: 'Låste mapper', icon: 'lock', match: (p) => p.startsWith('/mapper') || p.startsWith('/mappe/') },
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
const BAR_H = Platform.OS === 'android' ? faneHoyde : 62;
const flyttFane = LinearTransition.duration(VARIGHET.middels).reduceMotion(ReduceMotion.System);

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
        <NativeTabs.Trigger name="(bilder)" disableAutomaticContentInsets listeners={{ tabPress: tilBildetoppen }}>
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
      <OpplastingStatus />
    </View>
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
      <TabInsets>{stack}</TabInsets>
    </SafeAreaProvider>
  );
}

function TabInsets({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  return <BottomInset.Provider value={insets.bottom}>{children}</BottomInset.Provider>;
}

/** iPad, Android og web. Brede skjermer: sidepanelet på iPad, sidemenyen med toppstripe på web og Android. */
export function Shell({ children }: { children: ReactNode }) {
  const wide = useIsWide();
  if (android) return <PhoneShell>{children}</PhoneShell>;
  if (wide) return ipadOppsettMulig ? <WideShell>{children}</WideShell> : <SidemenyShell>{children}</SidemenyShell>;
  return <PhoneShell>{children}</PhoneShell>;
}

function AndroidFaner({ main, search, path, bottom }: { main: Nav[]; search: Nav; path: string; bottom: number }) {
  const colors = useFarger();
  const { width, fontScale } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const valgt = main.findIndex((t) => t.match(path));
  const { kompakt, bredder, venstre } = androidFaner(width - left - right, fontScale, valgt);
  const sok = search.match(path);
  return (
    <View style={[s.dock, { bottom, left: left + 12, right: right + 12, gap: faneAvstand }]} pointerEvents="box-none" accessibilityRole="tablist">
      <View style={[s.flyter, s.faner]}>
        {valgt >= 0 && (
          <Animated.View pointerEvents="none" layout={flyttFane} style={[s.markor, { backgroundColor: colors.accentSoft, left: 8 + venstre, width: bredder[valgt] }]} />
        )}
        {main.map((t, i) => {
          const on = valgt === i;
          const farge = on ? colors.accentLight : colors.tabLabel;
          return (
            <Animated.View key={t.href} layout={flyttFane} style={{ width: bredder[i] }}>
              <Pressable onPress={() => gaaTil(t.href)} style={s.androidFane}
                accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
                {(on || kompakt) && <Icon name={t.icon} size={kompakt ? 22 : 20} color={farge} strokeWidth={2.1} />}
                {!kompakt && <T numberOfLines={1} size={13} weight="semibold" color={farge}>{t.label}</T>}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
      <Pressable onPress={() => sok ? focusSearchField() : router.navigate(search.href as never)}
        style={[s.flyter, s.androidSok]} accessibilityRole="tab" accessibilityState={{ selected: sok }} accessibilityLabel="Søk">
        {sok && <View pointerEvents="none" style={[s.markor, { backgroundColor: colors.accentSoft, width: 40 }]} />}
        <Icon name="search" size={24} color={sok ? colors.accentLight : colors.text} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}

const snarveier: Nav[] = [
  TABS[1]!,
  ...SIDE_LIB.filter(t => t.href === '/favoritter'),
  { href: '/backup', label: 'Backup', icon: 'backup', match: p => p === '/backup' },
  ...SIDE_LIB.filter(t => t.href === '/arkiv' || t.href === '/papirkurv'),
];

function AndroidSidemeny({ main, path, bredde }: { main: Nav[]; path: string; bredde: number }) {
  const colors = useFarger();
  // Bibliotek matcher også undersidene. Marker bare den mest spesifikke snarveien.
  const valgt = snarveier.find(t => t.match(path)) ?? main.find(t => t.match(path));
  return (
    <ScrollView style={{ width: bredde, flexGrow: 0 }} showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingVertical: 12, gap: 6, alignItems: 'center' }} accessibilityRole="tablist">
      {[...main, ...snarveier].map(t => {
        const aktiv = valgt === t;
        const farge = aktiv ? colors.accentLight : colors.tabLabel;
        return (
          <View key={t.href} style={{ width: bredde, alignItems: 'center' }}>
            {t.href === '/utforsk' && <View style={{ width: 28, height: 1, backgroundColor: colors.faint, marginVertical: 10 }} />}
            <Pressable accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: aktiv }}
              onPress={() => aktiv && path === '/utforsk' ? focusSearchField() : gaaTil(t.href)}
              style={{ width: '100%', alignItems: 'center', paddingVertical: 6, gap: 4 }}>
              <View style={{ width: 60, height: 32, alignItems: 'center', justifyContent: 'center' }}>
                {aktiv && (
                  <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                    <Svg width={60} height={32} accessible={false}>
                      <Rect width={60} height={32} rx={16} ry={16} fill={colors.accentSoft} />
                    </Svg>
                  </View>
                )}
                <Icon name={t.icon} size={22} strokeWidth={aktiv ? 2.3 : 1.9} color={farge} />
              </View>
              <T size={12} weight={aktiv ? 'semibold' : 'medium'} color={farge} style={{ textAlign: 'center' }}>{t.label}</T>
            </Pressable>
          </View>
        );
      })}
    </ScrollView>
  );
}

function PhoneShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const sel = useSelection();
  const { width, height } = useWindowDimensions();
  const skinne = android ? androidSidebredde(width - insets.left - insets.right, height) : 0;
  const plass = skinne ? skinne + insets.left + insets.right : 0;
  const bottom = Platform.OS === 'android' ? Math.max(insets.bottom, 12) : Math.max(insets.bottom - 6, 12);
  const [main, search] = [TABS.filter((t) => t.href !== '/utforsk'), TABS.find((t) => t.href === '/utforsk')!];
  const searchOn = search.match(path);
  return (
    <View style={[{ flex: 1, backgroundColor: colors.bg }, skinne ? {
      paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top, backgroundColor: colors.card2,
    } : null]}>
      {skinne && !sel.active ? <TopBar sidemeny /> : null}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {skinne && !sel.active ? <AndroidSidemeny main={main} path={path} bredde={skinne} /> : null}
        <View style={[{ flex: 1, marginLeft: sel.active ? skinne : 0 }, skinne ? { overflow: 'hidden' } : null]}>
          <SidebarLayout.Provider value={!!skinne}>
            <SidepanelPlass.Provider value={plass}>
              <BottomInset.Provider value={skinne ? insets.bottom : BAR_H + bottom + 14}>{children}</BottomInset.Provider>
            </SidepanelPlass.Provider>
          </SidebarLayout.Provider>
        </View>
      </View>
      {sel.active || skinne ? null : android ? (
        <AndroidFaner main={main} search={search} path={path} bottom={bottom} />
      ) : (
        <View style={[s.dock, { bottom }]} pointerEvents="box-none" accessibilityRole="tablist">
          <Glass style={s.capsule} interactive>
            {main.map((t) => {
              const on = t.match(path);
              return (
                <Pressable key={t.href} onPress={() => gaaTil(t.href)} trykk={!hasLiquidGlass} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
                  <Icon name={t.icon} size={22} color={on ? colors.accent : colors.text} strokeWidth={on ? 2.1 : 1.8} />
                  <T size={10.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.accent : colors.text}>{t.label}</T>
                </Pressable>
              );
            })}
          </Glass>
          <Glass style={s.searchBtn} interactive>
            <Pressable onPress={() => (searchOn ? focusSearchField() : router.navigate(search.href as never))} trykk={!hasLiquidGlass} style={[s.searchInner, searchOn && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: searchOn }} accessibilityLabel="Søk">
              <Icon name="search" size={24} color={searchOn ? colors.accent : colors.text} strokeWidth={searchOn ? 2.2 : 1.9} />
            </Pressable>
          </Glass>
        </View>
      )}
      <SearchOverlay />
      <OpplastingStatus />
    </View>
  );
}

/** Ikonkolonnen i sidepanelet og sidemenyen: like bred på alle rader, så teksten starter på samme linje. */
function SideIkon({ children }: { children: ReactNode }) {
  return <View style={s.ikonKolonne}>{children}</View>;
}

/** En rad i sidemenyen på web og Android. */
/** «Last opp» på web åpner filvelgeren med en gang i stedet for en egen side. */
function gaaTil(href: string) {
  if (href === '/') tilBildetoppen();
  if (Platform.OS === 'web' && href === '/backup') velgOgLastOpp();
  else router.navigate(href as never);
}

function SidemenyRad({ n, path, indent }: { n: Nav; path: string; indent?: boolean }) {
  const on = n.match(path);
  return (
    <Pressable
      onPress={() => gaaTil(n.href)}
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      style={(st) => [g.side, indent ? g.sideLiten : g.sideStor, on && g.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]}
    >
      <SideIkon><Icon name={n.icon} size={indent ? 19 : 22} color={on ? colors.accent : indent ? colors.dim : colors.text} strokeWidth={on ? 2.1 : 1.8} /></SideIkon>
      <T size={indent ? 14 : 15.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.accent : colors.text}>{n.label}</T>
    </Pressable>
  );
}

/** Brede skjermer på web og Android: sidemenyen til venstre, toppstripa og innholdet i et kort til høyre. */
function SidemenyShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  useApiVersion();
  const extra: Nav[] = [
    { href: '/backup', label: Platform.OS === 'web' ? 'Last opp' : 'Backup', icon: 'backup', match: (p) => p.startsWith('/backup') },
    ...(api.isAdmin ? [{ href: '/admin', label: 'Administrasjon', icon: 'server' as IconName, match: (p: string) => p.startsWith('/admin') }] : []),
    { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: (p) => p.startsWith('/innstillinger') },
  ];
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={g.sidebar}>
        <Pressable onPress={() => router.navigate('/' as never)} style={g.brand} accessibilityRole="link" accessibilityLabel="Skjold Bilder, til tidslinjen">
          <Wordmark size={21} markScale={1.9} />
        </Pressable>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.md }}>
          {SIDE_TOP.map((t) => <SidemenyRad key={t.href} n={t} path={path} />)}
          <T style={g.group}>BIBLIOTEK</T>
          {SIDE_LIB.map((t) => <SidemenyRad key={t.href} n={t} path={path} indent />)}
          <T style={g.group}>MER</T>
          {extra.map((t) => <SidemenyRad key={t.href} n={t} path={path} indent />)}
        </ScrollView>
        {api.user ? <LagringKort /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <TopBar />
        <View style={[g.main, { marginBottom: Math.max(insets.bottom, 8) }]}>
          <SidebarLayout.Provider value>
            <BottomInset.Provider value={0}>{children}</BottomInset.Provider>
          </SidebarLayout.Provider>
        </View>
      </View>
      <SearchOverlay />
      <OpplastingStatus />
    </View>
  );
}

/** Snarveiene som kan festes i sidepanelet (bare sider som finnes og har data). */
const FESTBARE: (Nav & { id: string })[] = [
  { id: 'favoritter', href: '/favoritter', label: 'Favoritter', icon: 'heart', match: (p) => p.startsWith('/favoritter') },
  { id: 'lagt-til', href: '/nylig/lagt-til', label: 'Nylig lagret', icon: 'upload', match: (p) => p.startsWith('/nylig/lagt-til') },
  { id: 'kart', href: '/kart', label: 'Kart', icon: 'map', match: (p) => p.startsWith('/kart') },
  { id: 'videoer', href: '/videoer', label: 'Videoer', icon: 'video', match: p => p === '/videoer' },
  { id: 'skjermbilder', href: '/skjermbilder', label: 'Skjermbilder', icon: 'screenshot', match: p => p === '/skjermbilder' },
  { id: 'selfie', href: '/selfier', label: 'Selfier', icon: 'selfie', match: p => p === '/selfier' },
  { id: 'panorama', href: '/panorama', label: 'Panoramabilder', icon: 'panorama', match: p => p === '/panorama' },
  { id: 'dokumenter', href: '/dokumenter', label: 'Dokumenter', icon: 'file', match: p => p === '/dokumenter' },
  { id: 'personer', href: '/personer', label: 'Personer', icon: 'people', match: (p) => p.startsWith('/personer') },
  { id: 'minner', href: '/minner', label: 'Minner', icon: 'sparkle', match: (p) => p.startsWith('/minner') || p.startsWith('/minne/') },
  { id: 'redigert', href: '/nylig/redigert', label: 'Nylig redigert', icon: 'sliders', match: (p) => p.startsWith('/nylig/redigert') },
  { id: 'sett', href: '/nylig/sett', label: 'Nylig sett', icon: 'eye', match: (p) => p.startsWith('/nylig/sett') },
  { id: 'delt-nylig', href: '/nylig/delt', label: 'Nylig delt', icon: 'share', match: (p) => p.startsWith('/nylig/delt') },
  { id: 'mapper', href: '/mapper', label: 'Låste mapper', icon: 'lock', match: (p) => p.startsWith('/mapper') || p.startsWith('/mappe/') },
  { id: 'skjermsparer', href: '/skjermsparere', label: 'Skjermsparer', icon: 'slideshow', match: (p) => p.startsWith('/skjermsparere') },
  { id: 'autodeling', href: '/autodeling', label: 'Automatisk deling', icon: 'people', match: (p) => p.startsWith('/autodeling') },
  { id: 'fotobok', href: '/fotobok', label: 'Fotobok', icon: 'file', match: (p) => p.startsWith('/fotobok') },
];
kjenteFestede(FESTBARE.map((f) => f.id));

/** De samme to hovedvalgene i det åpne panelet og i fanefeltet. */
const PANEL_TOPP: Nav[] = [
  { href: '/', label: 'Bibliotek', icon: 'photos', match: p => p === '/' },
  { href: '/samlinger', label: 'Samlinger', icon: 'album', match: p => p.startsWith('/samlinger') },
];

function AlbumIkon({ a }: { a: Album }) {
  return (
    <View style={s.albumIkon}>
      {a.coverAssetId ? <AssetImage id={a.coverAssetId} /> : <Icon name="album" size={14} color={colors.dim} />}
    </View>
  );
}

/** «Legg til» (+ i toppfeltet): det samme som «+»-arket på telefonen (plussValg.ts). */
async function leggTil() {
  const valg = plussGrupper(Platform.OS === 'web').flatMap((g) => g.valg);
  const v = await choose('Legg til', valg.map((x) => ({ value: x.id, label: x.tittel, subtitle: x.undertekst, icon: x.icon })));
  if (v === 'album') void createAlbum();
  else if (v === 'backup') router.navigate('/backup' as never);
  else if (v === 'velg') { router.navigate('/' as never); select.start(); }
}

/**
 * Sidepanelet på iPad, bygd som Filer-appen i iPadOS 26 (FilerOppsett.tsx): Bibliotek og
 * Samlinger øverst, så seksjonene Festede, Album, Delte album, Medietyper og Mer (Personer, Steder, Arkivert,
 * Papirkurv, Backup, Administrasjon og Innstillinger), som kan legges sammen. Lagringen står nederst.
 * «⋯» har Rediger festede, Nytt album, Backup, Velg bilder, Søk og Innstillinger.
 */
function Sidepanel({ path, onSkjul }: { path: string; onSkjul: () => void }) {
  const v = useSidepanel();
  const ver = useApiVersion();
  const [rediger, setRediger] = useState(false);
  const album = useQuery(() => api.albums(), [ver], api.loggedIn);
  const egne = (album.data ?? []).filter((a) => !a.role || a.role === 'owner');
  const delte = (album.data ?? []).filter((a) => a.role && a.role !== 'owner');
  const fastPanel = useWindowDimensions().width >= PANEL_FAST;
  const festbare = FESTBARE;
  const festede = rediger ? festbare : (v.festede.map((id) => festbare.find((f) => f.id === id)).filter(Boolean) as typeof FESTBARE);
  const lukket = (id: string) => v.lukket.includes(id) && !(id === 'festede' && rediger);
  const veksle = (id: string) => () => sidepanel.veksleSeksjon(id);
  const rad = (n: Nav) => <PanelRad key={`${n.href}|${n.label}`} ikon={n.icon} tekst={n.label} valgt={n.match(path)} onPress={() => { if (path === n.href && !fastPanel) onSkjul(); else gaaTil(n.href); }} />;
  const albumRad = (a: Album) => {
    const href = `/album/${encodeURIComponent(a.id)}`;
    return <PanelRad key={a.id} tekst={a.name} valgt={path === href} onPress={() => router.navigate(href as never)} venstre={<AlbumIkon a={a} />} />;
  };
  const mer: Nav[] = [
    ...FESTBARE.filter(f => ['favoritter', 'lagt-til', 'minner', 'redigert'].includes(f.id)),
    ...(Platform.OS === 'web' ? [] : [{ href: '/enhet', label: 'På denne enheten', icon: 'phone' as IconName, match: (p: string) => p === '/enhet' }]),
    { href: '/personer', label: 'Personer', icon: 'people', match: (p) => p.startsWith('/personer') },
    { href: '/kart', label: 'Steder', icon: 'map', match: (p) => p.startsWith('/kart') },
    { href: '/arkiv', label: 'Arkivert', icon: 'archive', match: (p) => p.startsWith('/arkiv') },
    { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: (p) => p.startsWith('/papirkurv') },
    { href: '/backup', label: Platform.OS === 'web' ? 'Last opp' : 'Backup', icon: 'backup', match: (p) => p.startsWith('/backup') },
    ...(api.isAdmin ? [{ href: '/admin', label: 'Administrasjon', icon: 'server' as IconName, match: (p: string) => p.startsWith('/admin') }] : []),
    { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: (p) => p.startsWith('/innstillinger') },
  ];
  const meny = async () => {
    const svar = await choose('Skjold Bilder', [
      { value: 'rediger', label: rediger ? 'Ferdig med Festede' : 'Rediger Festede', subtitle: 'Velg snarveiene under Festede', icon: 'pin' },
      { value: 'album', label: 'Nytt album', icon: 'album' },
      { value: 'backup', label: Platform.OS === 'web' ? 'Last opp bilder' : 'Backup fra enheten', icon: Platform.OS === 'web' ? 'upload' : 'backup' },
      { value: 'velg', label: 'Velg bilder', icon: 'select' },
      { value: 'sok', label: 'Søk i bildene', icon: 'search' },
      { value: 'innstillinger', label: 'Innstillinger', icon: 'settings' },
    ]);
    if (svar === 'rediger') setRediger(!rediger);
    else if (svar === 'album') void createAlbum();
    else if (svar === 'backup') { if (Platform.OS === 'web') velgOgLastOpp(); else router.navigate('/backup' as never); }
    else if (svar === 'velg') { router.navigate('/' as never); select.start(); }
    else if (svar === 'sok') router.navigate('/utforsk' as never);
    else if (svar === 'innstillinger') router.navigate('/innstillinger' as never);
  };
  return (
    <FilerPanel onMer={() => void meny()} onSkjul={onSkjul} topp={<Wordmark size={17} markScale={1.5} />} bunn={api.user ? <LagringKort /> : null}>
      {PANEL_TOPP.map(rad)}

      <PanelSeksjon tittel="Festede" lukket={lukket('festede')} onVeksle={veksle('festede')}>
        {festede.map((f) => {
          const paa = v.festede.includes(f.id);
          return rediger ? (
            <PanelRad key={f.id} tekst={f.label} rolle="button" onPress={() => sidepanel.veksleFestet(f.id)}
              venstre={<View style={[s.hake, paa && s.hakePaa]}>{paa ? <Icon name="check" size={12} color={colors.bgDeep} strokeWidth={2.8} /> : null}</View>}
              hoyre={<Icon name={f.icon} size={17} color={colors.dim} />} />
          ) : rad(f);
        })}
        {!rediger && !festede.length ? <PanelHint>Velg «Rediger Festede» under de tre prikkene for å feste snarveier.</PanelHint> : null}
      </PanelSeksjon>

      <PanelSeksjon tittel="Albumer" lukket={lukket('album')} onVeksle={veksle('album')}>
        {egne.slice(0, 8).map(albumRad)}
        {rad({ href: '/album', label: egne.length ? 'Alle album' : 'Album', icon: 'album', match: (p) => p === '/album' })}
        <PanelRad ikon="plus" tekst="Nytt album" rolle="button" onPress={() => void createAlbum()} />
      </PanelSeksjon>

      <PanelSeksjon tittel="Delte albumer" lukket={lukket('delt')} onVeksle={veksle('delt')}>
        {delte.slice(0, 8).map(albumRad)}
        {rad({ href: '/delt', label: 'Delte lenker', icon: 'link', match: (p) => p.startsWith('/delt') })}
      </PanelSeksjon>

      <PanelSeksjon tittel="Medietyper" lukket={lukket('medier')} onVeksle={veksle('medier')}>
        {FESTBARE.filter(f => ['videoer', 'skjermbilder', 'selfie', 'panorama', 'dokumenter'].includes(f.id)).map(rad)}
        {rad({ href: '/levende', label: 'Levende bilder', icon: 'live', match: (p) => p.startsWith('/levende') })}
      </PanelSeksjon>

      <PanelSeksjon tittel="Mer" lukket={lukket('mer')} onVeksle={veksle('mer')}>
        {mer.filter(n => !v.festede.some(id => FESTBARE.find(f => f.id === id)?.href === n.href)).map(rad)}
      </PanelSeksjon>
    </FilerPanel>
  );
}

/** Fra denne bredden står sidepanelet fast ved siden av innholdet (iPad liggende, web). Smalere: det legges over. */
const PANEL_FAST = 1024;

/**
 * iPad, som Filer-appen i iPadOS 26: sidepanelet i glass til venstre (kan skjules) og toppfeltet i flytende glass:
 * frem/tilbake og tittelen, fanekapselen (Bibliotek og Samlinger) i midten når panelet er skjult, og Velg,
 * ikonkapselen (Legg til, og sidens egne valg) og søk til høyre. Sidene sier selv hva som står der (useToppfelt).
 * Søk er i fullskjerm (uten panel og toppfelt). På iPad stående (smalere enn PANEL_FAST) er panelet skjult;
 * knappen i fanekapselen legger det over innholdet.
 */
function WideShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  // Bildeviseren er gjennomsiktig. Behold toppfelt og panel bak den slik at rutene står stille.
  const sti = usePathname();
  const bakgrunn = useRef(sti);
  const path = sti.startsWith('/bilde/') ? bakgrunn.current : sti;
  useEffect(() => { bakgrunn.current = path; }, [path]);
  const v = useSidepanel();
  const { width } = useWindowDimensions();
  const [panelSti, settPanelSti] = useState<string | null>(null);
  const over = panelSti === path;
  const topp = useToppvalg();
  const ft = useFremTilbake();
  useApiVersion();
  const fast = width >= PANEL_FAST;
  useEffect(() => { settPanelSti(null); }, [path, fast]);
  const fullskjerm = TABS[1].match(path);
  const visPanel = fast && !v.skjult && !fullskjerm;
  const pluss: ToppIkon = { icon: 'plus', label: 'Legg til: nytt album, backup eller velg bilder', onPress: () => void leggTil() };
  const faner: Fane[] | null = visPanel ? null : PANEL_TOPP.map((f) => ({ id: f.href, label: f.label, icon: f.icon, on: f.match(path) || (f.href === '/samlinger' && path.startsWith('/album')), onPress: () => gaaTil(f.href) }));
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingLeft: insets.left, paddingRight: insets.right }}>
      {fast ? (
        <PanelSpor vis={visPanel} topp={0} bunn={0}>
          <Sidepanel path={path} onSkjul={() => vekslePanel(false, () => sidepanel.vis(false))} />
        </PanelSpor>
      ) : null}
      <View accessibilityElementsHidden={over} style={{ flex: 1, paddingTop: insets.top }}>
        {fullskjerm ? null : (
          <Toppfelt
            bibliotek={path === '/'}
            tittel={topp.tittel}
            undertittel={topp.undertittel}
            kanTilbake={path !== '/' && ft.kanTilbake}
            kanFrem={path !== '/' && ft.kanFrem}
            onTilbake={ft.tilbake}
            onFrem={ft.frem}
            faner={faner}
            onPanel={() => (fast ? vekslePanel(true, () => sidepanel.vis(true)) : settPanelSti(path))}
            velg={topp.velg}
            ikoner={[pluss, ...(topp.ikoner ?? [])]}
            ekstra={topp.ekstra}
            fri={topp.fri}
            onSok={() => router.navigate('/utforsk' as never)}
          />
        )}
        <View style={{ flex: 1 }}>
          <ToppfeltAktiv.Provider value={!fullskjerm}>
            <SidebarLayout.Provider value>
              <SidepanelPlass.Provider value={visPanel ? SIDEPANEL_BREDDE + insets.left + insets.right : insets.left + insets.right}>
                <BottomInset.Provider value={Math.max(insets.bottom, 8)}>{children}</BottomInset.Provider>
              </SidepanelPlass.Provider>
            </SidebarLayout.Provider>
          </ToppfeltAktiv.Provider>
        </View>
      </View>
      {!fast ? (
        <PanelOver vis={over} onLukk={() => settPanelSti(null)} venstre={insets.left} topp={0} bunn={0} slor="rgba(0,0,0,0.45)">
          <Sidepanel path={path} onSkjul={() => settPanelSti(null)} />
        </PanelOver>
      ) : null}
      <SearchOverlay />
      <OpplastingStatus />
    </View>
  );
}

const s = StyleSheet.create({
  flyter: { height: faneHoyde, borderRadius: faneHoyde / 2, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 10px rgba(0,0,0,0.32)' },
  faner: { flexDirection: 'row', paddingHorizontal: 8 },
  markor: { position: 'absolute', top: 8, height: 40, borderRadius: 20, backgroundColor: colors.accentSoft },
  androidFane: { height: 48, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  androidSok: { width: faneHoyde },
  dock: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  capsule: { flexDirection: 'row', alignItems: 'center', height: BAR_H, padding: 5, gap: 2 },
  tab: { width: 86, height: BAR_H - 10, borderRadius: (BAR_H - 10) / 2, alignItems: 'center', justifyContent: 'center', gap: 2 },
  tabOn: { backgroundColor: 'rgba(255,255,255,0.10)' },
  searchBtn: { width: BAR_H, height: BAR_H },
  searchInner: { flex: 1, margin: 5, borderRadius: BAR_H / 2, alignItems: 'center', justifyContent: 'center' },
  ikonKolonne: { width: sp.ikon, alignItems: 'center', justifyContent: 'center' },
  hake: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.dim, alignItems: 'center', justifyContent: 'center' },
  hakePaa: { backgroundColor: colors.accent, borderColor: colors.accent },
  albumIkon: { width: FILER.ikon, height: FILER.ikon, borderRadius: 5, overflow: 'hidden', backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' },
  // Kortet står like langt inn som radene, så teksten følger ikonkolonnen over.
  lagring: { gap: space.xs, paddingVertical: space.md, paddingHorizontal: sp.innrykk - 1, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.card3, overflow: 'hidden', marginTop: 6 },
  barFyll: { height: 6, borderRadius: 3 },
  prikk: { width: 8, height: 8, borderRadius: 4 },
});

/** Sidemenyen på web og Android. */
const g = StyleSheet.create({
  // Samme mål som sidepanelet på iPad: merket, overskriftene, ikonene og teksten står på de samme linjene.
  sidebar: { width: sp.bredde, paddingHorizontal: sp.kant, paddingBottom: sp.kant },
  brand: { height: 88, justifyContent: 'center', paddingHorizontal: sp.innrykk },
  side: { flexDirection: 'row', alignItems: 'center', gap: sp.ikonTekst, paddingHorizontal: sp.innrykk },
  sideStor: { height: sp.radStor, borderRadius: sp.radStor / 2 },
  sideLiten: { height: sp.radLiten, borderRadius: sp.radLiten / 2 },
  sideOn: { backgroundColor: colors.accentSoft },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: space.lg, marginBottom: space.sm, paddingHorizontal: sp.innrykk },
  main: { flex: 1, backgroundColor: colors.bg, borderTopRightRadius: 16, borderBottomRightRadius: 16, borderBottomLeftRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: space.sm },
});
