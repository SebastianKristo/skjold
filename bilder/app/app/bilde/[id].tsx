import { LinearGradient } from 'expo-linear-gradient';
import { MaterialKnapp, MaterialRad } from '../../src/components/visning/MaterialKnapper';
import { Bildetekst } from '../../src/components/visning/Bildetekst';
import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, type ComponentRef, type ReactElement } from 'react';
import { FlatList, Platform, StyleSheet, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, FadeIn, FadeInDown, runOnJS, scrollTo, useDerivedValue, useAnimatedRef, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { Pressable } from '../../src/components/Trykk';
import { router, useIsFocused, useLocalSearchParams, useNavigation } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useReduserBevegelse } from '../../src/bevegelse';
import { favorittKo } from '../../src/favoritt';
import * as A from '../../src/actions';
import { api } from '../../src/api';
import { useIsWide } from '../../src/hooks';
import { InfoPanel } from '../../src/components/InfoPanel';
import { LiveVideo } from '../../src/components/LiveVideo';
import { setLiveAuto, useLiveAuto } from '../../src/live';
import { liveLoops, liveReducer } from '../../src/livePlayback';
import { T } from '../../src/components/ui';
import { GlassGruppe, GlassTrykk, hasLiquidGlass } from '../../src/components/Glass';
import { datoKapsel, telefonKapsel } from '../../src/components/visning/datoKapsel';
import { Filmstripe, KILDE_BILDE, KILDE_INGEN, KILDE_STRIPE, IPAD_STEG, STEG, type StripeSynk } from '../../src/components/visning/Filmstripe';
import { GlassKapsel, GlassKnapp, KapselKnapp, KNAPP } from '../../src/components/visning/Kontroller';
import { LivePille } from '../../src/components/visning/LivePille';
import { MerMeny, type MenyValg } from '../../src/components/visning/MerMeny';
import { StabelRad } from '../../src/components/visning/StabelRad';
import { byttIStabel, erstattPlass, etterFjerning, utenStabel } from '../../src/stablerLogikk';
import { plural } from '../../src/format';
import { endreDato, endreSted, ikkeVisPerson, kopierBilde, personerIBildet, tilAvlukketMappe, utAvLaastMappe } from '../../src/components/visning/handlinger';
import { Redigering } from '../../src/components/redigering/Redigering';
import { EksportVert, lagreRedigert } from '../../src/components/redigering/lagre';
import { NY_REDIGERING } from '../../src/redigering/justering';
import { toast } from '../../src/store';
import { KONTROLL_BUNN, KONTROLL_TOPP, VideoPage } from '../../src/components/VideoPage';
import { MobilZoom } from '../../src/components/MobilZoom';
import { ZoomImage, type ZoomKommando } from '../../src/components/ZoomImage';
import { BRED_VISNING, INFO_BREDDE, INFO_NOKKEL, infoValgNa, Verktoyrad, type Verktoy } from '../../src/components/visning/Verktoyrad';
import { ipadOppsettMulig } from '../../src/components/layout';
import { editWeb } from '../../src/webEditor';
import { confirm, dialogApen, DialogHost, ToastHost } from '../../src/components/Dialog';
import { DelFremdrift } from '../../src/components/DelFremdrift';
import { DelArkVert } from '../../src/components/DelArk';
import { getJson, setJson } from '../../src/storage';
import { getViewerList, heroFor } from '../../src/store';
import { nyMedieSide, visningsSkala, flytSkala, bildeinfoDrag, lukkBildeinfo, starterNed, bildeRekt, fitSize, ipadRamme, IPAD_RADIUS, draRekt, restTid, bildeKurve, APNE_MS, returMs, FJAER_TILBAKE, HERO_RADIUS, mellom, RETNING_TERSKEL, skalApneInfo, skalLukke, sveipBakgrunn, sveipSkala, utglidningMs, type Rekt } from '../../src/sveip';
import { AssetImage } from '../../src/components/Thumb';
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
 * Dra bildet (eller videoen) ned for å lukke (som i Apple Bilder og Google Foto, se docs/bevegelser.md): det følger
 * fingeren begge veier, krymper gradvis (ned til 70 %), og bakgrunnen tones ut. Slipper du langt nok ned eller med fart,
 * flyr bildet tilbake til ruta si i rutenettet (hero: plass, størrelse og avrundede hjørner). Synes ikke ruta, glir
 * bildet ut (140–220 ms). Ellers fjærer det tilbake. Dra opp åpner infopanelet. Alt dette går på UI-tråden
 * (gesture-handler + reanimated); bladingen venter til dra-ned har gitt seg (requireExternalGestureToFail).
 * Filmstripen er en karusell: dra i den for å skrubbe gjennom bildene, og den ruller med når du blar (Filmstripe.tsx).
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
  const iphone = Platform.OS === 'ios' && !Platform.isPad;
  // Android bruker samme knapper og infoark både på utsiden og innsiden av Fold.
  const android = Platform.OS === 'android';
  const wide = useIsWide() && !iphone && !android;
  const ipad = ipadOppsettMulig && wide && (Platform.OS !== 'ios' || Platform.isPad);
  const bred = ipad || (!android && !iphone && win.width >= BRED_VISNING);
  const steg = ipad ? IPAD_STEG : STEG;
  const [start] = useState(() => getViewerList().findIndex((a) => a.id === id));
  const [list, setList] = useState<Asset[]>(() => start < 0 ? [] : getViewerList());
  const [index, setIndex] = useState(Math.max(0, start));
  const [zoomed, setZoomed] = useState(false);
  const [chrome, setChrome] = useState(true);
  const [info, setInfo] = useState(() => Platform.OS !== 'web' && !ipad && bred && infoValgNa());
  const [rammeVedZoom, setRammeVedZoom] = useState(false);
  const infoBredde = bred && info ? (ipad ? Math.min(INFO_BREDDE, win.width - 404) : INFO_BREDDE) : 0;
  // Også en utbrettet Fold har statuslinje, og innrykket endres ved rotasjon.
  const toppY = Platform.OS === 'web' ? (win.width <= 490 ? 10 : 16) : ipad ? Math.max(insets.top, 24) + 8 : Math.max(insets.top, wide ? 8 : 0) + 6;
  const kant = Math.max(insets.left, insets.right);
  const smal = ipad && win.width - infoBredde < 660;
  const bunn = Math.max(20, insets.bottom);
  const ramme = ipad && (zoomed ? rammeVedZoom : chrome) ? ipadRamme(toppY, bunn, smal, list.length > 1) : null;
  const topp = ramme?.marginTop ?? 0;
  // Start med riktig bredde når infopanelet står ved siden av bildet, så bladingen ikke viser nabobildet før onLayout.
  const [size, setSize] = useState(() => ({ w: win.width - (wide && info ? (bred ? INFO_BREDDE : 360) : 0), h: win.height - topp - (ramme?.marginBottom ?? 0) }));
  const [zoomK, setZoomK] = useState<ZoomKommando>({ n: 0, steg: 'veksle' });
  const [stripe, setStripe] = useState(false);
  const [showFaces, setShowFaces] = useState(true);
  const [detail, setDetail] = useState<AssetDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [meny, setMeny] = useState(false);
  const [rediger, setRediger] = useState(false);
  const [lysbilder, setLysbilder] = useState(false);
  const pager = useAnimatedRef<FlatList<Asset>>();
  // Sveip ned for å lukke: om et sveip pågår (da står bladingen stille). Selve bevegelsen ligger i delte verdier under.
  const [dismissing, setDismissing] = useState(false);
  // Mens du skrubber i filmstripen: vis miniatyrene, last de skarpe bildene når du stopper.
  const [skrubber, setSkrubber] = useState(false);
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

  const direkte = useRef<AssetDetail | null>(null);
  // Åpnet direkte (lenke eller ny fane): bare dette bildet.
  useEffect(() => {
    if (list[index]?.id === id || list.some((a) => a.id === id)) return;
    let aktiv = true;
    api.asset(id).then((d) => {
      if (!aktiv) return;
      direkte.current = d;
      setList([d]);
      setIndex(0);
      setDetail(d);
    }).catch(() => undefined);
    return () => { aktiv = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const current = list[index];
  // Ved lange hopp i filmstripen kan den zoomede siden allerede være avmontert.
  useEffect(() => { if (Platform.OS !== 'web') setZoomed(false); }, [current?.id]);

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

  const redusert = useReduserBevegelse();
  const iosOvergang = ipad || (Platform.OS === 'ios' && !wide);

  const [aapning] = useState(() => {
    if (!iosOvergang || !current || redusert) return null;
    const rute = heroFor(current.id);
    if (!rute) return null;
    const bilde = bildeRekt(current, { x: 0, y: topp, ...size });
    return { rute, bilde };
  });
  // La UI-tråden fullføre zoomen før filmstripen, tekstgjenkjenning og spilleren starter.
  const [aapner, setAapner] = useState(Boolean(aapning));
  const visInnhold = useCallback(() => setAapner(false), []);

  // «Nylig sett» i Søk.
  // Ikke mens du skrubber i filmstripen (da går det mange bilder i sekundet): først der du stopper.
  useEffect(() => { if (current && !skrubber && !aapner) api.markViewed(current.id); }, [current?.id, skrubber, aapner]);

  // Detaljene (exif, ansikter, ting, album) til bildet som vises.
  useEffect(() => {
    if (!current || skrubber || aapner) return;
    const hentet = direkte.current;
    direkte.current = null;
    if (hentet?.id === current.id) { setLoading(false); return; }
    let alive = true;
    setLoading(true);
    api.asset(current.id)
      .then((d) => alive && setDetail(d))
      .catch(() => alive && setDetail(null))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [current?.id, api.version, skrubber, aapner]);

  // Stabelen bildet er med i: bildene i den, til stabelraden. Tidslinjen gir stack_id; ellers fra detaljene.
  const [stabel, setStabel] = useState<Stack | null>(null);
  const stabelId = current?.stackId ?? (detail && detail.id === current?.id ? detail.stack?.id : null) ?? null;
  useEffect(() => {
    if (!stabelId || skrubber || aapner) { setStabel(null); return; }
    let alive = true;
    api.stack(stabelId)
      .then((s) => alive && setStabel(s.assets.length >= 2 ? s : null))
      .catch(() => alive && setStabel(null));
    return () => { alive = false; };
  }, [stabelId, api.version, skrubber, aapner]);
  const visStabel = Boolean(stabel && current && stabel.assets.some((a) => a.id === current.id));
  const velgIStabel = useCallback((a: Asset) => setList((l) => byttIStabel(l, index, a)), [index]);

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), []);

  // Brede skjermer: husk om infopanelet var åpent (iPad åpner alltid med hele bildet).
  const bredRef = useRef(bred);
  bredRef.current = bred;
  useEffect(() => {
    if (ipad || !bred || Platform.OS === 'web') return;
    void getJson<boolean>(INFO_NOKKEL, true).then((v) => setInfo(Boolean(v)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const veksleInfo = useCallback(() => {
    setInfo((v) => {
      if (bredRef.current && !ipad) void setJson(INFO_NOKKEL, !v);
      return !v;
    });
  }, [ipad]);
  const zoom = useCallback((steg: ZoomKommando['steg']) => setZoomK((k) => ({ n: k.n + 1, steg })), []);

  // Lukk etter at bildet har fløyet eller glidd ut: uten skjermens egen toning (den ville kommet etter, og gjort det tregt).
  const lukkUtenOvergang = useCallback(() => {
    if (Platform.OS !== 'ios') navigation.setOptions({ animation: 'none' } as never);
    close();
  }, [navigation, close]);

  const go = useCallback((d: number) => {
    const next = Math.max(0, Math.min(list.length - 1, index + d));
    if (next === index) return;
    setIndex(next);
    pager.current?.scrollToIndex({ index: next, animated: Platform.OS !== 'web' });
  }, [index, list.length]);

  // Hopp rett til et bilde (filmstripen).
  const valgtSide = useRef(index);
  valgtSide.current = index;
  const velg = useCallback((i: number) => {
    if (i === valgtSide.current || i < 0 || i >= list.length) return;
    setIndex(i);
    pager.current?.scrollToIndex({ index: i, animated: false });
  }, [list.length, pager]);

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

  const [hjerter, settHjerter] = useState<Record<string, boolean>>({});
  const [trykkHjerte] = useState(() => favorittKo(
    (id, verdi) => api.updateAssets([id], { is_favorite: verdi }),
    (id, verdi) => settHjerter(f => ({ ...f, [id]: verdi })),
    () => toast('Kunne ikke lagre favoritt. Prøv igjen.'),
  ));
  const isFav = hjerter[current?.id] ?? Boolean(detail?.id === current?.id ? detail?.isFavorite : current?.isFavorite);

  // Tastatur på web og iPad: ← → blar, Esc lukker, i info, e rediger, f favoritt, Delete sletter (spør først),
  // + og − zoomer. Ikke mens du skriver, i redigeringen eller med en dialog åpen.
  const tast = useRef<(e: KeyboardEvent) => void>(() => undefined);
  tast.current = (e: KeyboardEvent) => {
    const mal = e.target as HTMLElement | null;
    if (mal && (mal.tagName === 'INPUT' || mal.tagName === 'TEXTAREA' || mal.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey || e.altKey || rediger || dialogApen() || document.getElementById('editor')) return;
    if (meny) { if (e.key === 'Escape') setMeny(false); return; }
    const k = e.key;
    if (k.toLowerCase() === 'd') void merValg('last-ned');
    else if (k.toLowerCase() === 'a') void merValg('skjul');
    else if (k === 'ArrowRight') go(1);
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
    if (Platform.OS === 'web' && current.type === 'image' && !current.folderId) void editWeb(current);
    else if (current.type === 'image') setRediger(true);
    else toast('Videoer kan ikke redigeres ennå.');
  };

  const toggleFav = () => {
    if (current) void trykkHjerte(current.id, isFav);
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
      case 'slett': await remove(); break;
      case 'zoom': zoom('veksle'); break;
      case 'favoritt': toggleFav(); break;
      case 'format': void editWeb(current, 3); break;
      case 'standard': setRediger(true); break;
      case 'kopier': await kopierBilde(current.id); break;
      case 'dupliser': await dupliser(); break;
      case 'skjul': await doArchive(); break;
      case 'lysbilder': setInfo(false); setChrome(false); setLysbilder(true); break;
      case 'album': await A.addToAlbum([current.id]); break;
      case 'mappe': if (await tilAvlukketMappe(current.id, current.folderId)) taUt(current.id); break;
      case 'mappe-ut': if (current.folderId && (await utAvLaastMappe(current.id, current.folderId))) taUt(current.id); break;
      case 'dato': if (await endreDato(current)) refreshDetail(); break;
      case 'sted': if (await endreSted(current)) refreshDetail(); break;
      case 'person': if (await ikkeVisPerson(d)) refreshDetail(); break;
      case 'del-lenke': await A.shareLink([current.id]); break;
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
    if (size.w !== width || size.h !== height) setSize({ w: width, h: height });
  };

  // Hold riktig side når bredden endres (infopanelet åpnes, skjermen snus). På web kan nettleseren flytte rullingen
  // etter at sidene har fått ny bredde, så vi legger den på plass en gang til litt etterpå.
  useLayoutEffect(() => {
    const plass = () => pager.current?.scrollToOffset({ offset: index * size.w, animated: false });
    if (ipad) { plass(); return; }
    const t = setTimeout(plass, 0);
    const t2 = Platform.OS === 'web' ? setTimeout(plass, 120) : undefined;
    return () => { clearTimeout(t); if (t2) clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.w, ipad]);

  const onScrollEnd = (x: number) => {
    const i = Math.round(x / Math.max(1, size.w));
    if (i !== index && i >= 0 && i < list.length) setIndex(i);
  };

  const faces = (detail && detail.id === current?.id && info && showFaces ? detail.faces : null) ?? INGEN_ANSIKTER;

  // Samme fremdrift styrer panelet og bildet. Behold bildelisten montert under hele draget.
  const infoIOS = iphone && info;
  const infoDel = useSharedValue(0);
  const grepStart = useSharedValue(-1);
  const header = Math.min(win.width, Math.round(win.height * 0.48));
  const reise = Math.max(1, win.height - header);
  // Panelet forblir montert under lukking. Neste trykk følger målet, ikke monteringsstatusen.
  const infoMaal = useSharedValue(0);
  const skjulInfo = useCallback(() => {
    if (infoMaal.value === 0) setInfo(false);
  }, [infoMaal]);
  const animerInfo = useCallback((maal: number, fart?: number) => {
    'worklet';
    infoMaal.value = maal;
    const slutt = (ferdig?: boolean) => {
      'worklet';
      if (ferdig && maal === 0) runOnJS(skjulInfo)();
    };
    if (fart !== undefined) {
      infoDel.value = withSpring(maal, { ...FJAER_TILBAKE, overshootClamping: true, velocity: -fart / reise }, slutt);
    } else {
      const duration = restTid(maal ? 210 : 180, Math.abs(maal - infoDel.value));
      infoDel.value = withTiming(maal, { duration, easing: Easing.out(Easing.quad) }, slutt);
    }
  }, [infoDel, infoMaal, reise, skjulInfo]);
  useEffect(() => {
    if (infoIOS) animerInfo(1);
    else { infoDel.value = 0; infoMaal.value = 0; }
  }, [infoIOS, animerInfo, infoDel, infoMaal]);
  const lukkInfo = useCallback(() => {
    if (iphone) animerInfo(0);
    else setInfo(false);
  }, [iphone, animerInfo]);
  const byttInfo = () => {
    if (!info) setInfo(true);
    else if (iphone && infoMaal.value === 0) animerInfo(1);
    else lukkInfo();
  };
  const stripeInfoStil = useAnimatedStyle(() => ({ opacity: 1 - infoDel.value }));
  const infoRull = useSharedValue(0);
  useEffect(() => { infoRull.value = 0; }, [current?.id, infoIOS, infoRull]);
  const rullStart = useSharedValue(0);
  const rullInfo = useAnimatedScrollHandler(e => { infoRull.value = Math.max(0, e.contentOffset.y); });
  const [grepGest, panelGest] = useMemo(() => {
    const dra = (innhold: boolean) => Gesture.Pan().maxPointers(1)
      .activeOffsetY(4).failOffsetY(-4).failOffsetX([-12, 12])
      .onBegin(() => { rullStart.value = innhold ? infoRull.value : 0; })
      .onUpdate(e => {
        const dy = bildeinfoDrag(e.translationY, rullStart.value);
        if (grepStart.value < 0) {
          if (!dy) return;
          cancelAnimation(infoDel);
          grepStart.value = infoDel.value;
        }
        infoDel.value = Math.max(0, Math.min(1, grepStart.value - dy / reise));
      })
      .onEnd(e => {
        if (grepStart.value < 0) return;
        const lukk = lukkBildeinfo((1 - infoDel.value) * reise, e.velocityY, reise);
        animerInfo(lukk ? 0 : 1, e.velocityY);
      })
      .onFinalize((_, ok) => {
        if (!ok && grepStart.value >= 0) animerInfo(1);
        grepStart.value = -1;
      });
    return [dra(false), Gesture.Simultaneous(Gesture.Native(), dra(true))] as const;
  }, [infoDel, infoRull, rullStart, grepStart, reise, animerInfo]);
  const arkStil = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - infoDel.value) * reise }] }));
  const pass = fitSize(current ?? {}, size.w, size.h);
  const utsnitt = pass.w && pass.h ? Math.max(size.w / pass.w, (header + 64) / pass.h) : 1;

  const lysbilderRef = useRef(lysbilder);
  lysbilderRef.current = lysbilder;
  const onTap = useCallback(() => {
    if (lysbilderRef.current) { setLysbilder(false); setChrome(true); return; }
    if (iphone && info) { lukkInfo(); return; }
    setChrome((c) => !c);
  }, [iphone, info, lukkInfo]);

  // Behold samme bildeflate under zoom. En høydeendring nullstiller ellers utsnittet.
  const onZoom = useCallback((aktiv: boolean) => {
    if (aktiv) setRammeVedZoom(chrome);
    setZoomed(aktiv);
  }, [chrome]);



  const phoneInfo = info && !wide;

  // ---------- Dra ned for å lukke, på UI-tråden ----------
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  /** 0: ingen, 1: ned (lukk), 2: opp (info), 3: ned med infopanelet åpent på telefon (lukker panelet). */
  const modus = useSharedValue(0);
  const startY = useSharedValue(0);
  const lukker = useSharedValue(false);
  const hoydeSv = useSharedValue(size.h);
  const erVideo = useSharedValue(false);
  const infoTelefon = useSharedValue(phoneInfo);
  /** Bildet i ro (i vinduet), ruta det skal fly til, og hvor det var da du slapp. */
  const heroFra = useSharedValue<Rekt>(aapning?.bilde ?? { x: 0, y: 0, w: 0, h: 0 });
  const heroTil = useSharedValue<Rekt>(aapning?.rute ?? { x: 0, y: 0, w: 0, h: 0 });
  const heroStart = useSharedValue<Rekt>(aapning?.bilde ?? { x: 0, y: 0, w: 0, h: 0 });
  /** Hvor visningen selv står i vinduet (hero-bildet tegnes i visningen). */
  const rot = useSharedValue({ x: 0, y: 0 });
  const hero = useSharedValue(aapning ? 1 : 0);
  const heroPaa = useSharedValue(Boolean(aapning));
  /** 0 → 1 når visningen lukkes: bakgrunn og knapper tones helt ut. */
  const ut = useSharedValue(aapning ? 1 : 0);
  const heroId = iosOvergang && !redusert && !skrubber ? current?.id : null;
  useEffect(() => {
    if (!aapning) return;
    ut.value = withTiming(0, { duration: 155, easing: Easing.out(Easing.quad) });
    hero.value = withTiming(0, { duration: APNE_MS, easing: bildeKurve }, ferdig => {
      if (ferdig) heroPaa.value = false;
      // Også ved avbrudd fra et nytt sveip som kan fjære tilbake.
      runOnJS(visInnhold)();
    });
  }, [aapning, hero, heroPaa, ut, visInnhold]);
  const rotRef = useRef<ComponentRef<typeof View>>(null);
  const flateRef = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    hoydeSv.value = size.h;
    erVideo.value = current?.type === 'video';
    infoTelefon.value = phoneInfo;
  }, [size.h, current?.type, phoneInfo, hoydeSv, erVideo, infoTelefon]);

  const sveipCtx = useRef({ asset: current, w: size.w, h: size.h, index });
  sveipCtx.current = { asset: current, w: size.w, h: size.h, index };
  // Gjør målet klart før raske kast. Mål igjen ved drag for å fange opp endret layout.
  useEffect(() => {
    if (!current || !iosOvergang || redusert || skrubber || aapner) return;
    heroFra.value = bildeRekt(current, { x: 0, y: topp, ...size });
    heroTil.value = heroFor(current.id) ?? { x: 0, y: 0, w: 0, h: 0 };
  }, [current, size, topp, iosOvergang, redusert, skrubber, aapner, heroFra, heroTil]);
  /** Draget ned har startet: finn hvor bildet står og hvor ruta i rutenettet er (hero). */
  const forbered = useCallback(() => {
    setDismissing(true);
    const c = sveipCtx.current;
    if (!c.asset || redusert) return;
    heroTil.value = heroFor(c.asset.id) ?? { x: 0, y: 0, w: 0, h: 0 };
    rotRef.current?.measureInWindow((x, y) => { rot.value = { x: x ?? 0, y: y ?? 0 }; });
    flateRef.current?.measureInWindow((x, y) => {
      heroFra.value = bildeRekt(c.asset, { x: x ?? 0, y: y ?? 0, w: c.w, h: c.h });
    });
  }, [heroFra, heroTil, rot, redusert]);
  /** Bildet fjæret tilbake. */
  const tilbake = useCallback(() => {
    setDismissing(false);
    // Bladingen kan ha flyttet seg litt før sveipet ble bestemt: legg siden tilbake på plass.
    pager.current?.scrollToIndex({ index: sveipCtx.current.index, animated: true });
    // Glasset ble tonet ut under draget: lag knappene på nytt, så de får ekte glass igjen.
    if (hasLiquidGlass) setGlassNokkel((n) => n + 1);
  }, [pager]);
  const apneInfo = useCallback(() => { if (iphone || android) setChrome(true); setInfo(true); }, [iphone, android]);


  const lukkGest = useMemo(() => Gesture.Pan()
    .enabled(!zoomed && !rediger && list.length > 0)
    .maxPointers(1)
    // Loddrett først: bestemmes etter RETNING_TERSKEL punkter. Går fingeren tydelig til siden først, får bladingen den.
    .activeOffsetY([-RETNING_TERSKEL, RETNING_TERSKEL])
    .failOffsetX([-RETNING_TERSKEL * 1.5, RETNING_TERSKEL * 1.5])
    .onTouchesDown((e, m) => {
      'worklet';
      // Video: spolelinja og knappene øverst og nederst får være i fred.
      const t = e.allTouches[0];
      if (t) startY.value = t.absoluteY;
      if (erVideo.value && t && (android ? t.y > hoydeSv.value - 64 : t.y < KONTROLL_TOPP || t.y > hoydeSv.value - KONTROLL_BUNN)) m.fail();
    })
    .onStart((e) => {
      'worklet';
      if (lukker.value) return;
      // Et nytt sveip kan avbryte åpningen uten å vente på animasjonen.
      hero.value = 0;
      ut.value = 0;
      heroPaa.value = false;
      const ned = starterNed(e.translationY, e.absoluteY, startY.value, e.velocityY);
      if (infoTelefon.value) { modus.value = ned || android ? 3 : 0; return; }
      modus.value = ned ? 1 : 2;
      if (modus.value === 1) runOnJS(forbered)();
    })
    .onUpdate((e) => {
      'worklet';
      if (lukker.value) return;
      if (modus.value === 1) {
        // Bildet følger fingeren begge veier (også tilbake over startpunktet).
        dragX.value = e.translationX;
        dragY.value = e.translationY;
      } else if (modus.value === 2) {
        // Opp: litt motstand, så du ser at noe skjer (infopanelet åpnes når du slipper).
        dragY.value = Math.min(0, e.translationY) * 0.25;
      }
    })
    .onEnd((e, ok) => {
      'worklet';
      if (!ok) return;
      const m = modus.value;
      const dy = e.translationY;
      const vy = e.velocityY / 1000; // punkter per millisekund, som i sveip.ts
      if (m === 2) {
        if (skalApneInfo(dy, vy)) runOnJS(apneInfo)();
        dragY.value = withSpring(0, { ...FJAER_TILBAKE, overshootClamping: true });
        return;
      }
      if (m === 3) {
        if (dy > 40 || (android && skalApneInfo(dy, vy))) runOnJS(lukkInfo)();
        return;
      }
      if (m !== 1) return;
      const h = hoydeSv.value;
      if (skalLukke(dy, vy, h)) {
        lukker.value = true;
        const til = heroTil.value;
        if (!redusert && til.w > 0 && heroFra.value.w > 0) {
          // Hero: fly fra der bildet er nå til ruta i rutenettet.
          heroStart.value = draRekt(heroFra.value, dragX.value, dragY.value, sveipSkala(dragY.value, h));
          heroPaa.value = true;
          const ms = returMs(vy);
          ut.value = withTiming(1, { duration: ms - 25 });
          hero.value = withTiming(1, { duration: ms, easing: Easing.out(Easing.quad) }, (ferdig) => {
            if (ferdig) runOnJS(lukkUtenOvergang)();
          });
        } else {
          // Ruta synes ikke: fortsett nedover i fartens retning, og lukk når bildet er ute.
          const ms = utglidningMs(dy, vy, h);
          ut.value = withTiming(1, { duration: ms });
          dragY.value = withTiming(h, { duration: ms, easing: Easing.out(Easing.quad) }, (ferdig) => {
            if (ferdig) runOnJS(lukkUtenOvergang)();
          });
        }
        return;
      }
      // Fjær tilbake, med farten fra fingeren, så det ikke rykker.
      dragX.value = withSpring(0, { ...FJAER_TILBAKE, velocity: e.velocityX });
      dragY.value = withSpring(0, { ...FJAER_TILBAKE, velocity: e.velocityY }, (ferdig) => {
        if (ferdig) runOnJS(tilbake)();
      });
    })
    .onFinalize((_e, ok) => {
      'worklet';
      // Avbrutt (f.eks. et varsel): fjær tilbake.
      if (!ok && modus.value === 2) {
        dragY.value = withSpring(0, { ...FJAER_TILBAKE, overshootClamping: true });
      }
      if (!ok && modus.value === 1 && !lukker.value) {
        dragX.value = withSpring(0, FJAER_TILBAKE);
        dragY.value = withSpring(0, FJAER_TILBAKE, (ferdig) => { if (ferdig) runOnJS(tilbake)(); });
      }
      modus.value = 0;
    }), [android, redusert, zoomed, rediger, list.length, erVideo, hoydeSv, lukker, infoTelefon, modus, startY, dragX, dragY, heroTil, heroFra, heroStart, heroPaa, hero, ut, forbered, apneInfo, lukkInfo, lukkUtenOvergang, tilbake]);
  // Bladingen venter til dra-ned har gitt seg (fingeren gikk til siden), så de to ikke slåss om berøringen.
  const spillerSide = android && (current?.type === 'video' || isLive);
  const bladeGest = useMemo(() => Gesture.Native().enabled(!spillerSide).requireExternalGestureToFail(lukkGest), [spillerSide, lukkGest]);

  const sideStil = useAnimatedStyle(() => {
    const y = dragY.value;
    const p = iphone ? (redusert ? Number(infoIOS) : infoDel.value) : 0;
    return {
      opacity: heroPaa.value ? 0 : 1,
      transform: [{ translateX: dragX.value }, { translateY: y - p * reise / 2 }, { scale: visningsSkala(y, hoydeSv.value, p, utsnitt) }],
    };
  });
  const bgStil = useAnimatedStyle(() => ({ opacity: sveipBakgrunn(dragY.value, hoydeSv.value) * (1 - ut.value) }));
  const chromeStil = useAnimatedStyle(() => ({ opacity: Math.max(0, 1 - Math.max(0, dragY.value) / 60) * (1 - ut.value) }));
  const bildeRadius = ipad && chrome && current && fitSize(current, size.w, size.h).w < size.w - 2 ? IPAD_RADIUS : 0;
  const flyt = useDerivedValue(() => {
    if (!heroPaa.value) return null;
    const r = mellom(heroStart.value, heroTil.value, hero.value);
    return { r, skala: flytSkala(r, pass.w, pass.h) };
  });
  const heroStil = useAnimatedStyle(() => {
    const f = flyt.value;
    if (!f) return { opacity: 0 };
    const { r, skala } = f;
    return {
      opacity: 1,
      borderRadius: (bildeRadius + (HERO_RADIUS - bildeRadius) * hero.value) / Math.max(skala.x, skala.y),
      transform: [
        { translateX: r.x - rot.value.x + (r.w - pass.w) / 2 },
        { translateY: r.y - rot.value.y + (r.h - pass.h) / 2 },
        { scaleX: skala.x }, { scaleY: skala.y },
      ],
    };
  });
  const motivStil = useAnimatedStyle(() => ({
    transform: [{ scaleX: flyt.value?.skala.bildeX ?? 1 }, { scaleY: flyt.value?.skala.bildeY ?? 1 }],
  }));

  // Tilbakeknappen bruker samme rute som et slipp etter sveip.
  const tilbakeTilRute = () => {
    if (!iosOvergang || redusert || !heroId || zoomed || info || lukker.value) {
      if (!lukker.value) close();
      return;
    }
    const rute = heroFor(heroId);
    if (!rute || !rute.w || !rute.h) { close(); return; }
    lukker.value = true;
    heroTil.value = rute;
    heroStart.value = heroFra.value;
    heroPaa.value = true;
    const ms = restTid(returMs(0), 1 - hero.value);
    ut.value = withTiming(1, { duration: Math.max(0, ms - 25) });
    hero.value = withTiming(1, { duration: ms, easing: bildeKurve }, ferdig => {
      if (ferdig) runOnJS(lukkUtenOvergang)();
    });
  };

  // ---------- Bladingen og filmstripen, synkront på UI-tråden ----------
  const stripeRef = useAnimatedRef<FlatList<Asset>>();
  const sideSv = useSharedValue(size.w);
  const kilde = useSharedValue(KILDE_INGEN);
  const stripeX = useSharedValue(index * steg);
  const stripeMontert = useSharedValue(false);
  useEffect(() => { sideSv.value = size.w; }, [size.w, sideSv]);
  const synk = useMemo<StripeSynk>(() => ({ stripe: stripeRef, blading: pager, side: sideSv, kilde, x: stripeX, montert: stripeMontert }), [stripeRef, pager, sideSv, kilde, stripeX, stripeMontert]);
  const onScrollEndRef = useRef(onScrollEnd);
  onScrollEndRef.current = onScrollEnd;
  const sideFerdig = useCallback((x: number) => onScrollEndRef.current(x), []);
  // Android-spilleren kan ta over berøringen fra FlatList. La samme flate som
  // åpner info også styre vannrett blading på disse sidene, uten å kapre trykk.
  const sideAntall = list.length;
  const visningsGest = useMemo(() => {
    if (!spillerSide) return lukkGest;
    const bla = Gesture.Pan().enabled(!zoomed && !rediger && !dismissing && sideAntall > 1)
      .maxPointers(1).activeOffsetX([-10, 10]).failOffsetY([-10, 10])
      .onTouchesDown((e, m) => {
        if (erVideo.value && e.allTouches[0]?.y > hoydeSv.value - 64) m.fail();
      })
      .onStart(() => { kilde.value = KILDE_BILDE; })
      .onUpdate(e => {
        const w = sideSv.value;
        scrollTo(pager, Math.max(0, Math.min((sideAntall - 1) * w, index * w - e.translationX)), 0, false);
      })
      .onEnd((e, ok) => {
        const w = sideSv.value;
        const neste = ok ? nyMedieSide(index, sideAntall, w, e.translationX, e.velocityX) : index;
        kilde.value = KILDE_INGEN;
        scrollTo(pager, neste * w, 0, !redusert);
        runOnJS(sideFerdig)(neste * w);
      });
    return Gesture.Race(lukkGest, bla);
  }, [spillerSide, lukkGest, zoomed, rediger, dismissing, sideAntall, erVideo, hoydeSv, kilde, sideSv, pager, index, redusert, sideFerdig]);

  const renderPage = useCallback(({ item, index: i }: { item: Asset; index: number }) => {
    if (item.type === 'video') return <VideoPage asset={item} width={size.w} height={size.h} active={i === index && !skrubber} lav={skrubber} />;
    const fit = fitSize(item, size.w, size.h);
    const active = i === index;
    const liveHere = active && !skrubber && item.live && liveReady;
    const Bilde = Platform.OS === 'web' ? ZoomImage : MobilZoom;
    return (
      <Bilde
        blading={bladeGest} lukking={lukkGest}
        asset={item}
        avrund={ipad && chrome}
        width={size.w}
        height={size.h}
        onZoom={ipad ? onZoom : setZoomed}
        onTap={onTap}
        zoom={zoomK}
        aktiv={active}
        onHoldStart={liveHere ? holdStart : undefined}
        onHoldEnd={liveHere ? holdEnd : undefined}
        lav={skrubber}
        overlay={active && (faces.length || liveHere) ? (
          <>
            {liveHere && !aapner ? <LiveVideo assetId={item.id} width={fit.w} height={fit.h} play={live.playing !== null} loop={liveLoops(live)} onEnd={liveEnded} /> : null}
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
  }, [bladeGest, lukkGest, ipad, iphone, info, chrome, onZoom, size.w, size.h, index, faces, live, liveReady, aapner, holdStart, holdEnd, liveEnded, onTap, zoomK, skrubber]);
  // Web har ingen «momentum»-hendelser: bildet er ferdig når rullingen har stått stille litt.
  const webTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(webTimer.current), []);
  const webRull = useCallback((x: number) => {
    clearTimeout(webTimer.current);
    webTimer.current = setTimeout(() => { kilde.value = KILDE_INGEN; sideFerdig(x); }, 140);
  }, [kilde, sideFerdig]);
  const web = Platform.OS === 'web';
  const bladeScroll = useAnimatedScrollHandler({
    onBeginDrag: () => { kilde.value = KILDE_BILDE; },
    onScroll: (e) => {
      // Stripen følger bladingen i samme bildeframe (ikke når det er stripen som styrer).
      if (kilde.value !== KILDE_STRIPE && stripeMontert.value && sideSv.value > 0) {
        const x = (e.contentOffset.x / sideSv.value) * steg;
        if (kilde.value === KILDE_BILDE) stripeX.value = x;
        scrollTo(stripeRef, x, 0, false);
      }
      if (web) runOnJS(webRull)(e.contentOffset.x);
    },
    onMomentumEnd: (e) => {
      if (kilde.value === KILDE_BILDE) kilde.value = KILDE_INGEN;
      runOnJS(sideFerdig)(e.contentOffset.x);
    },
  }, [steg, web, webRull, sideFerdig]);
  const onSkrubb = useCallback((i: number) => { setSkrubber(true); setIndex(i); }, []);
  const onSkrubbSlutt = useCallback(() => setSkrubber(false), []);
  const pageHeightStyle = phoneInfo && !iphone ? { height: Math.round(win.height * 0.42) } : { flex: 1 };
  const sted = (detail?.id === current?.id ? detail?.city : null) || current?.city;
  const kapsel = !current ? { dag: '', tid: '' } : iphone
    ? telefonKapsel(current.takenAt, sted || current.country)
    : datoKapsel(current.takenAt, undefined, ipad);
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
      { id: 'mappe', tittel: current?.folderId ? 'En annen låst mappe' : 'Låst mappe', icon: 'lock', undertekst: 'Tas ut av biblioteket' },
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
    ...(current?.folderId ? [{ id: 'mappe-ut', tittel: 'Flytt ut av låst mappe', icon: 'unlock' as const, undertekst: 'Tilbake til biblioteket' }] : []),
    { id: 'del-lenke', tittel: 'Del lenke', icon: 'link' },
    { id: 'last-ned', tittel: 'Last ned', icon: 'download' },
  ];

  const webValg: MenyValg[] = [];
  if (web) {
    const ekstra = [...menyValg, ...radValg].filter(v =>
      !['last-ned','del-lenke','legg-til','skjul','mappe-ut'].includes(v.id));
    webValg.push(
      {id:'last-ned', tittel:'Last ned', icon:'download'},
      {id:'del-lenke', tittel:'Del lenke', icon:'link'},
    );
    if (erBilde) webValg.push({id:'zoom', tittel:zoomed ? 'Vis hele bildet' : 'Zoom inn', icon:'zoomIn'});
    webValg.push(
      {id:'favoritt', tittel:isFav ? 'Fjern fra favoritter' : 'Legg til i favoritter', icon:'heart'},
      {id:'album', tittel:'Legg i album', icon:'album'},
    );
    if (erBilde && !current?.folderId) {
      webValg.push({id:'format', tittel:'Endre størrelse og format', icon:'sliders'});
      ekstra.push({id:'standard', tittel:'Standardredigering', icon:'sliders'});
    }
    if (current?.folderId) ekstra.push({id:'mappe', tittel:'Flytt til en annen låst mappe', icon:'lock'});
    webValg.push(
      {id:'skjul', tittel:current?.isArchived ? 'Ta ut av arkivet' : 'Arkiver', icon:'archive'},
      current?.folderId ? {id:'mappe-ut', tittel:'Flytt tilbake', icon:'unlock'} : {id:'mappe', tittel:'Flytt til låst mappe', icon:'lock'},
      {id:'slett', tittel:'Slett', icon:'trash'},
      {id:'ekstra', tittel:'Flere valg', icon:'more', under:ekstra},
    );
  }

  const data = useMemo(() => list, [list]);
  // Fast identitet: en ny liste hver gang ville tegnet alle sidene på nytt (også når et sveip starter).
  const extraData = useMemo(() => [size.w, size.h, index, faces, live, liveReady, zoomK, skrubber], [size.w, size.h, index, faces, live, liveReady, zoomK, skrubber]);

  // Verktøyraden på brede skjermer på web og Android (iPad har kapsler i glass i stedet).
  const verktoy: Verktoy[] = [
    { id: 'del', icon: 'share', label: 'Del', onPress: () => { if (current) void A.shareAssets([current.id]); } },
    { id: 'rediger', icon: 'sliders', label: erBilde ? 'Rediger' : 'Videoer kan ikke redigeres ennå', tast: 'E', onPress: apneRedigering, dempet: !erBilde },
    { id: 'zoom', icon: zoomed ? 'zoomOut' : 'zoomIn', label: zoomed ? 'Zoom ut' : 'Zoom inn', tast: '+ −', onPress: () => zoom('veksle'), dempet: !erBilde },
    { id: 'info', icon: 'info', label: info ? 'Skjul info' : 'Vis info', tast: 'I', onPress: veksleInfo, aktiv: info },
    { id: 'favoritt', icon: 'heart', label: isFav ? 'Fjern fra favoritter' : 'Favoritt', tast: 'F', onPress: () => void toggleFav(), color: isFav ? colors.accent : undefined, fill: isFav ? colors.accent : undefined },
    { id: 'slett', icon: 'trash', label: 'Slett', tast: 'Del', onPress: () => void remove() },
    { id: 'mer', icon: 'more', label: 'Mer', aktiv: web && meny, onPress: () => setMeny(true) },
  ];

  // Flytt panelet på UI-tråden uten å endre bredden på bildene for hvert steg.
  const innPanel = useCallback(() => {
    'worklet';
    return { initialValues: { transform: [{ translateX: infoBredde }] },
      animations: { transform: [{ translateX: withTiming(0, { duration: 210, easing: Easing.out(Easing.cubic) }) }] } };
  }, [infoBredde]);
  const utPanel = useCallback(() => {
    'worklet';
    return { initialValues: { transform: [{ translateX: 0 }] },
      animations: { transform: [{ translateX: withTiming(infoBredde, { duration: 165, easing: Easing.in(Easing.quad) }) }] } };
  }, [infoBredde]);
  const infoPanel = info ? (
    <InfoPanel
      detail={detail && detail.id === current?.id ? detail : null}
      loading={loading}
      onClose={bred ? veksleInfo : lukkInfo}
      showFaces={showFaces}
      onToggleFaces={() => setShowFaces((v) => !v)}
      bred={bred}
      iphone={infoIOS}
      onTags={refreshDetail}
      onEndreDato={() => void merValg('dato')}
      onEndreSted={() => void merValg('sted')}
      onBeskrivelse={lagreBeskrivelse}
    />
  ) : null;
  const bunnKnapper = android ? (
    <MaterialRad marg={kant + (size.w < 360 ? 10 : 20)} del={() => current && void A.shareAssets([current.id])}
      favoritt={toggleFav} erFavoritt={isFav} info={info} visInfo={byttInfo}
      rediger={() => setRediger(true)} erBilde={erBilde} slett={remove} />
  ) : (
    <View key={glassNokkel} style={[st.bunnRad, iphone && { paddingHorizontal: Math.max(insets.left, insets.right, Math.min(28, Math.max(12, (win.width - 270) / 4))) }]} pointerEvents="box-none">
      <GlassKnapp icon="share" symbol={iphone ? 'square.and.arrow.up' : undefined} style={iphone && st.iosRund} size={iphone ? 28 : 21} label="Del" onPress={() => current && void A.shareAssets([current.id])} />
      <GlassKapsel hoyde={iphone ? 48 : KNAPP}>
        <KapselKnapp hoyde={iphone ? 48 : KNAPP} symbol={iphone ? (isFav ? 'heart.fill' : 'heart') : undefined} icon="heart" label={isFav ? 'Fjern fra favoritter' : 'Favoritt'} onPress={toggleFav} color={isFav ? colors.accent : '#fff'} fill={isFav ? colors.accent : undefined} />
        <KapselKnapp hoyde={iphone ? 48 : KNAPP} symbol={iphone ? (info ? 'info.circle.fill' : 'info.circle') : undefined} icon="info" label={info ? 'Skjul info' : 'Info'} onPress={byttInfo} aktiv={info && !iphone} />
        <KapselKnapp hoyde={iphone ? 48 : KNAPP} symbol={iphone ? 'slider.horizontal.3' : undefined} icon="sliders" label="Rediger" onPress={() => (erBilde ? setRediger(true) : toast('Videoer kan ikke redigeres ennå.'))} color={erBilde ? '#fff' : 'rgba(242,242,238,0.4)'} />
      </GlassKapsel>
      <GlassKnapp icon="trash" symbol={iphone ? 'trash' : undefined} style={iphone && st.iosRund} size={iphone ? 26 : 21} label="Slett" onPress={remove} />
    </View>
  );
  const datoKnapp = android ? (
    <Pressable onPress={byttInfo} accessibilityRole="button" accessibilityLabel={`${kapsel.dag} ${kapsel.tid}. Vis info`}
      style={{ alignItems: 'center', justifyContent: 'center', height: 48, maxWidth: '100%' }}>
      <T weight="semibold" size={17} numberOfLines={1} color="#f2edef">{kapsel.dag}</T>
      <T weight="semibold" size={12} numberOfLines={1} color="#c6c2c4">{kapsel.tid}</T>
    </Pressable>
  ) : (
    <GlassTrykk onPress={bred ? veksleInfo : byttInfo} accessibilityRole="button" accessibilityLabel={`${kapsel.dag} ${kapsel.tid}. ${info && ipadOppsettMulig ? 'Skjul' : 'Vis'} info`}
      radius={ipad || iphone ? 22 : KNAPP / 2} style={iphone ? { height: 44, maxWidth: '100%' } : { height: ipad ? 44 : KNAPP }} innhold={iphone ? st.telefonDato : ipad ? st.ipadDato : st.kapsel}>
      <T weight="semibold" size={ipad || iphone ? 15 : 14} style={(iphone || ipad) && st.telefonDag} color="#fff" numberOfLines={1}>{kapsel.dag}</T>
      <T size={11.5} mono={!ipad && !iphone} style={(ipad || iphone) && st.ipadTid} color={ipad || iphone ? "#fff" : "rgba(242,242,238,0.72)"} numberOfLines={1}>{kapsel.tid}</T>
    </GlassTrykk>
  );
  const livePille = isLive ? <LivePille auto={auto} spiller={live.playing !== null} onAuto={toggleLive} onHoldStart={holdStart} onHoldSlutt={holdEnd} /> : null;
  // Datokapselen og LIVE-pillen står rett under hverandre: én glassgruppe, så de smelter sammen når de nærmer seg.
  const datoOgLive = (
    <GlassGruppe style={[st.datoGruppe, iphone && { maxWidth: '100%' }]} spacing={10}>
      {datoKnapp}
      {livePille}
    </GlassGruppe>
  );

  return (
    <View ref={rotRef} style={{ flex: 1, flexDirection: wide ? 'row' : 'column' }}>
      {/* Bakgrunnen er egen, så den kan tones ut og vise rutenettet under når du drar bildet ned. */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: iphone || Platform.OS === 'web' ? '#000' : colors.bg }, bgStil]} />
      <StatusBar style="light" hidden={!chrome && !info} />
      <View style={wide ? { flex: 1 } : pageHeightStyle}>
        <GestureDetector gesture={visningsGest} touchAction="pan-x">
        <View ref={flateRef} style={[{ flex: 1 }, ramme]} collapsable={false}>
        <Animated.View style={[{ flex: 1 }, sideStil]} onLayout={onLayout}>
          {list.length ? (
            <BladeDetektor gest={web ? null : bladeGest}>
            <Animated.FlatList
              ref={pager}
              data={data}
              horizontal
              pagingEnabled
              directionalLockEnabled
              scrollEnabled={!spillerSide && !zoomed && !dismissing}
              showsHorizontalScrollIndicator={false}
              keyExtractor={(a) => a.id}
              renderItem={renderPage}
              extraData={extraData}
              initialScrollIndex={index}
              getItemLayout={(_, i) => ({ length: size.w, offset: size.w * i, index: i })}
              onScroll={bladeScroll}
              scrollEventThrottle={16}
              windowSize={aapner ? 1 : 3}
              initialNumToRender={1}
              maxToRenderPerBatch={2}
            />
            </BladeDetektor>
          ) : null}
        </Animated.View>
        </View>
        </GestureDetector>

        {!aapner && chrome && !meny && !info && !zoomed && !lysbilder && current?.type === 'image' && !dismissing && (
          <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, chromeStil]}>
            <Bildetekst key={current.id} id={current.id} ramme={{x:(size.w-pass.w)/2,y:topp+(size.h-pass.h)/2,w:pass.w,h:pass.h}}
              bunn={topp+size.h-(ipad ? 92 : bred ? 120 : bunn+166)} />
          </Animated.View>
        )}
        {infoIOS ? (
          <View style={[st.top, { paddingTop: insets.top + 8, paddingLeft: insets.left + 16 }]} pointerEvents="box-none">
            <GlassKnapp icon="back" symbol="chevron.left" size={26} style={st.iosToppKnapp} label="Lukk info" onPress={lukkInfo} />
          </View>
        ) : chrome && android ? (
          <Animated.View style={[st.top, { paddingTop: toppY + 4, paddingHorizontal: kant + 16 }, chromeStil]} pointerEvents="box-none">
            <LinearGradient pointerEvents="none" colors={['#0009', '#0006', '#0000']} style={[StyleSheet.absoluteFill, { bottom: -32 }]} />
            <MaterialKnapp ikon="arrow_back" label="Tilbake" onPress={info ? lukkInfo : tilbakeTilRute} />
            <View style={[st.toppMidt, { gap: 6 }]} pointerEvents="box-none">
              {datoKnapp}
              {livePille}
            </View>
            <MaterialKnapp ikon="more_vert" label="Mer" onPress={() => setMeny(true)} />
          </Animated.View>
        ) : chrome && (bred || web) && !ipad ? (
          <Animated.View key={`topp-${glassNokkel}`} style={[st.top, st.toppBred, { paddingTop: toppY }, web && { paddingHorizontal: win.width <= 490 ? 8 : 20, alignItems: 'center' }, chromeStil]} pointerEvents="box-none">
            <View style={st.toppVenstre} pointerEvents="box-none">
              {web ? <button className="bildePil retur" title="Tilbake (Esc)" aria-label="Tilbake" onClick={tilbakeTilRute}>arrow_back</button>
                : <GlassKnapp icon="back" label="Lukk (Esc)" onPress={tilbakeTilRute} />}
              {livePille}
            </View>
            <Verktoyrad verktoy={verktoy} />
          </Animated.View>
        ) : chrome && bred ? (
          <Animated.View key={`topp-${glassNokkel}`} style={[st.top, st.toppBred, { paddingTop: toppY, paddingHorizontal: 10 }, chromeStil]} pointerEvents="box-none">
            <View style={[StyleSheet.absoluteFill, st.toppMidtBred, { paddingTop: toppY + (smal ? 52 : 0) }]} pointerEvents="box-none">
              {datoOgLive}
            </View>
            {/* Tilbake og kapselen står inntil hverandre: én glassgruppe, som i systemets verktøylinjer. */}
            <GlassGruppe style={st.toppVenstre}>
              <GlassKnapp icon="back" symbol="chevron.left" size={26} style={st.iosToppKnapp} label="Lukk (Esc)" onPress={tilbakeTilRute} />
              <GlassKapsel hoyde={44}>
                <KapselKnapp hoyde={44} symbol="square.and.arrow.up" icon="share" label="Del" onPress={() => { if (current) void A.shareAssets([current.id]); }} />
                <KapselKnapp hoyde={44} symbol={isFav ? 'heart.fill' : 'heart'} icon="heart" label={isFav ? 'Fjern fra favoritter (F)' : 'Favoritt (F)'} onPress={() => void toggleFav()} color={isFav ? colors.accent : '#fff'} fill={isFav ? colors.accent : undefined} />
              </GlassKapsel>
            </GlassGruppe>
            <GlassKapsel hoyde={44}>
              <KapselKnapp hoyde={44} symbol="slider.horizontal.3" icon="sliders" label={erBilde ? 'Rediger (E)' : 'Videoer kan ikke redigeres ennå'} onPress={apneRedigering} color={erBilde ? '#fff' : 'rgba(242,242,238,0.4)'} />
              <KapselKnapp hoyde={44} symbol={info ? "info.circle.fill" : "info.circle"} icon="info" label={info ? 'Skjul info (I)' : 'Vis info (I)'} onPress={veksleInfo} aktiv={info} />
              <KapselKnapp hoyde={44} symbol="trash" icon="trash" label="Slett (Delete)" onPress={() => void remove()} />
              <KapselKnapp hoyde={44} symbol="ellipsis" icon="more" label="Mer" onPress={() => setMeny(true)} />
            </GlassKapsel>
          </Animated.View>
        ) : chrome ? (
          <Animated.View entering={iphone ? FadeIn.duration(160) : undefined} key={`topp-${glassNokkel}`} style={[st.top, { paddingTop: toppY }, iphone && { paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }, chromeStil]} pointerEvents="box-none">
            <GlassKnapp icon="back" symbol={iphone ? "chevron.left" : undefined} style={iphone && st.iosToppKnapp} size={iphone ? 26 : 21} label="Lukk" onPress={tilbakeTilRute} />
            <View style={st.toppMidt} pointerEvents="box-none">
              {datoOgLive}
            </View>
            <GlassKnapp icon="more" symbol={iphone ? "ellipsis" : undefined} label="Mer" style={iphone && st.iosToppKnapp} size={iphone ? 25 : 24} onPress={() => setMeny(true)} />
          </Animated.View>
        ) : null}

        {/* Stabelraden: under datokapselen (og LIVE-pillen), midt på. */}
        {chrome && !infoIOS && !lysbilder && visStabel && stabel ? (
          <Animated.View style={[st.stabel, { top: toppY + (smal ? 52 : 0) + (bred && !ipadOppsettMulig ? 54 : KNAPP + 10) + (isLive && !(bred && !ipadOppsettMulig) ? 44 : 0) }, chromeStil]} pointerEvents="box-none">
            <StabelRad bilder={stabel.assets} aktivId={current?.id} forsideId={stabel.coverAssetId} maksBredde={Math.min(560, size.w - 28)} onVelg={velgIStabel} />
          </Animated.View>
        ) : null}

        {/* Filmstripen. iPad: alltid med kontrollene. Web og Android: når musa er nederst. */}
        {!aapner && bred && (ipad ? chrome && !lysbilder : stripe) && list.length > 1 ? (
          <Animated.View style={ipad ? [st.ipadStripe, { bottom: bunn + 6 }, chromeStil] : st.stripeBred} pointerEvents="box-none">
            <Filmstripe steg={steg} list={list} index={index} bredde={size.w} onVelg={velg} synk={synk} onSkrubb={onSkrubb} onSkrubbSlutt={onSkrubbSlutt} />
          </Animated.View>
        ) : null}

        {chrome && !phoneInfo && !bred && !iphone ? (
          <Animated.View style={[st.bunn, { paddingBottom: (wide ? 12 : insets.bottom) + 8 }, android && { gap: 8 }, chromeStil]} pointerEvents="box-none">
            <Filmstripe list={list} index={index} bredde={size.w} onVelg={velg} synk={synk} onSkrubb={onSkrubb} onSkrubbSlutt={onSkrubbSlutt} />
            {!web && bunnKnapper}
          </Animated.View>
        ) : null}

        {web && chrome && list.length > 1 ? (
          <>
            {index > 0 && <button className="bildePil forrige" aria-label="Forrige bilde" title="Forrige bilde (←)" onClick={() => go(-1)}>chevron_left</button>}
            {index < list.length - 1 && <button className="bildePil neste" aria-label="Neste bilde" title="Neste bilde (→)" onClick={() => go(1)}>chevron_right</button>}
          </>
        ) : bred && !ipad && chrome && list.length > 1 ? (
          <>
            {index > 0 ? <GlassKnapp icon="chevronLeft" label="Forrige (←)" size={24} onPress={() => go(-1)} style={[st.navBred, { left: 16 }]} /> : null}
            {index < list.length - 1 ? <GlassKnapp icon="chevronRight" label="Neste (→)" size={24} onPress={() => go(1)} style={[st.navBred, { right: 16 }]} /> : null}
          </>
        ) : null}
      </View>

      {info ? (
        <Animated.View entering={ipad && !redusert ? innPanel : android ? FadeInDown.duration(180) : undefined}
          exiting={ipad && !redusert ? utPanel : undefined}
          style={bred ? [st.side, { width: infoBredde }, ipad && { backgroundColor: colors.card, paddingTop: insets.top, paddingBottom: insets.bottom }, bgStil] : wide ? [st.side, bgStil] : infoIOS ? [st.telefonArk, { top: header }, arkStil] : [st.sheet, android && { backgroundColor: '#1e1d20', borderTopWidth: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingLeft: insets.left, paddingRight: insets.right }, { paddingBottom: insets.bottom }]}>
          {infoIOS && (
            <GestureDetector gesture={grepGest}>
              <View collapsable={false}>
                <Pressable trykk={false} accessibilityRole="button" accessibilityLabel="Vis hele bildet" onPress={lukkInfo} style={st.grep}>
                  <View style={st.strek} />
                </Pressable>
              </View>
            </GestureDetector>
          )}
          {infoIOS ? (
            <GestureDetector gesture={panelGest}>
              <Animated.ScrollView key={current?.id} onScroll={rullInfo} scrollEventThrottle={16}
                bounces={false}
                keyboardDismissMode="interactive" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
                contentInsetAdjustmentBehavior="never" contentContainerStyle={{
                  paddingBottom: insets.bottom + 72, paddingLeft: insets.left + 16, paddingRight: insets.right + 16,
                }}>
                {infoPanel}
              </Animated.ScrollView>
            </GestureDetector>
          ) : infoPanel}
        </Animated.View>
      ) : null}

      {iphone && (chrome || infoIOS) && (
        <Animated.View pointerEvents="box-none" style={[st.bunn, { bottom: insets.bottom + 8 }, chromeStil]}>
          {!aapner && list.length > 1 && (
            <Animated.View entering={redusert ? undefined : FadeIn.duration(100)} style={stripeInfoStil} pointerEvents={infoIOS ? 'none' : 'auto'} accessibilityElementsHidden={infoIOS}>
              <Filmstripe list={list} index={index} bredde={size.w} onVelg={velg} synk={synk} onSkrubb={onSkrubb} onSkrubbSlutt={onSkrubbSlutt} />
            </Animated.View>
          )}
          {bunnKnapper}
        </Animated.View>
      )}

      {/* Hero: bildet som flyr tilbake til ruta si når du har dratt det ned og sluppet. */}
      {heroId ? (
        <Animated.View pointerEvents="none" style={[st.hero, { width: pass.w, height: pass.h }, heroStil]}>
          <Animated.View style={[StyleSheet.absoluteFill, motivStil]}>
            <AssetImage id={heroId} kind="preview" fit="contain" direkte />
          </Animated.View>
        </Animated.View>
      ) : null}
      {meny ? <MerMeny topp={web ? toppY + (win.width <= 490 ? 58 : 66) : iphone ? insets.top : toppY + (bred ? 52 : KNAPP) + 8} hoyre={web ? (win.width <= 490 ? 8 : 20) + (wide && info ? (bred ? INFO_BREDDE : 360) : 0) : (android ? kant + 16 : iphone ? 16 : 12) + infoBredde} rad={radValg} valg={web ? webValg : menyValg} onVelg={(v) => void merValg(v)} onLukk={() => setMeny(false)} /> : null}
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
      {fokus ? <DelFremdrift lokal /> : null}
      {fokus ? <DelArkVert lokal /> : null}
    </View>
  );
}

/** Bladingen i en Native-bevegelse (iPhone, iPad, Android), så den kan vente på dra-ned. Web: som den er. */
function BladeDetektor({ gest, children }: { gest: ReturnType<typeof Gesture.Native> | null; children: ReactElement }) {
  return gest ? <GestureDetector gesture={gest}>{children}</GestureDetector> : children;
}

const st = StyleSheet.create({
  hero: { position: 'absolute', top: 0, left: 0, overflow: 'hidden', backgroundColor: colors.card },
  top: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 14 },
  iosRund: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  iosToppKnapp: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  telefonArk: { ...StyleSheet.absoluteFill, backgroundColor: '#141416', borderTopLeftRadius: 32, borderTopRightRadius: 32, borderCurve: 'continuous', overflow: 'hidden' },
  grep: { height: 44, alignItems: 'center', justifyContent: 'center' },
  strek: { width: 30, height: 4, borderRadius: 2, backgroundColor: '#909094' },
  telefonDato: { height: 44, minWidth: 148, maxWidth: '100%', paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  telefonDag: { fontFamily: 'System', fontWeight: '800', lineHeight: 18 },
  ipadDato: { height: 44, minWidth: 148, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center' },
  ipadTid: { fontFamily: 'System', fontWeight: '600', lineHeight: 14, fontVariant: ['tabular-nums'] },
  ipadStripe: { position: 'absolute', left: 0, right: 0 },
  toppMidt: { flex: 1, alignItems: 'center', paddingHorizontal: 8 },
  stabel: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  kapsel: { height: KNAPP, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', minWidth: 120 },
  bunn: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 12 },
  bunnRad: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14 },
  toppBred: { justifyContent: 'space-between', paddingHorizontal: 16 },
  toppVenstre: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toppMidtBred: { alignItems: 'center' },
  datoGruppe: { alignItems: 'center', gap: 8 },
  navBred: { position: 'absolute', top: '50%', marginTop: -23 },
  stripeBred: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 14, paddingBottom: 16, backgroundColor: 'rgba(0,0,0,0.45)' },
  nav: { position: 'absolute', top: '50%', marginTop: -21, backgroundColor: 'rgba(20,20,21,0.7)' },
  side: { width: 360, borderLeftWidth: 1, borderLeftColor: colors.line },
  sheet: { flex: 1, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden', borderTopWidth: 1, borderColor: colors.line, backgroundColor: colors.card },
  face: { position: 'absolute', borderWidth: 2, borderColor: colors.gold, borderRadius: 8 },
  faceTag: { position: 'absolute', top: '100%', marginTop: 4, left: -2, backgroundColor: colors.gold, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, maxWidth: 140 },
});
