import { memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { FlatList, PanResponder, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useAnimatedScrollHandler, useSharedValue, type SharedValue } from 'react-native-reanimated';
import MapView, { Marker as Pin, PROVIDER_DEFAULT, type Region } from 'react-native-maps';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bounds } from '../cluster';
import { kartIndeks, kartFlytting, trengerNyttLag, KART_MARGIN, type Punkt } from '../kartVarme';
import { api } from '../api';
import { dayKey, dayLabel, plural, shortDate } from '../format';
import { setViewerList } from '../store';
import type { Asset, Marker } from '../types';
import type { KartValg } from './KartUtforsker';
import { GlassKnapp } from './visning/Kontroller';
import { choose } from './Dialog';
import { Thumb } from './Thumb';
import { T } from './ui';
import { FastScroller, type ScrollMark } from './FastScroller';
import { kartRader, KART_DATO_H } from '../rulling';

type Rad = { dag: string; dato?: string; bilder: Asset[] };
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
        {['#8247ed', '#22c4cd', '#ffe247', '#ff416c'].map((farge, i) => (
          <RadialGradient key={i} id={'varme' + i} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={farge} stopOpacity={0.8} />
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

export function KartUtforsker({ markers, maal, sentrer, leter }: KartValg) {
  const kart = useRef<MapView>(null);
  const liste = useRef<FlatList<Rad>>(null);
  const kant = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [flate, settFlate] = useState({ width, height });
  const [nivaa, settNivaa] = useState(1);
  const [drag, settDrag] = useState(0);
  const [varme, visVarme] = useState(true);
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
  useEffect(() => { if (maal) kart.current?.animateToRegion(maal, 450); }, [maal]);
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
  const rader = useMemo(() => grupper(bilder), [bilder]);
  const valgtRad = useMemo(() => valgt ? rader.findIndex(r => r.bilder.some(a => a.id === valgt.id)) : -1, [valgt, rader]);
  const treff = valgtRad >= 0 ? valgt : undefined;
  const vis = (a: Asset) => {
    setViewerList(bilder);
    router.push(('/bilde/' + encodeURIComponent(a.id)) as never);
  };
  const meny = async () => {
    const svar = await choose('Kart', [
      { value: 'varme', label: varme ? 'Skjul varmekart' : 'Vis varmekart' },
      { value: 'kart', label: satellitt ? 'Vis vanlig kart' : 'Vis satellittbilder' },
      { value: 'alle', label: 'Vis alle bildesteder' },
    ]);
    if (svar === 'varme') visVarme(!varme);
    if (svar === 'kart') visSatellitt(!satellitt);
    if (svar === 'alle') { velg(undefined); kart.current?.animateToRegion(start, 450); }
  };
  const velgPunkt = (x: number, y: number) => {
    let best = 32;
    let funnet: Marker | undefined;
    for (const p of punkter) {
      if (p.x < 0 || p.x > flate.width || p.y < 0 || p.y > hoyde + 22) continue;
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < best) { best = d; funnet = p.bilde; }
    }
    velg(funnet);
    if (funnet && !nivaa) settNivaa(1);
  };
  const { maal: radmaal, merker, total } = useMemo(() => kartRader(rader, flate.width), [rader, flate.width]);
  const [listeHoyde, settListeHoyde] = useState(0);
  const rulleY = useSharedValue(0);
  const rull = useAnimatedScrollHandler(e => { rulleY.value = e.contentOffset.y; });
  const hopp = useCallback((offset: number) => liste.current?.scrollToOffset({ offset, animated: false }), []);
  const visListe = !!nivaa || !!drag;
  useEffect(() => {
    if (visListe) hopp(radmaal[valgtRad]?.offset ?? 0);
  }, [valgtRad, radmaal, hopp, visListe]);
  const innhold = total + kant.bottom + 16;
  const visSpor = listeHoyde > kant.bottom + 90 && innhold > listeHoyde;
  const fra = shortDate(bilder.at(-1)?.takenAt ?? '');
  const til = shortDate(bilder[0]?.takenAt ?? '');
  return <View style={s.side} onLayout={e => settFlate(e.nativeEvent.layout)}>
    <View style={{ height: kartHoyde, overflow: 'hidden' }}>
      <MapView provider={PROVIDER_DEFAULT} ref={kart} style={StyleSheet.absoluteFill} initialRegion={start}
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
        onPress={e => velgPunkt(e.nativeEvent.position.x, e.nativeEvent.position.y)}>
        {maal && <Pin coordinate={maal} anchor={{ x: 0.5, y: 0.5 }} title="Min posisjon"><View style={s.meg} /></Pin>}
        {treff && <Pin coordinate={{ latitude: treff.lat, longitude: treff.lon }} centerOffset={{ x: 0, y: -41 }}
          onPress={() => vis(rader[valgtRad].bilder.find(a => a.id === treff.id)!)}>
          <View style={{ alignItems: 'center' }}>
            <Image source={api.source(api.fileUrl(treff.id, 'thumb'))} style={s.pin} />
            <View style={s.spiss} />
          </View>
        </Pin>}
      </MapView>
      {varme && <Varme ref={lag} punkter={punkter} region={region} bredde={flate.width} hoyde={hoyde + 22} beregn={beregn} />}
      {nivaa !== 2 && <GlassKnapp icon="locate" symbol="location.viewfinder" label="Gå til min posisjon"
        onPress={sentrer} disabled={leter} style={{ position: 'absolute', right: 12, bottom: 44 }} />}
    </View>
    <View style={[s.topp, { top: kant.top + 6 }]} pointerEvents="box-none">
      <GlassKnapp icon="back" symbol="chevron.left" label="Tilbake" onPress={() => router.canGoBack() ? router.back() : router.replace('/bibliotek')} />
      <GlassKnapp icon="more" symbol="ellipsis" label="Kartvalg" onPress={meny} />
    </View>
    <View style={[s.panel, { height: panel + 10 }]}>
      <View {...pan.panHandlers} style={s.hode} accessible accessibilityRole="adjustable" accessibilityLabel="Bildepanel"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => settNivaa(Math.max(0, Math.min(2, nivaa + (e.nativeEvent.actionName === 'increment' ? 1 : -1))))}>
        <View style={s.grep} />
        <T size={17} weight="semibold" color="#fff">{treff?.takenAt ? shortDate(treff.takenAt) : plural(bilder.length, 'bilde', 'bilder')}</T>
        {treff && <GlassKnapp icon="map" symbol="map" label="Vis antall bilder" onPress={() => velg(undefined)} style={{ position: 'absolute', right: 12 }} />}
      </View>
      {!visListe ? <T color="#bbb" style={{ textAlign: 'center', marginTop: 12 }}>{fra && til && fra !== til ? fra + ' – ' + til : til}</T> :
        <View style={{ flex: 1 }} onLayout={e => settListeHoyde(e.nativeEvent.layout.height)}>
        <Animated.FlatList<Rad> ref={liste} onScroll={rull} scrollEventThrottle={16} showsVerticalScrollIndicator={!visSpor}
          getItemLayout={(_, i) => radmaal[i]} data={rader} keyExtractor={r => r.bilder[0].id}
          initialNumToRender={5} maxToRenderPerBatch={4} windowSize={5}
          contentContainerStyle={{ paddingBottom: kant.bottom + 16 }}
          ListEmptyComponent={<T color="#bbb" style={{ textAlign: 'center', marginTop: 18 }}>Ingen bilder i dette området</T>}
          renderItem={({ item }) => <View>
            {item.dato && <View style={s.dato}><T color="#fff" weight="bold" size={15}>{item.dato}</T></View>}
            <View style={{ flexDirection: 'row' }}>{item.bilder.map(a =>
              <Thumb key={a.id} asset={a} size={flate.width / 3} onPress={vis} />)}</View>
          </View>} />
        {visSpor && <KartSpor rulleY={rulleY} merker={merker} total={innhold} hoyde={listeHoyde} bunn={kant.bottom} hopp={hopp} />}
        </View>}
    </View>
  </View>;
}

const s = StyleSheet.create({
  side: { flex: 1, backgroundColor: '#131314' },
  topp: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  panel: { backgroundColor: '#131314', position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  hode: { height: 62, justifyContent: 'center', alignItems: 'center', paddingTop: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#565658' },
  grep: { position: 'absolute', top: 8, width: 30, height: 4, borderRadius: 3, backgroundColor: '#929294' },
  dato: { height: KART_DATO_H, justifyContent: 'center', paddingLeft: 16 },
  pin: { width: 84, height: 84, borderRadius: 42, borderWidth: 2, borderColor: '#19191b', backgroundColor: '#333' },
  spiss: { width: 0, height: 0, borderTopWidth: 12, borderTopColor: '#19191b', borderLeftWidth: 7, borderRightWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  meg: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: 'white', backgroundColor: '#208aff' },
});
