import { tilBildetoppen } from '../grid';
import { useFarger } from '../Palett';
import { useEffect, useRef, type ReactNode } from 'react';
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
import { lystWeb, colors, fonts, sidepanelMal as sp, space } from '../theme';
import { Wordmark } from './Brand';
import { Icon, type IconName } from './Icon';
import { select, useVelgModus } from '../store';
import { createAlbum } from '../actions';
import { focusSearchField } from '../search';
import { Glass, hasLiquidGlass } from './Glass';
import { choose } from './Dialog';
import { Toppfelt, type Fane } from './FilerOppsett';
import { plussGrupper } from '../plussValg';
import { useFremTilbake, useToppvalg, ToppfeltAktiv, type ToppIkon } from '../toppfelt';
import { SearchOverlay } from './SearchPanel';
import { OpplastingStatus, velgOgLastOpp } from '../backup/webOpplasting';
import { TopBar } from './TopBar';
import Svg, { Rect } from 'react-native-svg';
import { androidOppsett as android, BottomInset, ipadOppsettMulig, NativeTabsAktiv, nativeTabsMulig, SidebarLayout, SidepanelPlass, useNativeTabs } from './layout';

export { NativeTabsAktiv, nativeTabsMulig };

import { T } from './ui';

// Skallet rundt hovedsidene.
// - iPhone (og iPad i smalt vindu): systemets egen fanelinje (NativeTabs = UITabBarController). iOS 26 tegner den i
//   Liquid Glass, krymper den når du ruller ned, og legger Søk (role="search") som egen rund knapp.
// - iPad: fire faner i toppfeltet over innholdet.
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
  if (Platform.OS === 'web') return (
    <button className="storage" title={helse.loading ? 'Kobler til …' : nett ? 'Serveren er på nett · ' + (helse.data?.version ?? '') : 'Får ikke kontakt'}
      onClick={() => gaaTil('/innstillinger')}>
      <span><i>cloud</i>Lagringsplass</span>
      {andel != null && <div className="meter" style={{ '--brukt': Math.min(100, Math.max(0, andel * 100)) + '%' } as React.CSSProperties} />}
      <small>{tekst || (st.error ? 'Får ikke kontakt' : 'Henter …')}</small>
    </button>
  );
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
  const velger = useVelgModus();
  const path = usePathname();
  const searchOn = TABS[1].match(path);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <NativeTabs
        minimizeBehavior="onScrollDown"
        tintColor={colors.accent}
        // Fanelinja skjules mens du velger bilder, så handlingslinja får plassen.
        hidden={velger || path === '/kart'}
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

export function Shell({ children }: { children: ReactNode }) {
  const wide = useIsWide();
  if (android) return <PhoneShell>{children}</PhoneShell>;
  if (wide || Platform.OS === 'web') return ipadOppsettMulig ? <WideShell>{children}</WideShell> : <SidemenyShell>{children}</SidemenyShell>;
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
  const velger = useVelgModus();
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
      {skinne ? <TopBar sidemeny visPluss={path === '/'} /> : null}
      <View style={{ flex: 1, flexDirection: 'row' }}>
        {skinne ? <AndroidSidemeny main={main} path={path} bredde={skinne} /> : null}
        <View style={[{ flex: 1 }, skinne ? { overflow: 'hidden', borderTopLeftRadius: 24, backgroundColor: colors.bg } : null]}>
          <SidebarLayout.Provider value={!!skinne}>
            <SidepanelPlass.Provider value={plass}>
              <BottomInset.Provider value={skinne ? insets.bottom : BAR_H + bottom + 14}>{children}</BottomInset.Provider>
            </SidepanelPlass.Provider>
          </SidebarLayout.Provider>
        </View>
      </View>
      {velger || skinne ? null : android ? (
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

/** Ikonkolonnen i sidemenyen: like bred på alle rader, så teksten starter på samme linje. */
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
  const { width } = useWindowDimensions();
  const liten = width < 840;
  return (
    <Pressable accessibilityLabel={n.label}
      onPress={() => gaaTil(n.href)}
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      style={(st) => [g.side, liten && { paddingHorizontal: 0, justifyContent: 'center' }, indent ? g.sideLiten : g.sideStor, on && g.sideOn, !on && (st as { hovered?: boolean }).hovered && { backgroundColor: colors.card2 }]}
    >
      <SideIkon><Icon name={n.icon} size={indent ? 19 : 22} color={on ? colors.accent : indent ? colors.dim : colors.text} strokeWidth={on ? 2.1 : 1.8} /></SideIkon>
      {!liten && <T size={indent ? 14 : 15.5} weight={on ? 'semibold' : 'medium'} color={on ? colors.accent : colors.text}>{n.label}</T>}
    </Pressable>
  );
}

/** Brede skjermer på web og Android: sidemenyen til venstre, toppstripa og innholdet i et kort til høyre. */
function SidemenyShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  useApiVersion();
  const { width } = useWindowDimensions(); const liten = width < 840;
  const extra: Nav[] = [
    { href: '/backup', label: Platform.OS === 'web' ? 'Last opp' : 'Backup', icon: 'backup', match: (p) => p.startsWith('/backup') },
    ...(api.isAdmin ? [{ href: '/admin', label: 'Administrasjon', icon: 'server' as IconName, match: (p: string) => p.startsWith('/admin') }] : []),
    { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: (p) => p.startsWith('/innstillinger') },
  ];
  if (Platform.OS === 'web') {
    const side = width <= 700 ? 56 : width <= 959 ? 202 : width <= 1240 ? 218 : 248;
    const ikon: Record<string, string> = {
      photos:'photo_library', compass:'explore', map:'map', share:'group', heart:'favorite', album:'photo_album',
      people:'group', sparkle:'auto_awesome', video:'videocam', live:'motion_photos_on', screenshot:'screenshot',
      lock:'lock', archive:'archive', trash:'delete', server:'admin_panel_settings', settings:'settings',
    };
    const rad = (n: Nav) => <button key={n.href} title={n.label} aria-label={n.label} aria-current={n.match(path) ? 'page' : undefined}
      className={n.match(path) ? 'active' : ''} onClick={() => gaaTil(n.href)}>
      <i aria-hidden>{ikon[n.icon]}</i><span>{n.label}</span>
    </button>;
    return <div className={lystWeb ? 'bweb light' : 'bweb'} data-side={path}>
      <link rel="stylesheet" href="/material/bilder.css?v=2" precedence="bilder" />
      <TopBar />
      <aside className="m3"><nav>{SIDE_TOP.map(rad)}<h4>Bibliotek</h4>{SIDE_LIB.map(rad)}
        <h4>Mer</h4>{extra.filter(n => n.href !== '/backup').map(rad)}</nav>
        {api.user && <LagringKort />}
      </aside>
      <div className="bmain">
        <SidebarLayout.Provider value>
          <SidepanelPlass.Provider value={side + (width <= 700 ? 2 : 16)}>
            <BottomInset.Provider value={0}>{children}</BottomInset.Provider>
          </SidepanelPlass.Provider>
        </SidebarLayout.Provider>
      </div>
      <SearchOverlay /><OpplastingStatus />
    </div>;
  }
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={[g.sidebar, liten && { width: 60, paddingHorizontal: 6 }]}>
        <Pressable onPress={() => router.navigate('/' as never)} style={[g.brand, liten && {paddingHorizontal: 0, alignItems:'center'}]} accessibilityRole="link" accessibilityLabel="Skjold Bilder, til tidslinjen">
          {liten ? <Icon name="album" color={colors.accentLight} size={26}/> : <Wordmark size={21} markScale={1.9} />}
        </Pressable>
        <ScrollView showsVerticalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.md }}>
          {SIDE_TOP.map((t) => <SidemenyRad key={t.href} n={t} path={path} />)}
          {!liten && <T style={g.group}>BIBLIOTEK</T>}
          {SIDE_LIB.map((t) => <SidemenyRad key={t.href} n={t} path={path} indent />)}
          {!liten && <T style={g.group}>MER</T>}
          {extra.map((t) => <SidemenyRad key={t.href} n={t} path={path} indent />)}
        </ScrollView>
        {api.user && !liten ? <LagringKort /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <TopBar />
        <View style={[g.main, { marginBottom: Math.max(insets.bottom, 8) }]}>
          <SidebarLayout.Provider value>
            <SidepanelPlass.Provider value={(liten ? 60 : sp.bredde) + space.sm + insets.left + insets.right}>
              <BottomInset.Provider value={0}>{children}</BottomInset.Provider>
            </SidepanelPlass.Provider>
          </SidebarLayout.Provider>
        </View>
      </View>
      <SearchOverlay />
      <OpplastingStatus />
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

const IPAD_FANER = [TABS[0], TABS[2], TABS[3], TABS[1]];

function WideShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  // Bildeviseren er gjennomsiktig. Behold toppfeltet bak den slik at rutene står stille.
  const sti = usePathname();
  const bakgrunn = useRef(sti);
  const path = sti.startsWith('/bilde/') ? bakgrunn.current : sti;
  useEffect(() => { bakgrunn.current = path; }, [path]);
  const topp = useToppvalg();
  const ft = useFremTilbake();
  useApiVersion();
  const fullskjerm = TABS[1].match(path) || path === '/kart';
  const pluss: ToppIkon = { icon: 'plus', label: 'Legg til: nytt album, backup eller velg bilder', onPress: () => void leggTil() };
  const faner: Fane[] = IPAD_FANER.map((f) => ({ id: f.href, label: f.label, icon: f.icon, on: f.match(path) || (f.href === '/bibliotek' && path.startsWith('/samlinger')), onPress: () => gaaTil(f.href) }));
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingLeft: insets.left, paddingRight: insets.right }}>
      <View style={{ flex: 1, paddingTop: insets.top }}>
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
            velg={topp.velg}
            ikoner={[pluss, ...(topp.ikoner ?? [])]}
            ekstra={topp.ekstra}
            fri={topp.fri}
          />
        )}
        <View style={{ flex: 1 }}>
          <ToppfeltAktiv.Provider value={!fullskjerm}>
            <SidebarLayout.Provider value>
              <SidepanelPlass.Provider value={insets.left + insets.right}>
                <BottomInset.Provider value={Math.max(insets.bottom, 8)}>{children}</BottomInset.Provider>
              </SidepanelPlass.Provider>
            </SidebarLayout.Provider>
          </ToppfeltAktiv.Provider>
        </View>
      </View>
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
  // Kortet står like langt inn som radene, så teksten følger ikonkolonnen over.
  lagring: { gap: space.xs, paddingVertical: space.md, paddingHorizontal: sp.innrykk - 1, borderRadius: 16, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.card3, overflow: 'hidden', marginTop: 6 },
  barFyll: { height: 6, borderRadius: 3 },
  prikk: { width: 8, height: 8, borderRadius: 4 },
});

/** Sidemenyen på web og Android. */
const g = StyleSheet.create({
  sidebar: { width: sp.bredde, paddingHorizontal: sp.kant, paddingBottom: sp.kant },
  brand: { height: 88, justifyContent: 'center', paddingHorizontal: sp.innrykk },
  side: { flexDirection: 'row', alignItems: 'center', gap: sp.ikonTekst, paddingHorizontal: sp.innrykk },
  sideStor: { height: sp.radStor, borderRadius: sp.radStor / 2 },
  sideLiten: { height: sp.radLiten, borderRadius: sp.radLiten / 2 },
  sideOn: { backgroundColor: colors.accentSoft },
  group: { fontFamily: fonts.monoMedium, fontSize: 10.5, letterSpacing: 1.5, color: colors.faint, marginTop: space.lg, marginBottom: space.sm, paddingHorizontal: sp.innrykk },
  main: { flex: 1, backgroundColor: colors.bg, borderTopRightRadius: 16, borderBottomRightRadius: 16, borderBottomLeftRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: space.sm },
});
