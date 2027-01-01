import { useFarger } from '../tema';
import { sokTopp } from '../brettLayout';
import { useFaneTopp } from '../faneTopp';
import { useContext, useCallback, useEffect, useRef, type ReactElement, type ReactNode } from 'react';
import { useKeyboardHeight } from '../useKeyboardHeight';
import { FlatList, type FlatListProps, AppState, Platform, RefreshControl, ScrollView, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets, initialWindowMetrics } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useIsWide } from '../hooks';
import { NATIVE_TABS } from '../nav';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Trykk';
import { Toppknapp, T, noteScroll } from './ui';
import { AndroidTopBarVisible, useMainWidth, useBottomInset, useSideMargin, useSidebarHidden } from './Shell';
import { LinearGradient } from 'expo-linear-gradient';
import { Brand, TopActions } from './TopBar';
import { Glass } from './Glass';
import { Omslagslys } from './Omslagslys';

/** En knapp i navigasjonslinjen: SF Symbol på iOS (glass fra systemet), vårt eget ikon ellers. */
export type HeaderItem = { label: string; icon: IconName; sf: SFSymbol; onPress: () => void; prominent?: boolean; /** Bare tekst (f.eks. «Avbryt»). */ text?: boolean };

/** Søkefelt: på iOS systemets `.searchable`-felt (i fanelinjen på iOS 26), ellers ingenting her. */
export type HeaderSearch = { placeholder: string; onChange: (text: string) => void };

type ScrollEv = NativeSyntheticEvent<NativeScrollEvent>;

/**
 * iOS: når du bytter fane eller kommer tilbake til appen, legges rullevisningen på nytt inn i vinduet.
 * React Native setter da tilbake posisjonen, men begrenser den med `contentInset.top` (0) i stedet for
 * innrykket iOS selv har lagt til for navigasjonslinjen. Står du øverst, havner innholdet derfor bak
 * linjen (y = 0 i stedet for y = −høyden på linjen). `scrollTo` begrenses på samme måte, så vi bruker
 * `scrollToOverflowEnabled` og flytter tilbake til toppen iOS selv valgte.
 *
 * Toppen lærer vi fra hendelser som ikke kommer fra fingeren: iOS legger deg på −innrykk når siden vises
 * og når linjen endrer høyde, mens feilen alltid gir y ≥ 0.
 */
function useTopGuard() {
  const top = useRef<number | null>(null); // −(innrykket iOS har lagt til), f.eks. −116
  const ref = useFaneTopp(top);
  const y = useRef(0);
  const atTop = useRef(true);
  const dragging = useRef(false);
  const gliding = useRef(false);
  const fix = useCallback(() => {
    const t = top.current;
    if (t == null || !atTop.current || dragging.current || gliding.current) return;
    if (y.current > t + 1) ref.current?.scrollTo({ y: t, animated: false });
  }, []);
  const arm = useCallback(() => {
    requestAnimationFrame(fix);
    const ids = [150, 450, 1200].map((ms) => setTimeout(fix, ms));
    return () => ids.forEach(clearTimeout);
  }, [fix]);
  useFocusEffect(arm);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') arm(); });
    return () => sub.remove();
  }, [arm]);
  const settle = (e: ScrollEv) => {
    y.current = e.nativeEvent.contentOffset.y;
    atTop.current = top.current == null ? y.current <= 12 : y.current <= top.current + 12;
  };
  return {
    ref,
    scrollToOverflowEnabled: true,
    onScroll: (e: ScrollEv) => {
      noteScroll();
      const oy = e.nativeEvent.contentOffset.y;
      y.current = oy;
      if (dragging.current || gliding.current) return;
      // Ikke fingeren: iOS flyttet oss. Negativ verdi = toppen iOS vil ha (lær den); 0 eller mer øverst = feilen.
      if (oy < -1) { top.current = oy; atTop.current = true; return; }
      if (atTop.current) requestAnimationFrame(fix);
    },
    onScrollBeginDrag: () => { dragging.current = true; },
    onScrollEndDrag: (e: ScrollEv) => { dragging.current = false; settle(e); },
    onMomentumScrollBegin: () => { gliding.current = true; },
    onMomentumScrollEnd: (e: ScrollEv) => { gliding.current = false; settle(e); },
  };
}

/** Felles side: stor tittel, valgfri tilbakeknapp og handlinger, rullbart innhold. */
export function Screen<Item = never>({
  rows, title, back, omslagslys, actions, items, groupActions, search, brand, bleed, extraBottom = 0, children, onRefresh, refreshBackground, refreshing = false, scroll = true, scrollEnabled = true, hideHeader = false, headerField, pinned, rulleflate: Rulleflate = ScrollView,
}: {
  title?: string;
  /** Hjem: logo til venstre og varsler/Recap/profil til høyre (som YT Music). */
  brand?: boolean;
  /** Fargene fra omslaget som spilles, øverst på siden. */
  omslagslys?: boolean;
  /** Innholdet starter helt øverst, under en gjennomsiktig navigasjonslinje (album, spillelister, artister). */
  bleed?: boolean;
  rows?: Pick<FlatListProps<Item>, 'data' | 'renderItem' | 'keyExtractor' | 'ListFooterComponent'>;
  extraBottom?: number;
  back?: boolean;
  actions?: ReactNode;
  items?: HeaderItem[];
  groupActions?: boolean;
  search?: HeaderSearch;
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  refreshBackground?: ReactElement | null;
  scroll?: boolean;
  scrollEnabled?: boolean;
  /** Skjul navigasjonslinjen helt (Søk mens du skriver: feltet ligger rett under statuslinjen). */
  hideHeader?: boolean;
  rulleflate?: React.ComponentType<React.ComponentPropsWithRef<typeof ScrollView>>;
  /** iOS: et felt (søkefeltet) i navigasjonslinjen i stedet for tittelen. */
  headerField?: ReactElement;
  /** iOS: ligger fast øverst (under statuslinjen) over det som rulles, f.eks. søkefeltet mens du skriver. */
  pinned?: ReactElement;
}) {
  const colors = useFarger();
  const insets = useSafeAreaInsets();
  const winW = useMainWidth();
  const wide = useIsWide();
  const brandInShell = useContext(AndroidTopBarVisible) || wide;
  const sidebarHidden = useSidebarHidden();
  const bottomInset = useBottomInset() + extraBottom;
  // Brede skjermer: innholdet fyller hele hovedområdet, med en marg som vokser litt med bredden.
  const margin = useSideMargin();
  const fill = wide ? { paddingHorizontal: margin.extra } : undefined;
  // Android: plass til tastaturet under feltene (iOS ordner det selv med automaticallyAdjustKeyboardInsets).
  const kbAndroid = useKeyboardHeight();
  const guard = useTopGuard();
  const refresh = onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh}
    progressViewOffset={refreshBackground ? insets.top : 0} tintColor={refreshBackground ? '#fff' : colors.accent} /> : undefined;

  if (bleed) {
    const scrollProps = {
      scrollEnabled, onScroll: noteScroll, scrollEventThrottle: 50, automaticallyAdjustKeyboardInsets: true,
      keyboardShouldPersistTaps: 'handled', style: { flex: 1 }, contentInsetAdjustmentBehavior: 'never',
      contentContainerStyle: { paddingBottom: (NATIVE_TABS ? insets.bottom + 110 : 24) + bottomInset },
      scrollIndicatorInsets: { bottom: bottomInset }, refreshControl: refresh,
    } as const;
    // Album, spillelister, artister og topplister: innholdet (farge/bilde) går helt til toppen.
    // Systemets navigasjonslinje skjules her og erstattes av egne glassknapper; sveip tilbake virker fortsatt.
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {NATIVE_TABS ? <Stack.Screen options={{ headerShown: false }} /> : null}
        {refreshBackground}
        {rows ? (
          <FlatList<Item>
            {...rows}
            ref={list => { guard.ref.current = list?.getNativeScrollRef() ?? null; }}
            ListHeaderComponent={<View>{children}</View>}
            initialNumToRender={12} maxToRenderPerBatch={10} windowSize={5}
            {...scrollProps}
            contentContainerStyle={[fill, scrollProps.contentContainerStyle]}
          />
        ) : (
          <ScrollView ref={guard.ref} {...scrollProps}>
            <View style={[fill, refreshBackground && { backgroundColor: colors.bg }]}>{children}</View>
          </ScrollView>
        )}
        {/* iPad: på samme linje som fanelinja øverst (som Musikk-appen), ikke under den. */}
        <View style={[s.floatBar, { top: PAD && NATIVE_TABS ? (initialWindowMetrics?.insets.top ?? 24) + 6 : insets.top + 6 }, wide && !NATIVE_TABS && { top: 14, left: sidebarHidden ? 64 : margin.total, right: margin.total }]} pointerEvents="box-none">
          {back ? <Toppknapp glass overBilde icon="back" label="Tilbake" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} /> : <View />}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {items?.map((i) => <Toppknapp glass overBilde key={i.label} icon={i.icon} label={i.label} onPress={i.onPress} />)}
            {actions}
          </View>
        </View>
      </View>
    );
  }

  if (NATIVE_TABS && !back && !brand && !search && (title || headerField)) {
    // Fanerøtter (Søk, Bibliotek): tittelen (eller søkefeltet) og knappene ligger i systemets navigasjonslinje,
    // på samme linje helt øverst. iOS plasserer linjen selv, så det blir ingen tom luft over.
    const options = {
      headerShown: true,
      headerLargeTitle: false,
      title: '',
      unstable_headerLeftItems: () => [
        headerField
          ? { type: 'custom' as const, element: <View style={{ width: Math.min(winW - (items?.length ? 120 : 40), PAD ? 340 : 680) }}>{headerField}</View>, hidesSharedBackground: true }
          : { type: 'custom' as const, element: <T weight="extrabold" size={30} style={{ letterSpacing: -0.9 }} numberOfLines={1}>{title}</T>, hidesSharedBackground: true },
      ],
      unstable_headerRightItems: items?.length
        ? () => items.map((i) => (i.text
          ? { type: 'button' as const, label: i.label, onPress: i.onPress, variant: 'plain' as const }
          : { type: 'button' as const, label: i.label, icon: { type: 'sfSymbol' as const, name: i.sf }, onPress: i.onPress, variant: i.prominent ? ('prominent' as const) : ('plain' as const) }))
        : () => [],
    };
    return (
      <>
        <Stack.Screen options={options} />
        <SideSafe>
          <ScrollView scrollEnabled={scrollEnabled} {...guard} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
            style={{ flex: 1, backgroundColor: colors.bg }}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{ paddingTop: 4, paddingBottom: 24 }}
            refreshControl={refresh}
          >
            {omslagslys ? <Omslagslys /> : null}
            {children}
          </ScrollView>
        </SideSafe>
      </>
    );
  }

  if (NATIVE_TABS && hideHeader) {
    // Uten navigasjonslinje (Søk mens du skriver): tøm også knappene fra forrige visning,
    // ellers blir de liggende igjen som en «•••»-knapp. Det faste feltet står rett under statuslinjen.
    return (
      <>
        <Stack.Screen options={{ headerShown: false, title: '', unstable_headerLeftItems: () => [], unstable_headerRightItems: () => [] }} />
        <SideSafe>
          <View style={{ flex: 1, backgroundColor: colors.bg }}>
            {pinned && omslagslys ? <Omslagslys /> : null}
            {pinned ? <View style={{ paddingTop: sokTopp(insets.top, initialWindowMetrics?.insets.top ?? 24, PAD), paddingBottom: 6, backgroundColor: omslagslys ? 'transparent' : colors.bg, zIndex: 2 }}>{pinned}</View> : <View style={{ height: insets.top }} />}
            <Rulleflate scrollEnabled={scrollEnabled} {...guard} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
              style={{ flex: 1 }}
              contentInsetAdjustmentBehavior="never"
              contentContainerStyle={{ paddingBottom: insets.bottom + (PAD ? 110 : 120) }}
              keyboardDismissMode="on-drag"
              refreshControl={refresh}
            >
              {omslagslys && !pinned ? <Omslagslys /> : null}
              {children}
            </Rulleflate>
          </View>
        </SideSafe>
      </>
    );
  }

  if (NATIVE_TABS) {
    // Som NavigationStack + .navigationTitle + .toolbar + .searchable i SwiftUI.
    const options = {
      // Album, spillelister og artister: fargen og bildet går helt opp bak glassknappene,
      // uten linjens egen bakgrunn, uskarphet eller kant-effekt.
      ...(bleed
        ? {
            headerTransparent: true,
            headerStyle: { backgroundColor: 'transparent' },
            headerShadowVisible: false,
            scrollEdgeEffects: { top: 'hidden' as const },
          }
        : {}),
      headerShown: !hideHeader,
      title: brand ? '' : title ?? '',
      headerLargeTitle: !brand && Boolean(title),
      // Logoen står fritt (uten glass bak); knappene til høyre får mørkt glass som systemknappene.
      unstable_headerLeftItems: brand ? () => [{ type: 'custom' as const, element: <Brand />, hidesSharedBackground: true }] : undefined,
      unstable_headerRightItems: brand
        ? () => [{ type: 'custom' as const, element: <Glass interactive radius={22} tint={colors.lys ? 'rgba(255,255,255,0.78)' : 'rgba(28,28,28,0.55)'} style={s.actionsGlass}><TopActions /></Glass>, hidesSharedBackground: true }]
        : items?.length
        ? () => items.map((i) => ({ type: 'button' as const, label: i.label, icon: { type: 'sfSymbol' as const, name: i.sf }, onPress: i.onPress, variant: i.prominent ? ('prominent' as const) : ('plain' as const) }))
        : undefined,
      headerRight: brand ? undefined : !items?.length && actions ? () => <View style={{ flexDirection: 'row' }}>{actions}</View> : undefined,
      headerSearchBarOptions: search
        ? { placeholder: search.placeholder, onChangeText: (e: { nativeEvent: { text: string } }) => search.onChange(e.nativeEvent.text), hideWhenScrolling: false, tintColor: colors.accent, textColor: colors.text }
        : undefined,
    };
    return (
      <>
        <Stack.Screen options={options} />
        <SideSafe bleed={bleed && scroll}>
        {scroll ? (
          <ScrollView scrollEnabled={scrollEnabled} {...guard} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: colors.bg }} contentInsetAdjustmentBehavior={bleed ? 'never' : 'automatic'} contentContainerStyle={{ paddingBottom: bleed ? insets.bottom + 110 : PAD ? 110 : 24, ...(bleed ? { paddingLeft: insets.left, paddingRight: insets.right } : null) }} refreshControl={refresh}>
            {omslagslys ? <Omslagslys /> : null}
            {brand && title ? <T weight="extrabold" size={28} style={s.brandTitle}>{title}</T> : null}
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 96, paddingBottom: insets.bottom + 90 }}>{children}</View>
        )}
        {/* Demp omslag under den flytende fanelinjen. Behold systemets glass og treffområder. */}
        {brand && !PAD && scroll && (
          <LinearGradient pointerEvents="none" colors={[colors.bg + '00', colors.bg + 'AE', colors.bg + 'E6']}
            locations={[0, 0.45, 1]} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 112 }} />
        )}
        </SideSafe>
      </>
    );
  }

  const inline = Boolean(title && !back && !brand);
  const gutter = wide ? (sidebarHidden ? Math.max(72, margin.total) : margin.total) : 16;
  const grouped = Platform.OS === 'android' && !!groupActions;
  const stackActions = grouped && winW < 350;
  const buttons = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: grouped ? 2 : 4 }}>
      {items?.map((i, index) => grouped && i.icon !== 'plus' ? (
        <Pressable key={i.label} accessibilityRole="button" accessibilityLabel={i.label} onPress={i.onPress}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lys ? colors.surface2 : '#2b292a',
            borderRadius: 5, ...(index === 0 && { borderTopLeftRadius: 22, borderBottomLeftRadius: 22 }),
            ...(items[index + 1]?.icon === 'plus' && { borderTopRightRadius: 22, borderBottomRightRadius: 22, marginRight: 6 }) }}>
          <Icon name={i.icon === 'star' ? 'starOutline' : i.icon} size={21} />
        </Pressable>
      ) : <Toppknapp key={i.label} icon={i.icon} label={i.label} onPress={i.onPress} />)}
      {actions}
    </View>
  );
  const header = hideHeader ? <View style={{ height: insets.top + 8 }} /> : inline ? (
    // Fanerøtter: stor tittel og knappene på samme linje.
    <View style={[s.header, { paddingTop: insets.top + (wide ? 18 : 10), paddingLeft: wide ? gutter : 16, paddingRight: grouped ? margin.total : wide ? margin.total - 8 : 8 }]}>
      <View style={[s.headerRow, { minHeight: 44 }, stackActions && { flexDirection: 'column', alignItems: 'flex-start', gap: 10 }]}>
        <T weight="extrabold" size={wide ? 34 : 30} style={{ flex: stackActions ? undefined : 1, letterSpacing: -0.9 }} adjustsFontSizeToFit={grouped} numberOfLines={1}>{title}</T>
        {buttons}
      </View>
    </View>
  ) : (
    <View style={[s.header, { paddingTop: insets.top + (wide ? (brand && !back ? 10 : 18) : 8), paddingLeft: wide ? (back ? Math.max(8, gutter - 12) : gutter - 8) : 8, paddingRight: wide ? margin.total - 8 : 8 }]}>
      {/* Bred skjerm med Hjem: linja er tom (logoen står i topplinja), så tittelen flyttes opp på høyde med «Bibliotek». */}
      {brandInShell && brand && !back && !items?.length && !actions ? null : <View style={s.headerRow}>
        {back ? <Toppknapp icon="back" label="Tilbake" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} /> : <View style={{ width: wide ? 0 : 8 }} />}
        {brand && !brandInShell ? <Brand /> : null}
        <View style={{ flex: 1 }} />
        {brand && !brandInShell ? <TopActions /> : null}
        {buttons}
      </View>}
      {title ? (
        <T weight="extrabold" size={brand ? (wide ? 30 : 26) : wide ? 34 : 30} style={{ letterSpacing: -0.9, paddingHorizontal: 8 }}>{title}</T>
      ) : null}
    </View>
  );
  if (!scroll) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg, paddingBottom: bottomInset }}>
        {header}
        {children}
      </View>
    );
  }
  return (
    <Rulleflate ref={guard.ref} scrollEnabled={scrollEnabled} onScroll={noteScroll} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: 24 + bottomInset + kbAndroid }}
      scrollIndicatorInsets={{ bottom: bottomInset }}
      refreshControl={refresh}
    >
      {omslagslys ? <Omslagslys /> : null}
      {header}
      <View style={fill}>{children}</View>
    </Rulleflate>
  );
}

// iPad: plass til minispilleren som flyter nederst.
const PAD = Platform.OS === 'ios' && Platform.isPad;

const s = StyleSheet.create({
  actionsGlass: { height: 44, paddingHorizontal: 12, justifyContent: 'center' },
  header: { paddingRight: 8, paddingBottom: 6 },
  headerRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 4 },
  inlineHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 16, paddingRight: 12, paddingBottom: 10 },
  floatBar: { position: 'absolute', left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  brandTitle: { letterSpacing: -0.8, paddingHorizontal: 16, paddingTop: 4, paddingBottom: 4 },
});

/**
 * iPad: når sidemenyen er åpen, gir iOS skjermen et «trygt område» til venstre for den.
 * Innholdet holder seg innenfor, så ingenting havner bak sidemenyen (som i Apple Music).
 */
function SideSafe({ children, bleed }: { children: ReactNode; bleed?: boolean }) {
  const colors = useFarger();
  // Sider med omslagsfarge helt ut (album, spillelister, podkaster): kantene skal ha fargen, så marginene
  // legges på innholdet i stedet (ellers vises en stripe i bakgrunnsfargen langs sidene på iPad).
  // Samme visningstype som ellers (SafeAreaView), bare uten sidekanter: en vanlig View her flyttet
  // navigasjonslinja (tilbakeknappen) ned under fanelinja på iPad.
  if (bleed) return <SafeAreaView edges={[]} mode="padding" style={{ flex: 1, backgroundColor: colors.bg }}>{children}</SafeAreaView>;
  return (
    <SafeAreaView edges={['left', 'right']} mode="padding" style={{ flex: 1, backgroundColor: colors.bg }}>
      {children}
    </SafeAreaView>
  );
}
