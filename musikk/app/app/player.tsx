import { nettspillerLayout, koOvergang, podkastOmslag } from '../src/brettLayout';
import { lukkSpiller, slippSpiller, sveipNed } from '../src/lukkSpiller';
import { SIDEBAR_SPACE, useSidebarOpen } from '../src/components/Shell';
import { ArtistAlbum } from '../src/components/ArtistAlbum';
import { Marquee } from '../src/components/Marquee';
import { gestureEnd, success, tap, toggleFeedback } from '../src/haptics';
import { DUR, FJAER, KURVE, NATIVE, fart, fjaer, useReduceMotion } from '../src/motion';
import { Ko } from '../src/components/Ko';
import { AppleBar } from '../src/components/AppleBar';
import { shareItem } from '../src/share';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Modal, PanResponder, Platform, ScrollView, Share, StyleSheet, View, useWindowDimensions, type GestureResponderEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Pressable } from '../src/components/Trykk';
import { GlassRipple } from '../src/components/GlassRipple';
import { useSystemVolume } from '../modules/klang-airplay';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { offline } from '../src/offline';
import { api } from '../src/api';
import { formatDuration, useQuery } from '../src/hooks';
import { fraSpiller } from '../src/nav';
import { artistPath } from '../src/podcast';
import { usePodcastVideo } from '../src/video/usePodcastVideo';
import { openAddToPlaylist } from '../src/addToPlaylist';
import { player, usePlayer, usePlayerValue } from '../src/player';
import { adLabel, cancelMark, mark, notAd, setAuto, skip, undoSkip, useAdSkip } from '../src/adskip';
import { Glass, GlassGroup } from '../src/components/Glass';
import { Icon, type IconName } from '../src/components/Icon';
import { OutputBanner, OutputButton } from '../src/components/Outputs';
import { PlayerBar, Slider } from '../src/components/PlayerBar';
import { NATIVE_TABS } from '../src/nav';
import type { Track } from '../src/types';
import { MenuHost } from '../src/components/Menu';
import { RadioSpiller } from '../src/components/RadioSpiller';
import { BookBar, chapterMenu, rateMenu } from '../src/components/BookControls';
import { menuProps, trackMenu } from '../src/components/media';
import { Button, Cover, SourceBadge, T, Loading } from '../src/components/ui';
import { colors, placeholderColor } from '../src/theme';

// Spilleren over hele skjermen. En blanding av YT Music (handlingsknapper i rad, tittel med pil til albumet)
// og Spotify (bakgrunn i omslagets farger, hake for favoritt, kø under spilleren).

// Åpne/lukke som Apple Music: spilleren vokser opp av minispilleren nederst og krymper ned i den igjen,
// og fortsetter rett fra der fingeren slapp når du drar den ned. Felles for alle variantene.
/** close: med farten fra fingeren når spilleren ble dratt ned (px/ms). */
type SheetApi = { drag: Animated.Value; close: (fraDra?: { vy: number }) => void };
const SheetCtx = createContext<SheetApi>({ drag: new Animated.Value(0), close: () => lukkSpiller(router) });
const useSheet = () => useContext(SheetCtx);

/** Hvor minispilleren ligger (midtpunkt og størrelse), så spilleren kan krympe rett ned i den. */
function barRect(width: number, height: number, bottom: number) {
  if (Platform.OS === 'ios' && Platform.isPad) {
    const w = Math.min(Math.max(width * 0.58, 600), 820, width - 40);
    return { w, cy: height - (Math.max(bottom, 12) + 8) - 31 };
  }
  // iPhone: systemets minispiller-kapsel rett over fanelinjen.
  return { w: width - 32, cy: height - bottom - 82 };
}

const SPRING = { damping: 32, stiffness: 300, mass: 1, overshootClamping: true, restDisplacementThreshold: 0.5, restSpeedThreshold: 0.5, useNativeDriver: true } as const;

// Android kan overta rullingen før PanResponder rekker å se et raskt sveip.
// Gjenkjenn derfor nedtrekket direkte i Android, kun i stående spiller.
function SpillerSveip({ aktiv, children }: { aktiv: boolean; children: ReactNode }) {
  const { GestureHandlerRootView, GestureDetector, Gesture } =
    require('react-native-gesture-handler') as typeof import('react-native-gesture-handler');
  const { drag, close } = useSheet();
  const { height } = useWindowDimensions();
  const ned = useMemo(() => Gesture.Pan()
    .enabled(aktiv)
    .maxPointers(1)
    .activeOffsetY(12)
    .failOffsetY(-8)
    .failOffsetX([-12, 12])
    .runOnJS(true)
    .onUpdate(e => drag.setValue(Math.max(0, e.translationY)))
    .onEnd((e, fullfort) => {
      // Gesture Handler måler fart per sekund, slippSpiller bruker millisekunder.
      const vy = e.velocityY / 1000;
      if (fullfort && slippSpiller(e.translationY, vy, height)) { gestureEnd(); close({ vy }); }
      else fjaer(drag, 0, fullfort ? fart(vy) : 0).start();
    }), [aktiv, drag, close, height, Gesture]);
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <GestureDetector gesture={ned}>
        <View collapsable={false} style={{ flex: 1 }}>{children}</View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

function Sheet({ children }: { children: ReactNode }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drag = useRef(new Animated.Value(0)).current;
  // 1 = krympet ned i minispilleren, 0 = åpen.
  const p = useRef(new Animated.Value(NATIVE_TABS ? 1 : 0)).current;
  const closing = useRef(false);
  // «Reduser bevegelse»: spilleren toner inn og ut i stedet for å vokse ut av minispilleren.
  const rolig = useReduceMotion();
  useEffect(() => {
    if (!NATIVE_TABS) return;
    if (rolig) Animated.timing(p, { toValue: 0, duration: DUR.middels, easing: KURVE.inn, useNativeDriver: NATIVE }).start();
    else Animated.spring(p, { ...SPRING, toValue: 0, damping: 30, stiffness: 260 }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p]);
  const close = useCallback((fraDra?: { vy: number }) => {
    if (closing.current) return;
    closing.current = true;
    // Åpnet direkte (ny sideinnlasting på web, eller lenke): ingen side å gå tilbake til, så gå til forsiden.
    const tilbake = () => { closing.current = false; lukkSpiller(router); };
    if (!NATIVE_TABS) {
      // Android og web: dratt ned? Fortsett ned fra der fingeren slapp, med samme fart, og lukk så.
      if (fraDra && !rolig) fjaer(drag, height, fart(Math.max(fraDra.vy, 0.5)), { ...FJAER.slipp, damping: 40 }).start(() => tilbake());
      else tilbake();
      return;
    }
    if (rolig) {
      Animated.timing(p, { toValue: 1, duration: Math.round(DUR.middels * 0.7), easing: KURVE.ut, useNativeDriver: NATIVE }).start(() => tilbake());
      return;
    }
    Animated.parallel([
      Animated.spring(p, { ...SPRING, toValue: 1, velocity: fraDra ? Math.max(0, fraDra.vy) * 1000 / Math.max(1, height) : 0 }),
      Animated.spring(drag, { ...SPRING, toValue: 0 }),
    ]).start(() => tilbake());
  }, [p, drag, height, rolig]);
  const api = useMemo(() => ({ drag, close }), [drag, close]);
  // Android og web: spilleren følger fingeren når du drar den ned (før lå den stille til du slapp).
  if (!NATIVE_TABS) {
    return (
      <SheetCtx.Provider value={api}>
        <Animated.View style={{ flex: 1, transform: [{ translateY: drag }] }}>{children}</Animated.View>
      </SheetCtx.Provider>
    );
  }

  const bar = barRect(width, height, insets.bottom);
  const scale = bar.w / width;
  const ty = bar.cy - height / 2;
  const radius = Animated.add(
    drag.interpolate({ inputRange: [0, 90], outputRange: [0, 32], extrapolate: 'clamp' }),
    p.interpolate({ inputRange: [0, 0.3], outputRange: [0, 32], extrapolate: 'clamp' }),
  ).interpolate({ inputRange: [0, 32, 64], outputRange: [0, 32, 32] });
  return (
    <SheetCtx.Provider value={api}>
      <Animated.View style={{
        flex: 1, overflow: 'hidden', borderRadius: radius,
        opacity: p.interpolate({ inputRange: [0, 0.45, 1], outputRange: rolig ? [1, 0.55, 0] : [1, 0.85, 0] }),
        transform: rolig ? [{ translateY: drag }] : [
          { translateY: Animated.add(drag, p.interpolate({ inputRange: [0, 1], outputRange: [0, ty] })) },
          { scale: p.interpolate({ inputRange: [0, 1], outputRange: [1, scale] }) },
          { scale: drag.interpolate({ inputRange: [0, 400], outputRange: [1, 0.9], extrapolate: 'clamp' }) },
        ],
      }}>
        {children}
      </Animated.View>
    </SheetCtx.Provider>
  );
}

/** Omslaget krymper litt når musikken pauses og vokser når den spiller (med fjær, ikke et hopp). */
function Omslagsbevegelse({ playing, children }: { playing: boolean; children: ReactNode }) {
  const scale = useRef(new Animated.Value(playing ? 1 : 0.94)).current;
  const rolig = useReduceMotion();
  useEffect(() => {
    const toValue = playing ? 1 : 0.94;
    if (rolig) {
      scale.setValue(toValue);
      return;
    }
    // Fellesfjærens pikselgrense på 0,5 er større enn hele skalaendringen på 0,06.
    const anim = Platform.OS === 'android'
      ? Animated.spring(scale, { ...FJAER.ark, toValue, useNativeDriver: true,
          restDisplacementThreshold: 0.0005, restSpeedThreshold: 0.005 })
      : fjaer(scale, toValue, 0, FJAER.ark);
    anim.start();
    return () => anim.stop();
  }, [playing, rolig, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>{children}</Animated.View>;
}

function AndroidOmslag({ playing, children }: { playing: boolean; children: ReactNode }) {
  return Platform.OS === 'android' ? <Omslagsbevegelse playing={playing}>{children}</Omslagsbevegelse> : <>{children}</>;
}

function PusteOmslag({ t, size, playing }: { t: Track; size: number; playing: boolean }) {
  return (
    <Omslagsbevegelse playing={playing}>
      <GlassRipple size={size} rounded={14} playing={playing} onToggle={() => void player.toggle()}>
        <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={size} rounded={14} style={s.cover} />
      </GlassRipple>
    </Omslagsbevegelse>
  );
}

export default function PlayerScreen() {
  const radio = usePlayerValue((st) => st.queue[st.index]?.radio ?? null);
  return <Sheet>{radio ? <RadioBody k={radio} /> : <PlayerBody />}</Sheet>;
}

/** Radio har egen spiller: DIREKTE, «spilles nå», rom og sovetimer (ingen tidslinje eller kø). */
function RadioBody({ k }: { k: import('../src/radioTypes').RadioKanal }) {
  const { close } = useSheet();
  return <RadioSpiller k={k} onClose={() => close()} />;
}

function SpillerRad({ t, playing, tilbake, label, ko = false }: { ko?: boolean; t: Track; playing: boolean; tilbake: () => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 12 }}>
      <Pressable onPress={tilbake} {...menuProps(t, fraSpiller)} accessibilityRole="button" accessibilityLabel={label}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={48} rounded={6} />
        <View style={{ flex: 1 }}>
          <T weight="bold" size={15} numberOfLines={1}>{t.title}</T>
          <T color={colors.textDim} size={14} numberOfLines={1}>{t.artist}</T>
        </View>
      </Pressable>
      {ko && <OutputButton size={22} />}
      {ko && Platform.OS === 'android' ? (
        <Pressable onPress={() => void player.toggle()} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Spill av'}
          style={({ pressed }) => ({ width: 48, height: 48, borderRadius: pressed ? 22 : 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent })}>
          <Icon name={playing ? 'pause' : 'play'} size={24} color="#390B05" />
        </Pressable>
      ) : (
          <RoundButton icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Spill av'} onPress={() => void player.toggle()} />
      )}
      {!ko && <RoundButton icon="chevronDown" label={label} onPress={tilbake} />}
    </View>
  );
}

function PlayerBody() {
  const st = usePlayer();
  const t = st.queue[st.index];
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const scroll = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const want = useLocalSearchParams<{ side?: string }>().side;
  const [visTekst, settVisTekst] = useState(want === 'lyrics');
  const rolig = useReduceMotion();
  useEffect(() => { if (!t || t.podcast || t.book) settVisTekst(false); }, [t]);
  const wide = width >= 900;
  const [kontrollHoyde, settKontrollHoyde] = useState(0);
  const podkast = Platform.OS === 'ios' && !wide && height > width && !!t?.podcast;
  const maksOmslag = Math.min(width - 48, height * 0.44, 560);
  // Toppknapper (44) og innvendig luft (6 + 12). Mål på nytt når hopp-raden endres.
  const plass = height - insets.top - insets.bottom - 44 - 6 - 12;
  const coverSize = podkast ? podkastOmslag(maksOmslag, plass, kontrollHoyde) : maksOmslag;

  // Dra nedover på toppen eller omslaget for å lukke (som i Spotify og YT Music).
  // Dra ned for å lukke: siden følger fingeren når du står øverst, og lukkes om du drar langt eller fort nok.
  const { drag, close } = useSheet();
  const atTop = useRef(true);
  const [vedToppen, setVedToppen] = useState(true);
  const [iKo, settIKo] = useState(false);
  const rulling = useRef(new Animated.Value(0)).current;
  const [omslagY, settOmslagY] = useState(0);
  const [toppHoyde, settToppHoyde] = useState(44);
  const [spillerHoyde, settSpillerHoyde] = useState(0);
  const [mini, settMini] = useState(false);
  // Mens en sang i køen dras, ruller ikke siden.
  const [drar, setDrar] = useState(false);
  const [scrollLaas, setScrollLaas] = useState(false);
  const android = Platform.OS === 'android';
  const mobil = android || (Platform.OS === 'ios' && !Platform.isPad);
  const radHoyde = insets.top + 64;
  const senterFraTopp = 6 + toppHoyde + omslagY + (podkast ? 12 : 18) + coverSize / 2;
  const { skille, koStopp, start, lengde, slutt, x, y: flyttY, skala } =
    koOvergang(width, height, spillerHoyde, coverSize, senterFraTopp, mobil ? radHoyde : 0);
  const tilSpiller = () => scroll.current?.scrollTo({ y: 0, animated: !rolig });
  const veksleKo = () => iKo ? tilSpiller() : scroll.current?.scrollTo({ y: koStopp, animated: !rolig });
  const pan = useMemo(
    () =>
      PanResponder.create({
        // Android: lavere terskel enn rullelistens egen (ca. 8 dp), ellers tar ScrollView bevegelsen før vi får den.
        onMoveShouldSetPanResponderCapture: (_e, g) => Platform.OS === 'android'
          ? sveipNed(g.dx, g.dy, atTop.current && !scrollLaas && g.numberActiveTouches === 1)
          : atTop.current && g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
        onPanResponderGrant: () => { if (Platform.OS === 'android') setDrar(true); },
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderMove: (_e, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          // Lukk når du har dratt langt nok, eller kastet den ned. Ellers fjærer den tilbake med farten fra fingeren.
          setDrar(false);
          if (Platform.OS === 'android' ? slippSpiller(g.dy, g.vy, height) : g.dy > 140 || (g.vy > 1.1 && g.dy > 24)) { gestureEnd(); close({ vy: g.vy }); }
          else fjaer(drag, 0, fart(g.vy)).start();
        },
        onPanResponderTerminate: () => { setDrar(false); fjaer(drag, 0).start(); },
      }),
    [drag, height, close, scrollLaas],
  );
  const video = usePodcastVideo(t);
  const openVideo = () => { router.back(); setTimeout(() => router.push('/video'), 250); };

  if (t && wide && !NATIVE_TABS) return <WidePlayer pan={pan} />;
  // I liggende iPad-vinduer skal køen bli stående, også etter rotasjon.
  const fastKo = Platform.OS === 'ios' && Platform.isPad && width > height;
  if (t && NATIVE_TABS && (wide || fastKo)) return <PadPlayer fastKo={fastKo} />;
  // Telefon på tvers: kinomodus med stort omslag.
  if (t && Platform.OS !== 'web' && width > height && !(Platform.OS === 'ios' && Platform.isPad)) return <CinemaPlayer pan={pan} />;

  if (!t) {
    // Etter en ny sideinnlasting (eller når appen er startet på nytt) er køen fra forrige gang lagret: tilby å fortsette.
    const r = st.resumable;
    return (
      <View {...pan.panHandlers} style={[s.root, { paddingTop: insets.top + 12, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24 }]}>
        {r ? (
          <>
            {r.coverId ? <Cover coverId={r.coverId} seed={r.title} size={160} rounded={12} /> : null}
            <T color={colors.textDim}>Du hørte på</T>
            <T weight="bold" size={18} numberOfLines={2} style={{ textAlign: 'center' }}>{r.title}</T>
            <T color={colors.textDim} numberOfLines={1}>{r.artist}{r.positionSec > 3 ? ` · ${formatDuration(r.positionSec * 1000)}` : ''}</T>
            <Button title="Fortsett der du slapp" icon="play" onPress={() => void player.resume()} style={{ marginTop: 8, maxWidth: 420 }} />
          </>
        ) : (
          <T color={colors.textDim}>Ingenting spilles nå.</T>
        )}
        <RoundButton icon="chevronDown" label="Lukk" onPress={() => close()} />
      </View>
    );
  }

  const cover = t.coverId ? api.coverUrl(t.coverId, 600) : undefined;
  const toggleStar = () => { success(); api.star(t, !t.starred).then(() => player.setStarred(t.id, !t.starred)).catch(() => undefined); };
  const artistLink = artistPath(t);
  const openArtist = () => artistLink && fraSpiller(artistLink);
  // For podkaster er «albumet» selve podkasten.
  const openAlbum = () => (t.podcast || t.book ? openArtist() : t.albumId && fraSpiller(`/album/${encodeURIComponent(t.albumId)}`));
  const share = () => shareItem(t.podcast ? { kind: 'episode', title: t.title, artist: t.artist, image: t.coverId } : { kind: 'track', title: t.title, artist: t.artist, coverId: t.coverId });
  const upNext = st.queue.slice(st.index + 1, st.index + 21);

  const overgang = (fra: number, til: number, fraY = start, stopp = slutt) =>
    rulling.interpolate({ inputRange: [fraY, stopp], outputRange: [fra, til], extrapolate: 'clamp' });
  const miniSynlig = overgang(0, 1, start + lengde * 0.88, slutt);
  const innhold = (
      <Animated.ScrollView ref={scroll} stickyHeaderIndices={mobil ? undefined : [1]} removeClippedSubviews={mobil ? false : undefined} scrollEnabled={!scrollLaas && !drar}
        snapToOffsets={mobil && !rolig ? [start, koStopp] : undefined} snapToStart={false} snapToEnd={false}
        overScrollMode="never" showsVerticalScrollIndicator={false} scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: rulling } } }], {
          useNativeDriver: Platform.OS !== 'web',
          listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
            const y = e.nativeEvent.contentOffset.y;
            if (android && atTop.current !== (y <= 2)) setVedToppen(y <= 2);
            atTop.current = y <= 2;
            const synlig = y > 60 && y + e.nativeEvent.layoutMeasurement.height > skille + 60;
            if (synlig !== iKo) settIKo(synlig);
            if (mobil && mini !== (y >= start + lengde * 0.94)) settMini(y >= start + lengde * 0.94);
          },
        })} bounces={false} contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}>
        {/* ----- Første skjermbilde: selve spilleren ----- */}
        <View onLayout={e => settSpillerHoyde(e.nativeEvent.layout.height)} style={{ minHeight: height, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12, paddingHorizontal: 24 }}>
          <View onLayout={e => settToppHoyde(e.nativeEvent.layout.height)}>
            <GlassGroup spacing={10} style={s.top}>
              <RoundButton portrait icon="chevronDown" label="Lukk spilleren" onPress={() => close()} />
              <Pressable onPress={openAlbum} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 8 }} accessibilityRole="link">
                <T size={11} weight="semibold" color="rgba(255,255,255,0.7)" style={{ letterSpacing: 0.6 }}>SPILLER FRA</T>
                <T size={14} weight="bold" numberOfLines={1}>{t.album ?? 'Biblioteket'}</T>
              </Pressable>
              <RoundButton portrait icon="more" label="Flere valg" onPress={() => trackMenu(t, { naviger: fraSpiller })} />
            </GlassGroup>
          </View>

          <View style={[{ flex: 1, justifyContent: 'center' }, wide && { flexDirection: 'row', alignItems: 'center', gap: 56 }]}>
            <Animated.View onLayout={e => settOmslagY(e.nativeEvent.layout.y)}
              style={[{ alignItems: 'center', paddingVertical: podkast ? 12 : 18 }, mobil && !rolig && {
                opacity: overgang(1, 0, start + lengde * 0.92, slutt),
                transform: [
                  { translateX: overgang(0, x) },
                  { translateY: overgang(0, flyttY) },
                  { scale: overgang(1, skala) },
                ],
              }]}>
              <PusteOmslag t={t} size={coverSize} playing={st.playing} />
            </Animated.View>

            <Animated.View style={[wide && { flex: 1, maxWidth: 560 }, mobil && !rolig && {
              // La kontrollene følge køen helt opp til den faste raden.
              opacity: overgang(1, 0, Math.max(start, koStopp - 120), koStopp),
            }]}
              onLayout={podkast ? e => settKontrollHoyde(Math.ceil(e.nativeEvent.layout.height)) : undefined}>
              {/* Tittel (YT: pil til albumet) og favoritt (Spotify: hake) */}
              <View style={s.titleRow}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Pressable onPress={openAlbum} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityRole="link" accessibilityLabel={`${t.title}, gå til ${t.book ? 'boka' : t.podcast ? 'podkasten' : 'albumet'}`}>
                    <Marquee weight="extrabold" size={26} style={{ letterSpacing: -0.6 }} containerStyle={{ flexShrink: 1, minWidth: 0 }}>{t.title}</Marquee>
                    {t.albumId || (t.podcast || t.book) ? <Icon name="chevronRight" size={20} color="rgba(255,255,255,0.75)" strokeWidth={2.6} /> : null}
                  </Pressable>
                  <Pressable onPress={openArtist} accessibilityRole="link" accessibilityLabel={`${t.artist}, gå til ${t.book ? 'boka' : t.podcast ? 'podkasten' : 'artisten'}`}>
                    <T size={17} color="rgba(255,255,255,0.72)" numberOfLines={1}>{t.artist}</T>
                  </Pressable>
                </View>
                {(t.podcast || t.book) ? null : (
                <Pressable onPress={toggleStar} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.starred ? 'Fjern fra favoritter' : 'Legg til i favoritter'}>
                  {t.starred ? (
                    <View style={s.saved}><Icon name="check" size={20} color={colors.bgDeep} strokeWidth={3} /></View>
                  ) : (
                    <Icon name="plusCircle" size={34} color={colors.text} strokeWidth={1.6} />
                  )}
                </Pressable>
                )}
              </View>

              {/* Handlinger i rad (YT Music) */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -24, marginTop: 18 - 20, marginBottom: -20 }} contentContainerStyle={{ paddingHorizontal: 24, paddingVertical: 20, gap: android ? 6 : 10 }}>
                {t.book ? (
                  <>
                    <Pill icon="list" label="Kapitler" onPress={chapterMenu} />
                    <Pill icon="waves" label="Hastighet" onPress={rateMenu} />
                    <Pill icon="book" label="Boka" onPress={openArtist} />
                  </>
                ) : (t.podcast || t.book) ? (
                  <>
                    {video ? <Pill icon="play" label="Video" tint={colors.gold} onPress={openVideo} /> : null}
                    <Pill icon="mic" label="Podkasten" onPress={openArtist} />
                    <AdPills />
                  </>
                ) : (
                  <>
                    <Pill icon="plus" label="Lagre" onPress={() => openAddToPlaylist(t)} />
                    <Pill icon="lyrics" label="Tekst" onPress={() => settVisTekst(true)} />
                  </>
                )}
                <Pill icon="queue" label="Kø" tint={iKo ? colors.gold : undefined} onPress={veksleKo} />
                {t.artistId && !(t.podcast || t.book) ? <Pill icon="person" label="Artist" onPress={openArtist} /> : null}
                <Pill icon="share" label="Del" onPress={share} />
              </ScrollView>

              <Scrubber />

              {/* Reklame: «Merk reklame» og «Auto-hopp» ligger i raden over. Her vises bare hopp, angre og markering mens de pågår. */}
              <AdSkipBar idle={false} />
              <BookBar />
              <Controls />

              {/* Bunnlinje (Spotify): kilde og kvalitet, del, kø */}
              <View style={s.bottomRow}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                  <SourceBadge sourceId={t.sourceId} />
                  <QualityText />
                </View>
                <OutputButton size={22} />
                <Pressable onPress={share} hitSlop={10} accessibilityRole="button" accessibilityLabel="Del"><Icon name="share" size={22} /></Pressable>
                <Pressable onPress={veksleKo} hitSlop={10} accessibilityRole="button" accessibilityLabel={iKo ? 'Lukk køen' : 'Kø'} accessibilityState={{ selected: iKo }}><Icon name="queue" size={22} color={iKo ? colors.gold : colors.text} /></Pressable>
              </View>
              <OutputBanner />
            </Animated.View>
          </View>
        </View>

        {/* Fest køtittelen rett under minispilleren uten å reservere plass under sveipet. */}
        <Animated.View style={mobil ? {
          zIndex: 10,
          transform: [{ translateY: rulling.interpolate({
            inputRange: [koStopp, koStopp + 1], outputRange: [0, 1], extrapolateLeft: 'clamp',
          }) }],
        } : { backgroundColor: colors.bgDeep, paddingTop: insets.top + 6 }}>
          {/* Når køen møter minispilleren, skal hjørnene vise samme flate som den. */}
          {mobil && !android && <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, {
            backgroundColor: colors.bgDeep,
            opacity: overgang(0, 1, koStopp - 18, koStopp),
          }]} />}
          {mobil ? (
            <Pressable onPress={tilSpiller} accessibilityRole="button" accessibilityLabel="Neste i kø, tilbake til spilleren"
              style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 14, backgroundColor: colors.surface, borderTopLeftRadius: android ? 0 : 18, borderTopRightRadius: android ? 0 : 18 }}>
              <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: colors.textFaint, alignSelf: 'center', marginBottom: 12 }} />
              <T weight="bold" size={19}>Neste i kø</T>
            </Pressable>
          ) : (
            <View style={{ paddingBottom: 10 }}>
              <SpillerRad t={t} playing={st.playing} tilbake={tilSpiller} label="Tilbake til spilleren" />
            </View>
          )}
        </Animated.View>
        <View style={{ maxWidth: android ? undefined : 720, width: '100%', alignSelf: 'center' }}>
          {mobil ? (
            <View style={{ paddingHorizontal: 16, backgroundColor: colors.surface, minHeight: Math.max(0, height - radHoyde) }}>
              <Pressable onPress={tilSpiller} {...menuProps(t, fraSpiller)} accessibilityRole="button" accessibilityLabel={`Spilles nå: ${t.title}. Tilbake til spilleren`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, marginHorizontal: -16, minHeight: 58, backgroundColor: colors.surface2 }}>
                <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={44} rounded={6} />
                <View style={{ flex: 1 }}>
                  <T weight="semibold" numberOfLines={1}>{t.title}</T>
                  <T size={13} color={colors.textDim} numberOfLines={1}>{t.artist}</T>
                </View>
                <Icon name={st.playing ? 'waves' : 'pause'} size={20} color={colors.accent} />
              </Pressable>
              <Ko fra={st.index + 1} spor={upNext} onScrollLock={setScrollLaas} />
            </View>
          ) : (
            <Glass radius={20} style={{ padding: 16 }}>
              <T weight="bold" size={19} style={{ marginBottom: 10 }}>Neste i kø</T>
              <Ko fra={st.index + 1} spor={upNext} onScrollLock={setScrollLaas} />
            </Glass>
          )}
        </View>
      </Animated.ScrollView>
  );
  return (
    <Animated.View {...(android ? {} : pan.panHandlers)} style={s.root}>
      {/* Bakgrunn: omslaget, kraftig uskarpt, med mørk toning nedover (Spotify-farger uten å regne ut farger). */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: placeholderColor(t.albumId ?? t.id) }]} />
      {cover ? <Image source={{ uri: cover }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.6 }] }]} blurRadius={Platform.OS === 'android' ? 25 : 90} contentFit="cover" transition={400} /> : null}
      <LinearGradient colors={[colors.bg + '40', colors.bg + '8C', colors.bg + 'EB']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />

      {android ? <SpillerSveip aktiv={vedToppen && !scrollLaas}>{innhold}</SpillerSveip> : innhold}
      {mobil && (
        <Animated.View pointerEvents={mini ? 'auto' : 'none'} accessibilityElementsHidden={!mini}
          importantForAccessibility={mini ? 'auto' : 'no-hide-descendants'}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, paddingTop: insets.top + 6,
            height: radHoyde, backgroundColor: colors.bgDeep, opacity: rolig ? (mini ? 1 : 0) : miniSynlig }}>
          <SpillerRad ko t={t} playing={st.playing} tilbake={tilSpiller} label="Tilbake til spilleren" />
        </Animated.View>
      )}
      {visTekst && !t.podcast && !t.book && (
        <Modal animationType={rolig ? 'none' : 'slide'} onRequestClose={() => settVisTekst(false)}>
          <View style={{ flex: 1, backgroundColor: colors.bgDeep, paddingTop: insets.top + 6, paddingBottom: insets.bottom + 12 }}>
            <SpillerRad t={t} playing={st.playing} tilbake={() => settVisTekst(false)} label="Lukk sangteksten" />
            <View style={{ flex: 1, paddingHorizontal: 22 }}><BigLyrics key={t.id} kompakt /></View>
          </View>
        </Modal>
      )}
      <MenuHost />
    </Animated.View>
  );
}

/**
 * En rad i køen (eller «Relatert») i den brede spilleren. Ligger utenfor WidePlayer med vilje: WidePlayer tegnes på
 * nytt to ganger i sekundet (tidslinjen). En komponent laget inne i den ble en ny type hver gang, så alle radene og
 * omslagene ble montert på nytt og tonet inn igjen. Det fikk siden til å blinke hele tiden på web.
 */
function WideRow({ x, onPress, current, playing }: { x: Track; onPress: () => void; current?: boolean; playing: boolean }) {
  return (
    <Pressable onPress={onPress} {...menuProps(x, fraSpiller)} style={(state) => [s.wRow, current && s.wRowOn, (state as { hovered?: boolean }).hovered && !current && { backgroundColor: 'rgba(255,255,255,0.06)' }]} accessibilityRole="button">
      <View>
        <Cover coverId={x.coverId} seed={x.albumId ?? x.id} size={44} rounded={4} />
        {current ? <View style={s.wNow}><Icon name={playing ? 'bars' : 'pause'} size={16} color={colors.text} /></View> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T weight="semibold" numberOfLines={1} color={current ? colors.accent : colors.text}>{x.title}</T>
        <T size={13} color="rgba(255,255,255,0.6)" numberOfLines={1}>{x.artist}</T>
      </View>
      <T size={12} color="rgba(255,255,255,0.6)">{formatDuration(x.durationMs)}</T>
    </Pressable>
  );
}

/**
 * Web og Mac (YT Music × Spotify): stort omslag til venstre, faner med Neste, Sangtekst og Relatert til høyre,
 * og den vanlige spillebaren nederst.
 */
function WidePlayer({ pan }: { pan: ReturnType<typeof PanResponder.create> }) {
  const { close } = useSheet();
  const st = usePlayer();
  const t = st.queue[st.index]!;
  const { width: winW, height } = useWindowDimensions();
  // Web: spilleren dekker bare innholdskortet; topplinja og sidemenyen (biblioteket) er synlige ved siden av.
  const web = Platform.OS === 'web';
  const sidebarOpen = useSidebarOpen();
  const left = web ? (sidebarOpen ? SIDEBAR_SPACE : 8) : 0;
  const width = winW - left - (web ? 8 : 0);
  const [tab, setTab] = useState<'neste' | 'tekst' | 'relatert'>('neste');
  const outer = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (!web) return;
    // Navigasjonen legger skjermen i flere lag som dekker hele vinduet. Slipp klikk gjennom dem
    // (opp til laget som ligger ved siden av resten av appen, `skjold-shell`), så topplinja og biblioteket kan brukes.
    const shell = document.getElementById('skjold-shell');
    let el = (outer.current as unknown as HTMLElement | null)?.parentElement ?? null;
    while (shell && el && el !== document.body) {
      el.style.pointerEvents = 'none';
      if (el.parentElement?.contains(shell)) break;
      el = el.parentElement;
    }
    // Siden under er gjort `inert` mens spilleren er åpen (navigasjonen gjør det for modaler). Slå det av.
    for (let a: HTMLElement | null = shell; a && a !== document.body && !a.contains(outer.current as unknown as Node); a = a.parentElement) {
      if (a.inert) a.inert = false;
    }
  }, [web]);
  const related = useQuery(() => api.mix(t), [t.id], tab === 'relatert' && !(t.podcast || t.book));
  const cover = t.coverId ? api.coverUrl(t.coverId, 600) : undefined;
  // Plass i høyden: vinduet minus topplinja (web), spillelinja (84) og tittel/artist under omslaget (~110).
  const room = height - (web ? 64 : 0) - 84 - 20 - 110 - (t?.podcast || t?.book ? 56 : 0);
  const layout = web ? nettspillerLayout(width, room) : {
    kant: 40, mellom: 48, ko: 460, omslag: Math.max(Math.min((width - 560) * 0.8, room, 640), 200),
  };
  const coverSize = layout.omslag;
  const kompakt = layout.ko < 375;
  const tabs = [
    { id: 'neste' as const, label: 'Neste' },
    ...(t.podcast || t.book ? [] : [{ id: 'tekst' as const, label: 'Sangtekst' }, { id: 'relatert' as const, label: 'Relatert' }]),
  ];
  return (
    // Web: spilleren er et kort der innholdet ellers står. Topplinja (logo, faner, søk) og biblioteket
    // til venstre er synlige og kan brukes, og spillelinja nederst går over hele bredden som ellers.
    <View ref={outer} pointerEvents="box-none" style={web ? { flex: 1 } : [s.root, { backgroundColor: colors.bgDeep }]}>
    <View style={[{ flex: 1, overflow: 'hidden' }, web && [{ backgroundColor: colors.bgDeep }, s.wSheet, { marginLeft: left }]]}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: placeholderColor(t.albumId ?? t.id), opacity: 0.35 }]} />
      {cover ? <Image source={{ uri: cover }} style={[StyleSheet.absoluteFill, { opacity: 0.45, transform: [{ scale: 1.4 }] }]} blurRadius={90} contentFit="cover" /> : null}
      <LinearGradient colors={[colors.bgDeep + '8C', colors.bgDeep + 'EB']} style={StyleSheet.absoluteFill} />

      <View style={{ flex: 1, flexDirection: 'row', paddingHorizontal: layout.kant, paddingTop: 20, gap: layout.mellom }}>
        <View {...(Platform.OS === 'android' ? pan.panHandlers : {})} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          {/* Web: lukkes med pila i spillelinja (eller ved å trykke på linja), så ingen egen knapp her. */}
          {web ? null : (
            <View style={{ position: 'absolute', top: 0, left: 0 }}>
              <RoundButton icon="chevronDown" label="Lukk spilleren" onPress={() => close()} />
            </View>
          )}
          {/* Trykk på omslaget: spill av / pause med glass-ripple fra trykkpunktet. */}
          <AndroidOmslag playing={st.playing}>
            <GlassRipple size={coverSize} rounded={12} playing={st.playing} onToggle={() => { tap(); void player.toggle(); }}>
              <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={coverSize} rounded={12} style={s.cover} />
            </GlassRipple>
          </AndroidOmslag>
          <View style={{ width: coverSize, marginTop: 22 }}>
            <Marquee weight="extrabold" size={coverSize < 260 ? 21 : 28} style={{ letterSpacing: -0.7 }}>{t.title}</Marquee>
            <ArtistAlbum t={t} sep=" · " size={17} color="rgba(255,255,255,0.7)" naviger={fraSpiller} />
            {t.podcast ? <View style={{ alignItems: 'flex-start', marginTop: 8 }}><AdSkipBar /></View> : null}
            {t.book ? <View style={{ alignItems: 'flex-start', marginTop: 8 }}><BookBar /></View> : null}
          </View>
        </View>

        <View style={{ width: layout.ko, paddingBottom: 12 }}>
          <View style={s.wTabs}>
            {tabs.map((x) => (
              <Pressable key={x.id} onPress={() => setTab(x.id)} style={[s.wTab, tab === x.id && s.wTabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === x.id }}>
                <T weight="bold" numberOfLines={1} size={kompakt ? 12 : 14} color={tab === x.id ? colors.text : 'rgba(255,255,255,0.55)'} style={{ letterSpacing: 0.6 }}>{x.label.toUpperCase()}</T>
              </Pressable>
            ))}
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: 12 }} showsVerticalScrollIndicator={false}>
            {tab === 'neste' ? (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
                  <View style={{ flex: 1 }}>
                    <T size={12} color="rgba(255,255,255,0.6)">Spiller fra</T>
                    <T weight="bold" size={15} numberOfLines={1}>{t.album ?? 'Køen din'}</T>
                  </View>
                  <Pressable onPress={() => openAddToPlaylist(t)} style={s.wSave} accessibilityRole="button">
                    <Icon name="plus" size={16} color={colors.bgDeep} />
                    <T weight="bold" size={13} color={colors.bgDeep}>Lagre</T>
                  </Pressable>
                </View>
                {st.queue.map((x, i) => (i < st.index - 2 ? null : <WideRow key={`${x.id}-${i}`} x={x} current={i === st.index} playing={st.playing} onPress={() => player.skipTo(i)} />))}
              </>
            ) : tab === 'tekst' ? (
              <LyricsCard />
            ) : related.loading && !related.data ? (
              <Loading />
            ) : related.data?.tracks.length ? (
              related.data.tracks.map((x, i) => <WideRow key={x.id} x={x} playing={st.playing} onPress={() => player.playList([t, ...related.data!.tracks], i + 1)} />)
            ) : (
              <T color="rgba(255,255,255,0.6)">Fant ingen lignende sanger.</T>
            )}
          </ScrollView>
        </View>
      </View>
    </View>
      <PlayerBar expanded />
      <MenuHost />
    </View>
  );
}

/** Spill, forrige/neste, tilfeldig og gjenta (podkaster: 15 s tilbake og 30 s frem). */
/**
 * Podkaster: «Hopp over reklame» når en kjent reklamebit spilles, «Angre» etter et hopp, og markering av
 * reklame (første trykk = start, andre = slutt). «Auto» hopper over uten å spørre.
 */
function AdSkipBar({ idle = true }: { idle?: boolean }) {
  const t = usePlayerValue((x) => x.queue[x.index]);
  const ad = useAdSkip();
  const [, tick] = useState(0);
  const recent = ad.lastSkip && Date.now() - ad.lastSkip.at < 6000 ? ad.lastSkip : null;
  useEffect(() => {
    if (!recent) return;
    const id = setTimeout(() => tick((n) => n + 1), 6000 - (Date.now() - recent.at));
    return () => clearTimeout(id);
  }, [recent]);
  if (!t?.podcast) return null;
  const searching = ad.status === 'i kø' || ad.status === 'analyserer';
  if (!idle && !ad.active && !recent && ad.markStart == null) return null;
  return (
    <View style={s.adRow}>
      {ad.active ? (
        <>
          <Pressable onPress={() => { tap(); skip(); }} style={({ pressed }) => [s.adSkip, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`Hopp over ${adLabel(ad.active.kind)}`}>
            <T size={14} weight="bold" color={colors.bg}>Hopp over {adLabel(ad.active.kind)}</T>
            <Icon name="next" size={16} color={colors.bg} />
          </Pressable>
          <Pressable onPress={() => void notAd(ad.active!)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Dette er ikke reklame">
            <T size={13} color="rgba(255,255,255,0.6)">Ikke {adLabel(ad.active.kind)}?</T>
          </Pressable>
        </>
      ) : recent ? (
        <>
          <T size={13} color="rgba(255,255,255,0.75)">Hoppet over {adLabel(recent.seg.kind)}</T>
          <Pressable onPress={() => { tap(); undoSkip(); }} style={s.adChip} accessibilityRole="button" accessibilityLabel="Angre">
            <T size={13} weight="bold">Angre</T>
          </Pressable>
          <Pressable onPress={() => void notAd(recent.seg)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Dette var ikke reklame">
            <T size={13} color="rgba(255,255,255,0.6)">Ikke {adLabel(recent.seg.kind)}?</T>
          </Pressable>
        </>
      ) : ad.markStart != null ? (
        <>
          <Pressable onPress={() => { tap(); void mark(); }} style={[s.adChip, { borderColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Reklamen slutter her">
            <View style={[s.adDot, { backgroundColor: colors.accent }]} />
            <T size={13} weight="bold">Reklamen slutter her</T>
          </Pressable>
          <Pressable onPress={cancelMark} hitSlop={8} accessibilityRole="button" accessibilityLabel="Avbryt markering">
            <T size={13} color="rgba(255,255,255,0.6)">Avbryt</T>
          </Pressable>
        </>
      ) : (
        <>
          <Pressable onPress={() => { tap(); void mark(); }} style={s.adChip} accessibilityRole="button" accessibilityLabel="Merk reklame: trykk når reklamen starter">
            <Icon name="flag" size={14} />
            <T size={13} weight="semibold">Merk reklame</T>
          </Pressable>
          <Pressable onPress={() => void setAuto(!ad.auto)} style={[s.adChip, ad.auto && { backgroundColor: 'rgba(255,255,255,0.16)' }]} accessibilityRole="switch" accessibilityState={{ checked: ad.auto }} accessibilityLabel="Hopp over reklame automatisk">
            <T size={13} weight="semibold" color={ad.auto ? colors.accent : undefined}>Auto-hopp {ad.auto ? 'på' : 'av'}</T>
          </Pressable>
          {searching ? <T size={12} color="rgba(255,255,255,0.45)">Leter etter reklame …</T> : ad.segments.length ? <T size={12} color="rgba(255,255,255,0.45)">{ad.segments.length} {ad.segments.length === 1 ? 'bit' : 'biter'} å hoppe over</T> : null}
        </>
      )}
    </View>
  );
}

function Controls() {
  const st = usePlayer();
  const t = st.queue[st.index];
  return (
    <View style={s.controls}>
      {(t?.podcast || t?.book) ? (
        <Pressable onPress={() => (t.book ? player.seekBook(Math.max(0, player.bookPosition() - 15)) : player.seek(Math.max(0, st.positionSec - 15)))} style={s.small} accessibilityRole="button" accessibilityLabel="15 sekunder tilbake">
          <Icon name="back15" size={30} />
          <T size={9} weight="bold" style={s.skipNum}>15</T>
        </Pressable>
      ) : (
      <Pressable onPress={() => { toggleFeedback(!st.shuffle); void player.toggleShuffle(); }} style={s.small} accessibilityRole="button" accessibilityLabel={st.shuffle ? 'Slå av tilfeldig' : 'Tilfeldig rekkefølge'}>
        <Icon name="shuffle" size={24} color={st.shuffle ? colors.accent : colors.text} />
        {st.shuffle ? <View style={s.dot} /> : null}
      </Pressable>
      )}
      <Pressable onPress={() => { tap(); if (t?.book) player.previousChapter(); else void player.previous(); }} style={s.small} accessibilityRole="button" accessibilityLabel={t?.book ? 'Forrige kapittel' : 'Forrige'}>
        <Icon name="prev" size={38} />
      </Pressable>
      <Pressable onPress={() => { tap(); void player.toggle(); }} style={s.play} accessibilityRole="button" accessibilityLabel={st.playing ? 'Pause' : 'Spill av'}>
        <Icon name={st.playing ? 'pause' : 'play'} size={36} color={colors.bg} />
      </Pressable>
      <Pressable onPress={() => { tap(); if (t?.book) player.nextChapter(); else void player.next(); }} style={s.small} accessibilityRole="button" accessibilityLabel={t?.book ? 'Neste kapittel' : 'Neste'}>
        <Icon name="next" size={38} />
      </Pressable>
      {(t?.podcast || t?.book) ? (
        <Pressable onPress={() => (t.book ? player.seekBook(Math.min(t.book.durationSec, player.bookPosition() + 30)) : player.seek(Math.min(st.durationSec || Infinity, st.positionSec + 30)))} style={s.small} accessibilityRole="button" accessibilityLabel="30 sekunder frem">
          <Icon name="fwd30" size={30} />
          <T size={9} weight="bold" style={s.skipNum}>30</T>
        </Pressable>
      ) : (
      <Pressable onPress={() => { tap(); void player.cycleRepeat(); }} style={s.small} accessibilityRole="button" accessibilityLabel={`Gjenta: ${st.repeat}`}>
        <Icon name="repeat" size={24} color={st.repeat !== 'none' ? colors.accent : colors.text} />
        {st.repeat === 'single' ? <T size={9} weight="bold" color={colors.accent} style={s.one}>1</T> : null}
        {st.repeat !== 'none' ? <View style={s.dot} /> : null}
      </Pressable>
      )}
    </View>
  );
}

/**
 * Kinomodus (telefon på tvers): omslaget stort til venstre over en uskarp versjon av seg selv,
 * tittel, tidslinje og kontroller til høyre. Trykk på omslaget for «bare omslaget» i full høyde.
 */
function CinemaPlayer({ pan }: { pan: ReturnType<typeof PanResponder.create> }) {
  const { close } = useSheet();
  const st = usePlayer();
  const t = st.queue[st.index]!;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [pure, setPure] = useState(false);
  const cover = t.coverId ? api.coverUrl(t.coverId, 900) : undefined;
  const size = Math.min(height - 40, width * 0.46);
  const fade = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: pure ? 0 : 1, duration: 260, useNativeDriver: true }).start();
  }, [pure, fade]);
  return (
    <View {...(Platform.OS === 'android' ? pan.panHandlers : {})} style={[s.root, { flexDirection: 'row', alignItems: 'center' }]}>
      <StatusBar hidden />
      {cover ? <Image source={{ uri: cover }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.3 }] }]} blurRadius={70} contentFit="cover" transition={500} /> : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bgDeep + '73' }]} />
      <Pressable
        onPress={() => setPure((p) => !p)}
        style={pure ? { flex: 1, alignItems: 'center', justifyContent: 'center' } : { paddingLeft: Math.max(insets.left, 24), paddingRight: 28 }}
        accessibilityRole="button"
        accessibilityLabel={pure ? 'Vis kontrollene' : 'Bare omslaget'}
      >
        <AndroidOmslag playing={st.playing}>
          <Cover coverId={t.coverId} seed={t.albumId ?? t.id} size={pure ? height - 24 : size} rounded={pure ? 10 : 16} style={s.cover} />
        </AndroidOmslag>
      </Pressable>
      {pure ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 14, alignItems: 'center' }}>
          <T weight="bold" size={15} numberOfLines={1} style={{ textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 8 }}>{t.title} · {t.artist}</T>
        </View>
      ) : (
        <Animated.View style={{ flex: 1, opacity: fade, paddingRight: Math.max(insets.right, 24), justifyContent: 'center', gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Marquee weight="extrabold" size={26} style={{ letterSpacing: -0.6 }}>{t.title}</Marquee>
              <T size={17} color="rgba(255,255,255,0.72)" numberOfLines={1}>{t.artist}{t.album && !(t.podcast || t.book) ? ` · ${t.album}` : ''}</T>
            </View>
            <RoundButton icon="chevronDown" label="Lukk" onPress={() => close()} />
          </View>
          <Scrubber />
          <AdSkipBar />
              <BookBar />
              <Controls />
        </Animated.View>
      )}
      <MenuHost />
    </View>
  );
}

function PadPlayer({ fastKo }: { fastKo: boolean }) {
  const st = usePlayer();
  const t = st.queue[st.index]!;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const want = useLocalSearchParams<{ side?: string }>().side;
  const [valgtSide, setSide] = useState<'lyrics' | 'queue' | null>(want === 'queue' ? 'queue' : want === 'lyrics' && !t.podcast && !t.book ? 'lyrics' : null);
  const side = fastKo ? 'queue' : valgtSide;
  const kompakt = fastKo && width < 900;
  // Uten tekst/kø (Apple Music): alt sentrert, stort omslag. Med: omslag og kontroller til venstre.
  const leftW = side ? Math.min(width * 0.42, 520) : Math.min(width * 0.48, 620);
  const coverSize = side ? Math.min(leftW - 40, height * 0.42) : Math.min(leftW, height * 0.46);
  const toggleStar = () => { success(); api.star(t, !t.starred).then(() => player.setStarred(t.id, !t.starred)).catch(() => undefined); };
  const cover = t.coverId ? api.coverUrl(t.coverId, 600) : undefined;
  const artistLink = artistPath(t);
  const openArtist = () => artistLink && fraSpiller(artistLink);
  const toggle = (what: 'lyrics' | 'queue') => setSide((cur) => (cur === what ? null : what));
  const upNext = st.queue.slice(st.index + 1, st.index + 30);
  const video = usePodcastVideo(t);

  // Dra ned for å lukke (som på iPhone). Sangteksten og køen ruller selv, så der tar de over.
  const { drag, close } = useSheet();
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => g.dy > 12 && Math.abs(g.dy) > Math.abs(g.dx) * 1.4,
        onPanResponderMove: (_e, g) => drag.setValue(Math.max(0, g.dy)),
        onPanResponderRelease: (_e, g) => {
          // Som Apple Music: spilleren krymper ned i minispilleren nederst før den lukkes.
          if (g.dy > 140 || (g.vy > 1.1 && g.dy > 24)) { gestureEnd(); close({ vy: g.vy }); }
          else fjaer(drag, 0, fart(g.vy)).start();
        },
        onPanResponderTerminate: () => fjaer(drag, 0).start(),
      }),
    [drag, height],
  );
  return (
    <Animated.View {...pan.panHandlers} style={s.root}>
      <View style={[s.grabber, { top: insets.top + 6 }]} pointerEvents="none" />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: placeholderColor(t.albumId ?? t.id) }]} />
      {cover ? <Image source={{ uri: cover }} style={[StyleSheet.absoluteFill, { transform: [{ scale: 1.6 }] }]} blurRadius={90} contentFit="cover" transition={400} /> : null}
      <LinearGradient colors={[colors.bg + '59', colors.bg + '99', colors.bg + 'D9']} style={StyleSheet.absoluteFill} />

      <View style={{ flex: 1, flexDirection: 'row', paddingTop: insets.top + 12, paddingBottom: insets.bottom + 72, paddingHorizontal: kompakt ? 16 : 44, gap: kompakt ? 20 : 56, justifyContent: side ? 'flex-start' : 'center' }}>
        {/* Venstre: omslag, tittel, tidslinje, kontroller */}
        <View style={{ width: leftW, justifyContent: 'center' }}>
          <View style={{ position: 'absolute', top: 0, left: 0 }}>
            <RoundButton icon="chevronDown" label="Lukk spilleren" onPress={() => close()} />
          </View>
          <View style={{ alignItems: 'center', marginBottom: 28 }}>
            <PusteOmslag t={t} size={coverSize} playing={st.playing} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Marquee weight="extrabold" size={24} style={{ letterSpacing: -0.5 }}>{t.title}</Marquee>
              <Pressable onPress={openArtist} accessibilityRole="link" accessibilityLabel={`${t.artist}, gå til ${t.book ? 'boka' : t.podcast ? 'podkasten' : 'artisten'}`}>
                <T size={18} color="rgba(255,255,255,0.7)" numberOfLines={1}>{t.artist}</T>
              </Pressable>
            </View>
            {(t.podcast || t.book) ? null : (
              <Pressable onPress={toggleStar} hitSlop={10} accessibilityRole="button" accessibilityLabel={t.starred ? 'Fjern fra favoritter' : 'Legg til i favoritter'}>
                <Icon name={t.starred ? 'star' : 'starOutline'} size={26} color={t.starred ? colors.gold : colors.text} />
              </Pressable>
            )}
            <Pressable onPress={() => trackMenu(t, { naviger: fraSpiller })} hitSlop={10} accessibilityRole="button" accessibilityLabel="Flere valg">
              <Icon name="more" size={26} />
            </Pressable>
          </View>
          <Scrubber />
          <AdSkipBar />
              <BookBar />
              <Controls />
          <View style={s.padVolume}>
            <Icon name="mute" size={16} color="rgba(255,255,255,0.55)" />
            <PadVolume local={!st.output} volume={st.volume} />
            <Icon name="volume" size={20} color="rgba(255,255,255,0.55)" />
          </View>
          <OutputBanner />
        </View>

        {/* Høyre: stor sangtekst eller kø */}
        {side === 'lyrics' ? (
          <View style={{ flex: 1 }}><BigLyrics /></View>
        ) : side === 'queue' ? (
          <PadQueue upNext={upNext} />
        ) : null}
      </View>
      {/* Nederst i hjørnene (Apple Music): AirPlay og Skjold til venstre, tekst og kø til høyre */}
      <View style={[s.padBar, { bottom: insets.bottom + 14 }]} pointerEvents="box-none">
        <OutputButton size={24} />
        <View style={{ flex: 1 }} />
        {video ? (
          <Pressable onPress={() => { router.back(); setTimeout(() => router.push('/video'), 250); }} hitSlop={10} style={s.padToggle} accessibilityRole="button" accessibilityLabel="Se som video">
            <Icon name="play" size={20} color={colors.gold} />
          </Pressable>
        ) : null}
        {!fastKo && (<>
          {(t.podcast || t.book) ? null : (
            <Pressable onPress={() => toggle('lyrics')} hitSlop={10} style={[s.padToggle, side === 'lyrics' && s.padToggleOn]} accessibilityRole="button" accessibilityLabel={side === 'lyrics' ? 'Skjul sangteksten' : 'Vis sangteksten'} accessibilityState={{ selected: side === 'lyrics' }}>
              <Icon name="lyrics" size={22} color={side === 'lyrics' ? colors.bgDeep : colors.text} />
            </Pressable>
          )}
          <Pressable onPress={() => toggle('queue')} hitSlop={10} style={[s.padToggle, side === 'queue' && s.padToggleOn]} accessibilityRole="button" accessibilityLabel={side === 'queue' ? 'Skjul køen' : 'Vis køen'} accessibilityState={{ selected: side === 'queue' }}>
            <Icon name="queue" size={22} color={side === 'queue' ? colors.bgDeep : colors.text} />
          </Pressable>
        </>)}
      </View>
      <MenuHost />
    </Animated.View>
  );
}

/** Kø (Apple Music på iPad): «Fortsett å spille» med tilfeldig/gjenta, og «Autoavspilling» med lignende musikk. */
function PadQueue({ upNext }: { upNext: Track[] }) {
  const st = usePlayer();
  const t = st.queue[st.index];
  const mix = useQuery(() => (t && !(t.podcast || t.book) ? api.mix(t) : Promise.resolve({ tracks: [] as Track[] })), [t?.id]);
  const queued = new Set(st.queue.map((x) => x.id));
  const auto = (mix.data?.tracks ?? []).filter((x) => !queued.has(x.id)).slice(0, 12);
  const from = t?.album ?? null;
  const row = (x: Track, key: string, onPress: () => void, dim = false) => (
    <Pressable key={key} onPress={onPress} {...menuProps(x, fraSpiller)} style={({ pressed }) => [s.padRow, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }, dim && { opacity: 0.6 }]} accessibilityRole="button">
      <Cover coverId={x.coverId} seed={x.albumId ?? x.id} size={52} rounded={5} />
      <View style={s.padRowText}>
        <T weight="semibold" size={18} numberOfLines={1}>{x.title}</T>
        <T size={15} color="rgba(255,255,255,0.6)" numberOfLines={1}>{x.artist}</T>
      </View>
    </Pressable>
  );
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 70, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T weight="extrabold" size={20}>Fortsett å spille</T>
          {from ? <T size={15} color="rgba(255,255,255,0.6)" numberOfLines={1}>Fra {from}</T> : null}
        </View>
        <Pressable onPress={() => { toggleFeedback(!st.shuffle); void player.toggleShuffle(); }} style={[s.padChip, st.shuffle && s.padChipOn]} accessibilityRole="button" accessibilityLabel="Tilfeldig rekkefølge" accessibilityState={{ selected: st.shuffle }}>
          <Icon name="shuffle" size={20} color={st.shuffle ? colors.bgDeep : colors.text} />
        </Pressable>
        <Pressable onPress={() => { tap(); void player.cycleRepeat(); }} style={[s.padChip, st.repeat !== 'none' && s.padChipOn]} accessibilityRole="button" accessibilityLabel={`Gjenta: ${st.repeat}`}>
          <Icon name="repeat" size={20} color={st.repeat !== 'none' ? colors.bgDeep : colors.text} />
        </Pressable>
      </View>
      {upNext.length
        ? upNext.map((x, i) => row(x, `q-${x.id}-${i}`, () => player.skipTo(st.index + 1 + i)))
        : <T color="rgba(255,255,255,0.6)" style={{ paddingVertical: 12 }}>Ingenting mer i køen.</T>}
      {auto.length ? (
        <>
          <View style={{ marginTop: 26, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="radio" size={20} />
              <T weight="extrabold" size={20}>Autoavspilling</T>
            </View>
            <T size={15} color="rgba(255,255,255,0.6)">Lignende musikk du kan spille videre</T>
          </View>
          {auto.map((x) => row(x, `a-${x.id}`, () => { player.addToQueue(x); }, true))}
        </>
      ) : null}
    </ScrollView>
  );
}

/** Synkronisert sangtekst over hele høyre side: linjen som synges er hvit, resten dempet, og den ruller av seg selv. */
function BigLyrics({ kompakt = false }: { kompakt?: boolean }) {
  const st = usePlayer();
  const t = st.queue[st.index];
  const res = useQuery(
    () => api.lyrics(t!).catch((err) => {
      const saved = offline.lyrics(t!.id);
      if (saved === undefined) throw err;
      return { lyrics: saved };
    }),
    [t?.id],
    Boolean(t),
  );
  const ref = useRef<ComponentRef<typeof Animated.ScrollView>>(null);
  const ys = useRef<number[]>([]);
  const [boxH, setBoxH] = useState(0);
  const lyrics = res.data?.lyrics;
  const lines = lyrics?.lines.filter((l, i, arr) => l.text.trim() || (i > 0 && arr[i - 1].text.trim())) ?? [];
  const posMs = st.positionSec * 1000;
  let cur = -1;
  if (lyrics?.synced) lines.forEach((l, i) => { if ((l.startMs ?? 0) <= posMs + 250) cur = i; });
  // Hold linjen som synges litt over midten.
  useEffect(() => {
    if (cur < 0 || !boxH) return;
    const y = ys.current[cur];
    if (y != null) ref.current?.scrollTo({ y: Math.max(0, y - boxH * 0.3), animated: true });
  }, [cur, boxH]);
  useEffect(() => { ys.current = []; ref.current?.scrollTo({ y: 0, animated: false }); }, [t?.id]);

  if (res.loading) return <View style={{ flex: 1, justifyContent: 'center' }}><T size={20} color="rgba(255,255,255,0.6)">Henter sangtekst …</T></View>;
  if (!lines.length) return <View style={{ flex: 1, justifyContent: 'center' }}><T size={20} color="rgba(255,255,255,0.6)">Fant ingen sangtekst til denne sangen.</T></View>;
  return (
    <ScrollView ref={ref} onLayout={(e) => setBoxH(e.nativeEvent.layout.height)} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: boxH * 0.3, paddingBottom: boxH * 0.6 }}>
      {lines.map((l, i) => {
        const active = lyrics?.synced ? i === cur : true;
        return (
          <Pressable
            key={i}
            onLayout={(e) => (ys.current[i] = e.nativeEvent.layout.y)}
            disabled={!lyrics?.synced}
            onPress={() => l.startMs != null && player.seek(l.startMs / 1000)}
            accessibilityRole={lyrics?.synced ? 'button' : 'text'}
          >
            <T weight="extrabold" size={kompakt ? 25 : lyrics?.synced ? 40 : 30} style={{ lineHeight: kompakt ? 34 : lyrics?.synced ? 50 : 40, letterSpacing: -0.8, marginVertical: 10 }} color={active ? colors.text : 'rgba(255,255,255,0.28)'}>
              {l.text || '♪'}
            </T>
          </Pressable>
        );
      })}
      {lyrics?.provider === 'lrclib' ? <T size={13} color="rgba(255,255,255,0.45)" style={{ marginTop: 18 }}>Tekst fra LRCLIB</T> : null}
    </ScrollView>
  );
}

function RoundButton({ icon, label, onPress, portrait }: { icon: IconName; label: string; onPress: () => void; portrait?: boolean }) {
  if (portrait && Platform.OS === 'android') {
    const more = icon === 'more';
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
        style={s.androidButton}>
        <View style={more ? { transform: [{ rotate: '90deg' }] } : undefined}>
          <Icon name={icon} color="#fff" size={22} strokeWidth={2.4} />
        </View>
      </Pressable>
    );
  }
  return (
    <Glass interactive radius={22} style={{ width: 44, height: 44 }}>
      <Pressable onPress={onPress} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" accessibilityLabel={label}>
        <View><Icon name={icon} size={22} strokeWidth={2.4} /></View>
      </Pressable>
    </Glass>
  );
}

/** Podkaster: «Merk reklame» og «Auto-hopp» som knapper i handlingsraden, så kontrollene ikke skyves ned. */
function AdPills() {
  const ad = useAdSkip();
  const searching = ad.status === 'i kø' || ad.status === 'analyserer';
  const auto = `Auto-hopp ${ad.auto ? 'på' : 'av'}${searching ? ' · leter …' : ad.segments.length ? ` · ${ad.segments.length}` : ''}`;
  return (
    <>
      {ad.markStart == null ? <Pill icon="flag" label="Merk reklame" onPress={() => { tap(); void mark(); }} /> : null}
      <Pill icon="next" label={auto} tint={ad.auto ? colors.accent : undefined} onPress={() => void setAuto(!ad.auto)} />
    </>
  );
}

function Pill({ icon, label, onPress, tint }: { icon: IconName; label: string; onPress: () => void; tint?: string }) {
  if (Platform.OS === 'android') {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={{ justifyContent: 'center', height: 44 }}>
        <View style={[s.pill, s.androidPill]}>
          <Icon name={icon} size={20} color={tint ?? colors.text} strokeWidth={2.3} />
          <T weight="semibold" size={14}>{label}</T>
        </View>
      </Pressable>
    );
  }
  return (
    <Glass interactive radius={22}>
      <Pressable onPress={onPress} style={s.pill} accessibilityRole="button" accessibilityLabel={label}>
        <View><Icon name={icon} size={19} color={tint ?? colors.text} /></View>
        <T weight="semibold" size={14}>{label}</T>
      </Pressable>
    </Glass>
  );
}

/** Tidslinje med knott (Spotify): dra eller trykk for å spole. Viser gjenstående tid til høyre. */
function Scrubber() {
  const st = usePlayer();
  const [drag, setDrag] = useState<number | null>(null);
  const frac = drag ?? (st.durationSec ? Math.min(1, st.positionSec / st.durationSec) : 0);
  const pos = frac * st.durationSec;
  const dim = drag != null ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.55)';
  // Som i Apple Music: tykk linje uten knott, tidene små og halvtransparente under.
  return (
    <View style={{ marginTop: 22 }}>
      <View style={{ flexDirection: 'row' }}>
        <AppleBar value={frac} onDrag={setDrag} onChange={(v) => player.seek(v * st.durationSec)} label="Posisjon i sangen" />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 }}>
        <T size={12} weight="bold" color={dim} style={{ fontVariant: ['tabular-nums'] }}>{formatDuration(pos * 1000) || '0:00'}</T>
        <T size={12} weight="bold" color={dim} style={{ fontVariant: ['tabular-nums'] }}>-{formatDuration(Math.max(0, st.durationSec - pos) * 1000) || '0:00'}</T>
      </View>
    </View>
  );
}

function QualityText() {
  const st = usePlayer();
  const q = st.queue[st.index]?.quality;
  if (!q?.codec) return null;
  const detail = q.bitDepth && q.sampleRate ? `${q.bitDepth}/${(q.sampleRate / 1000).toLocaleString('nb-NO')}` : q.bitrate ? `${q.bitrate} kbps` : '';
  return (
    <T size={12} weight="semibold" color={q.lossless ? colors.gold : 'rgba(255,255,255,0.75)'} numberOfLines={1}>
      {q.codec.toUpperCase()}{detail ? ` · ${detail}` : ''}
    </T>
  );
}

/** Sangtekst-kortet (Spotify). Synkronisert tekst følger sangen; trykk på en linje for å hoppe dit. */
function LyricsCard() {
  const st = usePlayer();
  const t = st.queue[st.index];
  // Uten nett: bruk teksten som ble lastet ned sammen med sangen.
  const res = useQuery(
    () => api.lyrics(t!).catch((err) => {
      const saved = offline.lyrics(t!.id);
      if (saved === undefined) throw err;
      return { lyrics: saved };
    }),
    [t?.id],
    Boolean(t),
  );
  const [all, setAll] = useState(false);
  const lyrics = res.data?.lyrics;
  const lines = lyrics?.lines.filter((l, i, arr) => l.text.trim() || (i > 0 && arr[i - 1].text.trim())) ?? [];
  const posMs = st.positionSec * 1000;
  let cur = -1;
  if (lyrics?.synced) lines.forEach((l, i) => { if ((l.startMs ?? 0) <= posMs + 250) cur = i; });
  const start = all || !lyrics?.synced ? 0 : Math.max(0, cur - 1);
  const shown = all ? lines : lines.slice(start, start + 7);
  useEffect(() => setAll(false), [t?.id]);

  return (
    <Glass radius={20} tint="rgba(255,107,90,0.18)" style={{ padding: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
        <T weight="bold" size={17} style={{ flex: 1 }}>Sangtekst</T>
        {lines.length > 7 ? (
          <Pressable onPress={() => setAll((v) => !v)} hitSlop={8} accessibilityRole="button">
            <T size={13} weight="semibold" color="rgba(255,255,255,0.8)">{all ? 'Vis mindre' : 'Vis alt'}</T>
          </Pressable>
        ) : null}
      </View>
      {res.loading ? <T color="rgba(255,255,255,0.65)">Henter tekst …</T> : null}
      {!res.loading && !lines.length ? (
        <T color="rgba(255,255,255,0.65)" style={{ lineHeight: 21 }}>Fant ingen sangtekst – verken i musikkfilene eller hos LRCLIB.</T>
      ) : null}
      {shown.map((l, i) => {
        const idx = start + i;
        const active = lyrics?.synced ? idx === cur : true;
        const past = lyrics?.synced && idx < cur;
        return (
          <Pressable key={idx} disabled={!lyrics?.synced} onPress={() => l.startMs != null && player.seek(l.startMs / 1000)} accessibilityRole={lyrics?.synced ? 'button' : 'text'}>
            <T weight="extrabold" size={lyrics?.synced ? 22 : 18} style={{ lineHeight: lyrics?.synced ? 30 : 26, marginVertical: 2 }} color={active ? colors.text : past ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.55)'}>
              {l.text || ' '}
            </T>
          </Pressable>
        );
      })}
      {lyrics?.provider === 'lrclib' ? <T size={11} color="rgba(255,255,255,0.5)" style={{ marginTop: 12 }}>Tekst fra LRCLIB</T> : null}
    </Glass>
  );
}

const s = StyleSheet.create({
  padRow: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8, borderRadius: 8 },
  padRowText: { flex: 1, minWidth: 0, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.18)' },
  padChip: { width: 58, height: 38, borderRadius: 19, marginLeft: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.14)' },
  padChipOn: { backgroundColor: 'rgba(255,255,255,0.9)' },
  grabber: { position: 'absolute', alignSelf: 'center', width: 60, height: 5, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.35)', zIndex: 3 },
  padVolume: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  padBar: { position: 'absolute', left: 32, right: 32, flexDirection: 'row', alignItems: 'center', gap: 18 },
  padToggle: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  padToggleOn: { backgroundColor: 'rgba(255,255,255,0.9)' },
  wTabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.12)' },
  wTab: { flex: 1, alignItems: 'center', paddingVertical: 14, borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  wTabOn: { borderBottomColor: colors.text },
  wRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, paddingHorizontal: 8, borderRadius: 8 },
  wRowOn: { backgroundColor: 'rgba(255,255,255,0.1)' },
  wNow: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 4, alignItems: 'center', justifyContent: 'center' },
  wSave: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14, borderRadius: 17, backgroundColor: colors.text },
  skipNum: { position: 'absolute', alignSelf: 'center', top: 20 },
  root: { flex: 1, backgroundColor: colors.bg, overflow: 'hidden' },
  adRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 10, minHeight: 38, marginVertical: 6 },
  adSkip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.accent, paddingHorizontal: 16, height: 36, borderRadius: 18 },
  adChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 32, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255,255,255,0.18)' },
  adDot: { width: 8, height: 8, borderRadius: 4 },
  wSheet: { marginTop: 64, marginRight: 8, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cover: { shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 34, shadowOffset: { width: 0, height: 20 } },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 6 },
  saved: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.ok, alignItems: 'center', justifyContent: 'center' },
  androidButton: { width: 50, height: 44, alignItems: 'center', justifyContent: 'center' },
  androidPill: { height: 36, paddingHorizontal: 12, gap: 6, backgroundColor: 'rgba(255,255,255,0.10)', borderRadius: 18 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16 },
  track: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.text },
  knob: { position: 'absolute', width: 12, height: 12, borderRadius: 6, backgroundColor: colors.text, top: 8 },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 },
  small: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', bottom: 4, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.accent },
  one: { position: 'absolute', right: 10, top: 9 },
  play: { width: 78, height: 78, borderRadius: 39, backgroundColor: colors.text, alignItems: 'center', justifyContent: 'center' },
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 18, marginTop: 18 },
  qRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 7 },
});

/**
 * Volumet på iPad: spiller du på iPaden, styrer glidebryteren iPadens eget volum (som volumknappene og
 * Apple Music). Spiller du på en annen enhet (Skjold Cast), styrer den volumet på den enheten.
 */
function PadVolume({ local, volume }: { local: boolean; volume: number }) {
  const sys = useSystemVolume();
  if (local && sys) return <AppleBar value={sys[0]} onChange={sys[1]} label="Volum" live />;
  return <AppleBar value={volume} onChange={(v) => player.setVolume(v)} label="Volum" live />;
}
