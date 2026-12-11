import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Animated, Easing, FlatList, Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { Pressable } from '../../src/components/Trykk';
import { router, useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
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
import { Glass, GlassGruppe, hasLiquidGlass } from '../../src/components/Glass';
import { datoKapsel } from '../../src/components/visning/datoKapsel';
import { Filmstripe } from '../../src/components/visning/Filmstripe';
import { GlassKapsel, GlassKnapp, KapselKnapp, KNAPP } from '../../src/components/visning/Kontroller';
import { LivePille } from '../../src/components/visning/LivePille';
import { MerMeny, type MenyValg } from '../../src/components/visning/MerMeny';
import { StabelRad } from '../../src/components/visning/StabelRad';
import { byttIStabel, erstattPlass, etterFjerning, utenStabel } from '../../src/stablerLogikk';
import { plural } from '../../src/format';
import { endreDato, endreSted, ikkeVisPerson, kopierBilde, personerIBildet, tilAvlukketMappe } from '../../src/components/visning/handlinger';
import { Redigering } from '../../src/components/redigering/Redigering';
import { EksportVert, lagreRedigert } from '../../src/components/redigering/lagre';
import { NY_REDIGERING } from '../../src/redigering/justering';
import { toast } from '../../src/store';
import { VideoPage } from '../../src/components/VideoPage';
import { fitSize, ZoomImage, type ZoomKommando } from '../../src/components/ZoomImage';
import { BRED_VISNING, INFO_BREDDE, INFO_NOKKEL, infoValgNa, Verktoyrad, type Verktoy } from '../../src/components/visning/Verktoyrad';
import { ipadOppsettMulig } from '../../src/components/layout';
import { confirm, dialogApen, DialogHost, ToastHost } from '../../src/components/Dialog';
import { getJson, setJson } from '../../src/storage';
import { getViewerList } from '../../src/store';
import { skalApneInfo, skalLukke, utglidningMs, type SveipHandlere } from '../../src/sveip';
import { colors } from '../../src/theme';
import type { Asset, AssetDetail, Stack } from '../../src/types';

/**
 * Visningen: sveip mellom bildene, knipe for å zoome, video med avspilling, og infopanelet
 * (til høyre på brede skjermer, under bildet på telefon) med ansiktsboksene tegnet på bildet.
 * Kontrollene ligger i glass over bildet: tilbake, datokapselen (trykk gir info) og «…»-menyen øverst;
 * filmstripen og del / favoritt, info, rediger / slett nederst. Trykk på bildet skjuler og viser dem.
 * Levende bilder: hold LIVE-pillen under datokapselen (eller bildet) for å spille bevegelsen; et kort trykk på pillen
 * slår automatisk avspilling av og på (huskes på enheten).
 * Brede skjermer på web og Android (fra 900 punkter): tilbake øverst til venstre, én verktøyrad øverst til høyre
 * (Del, Rediger, Zoom, Info, Favoritt, Slett, «⋯»), piler på kantene og infopanelet fast til høyre (valget huskes).
 * Filmstripen kommer fram nederst når musa er der. Tastene står i verktøyraden.
 * iPad (fra 900 punkter) får et eget oppsett i glass: tilbake og en kapsel med
 * del og favoritt øverst til venstre, datokapselen i midten, og en kapsel med rediger, info, slett og «⋯» til høyre
 * (zoom også på web). Filmstripen står nederst så lenge kontrollene vises, pilene står på kantene, og infopanelet
 * står fast til høyre (valget huskes). Tastene: ← → Esc i e f Delete + −.
 * Dra bildet (eller videoen) ned for å lukke: det følger fingeren og krymper litt, og bakgrunnen tones ut. Slipper du
 * langt nok ned eller med fart, glir bildet ut (140–220 ms) og visningen lukkes uten egen overgang etterpå;
 * ellers fjærer bildet raskt tilbake. Dra opp åpner infopanelet.
 * Stabler (like bilder samlet bak ett forsidebilde): under datokapselen står en rad med bildene i stabelen. Trykk på
 * et av dem viser det på samme plass. «…» → Stabel har Velg som forsidebilde, Behold bare dette, Ta ut av stabel og
 * Løs opp stabel.
 */

/** Tom liste med fast identitet, så sidene i bladingen ikke tegnes på nytt bare fordi visningen gjør det. */
const INGEN_ANSIKTER: NonNullable<AssetDetail['faces']> = [];
export default function Viewer() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const win = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const fokus = useIsFocused();
  const wide = useIsWide();
  const bred = win.width >= BRED_VISNING;
  const [list, setList] = useState<Asset[]>(() => getViewerList());
  const [index, setIndex] = useState(() => Math.max(0, getViewerList().findIndex((a) => a.id === id)));
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [info, setInfo] = useState(() => (bred ? infoValgNa() : wide && Platform.OS === 'web'));
  // Start med riktig bredde når infopanelet står ved siden av bildet, så bladingen ikke viser nabobildet før onLayout.
  const [size, setSize] = useState(() => ({ w: win.width - (wide && info ? (bred ? INFO_BREDDE : 360) : 0), h: win.height }));
  const [zoomK, setZoomK] = useState<ZoomKommando>({ n: 0, steg: 'veksle' });
  const [stripe, setStripe] = useState(false);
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
  const navigation = useNavigation();
  // Ekte glass (iOS 26) blir flatt og mørkt hvis det lages mens skjermen er nesten gjennomsiktig (UIKit hopper da over
  // effekten). Visningen tones inn, så knappene lages på nytt når overgangen er ferdig, og etter et sveip som spratt tilbake.
  const [glassNokkel, setGlassNokkel] = useState(0);
  useEffect(() => {
    if (!hasLiquidGlass) return;
    let ferdig = false;
    const klar = () => { if (!ferdig) { ferdig = true; setGlassNokkel((n) => n + 1); } };
    const av = navigation.addListener('transitionEnd' as never, ((e: { data?: { closing?: boolean } }) => { if (!e.data?.closing) klar(); }) as never);
    const t = setTimeout(klar, 700);
    return () => { av(); clearTimeout(t); };
  }, [navigation]);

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

  // Stabelen bildet er med i: bildene i den, til stabelraden. Tidslinjen gir stack_id; ellers fra detaljene.
  const [stabel, setStabel] = useState<Stack | null>(null);
  const stabelId = current?.stackId ?? (detail && detail.id === current?.id ? detail.stack?.id : null) ?? null;
  useEffect(() => {
    if (!stabelId) { setStabel(null); return; }
    let alive = true;
    api.stack(stabelId)
      .then((s) => alive && setStabel(s.assets.length >= 2 ? s : null))
      .catch(() => alive && setStabel(null));
    return () => { alive = false; };
  }, [stabelId, api.version]);
  const visStabel = Boolean(stabel && current && stabel.assets.some((a) => a.id === current.id));
  const velgIStabel = useCallback((a: Asset) => setList((l) => byttIStabel(l, index, a)), [index]);

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);

  // Brede skjermer: husk om infopanelet var åpent (på iPad leses valget etter oppstart).
  const bredRef = useRef(bred);
  bredRef.current = bred;
  useEffect(() => {
    if (!bred || Platform.OS === 'web') return;
    void getJson<boolean>(INFO_NOKKEL, true).then((v) => setInfo(Boolean(v)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const veksleInfo = useCallback(() => {
    setInfo((v) => {
      if (bredRef.current) void setJson(INFO_NOKKEL, !v);
      return !v;
    });
  }, []);
  const zoom = useCallback((steg: ZoomKommando['steg']) => setZoomK((k) => ({ n: k.n + 1, steg })), []);

  // Sveip opp/ned fra bildet eller videoen. Handlerne er stabile (refs), så sidene ikke tegnes på nytt for hvert sveip.
  const sveipState = useRef({ mode: null as 'ned' | 'opp' | null, closing: false });
  const sveipCtx = useRef({ phoneInfo: false, info: false, height: 0, index: 0 });
  const native = Platform.OS !== 'web';
  // Rask fjær nesten uten etterslag (som i Bilder fra Apple). Farten fra fingeren tas med, så det ikke rykker.
  const springBack = useCallback((vy = 0) => {
    const fjaer = { toValue: 0, useNativeDriver: native, stiffness: 420, damping: 38, mass: 1, restDisplacementThreshold: 0.5, restSpeedThreshold: 0.5 };
    Animated.parallel([
      Animated.spring(dragX, fjaer),
      Animated.spring(dragY, { ...fjaer, velocity: vy }),
    ]).start(({ finished }) => {
      // Glasset ble tonet ut under draget: lag knappene på nytt, så de får ekte glass igjen.
      if (finished && hasLiquidGlass) setGlassNokkel((n) => n + 1);
    });
  }, [dragX, dragY, native]);
  // Lukk etter at bildet har glidd ut: uten skjermens egen toning (den ville kommet etter, og gjort det tregt).
  const lukkUtenOvergang = useCallback(() => {
    navigation.setOptions({ animation: 'none' } as never);
    close();
  }, [navigation, close]);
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
        // Fortsett nedover i fartens retning. Bakgrunnen tones ut samtidig (den følger dragY), og visningen lukkes
        // med en gang bildet er ute.
        Animated.timing(dragY, { toValue: ctx.height, duration: utglidningMs(dy, vy, ctx.height), easing: Easing.out(Easing.quad), useNativeDriver: native })
          .start(() => lukkUtenOvergang());
        return;
      }
      springBack(vy);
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
  }), [dragX, dragY, native, lukkUtenOvergang, springBack]);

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

  const isFav = Boolean(detail?.id === current?.id ? detail?.isFavorite : current?.isFavorite);

  // Tastatur på web og iPad: ← → blar, Esc lukker, i info, e rediger, f favoritt, Delete sletter (spør først),
  // + og − zoomer. Ikke mens du skriver, i redigeringen eller med en dialog åpen.
  const tast = useRef<(e: KeyboardEvent) => void>(() => undefined);
  tast.current = (e: KeyboardEvent) => {
    const mal = e.target as HTMLElement | null;
    if (mal && (mal.tagName === 'INPUT' || mal.tagName === 'TEXTAREA' || mal.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey || rediger || dialogApen()) return;
    if (meny) { if (e.key === 'Escape') setMeny(false); return; }
    const k = e.key;
    if (k === 'ArrowRight') go(1);
    else if (k === 'ArrowLeft') go(-1);
    else if (k === 'Escape') close();
    else if (k === 'i' || k === 'I') veksleInfo();
    else if (k === 'f' || k === 'F') void toggleFav();
    else if (k === 'e' || k === 'E') apneRedigering();
    else if (k === 'Delete' || k === 'Backspace') void remove();
    else if (k === '+' || k === '=') zoom('inn');
    else if (k === '-' || k === '−') zoom('ut');
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => tast.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Brede skjermer på web: filmstripen kommer fram når musa er nederst over bildet.
  const infoBredde = bred && info ? INFO_BREDDE : 0;
  useEffect(() => {
    if (Platform.OS !== 'web' || !bred) { setStripe(false); return; }
    const onMove = (e: MouseEvent) => {
      const vis = e.clientY > window.innerHeight - 120 && e.clientX < window.innerWidth - infoBredde;
      setStripe((v) => (v === vis ? v : vis));
    };
    const ut = () => setStripe(false);
    window.addEventListener('mousemove', onMove);
    document.addEventListener('mouseleave', ut);
    return () => { window.removeEventListener('mousemove', onMove); document.removeEventListener('mouseleave', ut); };
  }, [bred, infoBredde]);

  const apneRedigering = () => {
    if (!current) return;
    if (current.type === 'image') setRediger(true);
    else toast('Videoer kan ikke redigeres ennå.');
  };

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

  /** Bytt plassen i lista og bla dit bildet havnet (når stabelen endres). */
  const byttPlass = (nye: Asset[], vis: string) => {
    const r = erstattPlass(list, index, nye, vis);
    setList(r.list);
    setIndex(r.index);
    setTimeout(() => pager.current?.scrollToIndex({ index: r.index, animated: false }), 50);
  };

  const stabelValg = async (id: string) => {
    if (!current || !stabel) return;
    const her = current;
    try {
      if (id === 'stabel-forside') {
        await api.setStackCover(stabel.id, her.id);
        toast('Forsidebildet er byttet');
      } else if (id === 'stabel-ut') {
        const igjen = await api.removeFromStack(stabel.id, [her.id]);
        // Resten av stabelen (eller bildet som er igjen) står foran, bildet du tok ut står for seg selv etter.
        const forside = igjen ? igjen.assets.find((a) => a.id === igjen.coverAssetId) ?? igjen.assets[0] : null;
        const rest = forside ? [{ ...forside, stackId: igjen!.id, stackCount: igjen!.count }] : etterFjerning(stabel.assets, [her.id], her.id).igjen.map(utenStabel);
        byttPlass([...rest, utenStabel(her)], her.id);
        toast('Tatt ut av stabelen');
      } else if (id === 'stabel-los') {
        const alle = stabel.assets.map(utenStabel);
        byttPlass(alle, her.id);
        await api.dissolveStack(stabel.id);
        toast(`Stabelen er løst opp: ${plural(alle.length, 'bilde', 'bilder')}`);
      } else if (id === 'stabel-behold') {
        const andre = stabel.assets.length - 1;
        const ok = await confirm('Behold bare dette bildet?', `${andre === 1 ? 'Det andre bildet' : `De andre ${andre} bildene`} i stabelen flyttes til papirkurven. Du finner ${andre === 1 ? 'det' : 'dem'} der i 30 dager.`, { ok: 'Flytt til papirkurven', danger: true });
        if (!ok) return;
        const n = await api.keepOnlyInStack(stabel.id, her.id);
        byttPlass([{ ...her, stackCount: 1 }], her.id);
        toast(`${plural(n, 'bilde', 'bilder')} i papirkurven`);
      }
    } catch (e) { toast((e as Error).message || 'Kunne ikke endre stabelen.'); }
  };

  const merValg = async (id: string) => {
    if (!current) return;
    if (id.startsWith('stabel-')) { await stabelValg(id); return; }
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

  /** Beskrivelsen fra infopanelet (PATCH /api/assets/:id med description). */
  const lagreBeskrivelse = async (tekst: string | null) => {
    if (!current) return;
    try {
      await api.updateAsset(current.id, { description: tekst });
      toast(tekst ? 'Beskrivelsen er lagret' : 'Beskrivelsen er fjernet');
      refreshDetail();
    } catch (e) {
      toast((e as Error).message || 'Kunne ikke lagre beskrivelsen.');
      throw e;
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

  // Hold riktig side når bredden endres (infopanelet åpnes, skjermen snus). På web kan nettleseren flytte rullingen
  // etter at sidene har fått ny bredde, så vi legger den på plass en gang til litt etterpå.
  useEffect(() => {
    const plass = () => pager.current?.scrollToOffset({ offset: index * size.w, animated: false });
    const t = setTimeout(plass, 0);
    const t2 = Platform.OS === 'web' ? setTimeout(plass, 120) : undefined;
    return () => { clearTimeout(t); if (t2) clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w]);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, size.w));
    if (i !== index && i >= 0 && i < list.length) setIndex(i);
  };

  const faces = (detail && detail.id === current?.id && info && showFaces ? detail.faces : null) ?? INGEN_ANSIKTER;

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
        zoom={zoomK}
        aktiv={active}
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
  }, [size.w, size.h, index, faces, live, liveReady, holdStart, holdEnd, liveEnded, sveip, onTap, zoomK]);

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
    ...(visStabel && stabel ? [{ id: 'stabel', tittel: `Stabel (${stabel.assets.length})`, icon: 'stack' as const, under: [
      ...(stabel.coverAssetId !== current?.id ? [{ id: 'stabel-forside', tittel: 'Velg som forsidebilde', icon: 'check' as const }] : []),
      { id: 'stabel-behold', tittel: 'Behold bare dette', icon: 'trash' as const, undertekst: 'De andre går til papirkurven', fare: true },
      { id: 'stabel-ut', tittel: 'Ta ut av stabel', icon: 'minus' as const, undertekst: 'Vises for seg selv i tidslinjen' },
      { id: 'stabel-los', tittel: 'Løs opp stabel', icon: 'close' as const, undertekst: 'Alle bildene vises hver for seg' },
    ] }] : []),
    { id: 'last-ned', tittel: 'Last ned', icon: 'download' },
  ];

  const data = useMemo(() => list, [list]);
  // Fast identitet: en ny liste hver gang ville tegnet alle sidene på nytt (også når et sveip starter).
  const extraData = useMemo(() => [size.w, size.h, index, faces, live, liveReady, zoomK], [size.w, size.h, index, faces, live, liveReady, zoomK]);

  // Verktøyraden på brede skjermer på web og Android (iPad har kapsler i glass i stedet).
  const verktoy: Verktoy[] = [
    { id: 'del', icon: 'share', label: 'Del', onPress: () => { if (current) void A.shareAssets([current.id]); } },
    { id: 'rediger', icon: 'sliders', label: erBilde ? 'Rediger' : 'Videoer kan ikke redigeres ennå', tast: 'E', onPress: apneRedigering, dempet: !erBilde },
    { id: 'zoom', icon: zoomed ? 'zoomOut' : 'zoomIn', label: zoomed ? 'Zoom ut' : 'Zoom inn', tast: '+ −', onPress: () => zoom('veksle'), dempet: !erBilde },
    { id: 'info', icon: 'info', label: info ? 'Skjul info' : 'Vis info', tast: 'I', onPress: veksleInfo, aktiv: info },
    { id: 'favoritt', icon: 'heart', label: isFav ? 'Fjern fra favoritter' : 'Favoritt', tast: 'F', onPress: () => void toggleFav(), color: isFav ? colors.accent : undefined, fill: isFav ? colors.accent : undefined },
    { id: 'slett', icon: 'trash', label: 'Slett', tast: 'Del', onPress: () => void remove() },
    { id: 'mer', icon: 'more', label: 'Mer', onPress: () => setMeny(true) },
  ];

  const datoKnapp = (
    <Pressable onPress={bred ? veksleInfo : () => setInfo((v) => !v)} accessibilityRole="button" accessibilityLabel={`${kapsel.dag} ${kapsel.tid}. ${info && ipadOppsettMulig ? 'Skjul' : 'Vis'} info`}
      style={(p) => [p.pressed && { transform: [{ scale: 0.97 }] }]}>
      <Glass interactive radius={KNAPP / 2} klipp={false} style={{ height: KNAPP }}>
        <View style={st.kapsel}>
          <T weight="semibold" size={14} color="#fff" numberOfLines={1}>{kapsel.dag}</T>
          <T size={11.5} mono color="rgba(242,242,238,0.72)" numberOfLines={1}>{kapsel.tid}</T>
        </View>
      </Glass>
    </Pressable>
  );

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
              extraData={extraData}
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

        {chrome && bred && !ipadOppsettMulig ? (
          <Animated.View key={`topp-${glassNokkel}`} style={[st.top, st.toppBred, { opacity: chromeOpacity, paddingTop: toppY }]} pointerEvents="box-none">
            <View style={st.toppVenstre} pointerEvents="box-none">
              <GlassKnapp icon="back" label="Lukk (Esc)" onPress={close} />
              {isLive ? <LivePille auto={auto} spiller={live.playing !== null} onAuto={toggleLive} onHoldStart={holdStart} onHoldSlutt={holdEnd} /> : null}
            </View>
            <Verktoyrad verktoy={verktoy} />
          </Animated.View>
        ) : chrome && bred ? (
          <Animated.View key={`topp-${glassNokkel}`} style={[st.top, st.toppBred, { opacity: chromeOpacity, paddingTop: toppY }]} pointerEvents="box-none">
            <View style={[StyleSheet.absoluteFill, st.toppMidtBred, { paddingTop: toppY }]} pointerEvents="box-none">
              {datoKnapp}
              {isLive ? <View style={{ marginTop: 8 }}><LivePille auto={auto} spiller={live.playing !== null} onAuto={toggleLive} onHoldStart={holdStart} onHoldSlutt={holdEnd} /></View> : null}
            </View>
            {/* Tilbake og kapselen står inntil hverandre: én glassgruppe, som i systemets verktøylinjer. */}
            <GlassGruppe style={st.toppVenstre}>
              <GlassKnapp icon="back" label="Lukk (Esc)" onPress={close} />
              <GlassKapsel>
                <KapselKnapp icon="share" label="Del" onPress={() => { if (current) void A.shareAssets([current.id]); }} />
                <KapselKnapp icon="heart" label={isFav ? 'Fjern fra favoritter (F)' : 'Favoritt (F)'} onPress={() => void toggleFav()} color={isFav ? colors.accent : '#fff'} fill={isFav ? colors.accent : undefined} />
              </GlassKapsel>
            </GlassGruppe>
            <GlassKapsel>
              <KapselKnapp icon="sliders" label={erBilde ? 'Rediger (E)' : 'Videoer kan ikke redigeres ennå'} onPress={apneRedigering} color={erBilde ? '#fff' : 'rgba(242,242,238,0.4)'} />
              {Platform.OS === 'web' && erBilde ? <KapselKnapp icon={zoomed ? 'zoomOut' : 'zoomIn'} label={zoomed ? 'Zoom ut (−)' : 'Zoom inn (+)'} onPress={() => zoom('veksle')} /> : null}
              <KapselKnapp icon="info" label={info ? 'Skjul info (I)' : 'Vis info (I)'} onPress={veksleInfo} aktiv={info} />
              <KapselKnapp icon="trash" label="Slett (Delete)" onPress={() => void remove()} />
              <KapselKnapp icon="more" label="Mer" onPress={() => setMeny(true)} />
            </GlassKapsel>
          </Animated.View>
        ) : chrome ? (
          <Animated.View key={`topp-${glassNokkel}`} style={[st.top, { opacity: chromeOpacity, paddingTop: toppY }]} pointerEvents="box-none">
            <GlassKnapp icon="back" label="Lukk" onPress={close} />
            <View style={st.toppMidt} pointerEvents="box-none">
              {datoKnapp}
              {isLive ? (
                <View style={{ marginTop: 8 }}>
                  <LivePille auto={auto} spiller={live.playing !== null} onAuto={toggleLive} onHoldStart={holdStart} onHoldSlutt={holdEnd} />
                </View>
              ) : null}
            </View>
            <GlassKnapp icon="more" label="Mer" size={24} onPress={() => setMeny(true)} />
          </Animated.View>
        ) : null}

        {/* Stabelraden: under datokapselen (og LIVE-pillen), midt på. */}
        {chrome && !lysbilder && visStabel && stabel ? (
          <Animated.View style={[st.stabel, { top: toppY + (bred && !ipadOppsettMulig ? 54 : KNAPP + 10) + (isLive && !(bred && !ipadOppsettMulig) ? 44 : 0), opacity: chromeOpacity }]} pointerEvents="box-none">
            <StabelRad bilder={stabel.assets} aktivId={current?.id} forsideId={stabel.coverAssetId} maksBredde={Math.min(560, size.w - 28)} onVelg={velgIStabel} />
          </Animated.View>
        ) : null}

        {/* Filmstripen. iPad: alltid med kontrollene. Web og Android: når musa er nederst. */}
        {bred && (ipadOppsettMulig ? (stripe || chrome) && !lysbilder : stripe) && list.length > 1 ? (
          <View style={st.stripeBred} pointerEvents="box-none">
            <Filmstripe list={list} index={index} bredde={size.w} onVelg={velg} />
          </View>
        ) : null}

        {chrome && !phoneInfo && !bred ? (
          <Animated.View key={`bunn-${glassNokkel}`} style={[st.bunn, { opacity: chromeOpacity, paddingBottom: (wide ? 12 : insets.bottom) + 8 }]} pointerEvents="box-none">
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

        {bred && chrome && list.length > 1 ? (
          <>
            {index > 0 ? <GlassKnapp icon="chevronLeft" label="Forrige (←)" size={24} onPress={() => go(-1)} style={[st.navBred, { left: 16 }]} /> : null}
            {index < list.length - 1 ? <GlassKnapp icon="chevronRight" label="Neste (→)" size={24} onPress={() => go(1)} style={[st.navBred, { right: 16 }]} /> : null}
          </>
        ) : Platform.OS === 'web' && wide && chrome && list.length > 1 ? (
          <>
            {index > 0 ? <IconButton icon="back" label="Forrige" onPress={() => go(-1)} color="#fff" style={[st.nav, { left: 12 }]} /> : null}
            {index < list.length - 1 ? <IconButton icon="forward" label="Neste" onPress={() => go(1)} color="#fff" style={[st.nav, { right: 12 }]} /> : null}
          </>
        ) : null}
      </View>

      {info ? (
        <Animated.View style={bred ? [st.side, st.sideBred, { opacity: bgOpacity }] : wide ? [st.side, { opacity: bgOpacity }] : [st.sheet, { paddingBottom: insets.bottom }]}>
          <InfoPanel
            detail={detail && detail.id === current?.id ? detail : null}
            loading={loading}
            onClose={bred ? veksleInfo : () => setInfo(false)}
            showFaces={showFaces}
            onToggleFaces={() => setShowFaces((v) => !v)}
            bred={bred}
            onEndreDato={() => void merValg('dato')}
            onEndreSted={() => void merValg('sted')}
            onBeskrivelse={lagreBeskrivelse}
          />
        </Animated.View>
      ) : null}

      {meny ? <MerMeny topp={toppY + (bred ? 52 : KNAPP) + 8} hoyre={12 + infoBredde} rad={radValg} valg={menyValg} onVelg={(v) => void merValg(v)} onLukk={() => setMeny(false)} /> : null}
      {rediger && current ? (
        <Redigering
          asset={current}
          detail={detail?.id === current.id ? detail : null}
          onLukk={() => setRediger(false)}
          onLagret={(nyId, modus) => { setRediger(false); void settInn(nyId, modus === 'erstatt'); }}
        />
      ) : null}
      <EksportVert />
      {/* Dialoger og meldinger i denne skjermen. Den er modal på iOS, så rotens vinduer synes ikke over den.
          Bare mens skjermen er øverst: ligger en annen skjerm over, viser roten dem. */}
      {fokus ? <DialogHost lokal /> : null}
      {fokus ? <ToastHost lokal /> : null}
    </View>
  );
}

const st = StyleSheet.create({
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 14 },
  toppMidt: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  stabel: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  kapsel: { height: KNAPP, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', minWidth: 120 },
  bunn: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12 },
  bunnRad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  toppBred: { justifyContent: 'space-between', paddingHorizontal: 16 },
  toppVenstre: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  toppMidtBred: { alignItems: 'center' },
  navBred: { position: 'absolute', top: '50%', marginTop: -23 },
  stripeBred: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 14, paddingBottom: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  sideBred: { width: INFO_BREDDE },
  nav: { position: 'absolute', top: '50%', marginTop: -21, backgroundColor: 'rgba(20,20,21,0.7)' },
  side: { width: 360, borderLeftWidth: 1, borderLeftColor: colors.line },
  sheet: { flex: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  face: { position: 'absolute', borderWidth: 2, borderColor: colors.gold, borderRadius: 8 },
  faceTag: { position: 'absolute', top: '100%', marginTop: 4, left: -2, backgroundColor: colors.gold, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, maxWidth: 140 },
});
