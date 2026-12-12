import { useEffect, useState, type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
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
import { Glass, GlassTrykk, hasLiquidGlass } from './Glass';
import { SearchOverlay } from './SearchPanel';
import { TopBar } from './TopBar';
import { BottomInset, ipadOppsettMulig, NativeTabsAktiv, nativeTabsMulig, SidebarLayout, SidepanelPlass, useNativeTabs } from './layout';

export { NativeTabsAktiv, nativeTabsMulig };

/** Bredden på sidepanelet på iPad. */
export const SIDEPANEL_BREDDE = sp.bredde;
import { T } from './ui';

// Skallet rundt hovedsidene.
// - iPhone (og iPad i smalt vindu): systemets egen fanelinje (NativeTabs = UITabBarController). iOS 26 tegner den i
//   Liquid Glass, krymper den når du ruller ned, og legger Søk (role="search") som egen rund knapp.
// - iPad: sidepanel med Festede og Albumer, og en flytende kapsel når panelet er skjult (WideShell).
// - Android og web: vår egen glasskapsel nederst på smale skjermer, og sidemeny på brede (der finnes ikke Liquid Glass).
// Hver fane har sin egen Stack (mappene (bilder), (sok), (album) og (bibliotek)), så sidene du åpner blir i fanen.

type Nav = { href: string; label: string; icon: IconName; match: (p: string) => boolean };

const LIB_PATHS = ['/bibliotek', '/favoritter', '/arkiv', '/papirkurv', '/delt', '/videoer', '/levende', '/personer', '/backup', '/innstillinger', '/godkjenn', '/admin', '/kart', '/mapper', '/minner', '/skjermsparere', '/autodeling', '/fotobok'];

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
  if (wide) return ipadOppsettMulig ? <WideShell>{children}</WideShell> : <SidemenyShell>{children}</SidemenyShell>;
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
                <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} trykk={!hasLiquidGlass} style={[s.tab, on && s.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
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
    </View>
  );
}

/** Ikonkolonnen i sidepanelet og sidemenyen: like bred på alle rader, så teksten starter på samme linje. */
function SideIkon({ children }: { children: ReactNode }) {
  return <View style={s.ikonKolonne}>{children}</View>;
}

function SideItem({ n, path, indent, venstre }: { n: Nav; path: string; indent?: boolean; venstre?: ReactNode }) {
  const on = n.match(path);
  return (
    <Pressable
      onPress={() => router.navigate(n.href as never)}
      accessibilityRole="link"
      accessibilityState={{ selected: on }}
      style={(st) => [s.side, indent ? s.sideLiten : s.sideStor, on && s.sideOn, !on && ((st as { hovered?: boolean }).hovered || st.pressed) && { backgroundColor: colors.card2 }]}
    >
      <SideIkon>{venstre ?? <Icon name={n.icon} size={indent ? 20 : 22} color={on ? colors.gold : colors.text} strokeWidth={on ? 2.1 : 1.8} />}</SideIkon>
      <T size={indent ? 15 : 16.5} weight={on ? 'semibold' : 'medium'} color={colors.text} numberOfLines={1} style={{ flex: 1 }}>{n.label}</T>
    </Pressable>
  );
}

/** En rad i sidemenyen på web og Android. */
function SidemenyRad({ n, path, indent }: { n: Nav; path: string; indent?: boolean }) {
  const on = n.match(path);
  return (
    <Pressable
      onPress={() => router.navigate(n.href as never)}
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
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right }}>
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
    </View>
  );
}

/** Snarveiene som kan festes i sidepanelet (bare sider som finnes og har data). */
const FESTBARE: (Nav & { id: string })[] = [
  { id: 'favoritter', href: '/favoritter', label: 'Favoritter', icon: 'heart', match: (p) => p.startsWith('/favoritter') },
  { id: 'lagt-til', href: '/nylig/lagt-til', label: 'Nylig lagt til', icon: 'upload', match: (p) => p.startsWith('/nylig/lagt-til') },
  { id: 'kart', href: '/kart', label: 'Kart', icon: 'map', match: (p) => p.startsWith('/kart') },
  { id: 'personer', href: '/personer', label: 'Personer', icon: 'people', match: (p) => p.startsWith('/personer') },
  { id: 'minner', href: '/minner', label: 'Minner', icon: 'sparkle', match: (p) => p.startsWith('/minner') || p.startsWith('/minne/') },
  { id: 'redigert', href: '/nylig/redigert', label: 'Nylig redigert', icon: 'sliders', match: (p) => p.startsWith('/nylig/redigert') },
  { id: 'sett', href: '/nylig/sett', label: 'Nylig sett', icon: 'eye', match: (p) => p.startsWith('/nylig/sett') },
  { id: 'delt-nylig', href: '/nylig/delt', label: 'Nylig delt', icon: 'share', match: (p) => p.startsWith('/nylig/delt') },
  { id: 'mapper', href: '/mapper', label: 'Avlukkede mapper', icon: 'lock', match: (p) => p.startsWith('/mapper') || p.startsWith('/mappe/') },
  { id: 'skjermsparer', href: '/skjermsparere', label: 'Skjermsparer', icon: 'slideshow', match: (p) => p.startsWith('/skjermsparere') },
  { id: 'autodeling', href: '/autodeling', label: 'Automatisk deling', icon: 'people', match: (p) => p.startsWith('/autodeling') },
  { id: 'fotobok', href: '/fotobok', label: 'Fotobok', icon: 'file', match: (p) => p.startsWith('/fotobok') },
];
kjenteFestede(FESTBARE.map((f) => f.id));

const HOVED: Nav[] = [
  { href: '/', label: 'Bibliotek', icon: 'photos', match: (p) => p === '/' },
  { href: '/samlinger', label: 'Samlinger', icon: 'album', match: (p) => p.startsWith('/samlinger') },
];

/** En seksjon i sidepanelet som kan legges sammen (Festede, Albumer …), med en pil som peker ned når den er åpen. */
function Seksjon({ id, tittel, lukket, children }: { id: string; tittel: string; lukket: boolean; children: ReactNode }) {
  return (
    <View style={{ marginTop: space.md }}>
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

function AlbumIkon({ a }: { a: Album }) {
  return (
    <View style={s.albumIkon}>
      {a.coverAssetId ? <AssetImage id={a.coverAssetId} /> : <Icon name="album" size={16} color={colors.dim} />}
    </View>
  );
}

/**
 * Sidepanelet på iPad (oppbygd som bildeappene på iPadOS, i Skjolds eget utseende): «Rediger» og
 * knappen som skjuler panelet øverst, søk, Bibliotek og Samlinger, så seksjonene Festede, Albumer, Delte albumer,
 * Medietyper og Mer, som kan legges sammen. «Rediger» velger hvilke snarveier som står under Festede.
 */
function Sidepanel({ path, onSkjul }: { path: string; onSkjul: () => void }) {
  const v = useSidepanel();
  const ver = useApiVersion();
  const [rediger, setRediger] = useState(false);
  const album = useQuery(() => api.albums(), [ver], api.loggedIn);
  const egne = (album.data ?? []).filter((a) => !a.role || a.role === 'owner');
  const delte = (album.data ?? []).filter((a) => a.role && a.role !== 'owner');
  const festede = rediger ? FESTBARE : (v.festede.map((id) => FESTBARE.find((f) => f.id === id)).filter(Boolean) as typeof FESTBARE);
  const lukket = (id: string) => v.lukket.includes(id) && !(id === 'festede' && rediger);
  const albumNav = (a: Album): Nav => ({ href: `/album/${encodeURIComponent(a.id)}`, label: a.name, icon: 'album', match: (p) => p === `/album/${encodeURIComponent(a.id)}` });
  const mer: Nav[] = [
    { href: '/arkiv', label: 'Arkivert', icon: 'archive', match: (p) => p.startsWith('/arkiv') },
    { href: '/papirkurv', label: 'Papirkurv', icon: 'trash', match: (p) => p.startsWith('/papirkurv') },
    { href: '/backup', label: Platform.OS === 'web' ? 'Last opp' : 'Backup', icon: 'backup', match: (p) => p.startsWith('/backup') },
    ...(api.isAdmin ? [{ href: '/admin', label: 'Administrasjon', icon: 'server' as IconName, match: (p: string) => p.startsWith('/admin') }] : []),
    { href: '/innstillinger', label: 'Innstillinger', icon: 'settings', match: (p) => p.startsWith('/innstillinger') },
  ];
  return (
    <View style={s.sidebar}>
      <View style={s.sideTopp}>
        <GlassTrykk onPress={() => setRediger(!rediger)} accessibilityRole="button" accessibilityLabel={rediger ? 'Ferdig med å endre festede' : 'Endre festede snarveier'}
          style={{ height: sp.knapp }} innhold={s.redigerKnapp}>
          <T size={15} weight="semibold" color={rediger ? colors.gold : colors.text}>{rediger ? 'Ferdig' : 'Rediger'}</T>
        </GlassTrykk>
        <View style={{ flex: 1 }} />
        <GlassTrykk onPress={onSkjul} accessibilityRole="button" accessibilityLabel="Skjul sidepanelet" style={s.rundKnapp} innhold={s.rundInne}>
          <Icon name="sidebar" size={21} color={colors.text} />
        </GlassTrykk>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space.md }} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => router.navigate('/utforsk' as never)} style={(st) => [s.sok, ((st as { hovered?: boolean }).hovered || st.pressed) && { borderColor: colors.lineStrong }]} accessibilityRole="search" accessibilityLabel="Søk i bildene dine">
          <SideIkon><Icon name="search" size={18} color={colors.dim} /></SideIkon>
          <T size={15} color={colors.faint}>Søk</T>
        </Pressable>
        {HOVED.map((n) => <SideItem key={n.href} n={n} path={path} />)}

        <Seksjon id="festede" tittel="Festede" lukket={lukket('festede')}>
          {festede.map((f) => {
            const paa = v.festede.includes(f.id);
            return rediger ? (
              <Pressable key={f.id} onPress={() => sidepanel.veksleFestet(f.id)} style={[s.side, s.sideLiten]} accessibilityRole="checkbox" accessibilityState={{ checked: paa }} accessibilityLabel={f.label}>
                <SideIkon><View style={[s.hake, paa && s.hakePaa]}>{paa ? <Icon name="check" size={13} color={colors.bgDeep} strokeWidth={2.8} /> : null}</View></SideIkon>
                <SideIkon><Icon name={f.icon} size={20} color={colors.dim} /></SideIkon>
                <T size={15} weight="medium" style={{ flex: 1 }}>{f.label}</T>
              </Pressable>
            ) : <SideItem key={f.id} n={f} path={path} indent />;
          })}
          {!rediger && !festede.length ? <T size={13} color={colors.faint} style={{ paddingHorizontal: sp.innrykk, paddingVertical: space.sm }}>Trykk Rediger for å feste snarveier.</T> : null}
        </Seksjon>

        <Seksjon id="album" tittel="Albumer" lukket={lukket('album')}>
          {egne.slice(0, 8).map((a) => <SideItem key={a.id} n={albumNav(a)} path={path} indent venstre={<AlbumIkon a={a} />} />)}
          <SideItem n={{ href: '/album', label: egne.length ? 'Alle album' : 'Album', icon: 'album', match: (p) => p === '/album' }} path={path} indent />
          <Pressable onPress={() => void createAlbum()} style={(st) => [s.side, s.sideLiten, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: colors.card2 }]} accessibilityRole="button">
            <SideIkon><Icon name="plus" size={20} color={colors.gold} /></SideIkon>
            <T size={15} weight="medium" color={colors.gold}>Nytt album</T>
          </Pressable>
        </Seksjon>

        <Seksjon id="delt" tittel="Delte albumer" lukket={lukket('delt')}>
          {delte.slice(0, 8).map((a) => <SideItem key={a.id} n={albumNav(a)} path={path} indent venstre={<AlbumIkon a={a} />} />)}
          <SideItem n={{ href: '/delt', label: 'Delte lenker', icon: 'link', match: (p) => p.startsWith('/delt') }} path={path} indent />
        </Seksjon>

        <Seksjon id="medier" tittel="Medietyper" lukket={lukket('medier')}>
          <SideItem n={{ href: '/videoer', label: 'Videoer', icon: 'video', match: (p) => p.startsWith('/videoer') }} path={path} indent />
          <SideItem n={{ href: '/levende', label: 'Levende bilder', icon: 'live', match: (p) => p.startsWith('/levende') }} path={path} indent />
        </Seksjon>

        <Seksjon id="mer" tittel="Mer" lukket={lukket('mer')}>
          {mer.map((n) => <SideItem key={n.href} n={n} path={path} indent />)}
        </Seksjon>
      </ScrollView>
      {api.user ? <LagringKort /> : null}
    </View>
  );
}

/**
 * Den flytende kapselen nederst på iPad når sidepanelet er skjult: knappen som viser panelet igjen,
 * Bilder, Samlinger og Lag (nytt album, last opp), og en rund søkeknapp ved siden av.
 */
function NettbrettKapsel({ path, bottom, onPanel }: { path: string; bottom: number; onPanel: () => void }) {
  const [lag, setLag] = useState(false);
  const faner: Nav[] = [
    { href: '/', label: 'Bilder', icon: 'photos', match: (p) => p === '/' || p.startsWith('/minne/') },
    { href: '/samlinger', label: 'Samlinger', icon: 'album', match: (p) => p.startsWith('/samlinger') || p.startsWith('/album') || p.startsWith('/personer') },
  ];
  const lagValg: { icon: IconName; label: string; run: () => void }[] = [
    { icon: 'album', label: 'Nytt album', run: () => void createAlbum() },
    { icon: Platform.OS === 'web' ? 'upload' : 'backup', label: Platform.OS === 'web' ? 'Last opp bilder' : 'Backup fra enheten', run: () => router.navigate('/backup' as never) },
    { icon: 'select', label: 'Velg bilder', run: () => { router.navigate('/' as never); select.start(); } },
  ];
  return (
    <View style={[s.dock, { bottom }]} pointerEvents="box-none" accessibilityRole="tablist">
      <View>
        {lag ? (
          <View style={s.lagMeny}>
            {lagValg.map((it) => (
              <Pressable key={it.label} onPress={() => { setLag(false); it.run(); }} style={(st) => [s.lagValg, (st.pressed || (st as { hovered?: boolean }).hovered) && { backgroundColor: colors.card3 }]} accessibilityRole="menuitem">
                <Icon name={it.icon} size={18} color={colors.gold} />
                <T size={14.5}>{it.label}</T>
              </Pressable>
            ))}
          </View>
        ) : null}
        <Glass style={s.capsule} interactive>
          <Pressable onPress={onPanel} trykk={!hasLiquidGlass} style={s.kapselIkon} accessibilityRole="button" accessibilityLabel="Vis sidepanelet">
            <Icon name="sidebar" size={21} color={colors.text} />
          </Pressable>
          {faner.map((t) => {
            const on = t.match(path);
            return (
              <Pressable key={t.href} onPress={() => router.navigate(t.href as never)} trykk={!hasLiquidGlass} style={[s.bredFane, on && s.bredFanePaa]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={t.label}>
                {on ? <Icon name={t.icon} size={19} color={colors.gold} strokeWidth={2.1} /> : null}
                <T size={15} weight={on ? 'semibold' : 'medium'} color={colors.text}>{t.label}</T>
              </Pressable>
            );
          })}
          <Pressable onPress={() => setLag(!lag)} trykk={!hasLiquidGlass} style={[s.bredFane, lag && s.bredFanePaa]} accessibilityRole="button" accessibilityState={{ expanded: lag }} accessibilityLabel="Lag">
            <T size={15} weight="medium" color={colors.text}>Lag</T>
          </Pressable>
        </Glass>
      </View>
      <Glass style={s.searchBtn} interactive>
        <Pressable onPress={() => router.navigate('/utforsk' as never)} trykk={!hasLiquidGlass} style={s.searchInner} accessibilityRole="button" accessibilityLabel="Søk">
          <Icon name="search" size={24} color={colors.text} strokeWidth={1.9} />
        </Pressable>
      </Glass>
    </View>
  );
}

/** Fra denne bredden står sidepanelet fast ved siden av innholdet (iPad liggende, web). Smalere: det legges over. */
const PANEL_FAST = 1024;

/**
 * iPad: sidepanelet til venstre (kan skjules) og innholdet kant til kant.
 * Søk er i fullskjerm (uten panel og kapsel). Er panelet skjult, ligger kapselen nederst i midten.
 * På iPad stående (smalere enn PANEL_FAST) er panelet skjult; knappen i kapselen legger det over innholdet.
 */
function WideShell({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const v = useSidepanel();
  const sel = useSelection();
  const { width } = useWindowDimensions();
  const [over, setOver] = useState(false);
  useApiVersion();
  useEffect(() => { setOver(false); }, [path]);
  const fast = width >= PANEL_FAST;
  const fullskjerm = TABS[1].match(path);
  const visPanel = fast && !v.skjult && !fullskjerm;
  const bunn = Math.max(insets.bottom - 6, 14);
  const kapsel = !visPanel && !fullskjerm;
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg, paddingLeft: insets.left, paddingRight: insets.right }}>
      {visPanel ? <View style={{ paddingTop: insets.top + space.sm, paddingBottom: Math.max(insets.bottom, space.sm), paddingLeft: space.sm }}><Sidepanel path={path} onSkjul={() => sidepanel.vis(false)} /></View> : null}
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <SidebarLayout.Provider value>
          <SidepanelPlass.Provider value={visPanel ? SIDEPANEL_BREDDE + space.sm + insets.left : insets.left + insets.right}>
            <BottomInset.Provider value={kapsel ? BAR_H + bunn + 14 : Math.max(insets.bottom, 8)}>{children}</BottomInset.Provider>
          </SidepanelPlass.Provider>
        </SidebarLayout.Provider>
      </View>
      {kapsel && !sel.active ? <NettbrettKapsel path={path} bottom={bunn} onPanel={() => (fast ? sidepanel.vis(true) : setOver(true))} /> : null}
      {over && !fast ? (
        <View style={StyleSheet.absoluteFill}>
          <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.45)' }]} onPress={() => setOver(false)} accessibilityLabel="Lukk sidepanelet" />
          <View style={{ position: 'absolute', left: insets.left + space.sm, top: insets.top + space.sm, bottom: Math.max(insets.bottom, space.sm) }}>
            <Sidepanel path={path} onSkjul={() => setOver(false)} />
          </View>
        </View>
      ) : null}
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
  sidebar: {
    width: SIDEPANEL_BREDDE, flex: 1, paddingHorizontal: sp.kant, paddingBottom: sp.kant, borderRadius: 24, backgroundColor: colors.card,
    borderWidth: 1, borderColor: colors.line,
  },
  sideTopp: { flexDirection: 'row', alignItems: 'center', paddingTop: sp.kant, paddingBottom: sp.kant },
  redigerKnapp: { height: sp.knapp, paddingHorizontal: sp.innrykk, justifyContent: 'center' },
  rundKnapp: { width: sp.knapp, height: sp.knapp },
  rundInne: { alignItems: 'center', justifyContent: 'center' },
  // Søkefeltet, radene og seksjonsoverskriftene har samme innrykk, så ikonene og teksten står på samme linjer.
  sok: { flexDirection: 'row', alignItems: 'center', gap: sp.ikonTekst, height: sp.knapp, paddingHorizontal: sp.innrykk - 1, borderRadius: sp.knapp / 2, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, marginBottom: space.sm },
  side: { flexDirection: 'row', alignItems: 'center', gap: sp.ikonTekst, paddingHorizontal: sp.innrykk },
  ikonKolonne: { width: sp.ikon, alignItems: 'center', justifyContent: 'center' },
  sideStor: { height: sp.radStor, borderRadius: sp.radStor / 2 },
  sideLiten: { height: sp.radLiten, borderRadius: sp.radLiten / 2 },
  sideOn: { backgroundColor: 'rgba(255,255,255,0.09)' },
  seksjonKnapp: { flexDirection: 'row', alignItems: 'center', gap: space.sm, height: sp.radLiten, paddingHorizontal: sp.innrykk },
  hake: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: colors.dim, alignItems: 'center', justifyContent: 'center' },
  hakePaa: { backgroundColor: colors.gold, borderColor: colors.gold },
  albumIkon: { width: sp.ikon, height: sp.ikon, borderRadius: 6, overflow: 'hidden', backgroundColor: colors.card3, alignItems: 'center', justifyContent: 'center' },
  kapselIkon: { width: 48, height: BAR_H - 10, alignItems: 'center', justifyContent: 'center' },
  bredFane: { flexDirection: 'row', alignItems: 'center', gap: 8, height: BAR_H - 10, paddingHorizontal: 18, borderRadius: (BAR_H - 10) / 2 },
  bredFanePaa: { backgroundColor: 'rgba(240,196,106,0.16)' },
  lagMeny: {
    position: 'absolute', bottom: BAR_H + 10, right: 0, width: 240, padding: 6, borderRadius: 18, backgroundColor: colors.card2,
    borderWidth: 1, borderColor: colors.lineStrong, shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 20, shadowOffset: { width: 0, height: 8 }, elevation: 8,
  },
  lagValg: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 11, borderRadius: 12 },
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
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: 16, borderWidth: 1, borderColor: colors.line, overflow: 'hidden', marginRight: space.sm },
});
