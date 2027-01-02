import { useForslag } from '../forslagsliste';
import { flyttForslag, sokeforslag } from '../sokeforslag';
import { lagStil, useFarger } from '../tema';
import { åpneSpiller } from '../nav';
import { rullAktivFane } from '../faneTopp';
import { SveipbarMini } from './SveipbarMini';
import { FJAER, NATIVE, reduceMotion, useReduceMotion } from '../motion';
import { androidAktivFane, androidFaneSti, androidLayout, androidBakSpiller } from '../brettLayout';
import { useLibraryVersion } from '../libraryVersion';
import { DEFAULT_LOGO } from '../logos';
import { useDictation } from './SearchField';
import { toast } from '../toast';
import { select, success, tap, thud } from '../haptics';
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentRef, type ReactNode } from 'react';
import Svg, { Path } from 'react-native-svg';
import { Animated, Easing, Platform, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { Pressable } from './Trykk';
import { LinearGradient } from 'expo-linear-gradient';
import { PlayerBar } from './PlayerBar';
import { rememberQuery, syncRecent, typedQuery, useRecentSearches } from '../recentSearches';
import { router, useGlobalSearchParams, usePathname } from 'expo-router';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { api } from '../api';
import { currentIcon } from '../appIcon';
import { useIsWide, useQuery } from '../hooks';
import { player, usePlayer, usePlayerValue } from '../player';
import { getItem, setItem } from '../storage';
import { fonts, radius, sourceColor } from '../theme';
import { TopActions } from './TopBar';
import { Icon, type IconName } from './Icon';
import { Cover, IconButton, Logo, T } from './ui';
import { Glass } from './Glass';
import { AppMark as SkjoldMark } from './AppMark';
import { IS_MAC } from '../../modules/klang-airplay';
import { APP_NAME, BRAND_WORD } from '../brand';
import { FlytendeFaner, flytendeBredde } from './FlytendeFaner';
import { useTomromTrykk } from '../tomrom';

// Skallet rundt alle hovedsidene: sidemeny på brede skjermer (iPad, Mac, web), fanelinje på mobil,
// og minispilleren nederst. Sidemenyen kan skjules med knappen inne i den.

type NavItem = { href: string; label: string; icon: IconName; match: (p: string) => boolean };
const ALL_NAV: NavItem[] = [
  { href: '/', label: 'Hjem', icon: 'home', match: (p) => p === '/' },
  { href: '/new', label: 'Nytt', icon: 'grid', match: (p) => p.startsWith('/new') || p.startsWith('/genre') },
  { href: '/search', label: 'Søk', icon: 'search', match: (p) => p.startsWith('/search') || p.startsWith('/yubal') },
  { href: '/library', label: 'Bibliotek', icon: 'library', match: (p) => ['/library', '/album', '/artist', '/playlist', '/favorites'].some((x) => p.startsWith(x)) },
  { href: '/podcasts', label: 'Media', icon: 'mic', match: (p) => p.startsWith('/podcast') },
  { href: '/books', label: 'Bøker', icon: 'book', match: (p) => p.startsWith('/book') || p.startsWith('/ebook') },
  // Skjold-enhetene: liste, enhetssiden og «Legg til Skjold-enhet» (app/(main)/(skjold)/).
  { href: '/skjold', label: 'Skjold', icon: 'speaker', match: (p) => p.startsWith('/skjold') },
];
// Yubal ligger i Søk: det du ikke har, får en nedlastingsknapp der.
const NAV = ALL_NAV;
// På mobil ligger Søk som egen rund glassknapp til høyre, slik som i iOS 26.
// «Nytt» åpnes fra Hjem (brikken øverst), så Skjold får plassen i fanelinja. Den brede toppmenyen har begge.
const TABS = NAV.filter((n) => n.href !== '/search' && n.href !== '/new');
const SEARCH = NAV.find((n) => n.href === '/search')!;

const TAB_H = 62;
const MINI_H = 54;

/** Hvor mye plass innholdet må ha nederst så det ikke havner under de flytende glass-flatene. */
const BottomInset = createContext(0);
export const useBottomInset = () => useContext(BottomInset);

const SIDEBAR_KEY = 'klang.sidebar';

/** Skjult sidemeny = det ligger en «Vis sidemeny»-knapp øverst til venstre som overskrifter må vike for. */
const SidebarHidden = createContext(false);
export const useSidebarHidden = () => useContext(SidebarHidden);

/** Om sidemenyen er åpen, også for skjermer utenfor Shell (spilleren på web legger seg ved siden av den). */
let sidebarOpen = true;
const sidebarSubs = new Set<() => void>();
export const useSidebarOpen = () => useSyncExternalStore((cb) => { sidebarSubs.add(cb); return () => { sidebarSubs.delete(cb); }; }, () => sidebarOpen, () => sidebarOpen);
/** Bredden sidemenyen tar fra venstre kant: kortet (320) pluss mellomrommene. */
export const SIDEBAR_SPACE = 320 + 8 + 8;

/** Bredden på innholdskortet (hovedområdet ved siden av sidemenyen). Utenfor det brede skallet: vindusbredden. */
export const MainWidth = createContext<number | null>(null);
export function useMainWidth() {
  const { width } = useWindowDimensions();
  return useContext(MainWidth) ?? width;
}

/**
 * Margen til venstre og høyre i hovedområdet på brede skjermer: vokser litt med bredden (24–48 px).
 * Sidene har selv 16 px innvendig, så `extra` er det som legges på rundt dem.
 */
export function useSideMargin() {
  const wide = useIsWide();
  const w = useMainWidth();
  const total = wide ? Math.round(Math.max(24, Math.min(48, 12 + w * 0.018))) : 16;
  return { total, extra: total - 16 };
}

/** Bredden sidene har til innholdet sitt (hovedområdet minus margen rundt). Sidene legger selv på 16 px. */
export function useContentWidth() {
  const w = useMainWidth();
  return w - 2 * useSideMargin().extra;
}

export function Shell({ children }: { children: ReactNode }) {
  const s = useStil();
  const colors = useFarger();
  const wide = useIsWide();
  const insets = useSafeAreaInsets();
  // På web tar innstillingsmenyen plassen til biblioteket uten å endre lagret valg.
  const path = usePathname();
  const innstillinger = Platform.OS === 'web' && path === '/settings';
  const [visBibliotek, setSidebar] = useState(true);
  const sidebar = visBibliotek && !innstillinger;
  const [mainW, setMainW] = useState<number | null>(null);
  useEffect(() => {
    getItem(SIDEBAR_KEY).then((v) => v === 'hidden' && setSidebar(false));
  }, []);
  useEffect(() => {
    sidebarOpen = sidebar;
    sidebarSubs.forEach((f) => f());
  }, [sidebar]);
  const toggleSidebar = () => {
    setSidebar((open) => {
      setItem(SIDEBAR_KEY, open ? 'hidden' : 'open');
      return !open;
    });
  };

  if (wide) {
    // Web, Mac og iPad (som Spotify): søkefelt øverst, biblioteket i et kort til venstre, innholdet i et kort
    // ved siden av og spillelinja nederst. Statuslinja/vinduslinja tas her, så sidene ikke legger på mer.
    return (
      <View nativeID="skjold-shell" style={{ flex: 1, backgroundColor: colors.bgDeep, paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }}>
        <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 0, left: 0, right: 0 }}>
        <TopSearchBar />
        <View style={{ flex: 1, flexDirection: 'row', gap: 8, padding: 8, paddingTop: 0, paddingBottom: 0 }}>
          {sidebar ? <Sidebar onHide={toggleSidebar} /> : null}
          <View style={s.main} onLayout={(e) => { const w = Math.round(e.nativeEvent.layout.width); if (w !== mainW) setMainW(w); }}>
            {!sidebar && !innstillinger ? (
              <View style={s.showSidebar}>
                <IconButton icon="sidebar" label="Vis sidemeny" onPress={toggleSidebar} style={{ backgroundColor: colors.surface2 }} />
              </View>
            ) : null}
            <SidebarHidden.Provider value={!sidebar}><MainWidth.Provider value={mainW}><View style={{ flex: 1 }}>{children}</View></MainWidth.Provider></SidebarHidden.Provider>
          </View>
        </View>
        <PlayerBar />
        </SafeAreaInsetsContext.Provider>
      </View>
    );
  }

  if (Platform.OS === 'android') return <AndroidShell>{children}</AndroidShell>;
  return <PhoneShell>{children}</PhoneShell>;
}

function PhoneShell({ children }: { children: ReactNode }) {
  const s = useStil();
  const colors = useFarger();
  const insets = useSafeAreaInsets();
  const hasTrack = usePlayerValue((s) => s.queue.length > 0);
  const bottom = Math.max(insets.bottom - 10, 12);
  const enhet = usePathname() === '/skjold-enhet';
  const inset = enhet ? insets.bottom : bottom + TAB_H + (hasTrack ? MINI_H + 12 : 0) + 16;
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <BottomInset.Provider value={inset}>{children}</BottomInset.Provider>
      {!enhet && <View pointerEvents="box-none" style={[s.floating, { bottom }]}>
        <MiniPlayer />
        <TabBar />
      </View>}
    </View>
  );
}

// ---------- Android: Material 3 Expressive ----------
const M3_MINI = 64;
export const AndroidTopBarVisible = createContext(false);

// Bøker åpnes fra Bibliotek på Android, også når telefonen brettes ut.
const androidFaner = [...TABS, SEARCH].filter(n => n.href !== '/books').map(n =>
  n.href === '/library' ? { ...n, match: (p: string) => n.match(p) || p.startsWith('/book') || p.startsWith('/ebook') } : n);

function AndroidShell({ children }: { children: ReactNode }) {
  const s = useStil();
  const colors = useFarger();
  const { width, height } = useWindowDimensions();
  // Behold samme navigasjonsstabel når telefonen brettes ut og inn.
  const rute = usePathname();
  const bakSpiller = useRef('/');
  const path = androidBakSpiller(rute, bakSpiller.current);
  useLayoutEffect(() => { bakSpiller.current = path; }, [path]);
  const enhet = path === '/skjold-enhet';
  const insets = useSafeAreaInsets();
  const hasTrack = usePlayerValue((s) => s.queue.length > 0);
  const { railWidth, contentWidth, navHeight } = androidLayout(width, height, insets.left, insets.right, enhet);
  const rail = railWidth > 0;
  const innerInsets = useMemo(() => rail ? { ...insets, left: 0, top: 0 } : insets, [insets, rail]);
  const inset = enhet ? insets.bottom : insets.bottom + navHeight + (hasTrack ? M3_MINI + 10 : 0) + 8;
  return (
    <AndroidTopBarVisible.Provider value={rail}>
      <View style={{ flex: 1, backgroundColor: rail ? colors.faneFlate : colors.bg }}>
        {rail && (
          <View style={[s.m3Top, { paddingTop: insets.top, paddingLeft: insets.left + 24, paddingRight: insets.right + 20 }]}>
            <Pressable onPress={() => router.navigate(androidFaneSti('/') as never)}
              accessibilityRole="link" accessibilityLabel={APP_NAME} style={s.m3Brand}>
              <SkjoldMark size={24} />
              <T weight="extrabold" size={21} numberOfLines={1} adjustsFontSizeToFit style={{ flexShrink: 1, letterSpacing: -0.7 }}>
                Skjold <T weight="extrabold" size={21} color={colors.accent}>{BRAND_WORD}</T>
              </T>
            </Pressable>
            <TopActions />
          </View>
        )}
        <View style={{ flex: 1, flexDirection: 'row' }}>
          {rail && <M3NavRail width={railWidth} path={path} />}
          <View style={[{ flex: 1, backgroundColor: colors.bg }, rail && { overflow: 'hidden' }]}>
            <SafeAreaInsetsContext.Provider value={innerInsets}>
              <MainWidth.Provider value={contentWidth}>
                <BottomInset.Provider value={inset}>{children}</BottomInset.Provider>
              </MainWidth.Provider>
              {!enhet && <View pointerEvents="box-none" style={[s.m3Bottom, { left: innerInsets.left, right: innerInsets.right, bottom: insets.bottom + 8 }]}>
                <M3MiniPlayer />
                {!rail && <M3NavBar path={path} />}
              </View>}
            </SafeAreaInsetsContext.Provider>
          </View>
        </View>
      </View>
    </AndroidTopBarVisible.Provider>
  );
}

function aktivAndroidFane(path: string) {
  const aktiv = androidFaner.findIndex(n => n.match(path));
  return androidAktivFane(path, aktiv);
}

function M3NavRail({ width, path }: { width: number; path: string }) {
  const s = useStil();
  const aktiv = androidFaner[aktivAndroidFane(path)];
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.m3Rail, { width: width + insets.left, paddingLeft: insets.left, paddingTop: 14, paddingBottom: insets.bottom + 16 }]} accessibilityRole="tablist">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ alignItems: 'center', gap: 12 }}>
        {androidFaner.filter(n => n.href !== SEARCH.href).map(n => (
          <M3RailTab key={n.href} n={n} active={n === aktiv} />
        ))}
        <View style={s.m3Divider} />
        <M3RailTab n={SEARCH} active={SEARCH.match(path)} />
      </ScrollView>
    </View>
  );
}

function M3RailTab({ n, active }: { n: (typeof TABS)[number]; active: boolean }) {
  const s = useStil();
  const colors = useFarger();
  // Pillen vokser ut fra midten når fanen blir valgt (som i Material 3 Expressive).
  const grow = useState(() => new Animated.Value(active ? 1 : 0))[0];
  useEffect(() => {
    // Fjær uten sprett (før: tydelig overskyting). «Reduser bevegelse»: bare toning.
    if (reduceMotion()) Animated.timing(grow, { toValue: active ? 1 : 0, duration: 120, useNativeDriver: NATIVE }).start();
    else Animated.spring(grow, { ...FJAER.ark, toValue: active ? 1 : 0, useNativeDriver: NATIVE }).start();
  }, [active, grow]);
  const path = usePathname();
  const farge = active ? colors.accent : n.href === SEARCH.href ? colors.faneSøk : colors.faneDempet;
  return (
    // Fanebytte: valg-dunk (lett), ikke det vanlige trykkdunket.
    <Pressable onPress={() => { if (rullAktivFane(path, n.href)) return; if (!active) select(); router.navigate(androidFaneSti(n.href) as never); }} style={s.m3RailTab} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={n.label}>
      <View style={s.m3IconWrap}>
        <Animated.View style={[StyleSheet.absoluteFill, s.m3Indicator, { opacity: grow, transform: [{ scaleX: grow.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) }] }]} />
        <Icon name={n.icon} size={24} color={farge} strokeWidth={active ? 2.5 : 2} />
      </View>
      <T size={12} weight={active ? 'bold' : 'medium'} color={farge}>{n.label}</T>
    </Pressable>
  );
}

function M3NavBar({ path }: { path: string }) {
  return <FlytendeFaner faner={androidFaner} aktiv={aktivAndroidFane(path)}
    velg={i => { const href = androidFaner[i].href; if (!rullAktivFane(path, href)) router.navigate(androidFaneSti(href) as never); }} />;
}

// Én periode per runde. Den faste banen dekker hele kortets maksbredde.
const bolge = 'M0 4' + 'q4 -4 8 0t8 0'.repeat(35);

function MiniFremdrift({ andel, spiller }: { andel: number; spiller: boolean }) {
  const s = useStil();
  const colors = useFarger();
  const rolig = useReduceMotion();
  const fase = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!spiller || rolig) return;
    const animasjon = Animated.loop(Animated.timing(fase, {
      toValue: -16, duration: 900, easing: Easing.linear, useNativeDriver: true, isInteraction: false,
    }));
    animasjon.start();
    return () => animasjon.stop();
  }, [fase, rolig, spiller]);
  return (
    <View style={s.m3MiniTrack}>
      <View style={{ width: `${andel * 100}%`, overflow: 'hidden' }}>
        <Animated.View style={{ width: 560, transform: [{ translateX: fase }] }}>
          <Svg width={560} height={8}>
            <Path d={bolge} fill="none" stroke={colors.accent} strokeWidth={3} />
          </Svg>
        </Animated.View>
      </View>
      <View style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: '#655957' }} />
    </View>
  );
}

function M3MiniPlayer() {
  const s = useStil();
  const colors = useFarger();
  const st = usePlayer();
  const t = st.queue[st.index];
  // Trykk på tom plass i kortet (ved kantene og mellom knappene) åpner spilleren, som et trykk på sangen.
  const tomrom = useTomromTrykk(() => åpneSpiller(), 'Åpne spilleren');
  if (!t) return null;
  const progress = st.durationSec ? Math.max(0, Math.min(1, st.positionSec / st.durationSec)) : 0;
  return (
    <SveipbarMini spor={t.id} style={[flytendeBredde, { marginBottom: 10 }]}>{avbryt => (
      <View {...tomrom} style={s.m3Mini}>
        <Pressable style={s.miniMain} onPress={avbryt ?? (() => åpneSpiller())} accessibilityRole="button" accessibilityLabel={avbryt ? 'Avbryt fjerning' : `Åpne spiller: ${t.title}`}>
          <Cover spiller coverId={t.coverId} seed={t.albumId ?? t.id} size={48} rounded={15} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="bold" size={15} numberOfLines={1}>{t.title}</T>
            <T size={13} color={colors.textDim} numberOfLines={1}>{t.artist}</T>
            <MiniFremdrift andel={progress} spiller={st.playing} />
          </View>
        </Pressable>
        <Pressable style={[s.m3Kontroll, s.m3Play, st.visPause && s.m3Pause]}
          accessibilityRole="button" accessibilityLabel={st.visPause ? 'Pause' : 'Spill av'}
          onPress={() => { tap(); void player.toggle(); }}>
          <Icon name={st.visPause ? 'pause' : 'play'} size={24} color={colors.lys ? colors.bgDeep : '#39110E'} />
        </Pressable>
        <Pressable style={[s.m3Kontroll, s.m3Neste]} accessibilityRole="button" accessibilityLabel="Neste"
          onPress={() => { tap(); void player.next(); }}>
          <Icon name="next" size={22} color={colors.lys ? colors.accent : '#FFB4AA'} />
        </Pressable>
      </View>)}
    </SveipbarMini>
  );
}

/**
 * Toppen på web og Mac (Spotify): logo til venstre, Hjem og søkefeltet i midten, varsler, Recap og profil til høyre.
 * Søkefeltet fører til Søk-siden og fyller inn det du skriver.
 */
function TopSearchBar() {
  const s = useStil();
  const colors = useFarger();
  const path = usePathname();
  const [icon, setIcon] = useState(DEFAULT_LOGO);
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState(false);
  const [skjult, skjul] = useState(false);
  const [valgt, velg] = useState('');
  const treff = useForslag();
  const siste = useRecentSearches();
  const forslag = Platform.OS === 'web' && focus
    ? sokeforslag(q, treff?.q === q.trim() ? treff.navn : [], siste.queries) : [];
  const vis = !skjult && forslag.length > 0;
  const aktiv = vis ? forslag.indexOf(valgt) : -1;
  const sidebarOpen = useSidebarOpen();
  const { width } = useWindowDimensions();
  const kompakt = Platform.OS === 'web' && width < 1360;
  useEffect(() => {
    currentIcon().then(setIcon);
  }, []);
  // Følg også søkeord valgt fra historikken og nettleserens tilbakeknapp.
  const { q: routeQuery } = useGlobalSearchParams<{ q?: string }>();
  useEffect(() => {
    setQ(path.startsWith('/search') ? routeQuery ?? '' : '');
  }, [path, routeQuery]);
  const åpneSøk = () => {
    if (!path.startsWith('/search')) router.navigate('/search' as never);
    else void syncRecent();
  };
  const search = (text: string) => {
    typedQuery(text);
    setQ(text);
    router.navigate(`/search?q=${encodeURIComponent(text)}` as never);
  };
  const bruk = (navn: string) => {
    search(navn);
    rememberQuery(navn);
    velg('');
    skjul(true);
  };
  const { listening, dictate } = useDictation(search, undefined, () => toast('Denne nettleseren har ikke talegjenkjenning. Prøv Chrome eller Safari.'));
  return (
    <View style={s.top}>
      {/* Med sidemenyen åpen starter fanene og søket på linje med innholdskortet (SIDEBAR_SPACE fra venstre). */}
      <Pressable onPress={() => router.navigate('/' as never)} style={[s.topBrand, sidebarOpen && { width: SIDEBAR_SPACE - 16 - 12 }, kompakt && { width: width < 1020 ? 28 : 114 }]} accessibilityRole="link" accessibilityLabel={APP_NAME}>
        <SkjoldMark size={24} />
        {(!kompakt || width >= 1020) && <T size={21} weight="bold" style={{ letterSpacing: -0.5 }}>{BRAND_WORD}</T>}
      </Pressable>
      <View style={[s.topCenter, sidebarOpen && { justifyContent: 'flex-start' }]}>
        {/* Fanene som en mørk kapsel med den valgte uthevet. */}
        <View style={s.topNav}>
          {/* Bibliotek ligger i sidemenyen; fanen vises bare når sidemenyen er skjult. */}
          {NAV_TABS.filter((t) => !(sidebarOpen && t.href === '/library')).map((t) => {
            const on = t.match(path);
            return (
              <Pressable key={t.href} onPress={() => router.navigate((Platform.OS === 'android' ? androidFaneSti(t.href) : t.href) as never)} style={(st) => [s.topNavItem, kompakt && { paddingHorizontal: 9 }, on ? s.topNavOn : (st as { hovered?: boolean }).hovered ? s.topNavHover : null]} accessibilityRole="link" accessibilityState={{ selected: on }}>
                <T weight={on ? 'bold' : 'semibold'} size={15} color={on ? colors.bgDeep : colors.text}>{t.label}</T>
              </Pressable>
            );
          })}
        </View>
        <View style={[s.topField, focus && s.topFieldOn]}>
          <Icon name="search" size={20} color={focus ? colors.text : colors.textDim} />
          <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'}
            value={q}
            onChangeText={text => { velg(''); skjul(false); search(text); }}
            onKeyPress={e => {
              if (Platform.OS !== 'web' || (e.nativeEvent as unknown as KeyboardEvent).isComposing) return;
              const key = e.nativeEvent.key;
              if (key === 'Escape' && vis) {
                e.preventDefault();
                velg('');
                skjul(true);
              } else if (key === 'Enter' && aktiv >= 0) {
                e.preventDefault();
                bruk(forslag[aktiv]);
              } else if ((key === 'ArrowDown' || key === 'ArrowUp') && forslag.length) {
                e.preventDefault();
                skjul(false);
                velg(forslag[flyttForslag(aktiv, forslag.length, key === 'ArrowDown')]);
              }
            }}
            onSubmitEditing={e => {
              if (!path.startsWith('/search')) åpneSøk();
              rememberQuery(e.nativeEvent.text);
            }}
            {...(Platform.OS === 'web' ? { onClick: () => { skjul(false); åpneSøk(); }, role: 'combobox' as const,
              'aria-expanded': vis, 'aria-controls': vis ? 'sokeforslag' : undefined,
              'aria-autocomplete': 'list' as const,
              'aria-activedescendant': aktiv >= 0 ? 'forslag-' + aktiv : undefined } : {})}
            onFocus={() => { skjul(false); setFocus(true); if (Platform.OS !== 'web') åpneSøk(); }}
            onBlur={() => { setFocus(false); velg(''); }}
            placeholder={kompakt ? "Søk" : "Hva vil du høre på?"}
            placeholderTextColor={colors.textFaint}
            style={s.topInput}
            accessibilityLabel="Søk"
          />
          {q ? (
            <Pressable onPress={() => { velg(''); search(''); }} hitSlop={8} accessibilityLabel="Tøm søk"><Icon name="close" size={18} color={colors.textDim} /></Pressable>
          ) : null}
          {vis && (
            <View nativeID="sokeforslag" {...({ role: 'listbox' } as object)} accessibilityLabel="Søkeforslag" style={s.forslag}>
              {forslag.map((navn, i) => (
                <Pressable key={navn} nativeID={'forslag-' + i} role="option" focusable={false}
                  aria-selected={i === aktiv} tabIndex={-1}
                  {...({ onMouseDown: (e: MouseEvent) => e.preventDefault() } as object)}
                  onHoverIn={() => velg(navn)} onPress={() => bruk(navn)}
                  style={[s.forslagsrad, i === aktiv && { backgroundColor: colors.surface2 }]}>
                  <Icon name="search" size={16} color={colors.textDim} />
                  <T size={14} numberOfLines={1} style={{ flex: 1 }}>{navn}</T>
                </Pressable>
              ))}
            </View>
          )}
          {/* Søk med stemmen: enhetens egen tale-til-tekst. */}
          <Pressable onPress={dictate} hitSlop={8} accessibilityRole="button" accessibilityLabel={listening ? 'Stopp' : 'Søk med stemmen'}>
            <Icon name="mic" size={20} color={listening ? colors.accent : colors.textDim} />
          </Pressable>
        </View>
      </View>
      <View style={[s.topRight, kompakt && { width: 184 }]}><TopActions /></View>
    </View>
  );
}

const NAV_TABS: { label: string; href: string; match: (p: string) => boolean }[] = [
  { label: 'Hjem', href: '/', match: (p) => p === '/' },
  { label: 'Nytt', href: '/new', match: (p) => p.startsWith('/new') },
  { label: 'Bibliotek', href: '/library', match: (p) => p.startsWith('/library') || p.startsWith('/browse') },
  { label: 'Media', href: '/podcasts', match: (p) => p.startsWith('/podcast') },
  { label: 'Bøker', href: '/books', match: (p) => p.startsWith('/book') || p.startsWith('/ebook') },
  { label: 'Skjold', href: '/skjold', match: (p) => p.startsWith('/skjold') },
];

type LibKind = 'playlist' | 'album' | 'artist';

/** Sidemenyen på web, Mac og iPad: navigasjon øverst og «Bibliotek» som panel under (Spotify). */
function Sidebar({ onHide }: { onHide: () => void }) {
  const s = useStil();
  const colors = useFarger();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const [icon, setIcon] = useState(DEFAULT_LOGO);
  const [filter, setFilter] = useState<LibKind | null>(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [sortByName, setSortByName] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  useEffect(() => {
    currentIcon().then(setIcon);
  }, []);
  const bibliotekVersjon = useLibraryVersion();
  const playlists = useQuery(() => api.playlists(), [bibliotekVersjon]);
  const albums = useQuery(() => api.albums(80), [bibliotekVersjon]);
  const playingAlbum = usePlayerValue((s) => s.queue[s.index]?.albumId);

  type Item = { kind: LibKind; id: string; title: string; sub: string; coverId?: string; order: number };
  const items: Item[] = [];
  (playlists.data?.playlists ?? []).forEach((p, i) => items.push({ kind: 'playlist', id: p.id, title: p.name, sub: `Spilleliste · ${p.trackCount ?? 0} sanger`, coverId: p.coverId, order: i }));
  (albums.data?.albums ?? []).forEach((a, i) => items.push({ kind: 'album', id: a.id, title: a.title, sub: `Album · ${a.artist}`, coverId: a.coverId, order: 500 + i }));
  const seen = new Set<string>();
  (albums.data?.albums ?? []).forEach((a, i) => {
    if (!a.artistId || seen.has(a.artistId)) return;
    seen.add(a.artistId);
    items.push({ kind: 'artist', id: a.artistId, title: a.artist, sub: 'Artist', coverId: a.coverId, order: 1000 + i });
  });
  const q = query.trim().toLowerCase();
  const shown = items
    .filter((x) => (!filter || x.kind === filter) && (!q || x.title.toLowerCase().includes(q)))
    .sort((a, b) => (sortByName ? a.title.localeCompare(b.title, 'nb') : a.order - b.order));

  const create = async () => {
    const n = newName.trim();
    if (!n) return;
    const r = await api.createPlaylist(n).catch((e: Error) => { toast(e.message); return null; });
    if (!r) return; // navnet blir stående
    setNewName('');
    setCreating(false);
    playlists.reload();
    router.navigate(`/playlist/${encodeURIComponent(r.playlist.id)}` as never);
  };

  return (
    <View style={s.sidebar}>
      <View style={[s.panel, { flex: 1, paddingHorizontal: 0 }]}>
        <View style={s.libHead}>
          <Pressable onPress={() => router.navigate('/library' as never)} accessibilityRole="link" style={{ flex: 1 }}>
            <T weight="extrabold" size={16}>Bibliotek</T>
          </Pressable>
          <Pressable onPress={() => setCreating((v) => !v)} style={s.create} accessibilityRole="button" accessibilityLabel="Lag spilleliste">
            <Icon name="plus" size={16} />
            <T weight="bold" size={13}>Lag</T>
          </Pressable>
          {/* Lytterhistorikken (samme side som «Historikk» i Bibliotek på mobil). */}
          <Hint text="Historikk">
            <IconButton icon="history" label="Historikk" onPress={() => router.navigate('/history' as never)} size={16} style={{ width: 32, height: 32 }} />
          </Hint>
          <IconButton icon="expand" label="Åpne biblioteket" onPress={() => router.navigate('/library' as never)} size={16} style={{ width: 32, height: 32 }} />
          <IconButton icon="sidebar" label="Skjul sidemeny" onPress={onHide} size={16} style={{ width: 32, height: 32 }} />
        </View>
        {creating ? (
          <View style={{ paddingHorizontal: 12, paddingBottom: 8 }}>
            <Pressable accessibilityRole="button" onPress={() => {setCreating(false);router.navigate('/listeimport' as never);}} style={{paddingVertical:12}}>
              <T weight="semibold">Importer fra Spotify eller YouTube</T>
            </Pressable>
            <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={newName} onChangeText={setNewName} onSubmitEditing={create} autoFocus placeholder="Navn på spillelisten" placeholderTextColor={colors.textFaint} style={s.input} accessibilityLabel="Navn på ny spilleliste" />
          </View>
        ) : null}
        <ScrollView horizontal style={{ flexGrow: 0, flexShrink: 0 }} showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>
          {filter ? (
            <Pressable onPress={() => setFilter(null)} style={[s.chip, { paddingHorizontal: 8 }]} accessibilityLabel="Fjern filter"><Icon name="close" size={14} /></Pressable>
          ) : null}
          {(['playlist', 'artist', 'album'] as LibKind[]).filter((k) => !filter || filter === k).map((k) => (
            <Pressable key={k} onPress={() => setFilter(filter === k ? null : k)} style={[s.chip, filter === k && { backgroundColor: colors.text }]} accessibilityRole="button">
              <T size={13} weight="semibold" color={filter === k ? colors.bgDeep : colors.text}>{{ playlist: 'Spillelister', artist: 'Artister', album: 'Album' }[k]}</T>
            </Pressable>
          ))}
        </ScrollView>
        <View style={s.tools}>
          {searching ? (
            <View style={s.find}>
              <Icon name="search" size={15} color={colors.textDim} />
              <TextInput keyboardAppearance={colors.lys ? 'light' : 'dark'} value={query} onChangeText={setQuery} autoFocus onBlur={() => !query && setSearching(false)} placeholder="Søk i biblioteket" placeholderTextColor={colors.textFaint} style={s.findInput} accessibilityLabel="Søk i biblioteket" />
            </View>
          ) : (
            <IconButton icon="search" label="Søk i biblioteket" onPress={() => setSearching(true)} size={17} style={{ width: 32, height: 32 }} />
          )}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => setSortByName((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="button">
            <T size={13} color={colors.textDim}>{sortByName ? 'A–Å' : 'Nylige'}</T>
            <Icon name="list" size={16} color={colors.textDim} />
          </Pressable>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 6, paddingBottom: 8 }}>
          {(!filter || filter === 'playlist') && !q ? (
            <Pressable onPress={() => router.navigate('/favorites' as never)} style={(state) => [s.libRow, ((state as { hovered?: boolean }).hovered || path.startsWith('/favorites')) && s.libRowOn]} accessibilityRole="link">
              <LinearGradient colors={['#5B3FF6', '#9B5CF6', '#7FD8C8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.favCover}>
                <Icon name="star" size={20} color="#fff" />
              </LinearGradient>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={14} weight="semibold" numberOfLines={1}>Favoritter</T>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Icon name="pin" size={12} color={colors.accent} />
                  <T size={12} color={colors.textDim} numberOfLines={1}>Spilleliste</T>
                </View>
              </View>
            </Pressable>
          ) : null}
          {shown.map((x) => {
            const href = `/${x.kind}/${encodeURIComponent(x.id)}`;
            const active = path === href || (x.kind === 'album' && x.id === playingAlbum);
            return (
              <Pressable key={x.kind + x.id} onPress={() => router.navigate(href as never)} style={(state) => [s.libRow, ((state as { hovered?: boolean }).hovered || path === href) && s.libRowOn]} accessibilityRole="link" accessibilityLabel={`${x.sub}: ${x.title}`}>
                <Cover coverId={x.coverId} seed={x.id} size={48} rounded={x.kind === 'artist' ? 24 : 4} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <T size={14} weight="semibold" numberOfLines={1} color={active ? colors.accent : colors.text}>{x.title}</T>
                  <T size={12} color={colors.textDim} numberOfLines={1}>{x.sub}</T>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

/** Hjelpetekst når musen holdes over (web). React Native Web sender ikke `title` videre, så den settes på elementet. */
function Hint({ text, children }: { text: string; children: ReactNode }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS === 'web') (ref.current as unknown as HTMLElement | null)?.setAttribute?.('title', text);
  }, [text]);
  return <View ref={ref}>{children}</View>;
}

function TabBar() {
  const s = useStil();
  const colors = useFarger();
  const path = usePathname();
  const searching = SEARCH.match(path);
  return (
    <View style={s.tabRow}>
      <Glass tint={colors.bg + 'DC'} radius={TAB_H / 2} style={s.tabbar}>
        {TABS.map((n) => {
          const active = n.match(path);
          return (
            <Pressable key={n.href} onPress={() => router.navigate(n.href as never)} style={[s.tab, active && s.lens]} accessibilityRole="tab" accessibilityState={{ selected: active }} accessibilityLabel={n.label}>
              <Icon name={n.icon} size={24} color={active ? colors.accent : colors.lys ? colors.text : '#E4E4E7'} strokeWidth={active ? 2.6 : 2} />
              <T size={10} weight="semibold" color={active ? colors.accent : colors.lys ? colors.text : '#E4E4E7'}>{n.label}</T>
            </Pressable>
          );
        })}
      </Glass>
      <Glass tint={colors.bg + 'DC'} radius={TAB_H / 2} interactive style={s.searchBtn}>
        <Pressable onPress={() => router.navigate(SEARCH.href as never)} style={s.searchHit} accessibilityRole="tab" accessibilityState={{ selected: searching }} accessibilityLabel={SEARCH.label}>
          <Icon name="search" size={24} color={searching ? colors.accent : colors.text} strokeWidth={2.2} />
        </Pressable>
      </Glass>
    </View>
  );
}

export function MiniPlayer({ wide }: { wide?: boolean }) {
  const s = useStil();
  const colors = useFarger();
  const st = usePlayer();
  const t = st.queue[st.index];
  // Trykk på tom plass i linja (ved kantene og mellom knappene) åpner spilleren, som et trykk på sangen.
  const tomrom = useTomromTrykk(() => åpneSpiller(), 'Åpne spilleren');
  if (!t) return null;
  const progress = st.durationSec ? Math.min(1, st.positionSec / st.durationSec) : 0;
  if (!wide) {
    return (
      <Glass radius={MINI_H / 2} interactive style={s.miniGlass}>
        <View {...tomrom} style={s.miniRad}>
        <Pressable style={s.miniMain} onPress={() => åpneSpiller()} accessibilityRole="button" accessibilityLabel={`Åpne spiller: ${t.title}`}>
          <Cover spiller coverId={t.coverId} seed={t.albumId ?? t.id} size={42} rounded={21} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" size={14} numberOfLines={1}>{t.title}</T>
            <T size={12} color={colors.lys ? colors.textDim : '#C4C4CC'} numberOfLines={1}>{t.artist}</T>
          </View>
        </Pressable>
        <IconButton icon={st.visPause ? 'pause' : 'play'} label={st.visPause ? 'Pause' : 'Spill av'} onPress={() => { tap(); void player.toggle(); }} />
        <IconButton icon="next" label="Neste" onPress={() => { tap(); void player.next(); }} />
        </View>
        <View pointerEvents="none" style={s.miniGlassTrack}>
          <View style={[s.miniFill, { width: `${progress * 100}%` }]} />
        </View>
      </Glass>
    );
  }
  return (
    <View style={s.miniWideWrap}>
      <BlurView {...tomrom} intensity={40} tint={colors.lys ? 'light' : 'dark'} style={[s.mini, { maxWidth: 640, alignSelf: 'center', width: '100%' }]}>
        <Pressable style={s.miniMain} onPress={() => åpneSpiller()} accessibilityRole="button" accessibilityLabel={`Åpne spiller: ${t.title}`}>
          <Cover spiller coverId={t.coverId} seed={t.albumId ?? t.id} size={44} rounded={8} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T weight="semibold" size={14} numberOfLines={1}>{t.title}</T>
            <T size={12} color={colors.textDim} numberOfLines={1}>{t.artist}</T>
          </View>
        </Pressable>
        <IconButton icon={st.visPause ? 'pause' : 'play'} label={st.visPause ? 'Pause' : 'Spill av'} onPress={() => { tap(); void player.toggle(); }} />
        <IconButton icon="next" label="Neste" onPress={() => { tap(); void player.next(); }} />
        <View style={s.miniTrack}>
          <View style={[s.miniFill, { width: `${progress * 100}%` }]} />
        </View>
      </BlurView>
    </View>
  );
}

const useStil = lagStil(colors => StyleSheet.create({
  forslag: { position: 'absolute', top: 53, left: 0, right: 0, backgroundColor: colors.surface, borderRadius: 18, padding: 6, zIndex: 5, borderWidth: 1, borderColor: colors.surface2 },
  forslagsrad: { flexDirection: 'row', alignItems: 'center', height: 40, paddingHorizontal: 12, gap: 10, borderRadius: 12 },
  top: { zIndex: 5, height: 64, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 },
  topBrand: { flexDirection: 'row', alignItems: 'center', gap: 8, width: 220 },
  topCenter: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  topRound: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  topRoundOn: { backgroundColor: colors.surface2 },
  topNav: { flexDirection: 'row', alignItems: 'center', height: 52, padding: 5, borderRadius: 26, backgroundColor: colors.bgDeep, borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.1)` },
  topNavItem: { height: 42, paddingHorizontal: 18, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  topNavOn: { backgroundColor: colors.accent },
  topNavHover: { backgroundColor: `rgba(${colors.blekk},0.08)` },
  topField: { flex: 1, minWidth: 0, maxWidth: 440, height: 48, borderRadius: 24, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, borderWidth: 1, borderColor: 'transparent' },
  topFieldOn: { borderColor: colors.accent, backgroundColor: colors.surface2 },
  topInput: { flex: 1, minWidth: 0, height: '100%', color: colors.text, fontFamily: fonts.semibold, fontSize: 15, outlineStyle: 'none' } as never,
  topDivider: { width: 1, height: 24, backgroundColor: `rgba(${colors.blekk},0.18)` },
  topRight: { width: 220, alignItems: 'flex-end' },
  sidebar: { width: 320, gap: 8, paddingBottom: 8 },
  panel: { backgroundColor: colors.surface, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, gap: 2 },
  main: { flex: 1, backgroundColor: colors.bg, borderRadius: 10, overflow: 'hidden', marginBottom: 8 },
  libHead: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 10 },
  create: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 12, borderRadius: 16, backgroundColor: colors.surface3 },
  chips: { paddingHorizontal: 14, gap: 8, paddingBottom: 6 },
  chip: { height: 30, paddingHorizontal: 12, borderRadius: 15, backgroundColor: colors.surface3, justifyContent: 'center', alignItems: 'center' },
  tools: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingRight: 16, height: 40 },
  find: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingHorizontal: 10, borderRadius: 6, backgroundColor: colors.surface3, flex: 1, marginRight: 10 },
  findInput: { flex: 1, color: colors.text, fontSize: 13, height: '100%' },
  input: { height: 38, borderRadius: 8, backgroundColor: colors.surface3, color: colors.text, paddingHorizontal: 10, fontSize: 14 },
  libRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 6, borderRadius: 6 },
  libRowOn: { backgroundColor: `rgba(${colors.blekk},0.07)` },
  favCover: { width: 48, height: 48, borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 6 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 14, height: 40, paddingHorizontal: 8, borderRadius: radius.md },
  groupLabel: { paddingHorizontal: 12, letterSpacing: 1.2 },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 36, paddingHorizontal: 12, borderRadius: radius.sm },
  listDot: { width: 22, height: 22, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  showSidebar: { position: 'absolute', top: 14, left: 14, zIndex: 10 },
  floating: { position: 'absolute', left: 16, right: 16, gap: 12 },
  tabRow: { flexDirection: 'row', gap: 10 },
  m3Top: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  m3Brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64 },
  m3Rail: { backgroundColor: colors.faneFlate, alignItems: 'center' },
  m3Divider: { width: 28, height: 1, backgroundColor: colors.faneDempet, opacity: 0.35 },
  m3RailTab: { alignItems: 'center', gap: 6, paddingVertical: 4 },
  m3IconWrap: { width: 60, height: 32, alignItems: 'center', justifyContent: 'center' },
  m3Indicator: { borderRadius: 16, backgroundColor: colors.faneValgt },
  m3Bottom: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  m3Mini: { height: M3_MINI, borderRadius: 24, backgroundColor: colors.surface2,
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, overflow: 'hidden', elevation: 6 },
  m3Kontroll: { height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 18 },
  m3Play: { marginLeft: 8, width: 52, borderTopRightRadius: 6, borderBottomRightRadius: 6, backgroundColor: colors.accent },
  m3Pause: { width: 48, marginLeft: 12, borderRadius: 24, borderTopRightRadius: 24, borderBottomRightRadius: 24 },
  m3Neste: { marginLeft: 4, width: 48, borderTopLeftRadius: 6, borderBottomLeftRadius: 6, backgroundColor: colors.lys ? colors.faneValgt : '#59332F' },
  m3MiniTrack: { marginTop: 2, height: 8, flexDirection: 'row', alignItems: 'center', gap: 3, overflow: 'hidden' },
  tabbar: { flex: 1, height: TAB_H, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 5 },
  tab: { flex: 1, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', gap: 2 },
  lens: { backgroundColor: `rgba(${colors.blekk},0.16)` },
  searchBtn: { width: TAB_H, height: TAB_H },
  searchHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  miniRad: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  miniGlass: { height: MINI_H, flexDirection: 'row', alignItems: 'center', paddingLeft: 6, paddingRight: 2 },
  miniGlassTrack: { position: 'absolute', left: 28, right: 28, bottom: 3, height: 2, borderRadius: 1, backgroundColor: `rgba(${colors.blekk},0.15)`, overflow: 'hidden' },
  miniWideWrap: { paddingHorizontal: 16, paddingBottom: 16 },
  mini: { flexDirection: 'row', alignItems: 'center', borderRadius: 16, overflow: 'hidden', paddingLeft: 8, paddingRight: 4, height: 62, backgroundColor: colors.surface3 + 'BF', borderWidth: StyleSheet.hairlineWidth, borderColor: `rgba(${colors.blekk},0.12)` },
  miniMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 0 },
  miniTrack: { position: 'absolute', left: 10, right: 10, bottom: 0, height: 2, backgroundColor: `rgba(${colors.blekk},0.15)` },
  miniFill: { height: 2, backgroundColor: colors.accent },
}));
