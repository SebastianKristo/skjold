import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Animated, FlatList, Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as A from '../../src/actions';
import { api } from '../../src/api';
import { longDate, time } from '../../src/format';
import { useIsWide } from '../../src/hooks';
import { InfoPanel } from '../../src/components/InfoPanel';
import { LiveButton } from '../../src/components/LiveIcon';
import { LiveVideo } from '../../src/components/LiveVideo';
import { setLiveAuto, useLiveAuto } from '../../src/live';
import { liveLoops, liveReducer } from '../../src/livePlayback';
import { IconButton, T } from '../../src/components/ui';
import { VideoPage } from '../../src/components/VideoPage';
import { fitSize, ZoomImage } from '../../src/components/ZoomImage';
import { getViewerList } from '../../src/store';
import { skalApneInfo, skalLukke, type SveipHandlere } from '../../src/sveip';
import { colors } from '../../src/theme';
import type { Asset, AssetDetail } from '../../src/types';

/**
 * Visningen: sveip mellom bildene, knipe for å zoome, video med avspilling, og infopanelet
 * (til høyre på brede skjermer, under bildet på telefon) med ansiktsboksene tegnet på bildet.
 * Levende bilder: LIVE-knappen øverst til venstre slår automatisk avspilling av og på (huskes på enheten), og
 * trykk og hold på bildet spiller bevegelsen så lenge du holder.
 * Dra bildet (eller videoen) ned for å lukke: det følger fingeren og krymper litt, og bakgrunnen tones ut. Slipper du
 * langt nok ned eller med fart, lukkes visningen; ellers spretter bildet tilbake. Dra opp åpner infopanelet.
 */
export default function Viewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const wide = useIsWide();
  const [list, setList] = useState<Asset[]>(() => getViewerList());
  const [index, setIndex] = useState(() => Math.max(0, getViewerList().findIndex((a) => a.id === id)));
  const [size, setSize] = useState({ w: win.width, h: win.height });
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [info, setInfo] = useState(wide && Platform.OS === 'web');
  const [showFaces, setShowFaces] = useState(true);
  const [detail, setDetail] = useState<AssetDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const pager = useRef<FlatList<Asset>>(null);
  // Sveip ned for å lukke: hvor langt bildet er dratt, og om et sveip pågår (da står bladingen stille).
  const dragX = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;
  const [dismissing, setDismissing] = useState(false);

  // Åpnet direkte (lenke eller ny fane): bare dette bildet.
  useEffect(() => {
    if (list.some((a) => a.id === id)) return;
    api.asset(id).then((d) => { setList([d]); setIndex(0); setDetail(d); }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const current = list[index];

  // Levende bilder: når bevegelsen spilles (se livePlayback.ts).
  const auto = useLiveAuto();
  const [live, dispatchLive] = useReducer(liveReducer, { auto, playing: null });
  const isLive = Boolean(current?.live && current.type === 'image');
  const liveReady = !(detail?.id === current?.id && detail?.liveVideo && !detail.liveVideo.ready);
  useEffect(() => { if (live.auto !== auto) dispatchLive({ type: 'toggle' }); }, [auto, live.auto]);
  useEffect(() => { dispatchLive({ type: isLive ? 'open' : 'close' }); }, [current?.id, isLive]);
  const toggleLive = () => { setLiveAuto(!auto); };
  const holdStart = useCallback(() => dispatchLive({ type: 'holdStart' }), []);
  const holdEnd = useCallback(() => dispatchLive({ type: 'holdEnd' }), []);
  const liveEnded = useCallback(() => dispatchLive({ type: 'ended' }), []);

  // «Nylig sett» i Søk.
  useEffect(() => { if (current) api.markViewed(current.id); }, [current?.id]);

  // Detaljene (exif, ansikter, ting, album) til bildet som vises.
  useEffect(() => {
    if (!current) return;
    let alive = true;
    setLoading(true);
    api.asset(current.id)
      .then((d) => alive && setDetail(d))
      .catch(() => alive && setDetail(null))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [current?.id, api.version]);

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);

  // Sveip opp/ned fra bildet eller videoen. Handlerne er stabile (refs), så sidene ikke tegnes på nytt for hvert sveip.
  const sveipState = useRef({ mode: null as 'ned' | 'opp' | null, closing: false });
  const sveipCtx = useRef({ phoneInfo: false, info: false, height: 0, index: 0 });
  const native = Platform.OS !== 'web';
  const springBack = useCallback(() => {
    Animated.parallel([
      Animated.spring(dragX, { toValue: 0, useNativeDriver: native, friction: 8, tension: 70 }),
      Animated.spring(dragY, { toValue: 0, useNativeDriver: native, friction: 8, tension: 70 }),
    ]).start();
  }, [dragX, dragY, native]);
  const sveip = useMemo<SveipHandlere>(() => ({
    start: (r) => {
      if (sveipState.current.closing) return;
      sveipState.current.mode = r;
      // Med infopanelet åpent på telefon flytter vi ikke bildet: ned lukker panelet.
      if (r === 'ned' && !sveipCtx.current.phoneInfo) setDismissing(true);
    },
    move: (dx, dy) => {
      const { mode, closing } = sveipState.current;
      if (closing || mode !== 'ned' || sveipCtx.current.phoneInfo) return;
      dragX.setValue(dx);
      dragY.setValue(dy);
    },
    end: (_dx, dy, vy) => {
      const { mode } = sveipState.current;
      sveipState.current.mode = null;
      const ctx = sveipCtx.current;
      if (mode === 'opp') {
        if (!ctx.info && skalApneInfo(dy, vy)) setInfo(true);
        return;
      }
      if (mode !== 'ned') return;
      if (ctx.phoneInfo) {
        if (dy > 40) setInfo(false);
        return;
      }
      if (skalLukke(dy, vy, ctx.height)) {
        sveipState.current.closing = true;
        // Fortsett nedover i fartens retning, og ton bakgrunnen helt ut før visningen lukkes.
        const duration = Math.max(140, Math.min(260, (ctx.height - dy) / Math.max(1.2, vy)));
        Animated.timing(dragY, { toValue: ctx.height, duration, useNativeDriver: native }).start(() => close());
        return;
      }
      springBack();
      setDismissing(false);
      // Bladingen kan ha flyttet seg litt før sveipet ble bestemt: legg siden tilbake på plass.
      pager.current?.scrollToIndex({ index: ctx.index, animated: true });
    },
    cancel: () => {
      if (sveipState.current.closing) return;
      sveipState.current.mode = null;
      springBack();
      setDismissing(false);
    },
  }), [dragX, dragY, native, close, springBack]);

  const go = useCallback((d: number) => {
    const next = Math.max(0, Math.min(list.length - 1, index + d));
    if (next === index) return;
    setIndex(next);
    pager.current?.scrollToIndex({ index: next, animated: Platform.OS !== 'web' });
  }, [index, list.length]);

  // Tastatur på web og iPad: piltaster, Esc, i, f.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') close();
      else if (e.key === 'i') setInfo((v) => !v);
      else if (e.key === 'f' && current) void A.toggleFavorite([current.id], Boolean(detail?.isFavorite ?? current.isFavorite));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close, current, detail]);

  const isFav = Boolean(detail?.id === current?.id ? detail?.isFavorite : current?.isFavorite);

  const toggleFav = async () => {
    if (!current) return;
    await A.toggleFavorite([current.id], isFav);
    setList((l) => l.map((a) => (a.id === current.id ? { ...a, isFavorite: !isFav } : a)));
  };

  const remove = async () => {
    if (!current) return;
    if (!(await A.trash([current.id]))) return;
    const next = list.filter((a) => a.id !== current.id);
    if (!next.length) { close(); return; }
    setList(next);
    setIndex((i) => Math.min(i, next.length - 1));
  };

  const doArchive = async () => {
    if (!current) return;
    if (!(await A.archive([current.id], current.isArchived))) return;
    const next = list.filter((a) => a.id !== current.id);
    if (!next.length) { close(); return; }
    setList(next);
    setIndex((i) => Math.min(i, next.length - 1));
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: width, h: height });
  };

  // Hold riktig side når bredden endres (infopanelet åpnes, skjermen snus).
  useEffect(() => {
    const t = setTimeout(() => pager.current?.scrollToIndex({ index, animated: false }), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, size.w));
    if (i !== index && i >= 0 && i < list.length) setIndex(i);
  };

  const faces = detail && detail.id === current?.id && info && showFaces ? detail.faces : [];

  const renderPage = useCallback(({ item, index: i }: { item: Asset; index: number }) => {
    if (item.type === 'video') return <VideoPage asset={item} width={size.w} height={size.h} active={i === index} sveip={i === index ? sveip : undefined} />;
    const fit = fitSize(item, size.w, size.h);
    const active = i === index;
    const liveHere = active && item.live && liveReady;
    return (
      <ZoomImage
        asset={item}
        width={size.w}
        height={size.h}
        onZoom={setZoomed}
        onTap={() => setChrome((c) => !c)}
        onHoldStart={liveHere ? holdStart : undefined}
        onHoldEnd={liveHere ? holdEnd : undefined}
        sveip={active ? sveip : undefined}
        overlay={active && (faces.length || liveHere) ? (
          <>
            {liveHere ? <LiveVideo assetId={item.id} width={fit.w} height={fit.h} play={live.playing !== null} loop={liveLoops(live)} onEnd={liveEnded} /> : null}
            {faces.length ? (
              <View pointerEvents="none" style={StyleSheet.absoluteFill}>
                {faces.map((f) => (
                  <View key={f.id} style={[st.face, { left: f.box[0] * fit.w, top: f.box[1] * fit.h, width: (f.box[2] - f.box[0]) * fit.w, height: (f.box[3] - f.box[1]) * fit.h }]}>
                    {f.personName ? <View style={st.faceTag}><T size={11} weight="semibold" color={colors.bgDeep} numberOfLines={1}>{f.personName}</T></View> : null}
                  </View>
                ))}
              </View>
            ) : null}
          </>
        ) : null}
      />
    );
  }, [size.w, size.h, index, faces, live, liveReady, holdStart, holdEnd, liveEnded, sveip]);

  const phoneInfo = info && !wide;
  sveipCtx.current = { phoneInfo, info, height: size.h, index };

  // Bildet krymper til 75 % og bakgrunnen (og knappene) tones ut mens du drar ned.
  const fadeRange = Math.max(1, size.h * 0.45);
  const scaleRange = Math.max(1, size.h * 0.5);
  const bgOpacity = dragY.interpolate({ inputRange: [0, fadeRange], outputRange: [1, 0], extrapolate: 'clamp' });
  const pageScale = dragY.interpolate({ inputRange: [0, scaleRange], outputRange: [1, 0.75], extrapolate: 'clamp' });
  const chromeOpacity = dragY.interpolate({ inputRange: [0, 60], outputRange: [1, 0], extrapolate: 'clamp' });
  const pageHeightStyle = phoneInfo ? { height: Math.round(win.height * 0.42) } : { flex: 1 };
  const title = current ? longDate(current.takenAt) : '';
  const sub = current ? `kl. ${time(current.takenAt)}${current.city ? `  ·  ${current.city}` : ''}` : '';

  const data = useMemo(() => list, [list]);

  return (
    <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
      {/* Bakgrunnen er egen, så den kan tones ut og vise rutenettet under når du drar bildet ned. */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#000', opacity: bgOpacity }]} />
      <StatusBar style="light" hidden={!chrome && !info} />
      <View style={wide ? { flex: 1 } : pageHeightStyle}>
        <Animated.View style={{ flex: 1, transform: [{ translateX: dragX }, { translateY: dragY }, { scale: pageScale }] }} onLayout={onLayout}>
          {list.length ? (
            <FlatList
              ref={pager}
              data={data}
              horizontal
              pagingEnabled
              directionalLockEnabled
              scrollEnabled={!zoomed && !dismissing}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(a) => a.id}
              renderItem={renderPage}
              extraData={[size.w, size.h, index, faces, live, liveReady]}
              initialScrollIndex={index}
              getItemLayout={(_, i) => ({ length: size.w, offset: size.w * i, index: i })}
              onMomentumScrollEnd={onScrollEnd}
              onScrollEndDrag={Platform.OS === 'web' ? onScrollEnd : undefined}
              windowSize={3}
              initialNumToRender={1}
              maxToRenderPerBatch={2}
            />
          ) : null}
        </Animated.View>

        {chrome ? (
          <Animated.View style={[st.top, { opacity: chromeOpacity }, { paddingTop: (wide ? 8 : insets.top) + 4 }]}>
            <IconButton icon="back" label="Lukk" onPress={close} color="#fff" />
            <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 4 }}>
              <T weight="semibold" size={14.5} numberOfLines={1} color="#fff">{title}</T>
              <T size={12} color="rgba(242,242,238,0.7)" numberOfLines={1}>{sub}</T>
            </View>
            <IconButton icon="heart" label={isFav ? 'Fjern fra favoritter' : 'Favoritt'} onPress={toggleFav} color={isFav ? colors.accent : '#fff'} fill={isFav ? colors.accent : undefined} />
            <IconButton icon="share" label="Del" onPress={() => current && void A.shareAssets([current.id])} color="#fff" />
            {wide || !phoneInfo ? <IconButton icon="download" label="Last ned" onPress={() => current && void A.download(current.id, detail?.fileName ?? current.fileName)} color="#fff" /> : null}
            {wide ? <IconButton icon="archive" label={current?.isArchived ? 'Ta ut av arkivet' : 'Arkiver'} onPress={doArchive} color="#fff" /> : null}
            <IconButton icon="trash" label="Slett" onPress={remove} color="#fff" />
            <IconButton icon="info" label="Info" onPress={() => setInfo((v) => !v)} color={info ? colors.accent : '#fff'} active={info} />
          </Animated.View>
        ) : null}

        {chrome && isLive ? (
          <Animated.View style={[st.live, { opacity: chromeOpacity, top: (wide ? 8 : insets.top) + 4 + 52 }]}>
            <LiveButton on={auto} playing={live.playing !== null} onPress={toggleLive} />
          </Animated.View>
        ) : null}

        {Platform.OS === 'web' && chrome && list.length > 1 ? (
          <>
            {index > 0 ? <IconButton icon="back" label="Forrige" onPress={() => go(-1)} color="#fff" style={[st.nav, { left: 12 }]} /> : null}
            {index < list.length - 1 ? <IconButton icon="forward" label="Neste" onPress={() => go(1)} color="#fff" style={[st.nav, { right: 12 }]} /> : null}
          </>
        ) : null}
      </View>

      {info ? (
        <Animated.View style={wide ? [st.side, { opacity: bgOpacity }] : [st.sheet, { paddingBottom: insets.bottom }]}>
          <InfoPanel detail={detail && detail.id === current?.id ? detail : null} loading={loading} onClose={() => setInfo(false)} showFaces={showFaces} onToggleFaces={() => setShowFaces((v) => !v)} />
        </Animated.View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingBottom: 8, backgroundColor: 'rgba(0,0,0,0.42)' },
  live: { position: 'absolute', left: 12 },
  nav: { position: 'absolute', top: '50%', marginTop: -21, backgroundColor: 'rgba(20,20,21,0.7)' },
  side: { width: 360, borderLeftWidth: 1, borderLeftColor: colors.line },
  sheet: { flex: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  face: { position: 'absolute', borderWidth: 2, borderColor: colors.gold, borderRadius: 8 },
  faceTag: { position: 'absolute', top: '100%', marginTop: 4, left: -2, backgroundColor: colors.gold, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, maxWidth: 140 },
});
