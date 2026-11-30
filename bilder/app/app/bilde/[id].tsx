import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Animated, FlatList, Platform, Pressable, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as A from '../../src/actions';
import { api } from '../../src/api';
import { useIsWide } from '../../src/hooks';
import { InfoPanel } from '../../src/components/InfoPanel';
import { LiveVideo } from '../../src/components/LiveVideo';
import { setLiveAuto, useLiveAuto } from '../../src/live';
import { liveLoops, liveReducer } from '../../src/livePlayback';
import { IconButton, T } from '../../src/components/ui';
import { Glass } from '../../src/components/Glass';
import { datoKapsel } from '../../src/components/visning/datoKapsel';
import { Filmstripe } from '../../src/components/visning/Filmstripe';
import { GlassKapsel, GlassKnapp, KapselKnapp, KNAPP } from '../../src/components/visning/Kontroller';
import { LivePille } from '../../src/components/visning/LivePille';
import { MerMeny, type MenyValg } from '../../src/components/visning/MerMeny';
import { endreDato, endreSted, ikkeVisPerson, kopierBilde, personerIBildet, tilAvlukketMappe } from '../../src/components/visning/handlinger';
import { Redigering } from '../../src/components/redigering/Redigering';
import { EksportVert, lagreRedigert } from '../../src/components/redigering/lagre';
import { NY_REDIGERING } from '../../src/redigering/justering';
import { toast } from '../../src/store';
import { VideoPage } from '../../src/components/VideoPage';
import { fitSize, ZoomImage } from '../../src/components/ZoomImage';
import { getViewerList } from '../../src/store';
import { skalApneInfo, skalLukke, type SveipHandlere } from '../../src/sveip';
import { colors } from '../../src/theme';
import type { Asset, AssetDetail } from '../../src/types';

/**
 * Visningen: sveip mellom bildene, knipe for å zoome, video med avspilling, og infopanelet
 * (til høyre på brede skjermer, under bildet på telefon) med ansiktsboksene tegnet på bildet.
 * Kontrollene ligger i glass over bildet: tilbake, datokapselen (trykk gir info) og «…»-menyen øverst;
 * filmstripen og del / favoritt, info, rediger / slett nederst. Trykk på bildet skjuler og viser dem.
 * Levende bilder: hold LIVE-pillen under datokapselen (eller bildet) for å spille bevegelsen; et kort trykk på pillen
 * slår automatisk avspilling av og på (huskes på enheten).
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
  const [meny, setMeny] = useState(false);
  const [rediger, setRediger] = useState(false);
  const [lysbilder, setLysbilder] = useState(false);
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

  // Hopp rett til et bilde (filmstripen).
  const velg = useCallback((i: number) => {
    if (i === index || i < 0 || i >= list.length) return;
    setIndex(i);
    pager.current?.scrollToIndex({ index: i, animated: false });
  }, [index, list.length]);

  // Lysbildefremvisning: neste bilde hvert fjerde sekund, uten kontroller. Trykk på bildet stopper.
  useEffect(() => {
    if (!lysbilder) return;
    if (index >= list.length - 1) {
      const t = setTimeout(() => { setLysbilder(false); setChrome(true); toast('Lysbildefremvisningen er ferdig'); }, 4000);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => go(1), 4000);
    return () => clearTimeout(t);
  }, [lysbilder, index, list.length, go]);

  // Tastatur på web og iPad: piltaster, Esc, i, f.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'Escape') { if (!rediger) close(); }
      else if (e.key === 'i') setInfo((v) => !v);
      else if (e.key === 'f' && current) void A.toggleFavorite([current.id], Boolean(detail?.isFavorite ?? current.isFavorite));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, close, current, detail, rediger]);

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

  /** Ta bildet ut av lista (skjult, flyttet til en mappe). */
  const taUt = (id: string) => {
    const next = list.filter((a) => a.id !== id);
    if (!next.length) { close(); return; }
    setList(next);
    setIndex((i) => Math.min(i, next.length - 1));
  };

  /** Et nytt bilde fra redigeringen eller Dupliser: legg det etter dette (kopi) eller i stedet for det (erstatt). */
  const settInn = async (nyId: string, erstatt: boolean) => {
    if (!current) return;
    let ny: Asset;
    try { ny = await api.asset(nyId); } catch { ny = { ...current, id: nyId, live: false }; }
    const at = list.findIndex((a) => a.id === current.id);
    const next = erstatt ? list.map((a) => (a.id === current.id ? ny : a)) : [...list.slice(0, at + 1), ny, ...list.slice(at + 1)];
    const ni = erstatt ? at : at + 1;
    setList(next);
    setIndex(ni);
    setTimeout(() => pager.current?.scrollToIndex({ index: ni, animated: false }), 50);
  };

  const dupliser = async () => {
    if (!current) return;
    if (current.type !== 'image') { toast('Videoer kan ikke dupliseres ennå.'); return; }
    toast('Lager en kopi …');
    try {
      const id = await lagreRedigert(current, detail?.id === current.id ? detail : null, NY_REDIGERING, 'duplikat');
      toast('Kopien er lagret');
      await settInn(id, false);
    } catch (e) { toast((e as Error).message || 'Kunne ikke lage en kopi.'); }
  };

  const merValg = async (id: string) => {
    if (!current) return;
    const d = detail?.id === current.id ? detail : null;
    switch (id) {
      case 'kopier': await kopierBilde(current.id); break;
      case 'dupliser': await dupliser(); break;
      case 'skjul': await doArchive(); break;
      case 'lysbilder': setInfo(false); setChrome(false); setLysbilder(true); break;
      case 'album': await A.addToAlbum([current.id]); break;
      case 'mappe': if (await tilAvlukketMappe(current.id)) taUt(current.id); break;
      case 'dato': if (await endreDato(current)) refreshDetail(); break;
      case 'sted': if (await endreSted(current)) refreshDetail(); break;
      case 'person': if (await ikkeVisPerson(d)) refreshDetail(); break;
      case 'last-ned': await A.download(current.id, d?.fileName ?? current.fileName); break;
    }
  };

  const refreshDetail = () => {
    if (!current) return;
    api.asset(current.id).then((d) => {
      setDetail(d);
      setList((l) => l.map((a) => (a.id === d.id ? { ...a, takenAt: d.takenAt, lat: d.lat, lon: d.lon, city: d.city, country: d.country } : a)));
    }).catch(() => undefined);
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

  const lysbilderRef = useRef(lysbilder);
  lysbilderRef.current = lysbilder;
  const onTap = useCallback(() => {
    if (lysbilderRef.current) { setLysbilder(false); setChrome(true); return; }
    setChrome((c) => !c);
  }, []);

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
        onTap={onTap}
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
  }, [size.w, size.h, index, faces, live, liveReady, holdStart, holdEnd, liveEnded, sveip, onTap]);

  const phoneInfo = info && !wide;
  sveipCtx.current = { phoneInfo, info, height: size.h, index };

  // Bildet krymper til 75 % og bakgrunnen (og knappene) tones ut mens du drar ned.
  const fadeRange = Math.max(1, size.h * 0.45);
  const scaleRange = Math.max(1, size.h * 0.5);
  const bgOpacity = dragY.interpolate({ inputRange: [0, fadeRange], outputRange: [1, 0], extrapolate: 'clamp' });
  const pageScale = dragY.interpolate({ inputRange: [0, scaleRange], outputRange: [1, 0.75], extrapolate: 'clamp' });
  const chromeOpacity = dragY.interpolate({ inputRange: [0, 60], outputRange: [1, 0], extrapolate: 'clamp' });
  const pageHeightStyle = phoneInfo ? { height: Math.round(win.height * 0.42) } : { flex: 1 };
  const kapsel = current ? datoKapsel(current.takenAt) : { dag: '', tid: '' };
  const toppY = (wide ? 8 : insets.top) + 6;
  const erBilde = current?.type === 'image';
  const personer = personerIBildet(detail?.id === current?.id ? detail : null);
  const radValg: MenyValg[] = [
    { id: 'kopier', tittel: 'Kopier', icon: 'copy' },
    { id: 'dupliser', tittel: 'Dupliser', icon: 'duplicate' },
    { id: 'skjul', tittel: current?.isArchived ? 'Vis igjen' : 'Skjul', icon: current?.isArchived ? 'eye' : 'eyeOff' },
  ];
  const menyValg: MenyValg[] = [
    { id: 'lysbilder', tittel: 'Lysbildefremvisning', icon: 'slideshow' },
    { id: 'legg-til', tittel: 'Legg til i', icon: 'addTo', under: [
      { id: 'album', tittel: 'Album', icon: 'album', undertekst: 'Et album du har, eller et nytt' },
      { id: 'mappe', tittel: 'Avlukket mappe', icon: 'vault', undertekst: 'Tas ut av biblioteket' },
    ] },
    { id: 'endre', tittel: 'Endre info', icon: 'calendar', under: [
      { id: 'dato', tittel: 'Dato og klokkeslett', icon: 'calendar' },
      { id: 'sted', tittel: current?.lat != null ? 'Sted (endre eller fjern)' : 'Legg til sted', icon: 'pin' },
    ] },
    ...(personer.length ? [{ id: 'person', tittel: personer.length === 1 ? `Ikke vis ${personer[0].navn}` : 'Ikke vis denne personen', icon: 'personOff' as const }] : []),
    { id: 'last-ned', tittel: 'Last ned', icon: 'download' },
  ];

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
          <Animated.View style={[st.top, { opacity: chromeOpacity, paddingTop: toppY }]} pointerEvents="box-none">
            <GlassKnapp icon="back" label="Lukk" onPress={close} />
            <View style={st.toppMidt} pointerEvents="box-none">
              <Pressable onPress={() => setInfo((v) => !v)} accessibilityRole="button" accessibilityLabel={`${kapsel.dag} ${kapsel.tid}. Vis info`}
                style={(p) => [p.pressed && { transform: [{ scale: 0.97 }] }]}>
                <Glass interactive style={{ height: KNAPP }}>
                  <View style={st.kapsel}>
                    <T weight="semibold" size={14} color="#fff" numberOfLines={1}>{kapsel.dag}</T>
                    <T size={11.5} mono color="rgba(242,242,238,0.72)" numberOfLines={1}>{kapsel.tid}</T>
                  </View>
                </Glass>
              </Pressable>
              {isLive ? (
                <View style={{ marginTop: 8 }}>
                  <LivePille auto={auto} spiller={live.playing !== null} onAuto={toggleLive} onHoldStart={holdStart} onHoldSlutt={holdEnd} />
                </View>
              ) : null}
            </View>
            <GlassKnapp icon="more" label="Mer" size={24} onPress={() => setMeny(true)} />
          </Animated.View>
        ) : null}

        {chrome && !phoneInfo ? (
          <Animated.View style={[st.bunn, { opacity: chromeOpacity, paddingBottom: (wide ? 12 : insets.bottom) + 8 }]} pointerEvents="box-none">
            <Filmstripe list={list} index={index} bredde={size.w} onVelg={velg} />
            <View style={st.bunnRad} pointerEvents="box-none">
              <GlassKnapp icon="share" label="Del" onPress={() => current && void A.shareAssets([current.id])} />
              <GlassKapsel>
                <KapselKnapp icon="heart" label={isFav ? 'Fjern fra favoritter' : 'Favoritt'} onPress={toggleFav} color={isFav ? colors.accent : '#fff'} fill={isFav ? colors.accent : undefined} />
                <KapselKnapp icon="info" label="Info" onPress={() => setInfo((v) => !v)} aktiv={info} />
                <KapselKnapp icon="sliders" label="Rediger" onPress={() => (erBilde ? setRediger(true) : toast('Videoer kan ikke redigeres ennå.'))} color={erBilde ? '#fff' : 'rgba(242,242,238,0.4)'} />
              </GlassKapsel>
              <GlassKnapp icon="trash" label="Slett" onPress={remove} />
            </View>
          </Animated.View>
        ) : null}

        {Platform.OS === 'web' && wide && chrome && list.length > 1 ? (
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

      {meny ? <MerMeny topp={toppY + KNAPP + 8} rad={radValg} valg={menyValg} onVelg={(v) => void merValg(v)} onLukk={() => setMeny(false)} /> : null}
      {rediger && current ? (
        <Redigering
          asset={current}
          detail={detail?.id === current.id ? detail : null}
          onLukk={() => setRediger(false)}
          onLagret={(nyId, modus) => { setRediger(false); void settInn(nyId, modus === 'erstatt'); }}
        />
      ) : null}
      <EksportVert />
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 14 },
  toppMidt: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  kapsel: { height: KNAPP, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', minWidth: 120 },
  bunn: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12 },
  bunnRad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  nav: { position: 'absolute', top: '50%', marginTop: -21, backgroundColor: 'rgba(20,20,21,0.7)' },
  side: { width: 360, borderLeftWidth: 1, borderLeftColor: colors.line },
  sheet: { flex: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  face: { position: 'absolute', borderWidth: 2, borderColor: colors.gold, borderRadius: 8 },
  faceTag: { position: 'absolute', top: '100%', marginTop: 4, left: -2, backgroundColor: colors.gold, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, maxWidth: 140 },
});
