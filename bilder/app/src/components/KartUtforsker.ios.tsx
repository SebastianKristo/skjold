import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref, type ComponentRef } from 'react';
import { FlatList, PanResponder, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useAnimatedScrollHandler, useSharedValue, type SharedValue } from 'react-native-reanimated';
import MapView, { Marker as Pin, PROVIDER_DEFAULT, type Region } from 'react-native-maps';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KartMiniatyr } from './KartMiniatyr';
import { Pressable } from './Trykk';
import { kartbilde, bildesteder, type Sted } from '../kartSteder';
import { nord, lengdegrad } from '../kartVarme';
import { bounds } from '../cluster';
import { kartIndeks, kartFlytting, trengerNyttLag, KART_MARGIN, type Punkt } from '../kartVarme';
import { api } from '../api';
import { brukSystemkart } from '../kart';
import MORKT_KART from '../kartMorkt.json';
import { KartFlateAapen, type Kartflate } from './KartFlateAapen';
import { bucketLabel, dayKey, dayLabel, plural, shortDate } from '../format';
import { setViewerList } from '../store';
import type { Asset, Marker } from '../types';
import type { KartValg } from './KartUtforsker';
import { GlassKnapp } from './visning/Kontroller';
import { choose } from './Dialog';
import { Thumb } from './Thumb';
import { T } from './ui';
import { FastScroller, type ScrollMark } from './FastScroller';
import { kartRader, radVed, KART_DATO_H } from '../rulling';

type Rad = { dag: string; dato?: string; bilder: Kartbilde[] };
type Kartbilde = Asset & Marker & { dag: string };

function grupper(bilder: Kartbilde[]) {
  const rader: Rad[] = [];
  let dag = '';
  for (const a of bilder) {
    const neste = a.dag;
    if (!rader.length || neste !== dag || rader[rader.length - 1].bilder.length === 3) {
      rader.push({ dag: neste, dato: neste !== dag ? dayLabel(neste) : undefined, bilder: [] });
    }
    dag = neste;
    rader[rader.length - 1].bilder.push(a);
  }
  return rader;
}

// Bare datoboblen trenger en React-oppdatering under hurtigrulling.
function KartSpor({ rulleY, merker, total, hoyde, bunn, hopp }: {
  rulleY: SharedValue<number>; merker: ScrollMark[]; total: number; hoyde: number; bunn: number; hopp: (y: number) => void;
}) {
  const andel = useSharedValue(-1);
  const [y, settY] = useState(0);
  const flytt = useCallback((del: number) => {
    const pos = del * (total - hoyde);
    settY(pos);
    hopp(pos);
  }, [total, hoyde, hopp]);
  const mobil = useMemo(() => ({ fastTopp: 8, rulleY, andel, flytt }), [rulleY, andel, flytt]);
  return <FastScroller marks={merker} scrollY={y} contentHeight={total} viewportHeight={hoyde}
    topInset={0} bottomInset={bunn} mobil={mobil} onSeek={hopp} />;
}

type Lag = { flytt: (r: Region, ferdig?: boolean) => void };
type VarmeProps = {
  ref: Ref<Lag>; region: Region; bredde: number; hoyde: number;
  beregn: ReturnType<typeof kartIndeks>; punkter: Punkt[];
};

// Behold samme flate mens MapKit beveger seg. Bare lange drag og store
// zoomendringer trenger en ny tegning før fingrene slipper kartet.
const Varme = memo(function Varme({ ref, region, bredde, hoyde, beregn, punkter }: VarmeProps) {
  const kamera = useSharedValue(region);
  const [mellom, settMellom] = useState<Region>();
  const grunnlag = mellom ?? region;
  useImperativeHandle(ref, () => ({
    flytt(r, ferdig) {
      kamera.value = r;
      if (ferdig) settMellom(undefined);
      else if (trengerNyttLag(grunnlag, r, bredde, hoyde)) settMellom(r);
    },
  }), [kamera, grunnlag, bredde, hoyde]);
  const stil = useAnimatedStyle(() => {
    const { x, y, skala } = kartFlytting(grunnlag, kamera.value, bredde);
    return { transform: [{ translateX: x }, { translateY: y }, { scale: skala }] };
  });
  const kantX = bredde * KART_MARGIN, kantY = hoyde * KART_MARGIN;
  const flater = useMemo(() => mellom ? beregn(mellom, bredde, hoyde, KART_MARGIN).punkter : punkter,
    [mellom, beregn, bredde, hoyde, punkter]);
  return <Animated.View pointerEvents="none" shouldRasterizeIOS
    style={[{ position: 'absolute', left: -kantX, top: -kantY, width: bredde + 2 * kantX, height: hoyde + 2 * kantY }, stil]}>
    <Svg width="100%" height="100%">
      <Defs>
        {/* Fra få til mange bilder: lilla, blå, rød, og rød med gul kjerne. */}
        {[['#8247ed'], ['#3f74ff'], ['#ff4d6d'], ['#ff4d6d', '#ffd84a']].map(([farge, kjerne], i) => (
          <RadialGradient key={i} id={'varme' + i} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={kjerne ?? farge} stopOpacity={kjerne ? 0.92 : 0.8} />
            <Stop offset="0.16" stopColor={kjerne ?? farge} stopOpacity={kjerne ? 0.85 : 0.72} />
            <Stop offset="0.38" stopColor={farge} stopOpacity={0.56} />
            <Stop offset="0.72" stopColor="#763ee2" stopOpacity={0.36} />
            <Stop offset="1" stopColor="#844be9" stopOpacity={0} />
          </RadialGradient>
        ))}
      </Defs>
      {flater.map(({ x, y, antall }, i) => (
        <Circle key={i} cx={x + kantX} cy={y + kantY} r={Math.min(36, 8 + Math.log2(antall) * 3)}
          fill={'url(#varme' + (antall >= 30 ? 3 : antall >= 10 ? 2 : antall >= 3 ? 1 : 0) + ')'} />
      ))}
    </Svg>
  </Animated.View>;
});

// Google Maps lager en bitmap av markøren. Oppdater den når miniatyren
// er lastet i stedet for å tegne alle markører på nytt i hver ramme.
function BildePin({ sted, valgt, trykk }: { sted: Sted; valgt: boolean; trykk: () => void }) {
  const pin = useRef<ComponentRef<typeof Pin>>(null);
  const m = sted.forside;
  return <Pin ref={pin} coordinate={{ latitude: m.lat, longitude: m.lon }} anchor={{ x: 0.5, y: 0.5 }}
    accessibilityLabel={plural(sted.bilder.length, 'bilde', 'bilder')} tracksViewChanges={Platform.OS === 'ios'}
    stopPropagation onPress={trykk}>
    <KartMiniatyr id={m.id} antall={sted.bilder.length} valgt={valgt} klar={() => pin.current?.redraw()} />
  </Pin>;
}

export function KartUtforsker({ markers, maal, sentrer, leter }: KartValg) {
  // Apple Maps på iPhone, Google Maps på Android når bygget har nøkkelen, ellers åpne kartruter (KartFlateAapen).
  const kart = useRef<MapView>(null);
  const aapent = useRef<Kartflate>(null);
  const flyTil = useCallback((r: Region, ms: number) => (brukSystemkart ? kart.current?.animateToRegion(r, ms) : aapent.current?.animateToRegion(r)), []);
  const liste = useRef<FlatList<Rad>>(null);
  const kant = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [flate, settFlate] = useState({ width, height });
  const [nivaa, settNivaa] = useState(0);
  const [drag, settDrag] = useState(0);
  const [varme, visVarme] = useState(false);
  const [satellitt, visSatellitt] = useState(false);
  const [valgt, velg] = useState<Marker>();
  const lag = useRef<Lag>(null);
  const beregn = useMemo(() => kartIndeks(markers.map((m): Kartbilde => ({
    ...m, type: m.type ?? 'image', takenAt: m.takenAt ?? '', dag: m.takenAt ? dayKey(m.takenAt) : '',
    isFavorite: !!m.isFavorite, isArchived: false, isTrashed: false,
  }))), [markers]);
  const start = useMemo<Region>(() => {
    const b = bounds(markers);
    if (!b) return { latitude: 62, longitude: 10, latitudeDelta: 20, longitudeDelta: 20 };
    return {
      latitude: (b.minLat + b.maxLat) / 2, longitude: (b.minLon + b.maxLon) / 2,
      latitudeDelta: Math.min(160, Math.max(0.04, (b.maxLat - b.minLat) * 1.3)),
      longitudeDelta: Math.min(359, Math.max(0.04, (b.maxLon - b.minLon) * 1.3)),
    };
  }, [markers]);
  const [region, settRegion] = useState(start);
  useEffect(() => { if (maal) flyTil(maal, 450); }, [maal, flyTil]);
  const stopp = useMemo(() => {
    const h = flate.height;
    return [Math.min(108 + kant.bottom, h * 0.32), h * 0.5, Math.max(h * 0.5, h - kant.top - 106)];
  }, [flate.height, kant.bottom, kant.top]);
  const panel = Math.max(stopp[0], Math.min(stopp[2], stopp[nivaa] - drag));
  // Å trekke listen helt opp skal beholde treffene fra halvåpent kart.
  const hoyde = flate.height - stopp[Math.min(nivaa, 1)];
  const kartHoyde = Math.max(flate.height / 2, flate.height - panel) + 22;
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 4,
    onPanResponderMove: (_, g) => settDrag(g.dy),
    onPanResponderTerminate: () => settDrag(0),
    onPanResponderRelease: (_, g) => {
      const y = stopp[nivaa] - g.dy - g.vy * 150;
      settNivaa(stopp.reduce((best, h, i) => Math.abs(h - y) < Math.abs(stopp[best] - y) ? i : best, 0));
      settDrag(0);
    },
  }), [nivaa, stopp]);
  const { bilder, punkter } = useMemo(() => beregn(region, flate.width, hoyde + 22, KART_MARGIN),
    [beregn, region, flate.width, hoyde]);
  const steder = useMemo(() => {
    if (varme) return [];
    const skala = flate.width / Math.max(region.longitudeDelta, 0.000001);
    const midt = nord(region.latitude);
    return bildesteder(bilder, m => ({
      x: lengdegrad(m.lon - region.longitude) * skala,
      y: (midt - nord(m.lat)) * skala,
    })).steder;
  }, [varme, bilder, region, flate.width]);
  const rader = useMemo(() => grupper(bilder), [bilder]);
  const valgtRad = useMemo(() => valgt ? rader.findIndex(r => r.bilder.some(a => a.id === valgt.id)) : -1, [valgt, rader]);
  const treff = valgtRad >= 0 ? valgt : undefined;
  const sistBilder = useRef(bilder);
  sistBilder.current = bilder;
  const vis = useCallback((a: Asset) => {
    setViewerList(sistBilder.current);
    router.push(('/bilde/' + encodeURIComponent(a.id)) as never);
  }, []);
  const trykkSted = (sted: Sted) => {
    const m = sted.forside;
    if (sted.bilder.length === 1) { vis(kartbilde(m)); return; }
    if (sted.bilder.every(b => b.lat === m.lat && b.lon === m.lon)) {
      setViewerList(sted.bilder.map(kartbilde));
      router.push(('/bilde/' + encodeURIComponent(m.id)) as never);
      return;
    }
    fraRulling.current = false;
    velg(m);
    settNivaa(1);
    flyTil({ latitude: m.lat, longitude: m.lon, latitudeDelta: region.latitudeDelta / 3,
      longitudeDelta: region.longitudeDelta / 3 }, 380);
  };
  const meny = async () => {
    const svar = await choose('Kart', [
      { value: 'varme', label: varme ? 'Vis bilder på kartet' : 'Vis varmekart' },
      ...(brukSystemkart ? [{ value: 'kart', label: satellitt ? 'Vis vanlig kart' : 'Vis satellittbilder' }] : []),
      { value: 'alle', label: 'Vis alle bildesteder' },
    ]);
    if (svar === 'varme') visVarme(!varme);
    if (svar === 'kart') visSatellitt(!satellitt);
    if (svar === 'alle') { velg(undefined); flyTil(start, 450); }
  };
  const velgPunkt = (x: number, y: number) => {
    let best = 32;
    let funnet: Marker | undefined;
    for (const p of punkter) {
      if (p.x < 0 || p.x > flate.width || p.y < 0 || p.y > hoyde + 22) continue;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < best) { best = d; funnet = p.bilde; }
    }
    fraRulling.current = false;
    velg(funnet);
    if (funnet && !nivaa) settNivaa(1);
  };
  const { maal: radmaal, merker, total } = useMemo(() => kartRader(rader, flate.width), [rader, flate.width]);
  const [listeHoyde, settListeHoyde] = useState(0);
  const rulleY = useSharedValue(0);
  // Boblen på kartet følger arket: bildet som ligger øverst når du ruller, vises der det ble tatt, og datoen står i
  // hodet. På toppen av listen vises antallet igjen. Et trykk i kartet ruller listen til bildet (og låser et øyeblikk,
  // så rullingen fra hoppet ikke bytter bilde).
  const fraRulling = useRef(false);
  const laas = useRef(0);
  const fersk = useRef({ rader, radmaal, valgt });
  fersk.current = { rader, radmaal, valgt };
  const folg = useCallback((y: number) => {
    if (Date.now() < laas.current) return;
    const f = fersk.current;
    const a = f.rader[radVed(f.radmaal, y)]?.bilder[0];
    if (a?.id === f.valgt?.id) return;
    fraRulling.current = true;
    velg(a);
  }, []);
  const sistFulgt = useSharedValue(0);
  const rull = useAnimatedScrollHandler(e => {
    const y = e.contentOffset.y;
    rulleY.value = y;
    // Si fra til JS høyst hver 24. piksel, og alltid når listen når toppen.
    if (Math.abs(y - sistFulgt.value) < 24 && !(y <= 4 && sistFulgt.value > 4)) return;
    sistFulgt.value = y;
    runOnJS(folg)(y);
  });
  const hopp = useCallback((offset: number) => liste.current?.scrollToOffset({ offset, animated: false }), []);
  const visListe = !!nivaa || !!drag;
  useEffect(() => {
    // Rullingen valgte bildet selv: listen står alt riktig.
    if (fraRulling.current) { fraRulling.current = false; return; }
    if (!visListe) return;
    laas.current = Date.now() + 300;
    hopp(radmaal[valgtRad]?.offset ?? 0);
  }, [valgtRad, radmaal, hopp, visListe]);
  const radLayout = useCallback((_: unknown, i: number) => radmaal[i], [radmaal]);
  const tegnRad = useCallback(({ item }: { item: Rad }) => <View>
    {item.dato && <View style={s.dato}><T color="#fff" weight="bold" size={15}>{item.dato}</T></View>}
    <View style={{ flexDirection: 'row' }}>{item.bilder.map(a =>
      <Thumb key={a.id} asset={a} size={flate.width / 3} onPress={vis} />)}</View>
  </View>, [flate.width, vis]);
  const listeBunn = useMemo(() => ({ paddingBottom: kant.bottom + 16 }), [kant.bottom]);
  const tomListe = useMemo(() => <T color="#bbb" style={{ textAlign: 'center', marginTop: 18 }}>Ingen bilder i dette området</T>, []);
  const innhold = total + kant.bottom + 16;
  const visSpor = listeHoyde > kant.bottom + 90 && innhold > listeHoyde;
  // Perioden for bildene i utsnittet: «Januar 2011 – desember 2026».
  const mnd = (iso?: string) => (iso ? bucketLabel(dayKey(iso).slice(0, 7)) : '');
  const fra = mnd(bilder.at(-1)?.takenAt);
  const til = mnd(bilder[0]?.takenAt);
  return <View style={s.side} onLayout={e => settFlate(e.nativeEvent.layout)}>
    <View style={{ height: kartHoyde, overflow: 'hidden' }}>
      {!brukSystemkart ? <KartFlateAapen ref={aapent} start={start} maal={maal} fokus={varme ? treff : undefined} steder={steder} valgt={treff?.id} trykkSted={trykkSted}
        onRegionChange={r => lag.current?.flytt(r)}
        onRegionChangeComplete={r => {
          lag.current?.flytt(r, true);
          settRegion(forrige => forrige.latitude === r.latitude && forrige.longitude === r.longitude &&
            forrige.longitudeDelta === r.longitudeDelta ? forrige : r);
        }}
        onPress={varme ? velgPunkt : () => velg(undefined)}
        onFokus={() => { const a = treff && rader[valgtRad]?.bilder.find(b => b.id === treff.id); if (a) vis(a); }} /> :
      <MapView provider={PROVIDER_DEFAULT} ref={kart} style={StyleSheet.absoluteFill} initialRegion={start}
        customMapStyle={Platform.OS === 'android' ? MORKT_KART : undefined} toolbarEnabled={false}
        legalLabelInsets={{ top: 0, left: 12, bottom: Math.max(36, panel - flate.height / 2 + 36), right: 0 }}
        userInterfaceStyle="dark" mapType={satellitt ? 'hybrid' : 'standard'} rotateEnabled={false} pitchEnabled={false}
        showsCompass={false} showsMyLocationButton={false}
        onMapReady={() => kart.current?.animateToRegion(start, 0)}
        onRegionChange={r => lag.current?.flytt(r)}
        onRegionChangeComplete={r => {
          lag.current?.flytt(r, true);
          settRegion(forrige => forrige.latitude === r.latitude && forrige.longitude === r.longitude &&
            forrige.longitudeDelta === r.longitudeDelta ? forrige : r);
        }}
        onPress={e => varme && velgPunkt(e.nativeEvent.position.x, e.nativeEvent.position.y)}>
        {maal && <Pin coordinate={maal} anchor={{ x: 0.5, y: 0.5 }} title="Min posisjon"><View style={s.meg} /></Pin>}
        {/* Rundt bilde over en liten ring der bildet ble tatt. Ringen (ikke bildet) står på selve stedet. */}
        {steder.map(sted => {
          const aktiv = !!treff && sted.bilder.some(m => m.id === treff.id);
          return <BildePin key={sted.forside.id + ':' + sted.bilder.length + ':' + aktiv}
            sted={sted} valgt={aktiv} trykk={() => trykkSted(sted)} />;
        })}
        {varme && treff && <Pin coordinate={{ latitude: treff.lat, longitude: treff.lon }} centerOffset={{ x: 0, y: -(PIN + PIN_GAP) / 2 }}
          anchor={{ x: 0.5, y: (PIN + PIN_GAP) / (PIN + PIN_GAP + RING / 2) }}
          tracksViewChanges onPress={() => vis(rader[valgtRad].bilder.find(a => a.id === treff.id)!)}>
          <View style={{ alignItems: 'center' }}>
            <Image source={api.source(api.fileUrl(treff.id, 'thumb'))} style={s.pin} transition={120} />
            <View style={s.ring} />
          </View>
        </Pin>}
      </MapView>}
      {varme && <Varme ref={lag} punkter={punkter} region={region} bredde={flate.width} hoyde={hoyde + 22} beregn={beregn} />}
      {nivaa !== 2 && <GlassKnapp icon="locate" symbol="location.viewfinder" label="Gå til min posisjon"
        onPress={sentrer} disabled={leter} style={{ position: 'absolute', right: 12, bottom: 44 }} />}
    </View>
    <View style={[s.topp, { top: kant.top + 6 }]} pointerEvents="box-none">
      <GlassKnapp icon="back" symbol="chevron.left" label="Tilbake" onPress={() => router.canGoBack() ? router.back() : router.replace('/bibliotek')} />
      <GlassKnapp icon="more" symbol="ellipsis" label="Kartvalg" onPress={meny} />
    </View>
    <View style={[s.panel, { height: panel + 10 }]}>
      <View {...pan.panHandlers}>
        <Pressable trykk={false} onPress={() => settNivaa(nivaa === 2 ? 0 : nivaa + 1)} style={s.hode} accessible accessibilityRole="adjustable" accessibilityLabel="Bildepanel" accessibilityHint="Trykk eller dra for å vise mer eller mindre"
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={e => settNivaa(Math.max(0, Math.min(2, nivaa + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
          <View style={s.grep} />
          <T size={17} weight="semibold" color="#fff">{treff?.takenAt ? shortDate(treff.takenAt) : plural(bilder.length, 'bilde', 'bilder')}</T>
          {treff && <GlassKnapp icon="map" symbol="map" label="Vis antall bilder" onPress={() => velg(undefined)} style={{ position: 'absolute', right: 12 }} />}
        </Pressable>
      </View>
      {!visListe ? <T color="#bbb" style={{ textAlign: 'center', marginTop: 12 }}>{!bilder.length ? 'Ingen bilder i dette området' : fra && til && fra !== til ? fra + ' – ' + til.toLowerCase() : til}</T> :
        <View style={{ flex: 1 }} onLayout={e => settListeHoyde(e.nativeEvent.layout.height)}>
        <Animated.FlatList<Rad> ref={liste} onScroll={rull} scrollEventThrottle={16} showsVerticalScrollIndicator={!visSpor}
          getItemLayout={radLayout} data={rader} keyExtractor={radNokkel}
          initialNumToRender={5} maxToRenderPerBatch={4} windowSize={5}
          contentContainerStyle={listeBunn} ListEmptyComponent={tomListe} renderItem={tegnRad} />
        {visSpor && <KartSpor rulleY={rulleY} merker={merker} total={innhold} hoyde={listeHoyde} bunn={kant.bottom} hopp={hopp} />}
        </View>}
    </View>
  </View>;
}

const PIN = 84, PIN_GAP = 6, RING = 14;
// Google Maps på Android har ikke systemets mørke kart. kartMorkt.json er et enkelt mørkt kart i samme toner som siden.

const radNokkel = (r: Rad) => r.bilder[0].id;

const s = StyleSheet.create({
  side: { flex: 1, backgroundColor: '#131314' },
  topp: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  panel: { backgroundColor: '#131314', position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  hode: { height: 62, justifyContent: 'center', alignItems: 'center', paddingTop: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#565658' },
  grep: { position: 'absolute', top: 8, width: 30, height: 4, borderRadius: 3, backgroundColor: '#929294' },
  dato: { height: KART_DATO_H, justifyContent: 'center', paddingLeft: 16 },
  pin: { width: PIN, height: PIN, borderRadius: PIN / 2, borderWidth: 2, borderColor: '#19191b', backgroundColor: '#333', marginBottom: PIN_GAP - RING / 2 },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2.5, borderColor: '#fff', backgroundColor: 'rgba(25,25,27,0.55)' },
  meg: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: 'white', backgroundColor: '#208aff' },
});
