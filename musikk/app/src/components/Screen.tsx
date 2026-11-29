import { useCallback, useEffect, useRef, type ComponentRef, type ReactElement, type ReactNode } from 'react';
import { useKeyboardHeight } from '../useKeyboardHeight';
import { AppState, Platform, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Stack, router, useFocusEffect } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets, initialWindowMetrics } from 'react-native-safe-area-context';
import type { SFSymbol } from 'sf-symbols-typescript';
import { useIsWide } from '../hooks';
import { NATIVE_TABS } from '../nav';
import { colors } from '../theme';
import type { IconName } from './Icon';
import { IconButton, T, noteScroll } from './ui';
import { useBottomInset, useSidebarHidden } from './Shell';
import { Brand, TopActions } from './TopBar';
import { Glass } from './Glass';

/** En knapp i navigasjonslinjen: SF Symbol på iOS (glass fra systemet), vårt eget ikon ellers. */
export type HeaderItem = { label: string; icon: IconName; sf: SFSymbol; onPress: () => void; prominent?: boolean; /** Bare tekst (f.eks. «Avbryt»). */ text?: boolean };

/** Søkefelt: på iOS systemets `.searchable`-felt (i fanelinjen på iOS 26), ellers ingenting her. */
export type HeaderSearch = { placeholder: string; onChange: (text: string) => void };

type ScrollEv = NativeSyntheticEvent<NativeScrollEvent>;

/**
 * iOS: når du bytter fane eller kommer tilbake til appen, regner systemet ut navigasjonslinjens høyde på nytt
 * og flytter innholdet et stykke ned. Sto du øverst, legger vi deg øverst igjen.
 */
function useTopGuard() {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const atTop = useRef(true);
  const insetTop = useRef<number | null>(null);
  const dragging = useRef(false);
  const guardUntil = useRef(0);
  const toTop = useCallback(() => {
    if (insetTop.current != null) ref.current?.scrollTo({ y: -insetTop.current, animated: false });
  }, []);
  const arm = useCallback(() => {
    if (!atTop.current) return;
    guardUntil.current = Date.now() + 1500;
    requestAnimationFrame(toTop);
    setTimeout(toTop, 150);
    setTimeout(toTop, 450);
  }, [toTop]);
  useFocusEffect(arm);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') arm(); });
    return () => sub.remove();
  }, [arm]);
  const settle = (e: ScrollEv) => {
    const { contentOffset, contentInset } = e.nativeEvent;
    atTop.current = contentOffset.y <= -contentInset.top + 12;
  };
  return {
    ref,
    onScroll: (e: ScrollEv) => {
      noteScroll();
      const { contentOffset, contentInset } = e.nativeEvent;
      insetTop.current = contentInset.top;
      // Systemet flyttet oss uten at du rullet: tilbake til toppen.
      if (!dragging.current && atTop.current && Date.now() < guardUntil.current && contentOffset.y > -contentInset.top + 1) toTop();
    },
    onScrollBeginDrag: () => { dragging.current = true; guardUntil.current = 0; },
    onScrollEndDrag: (e: ScrollEv) => { dragging.current = false; settle(e); },
    onMomentumScrollEnd: settle,
  };
}

/** Felles side: stor tittel, valgfri tilbakeknapp og handlinger, rullbart innhold. */
export function Screen({
  title, back, actions, items, search, brand, bleed, children, onRefresh, refreshing = false, scroll = true, hideHeader = false, headerField, pinned,
}: {
  title?: string;
  /** Hjem: logo til venstre og varsler/Recap/profil til høyre (som YT Music). */
  brand?: boolean;
  /** Innholdet starter helt øverst, under en gjennomsiktig navigasjonslinje (album, spillelister, artister). */
  bleed?: boolean;
  back?: boolean;
  actions?: ReactNode;
  items?: HeaderItem[];
  search?: HeaderSearch;
  children: ReactNode;
  onRefresh?: () => void;
  refreshing?: boolean;
  scroll?: boolean;
  /** Skjul navigasjonslinjen helt (Søk mens du skriver: feltet ligger rett under statuslinjen). */
  hideHeader?: boolean;
  /** iOS: et felt (søkefeltet) i navigasjonslinjen i stedet for tittelen. */
  headerField?: ReactElement;
  /** iOS: ligger fast øverst (under statuslinjen) over det som rulles, f.eks. søkefeltet mens du skriver. */
  pinned?: ReactElement;
}) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const wide = useIsWide();
  const sidebarHidden = useSidebarHidden();
  const bottomInset = useBottomInset();
  // Android: plass til tastaturet under feltene (iOS ordner det selv med automaticallyAdjustKeyboardInsets).
  const kbAndroid = useKeyboardHeight();
  const guard = useTopGuard();
  const refresh = onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} /> : undefined;

  if (bleed) {
    // Album, spillelister, artister og topplister: innholdet (farge/bilde) går helt til toppen.
    // Systemets navigasjonslinje skjules her og erstattes av egne glassknapper; sveip tilbake virker fortsatt.
    return (
      <View style={{ flex: 1, backgroundColor: colors.bg }}>
        {NATIVE_TABS ? <Stack.Screen options={{ headerShown: false }} /> : null}
        <ScrollView onScroll={noteScroll} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          contentInsetAdjustmentBehavior="never"
          contentContainerStyle={{ paddingBottom: (NATIVE_TABS ? insets.bottom + 110 : 24) + bottomInset }}
          scrollIndicatorInsets={{ bottom: bottomInset }}
          refreshControl={refresh}
        >
          <View style={wide ? { maxWidth: 1200, width: '100%', alignSelf: 'center' } : undefined}>{children}</View>
        </ScrollView>
        {/* iPad: på samme linje som fanelinja øverst (som Musikk-appen), ikke under den. */}
        <View style={[s.floatBar, { top: PAD && NATIVE_TABS ? (initialWindowMetrics?.insets.top ?? 24) + 6 : insets.top + 6 }]} pointerEvents="box-none">
          {back ? (
            <Glass interactive radius={22} style={{ width: 44, height: 44 }}>
              <IconButton icon="back" label="Tilbake" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} style={{ flex: 1 }} />
            </Glass>
          ) : <View />}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {items?.map((i) => (
              <Glass key={i.label} interactive radius={22} style={{ width: 44, height: 44 }}>
                <IconButton icon={i.icon} label={i.label} onPress={i.onPress} style={{ flex: 1 }} />
              </Glass>
            ))}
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
          ? { type: 'custom' as const, element: <View style={{ width: Math.min(winW - (items?.length ? 120 : 40), 680) }}>{headerField}</View>, hidesSharedBackground: true }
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
          <ScrollView {...guard} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
            style={{ flex: 1, backgroundColor: colors.bg }}
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{ paddingTop: 4, paddingBottom: 24 }}
            refreshControl={refresh}
          >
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
            {pinned ? <View style={{ paddingTop: insets.top + 6, paddingBottom: 6, backgroundColor: colors.bg, zIndex: 2 }}>{pinned}</View> : <View style={{ height: insets.top }} />}
            <ScrollView {...guard} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
              style={{ flex: 1 }}
              contentInsetAdjustmentBehavior="never"
              contentContainerStyle={{ paddingBottom: insets.bottom + (PAD ? 110 : 120) }}
              keyboardDismissMode="on-drag"
              refreshControl={refresh}
            >
              {children}
            </ScrollView>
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
        ? () => [{ type: 'custom' as const, element: <Glass interactive radius={22} tint="rgba(28,28,32,0.55)" style={s.actionsGlass}><TopActions /></Glass>, hidesSharedBackground: true }]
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
          <ScrollView {...guard} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: colors.bg }} contentInsetAdjustmentBehavior={bleed ? 'never' : 'automatic'} contentContainerStyle={{ paddingBottom: bleed ? insets.bottom + 110 : PAD ? 110 : 24, ...(bleed ? { paddingLeft: insets.left, paddingRight: insets.right } : null) }} refreshControl={refresh}>
            {brand && title ? <T weight="extrabold" size={28} style={s.brandTitle}>{title}</T> : null}
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1, backgroundColor: colors.bg, paddingTop: insets.top + 96, paddingBottom: insets.bottom + 90 }}>{children}</View>
        )}
        </SideSafe>
      </>
    );
  }

  const inline = Boolean(title && !back && !brand);
  const gutter = wide && sidebarHidden ? 72 : 16;
  const buttons = (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {items?.map((i) => <IconButton key={i.label} icon={i.icon} label={i.label} onPress={i.onPress} />)}
      {actions}
    </View>
  );
  const header = hideHeader ? <View style={{ height: insets.top + 8 }} /> : inline ? (
    // Fanerøtter: stor tittel og knappene på samme linje.
    <View style={[s.header, { paddingTop: insets.top + (wide ? 18 : 10), paddingLeft: wide ? gutter : 16, paddingRight: 8 }]}>
      <View style={[s.headerRow, { minHeight: 44 }]}>
        <T weight="extrabold" size={wide ? 34 : 30} style={{ flex: 1, letterSpacing: -0.9 }} numberOfLines={1}>{title}</T>
        {buttons}
      </View>
    </View>
  ) : (
    <View style={[s.header, { paddingTop: insets.top + (wide ? (brand && !back ? 10 : 18) : 8), paddingLeft: wide && !back ? gutter - 8 : 8 }]}>
      {/* Bred skjerm med Hjem: linja er tom (logoen står i topplinja), så tittelen flyttes opp på høyde med «Bibliotek». */}
      {wide && brand && !back && !items?.length && !actions ? null : <View style={s.headerRow}>
        {back ? <IconButton icon="back" label="Tilbake" onPress={() => (router.canGoBack() ? router.back() : router.navigate('/'))} /> : <View style={{ width: wide ? 0 : 8 }} />}
        {brand && !wide ? <Brand /> : null}
        <View style={{ flex: 1 }} />
        {brand && !wide ? <TopActions /> : null}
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
    <ScrollView onScroll={noteScroll} scrollEventThrottle={50} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={{ paddingBottom: 24 + bottomInset + kbAndroid }}
      scrollIndicatorInsets={{ bottom: bottomInset }}
      refreshControl={refresh}
    >
      {header}
      <View style={wide ? { maxWidth: 1200, width: '100%', alignSelf: 'center' } : undefined}>{children}</View>
    </ScrollView>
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
