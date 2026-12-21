import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, PanResponder, StyleSheet, View, useWindowDimensions } from 'react-native';
import MapView, { Marker as Pin, PROVIDER_DEFAULT, type Region } from 'react-native-maps';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { bounds } from '../cluster';
import { kartVarme, type Punkt } from '../kartVarme';
import { api } from '../api';
import { dayKey, dayLabel, plural, shortDate } from '../format';
import { setViewerList } from '../store';
import type { Asset, Marker } from '../types';
import type { KartValg } from './KartUtforsker';
import { GlassKnapp } from './visning/Kontroller';
import { choose } from './Dialog';
import { Thumb } from './Thumb';
import { T } from './ui';

type Rad = { dato?: string; bilder: Asset[] };
function grupper(markorer: Marker[]) {
  const bilder = markorer.map((m): Asset => ({
    ...m, type: m.type ?? 'image', takenAt: m.takenAt ?? '',
    isFavorite: !!m.isFavorite, isArchived: false, isTrashed: false,
  }));
  const rader: Rad[] = [];
  let dag = '';
  for (const a of bilder) {
    const neste = a.takenAt ? dayKey(a.takenAt) : '';
    if (!rader.length || neste !== dag || rader[rader.length - 1].bilder.length === 3) {
      rader.push({ dato: neste !== dag ? dayLabel(neste) : undefined, bilder: [] });
    }
    dag = neste;
    rader[rader.length - 1].bilder.push(a);
  }
  return { bilder, rader };
}

function Varme({ punkter }: { punkter: Punkt[] }) {
  return <View pointerEvents="none" style={StyleSheet.absoluteFill}>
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
      {punkter.map(({ x, y, antall }, i) => (
        <Circle key={i} cx={x} cy={y} r={Math.min(36, 8 + Math.log2(antall) * 3)}
          fill={'url(#varme' + (antall >= 30 ? 3 : antall >= 10 ? 2 : antall >= 3 ? 1 : 0) + ')'} />
      ))}
    </Svg>
  </View>;
}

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
  const sist = useRef(0);
  const [bevegelse, flytt] = useState<Region>();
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
  const utsnitt = useMemo(() => kartVarme(markers, region, flate.width, hoyde + 22), [markers, region, flate.width, hoyde]);
  const punkter = useMemo(() => bevegelse
    ? kartVarme(markers, bevegelse, flate.width, kartHoyde).punkter : utsnitt.punkter,
    [bevegelse, markers, flate.width, kartHoyde, utsnitt]);
  const { bilder, rader } = useMemo(() => grupper(utsnitt.bilder), [utsnitt]);
  const valgtRad = valgt ? rader.findIndex(r => r.bilder.some(a => a.id === valgt.id)) : -1;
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
    for (const p of utsnitt.punkter) {
      const d = Math.hypot(x - p.x, y - p.y);
      if (d < best) { best = d; funnet = p.bilde; }
    }
    velg(funnet);
    if (funnet && !nivaa) settNivaa(1);
  };
  useEffect(() => {
    liste.current?.scrollToOffset({ offset: Math.max(0, valgtRad) * flate.width / 3 +
      rader.slice(0, Math.max(0, valgtRad)).filter(r => r.dato).length * 54, animated: false });
  }, [valgtRad, rader, flate.width]);
  const fra = shortDate(bilder.at(-1)?.takenAt ?? '');
  const til = shortDate(bilder[0]?.takenAt ?? '');
  return <View style={s.side} onLayout={e => settFlate(e.nativeEvent.layout)}>
    <View style={{ height: kartHoyde, overflow: 'hidden' }}>
      <MapView provider={PROVIDER_DEFAULT} ref={kart} style={StyleSheet.absoluteFill} initialRegion={start}
        legalLabelInsets={{ top: 0, left: 12, bottom: Math.max(36, panel - flate.height / 2 + 36), right: 0 }}
        userInterfaceStyle="dark" mapType={satellitt ? 'hybrid' : 'standard'} rotateEnabled={false} pitchEnabled={false}
        showsCompass={false} showsMyLocationButton={false}
        onMapReady={() => kart.current?.animateToRegion(start, 0)}
        onRegionChange={r => {
          const tid = Date.now();
          if (tid - sist.current > 80) { sist.current = tid; flytt(r); }
        }}
        onRegionChangeComplete={r => { settRegion(r); flytt(undefined); }}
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
      {varme && <Varme punkter={punkter} />}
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
      {!nivaa && !drag ? <T color="#bbb" style={{ textAlign: 'center', marginTop: 12 }}>{fra && til && fra !== til ? fra + ' – ' + til : til}</T> :
        <FlatList ref={liste} data={rader} keyExtractor={r => r.bilder[0].id}
          contentContainerStyle={{ paddingBottom: kant.bottom + 16 }}
          ListEmptyComponent={<T color="#bbb" style={{ textAlign: 'center', marginTop: 18 }}>Ingen bilder i dette området</T>}
          renderItem={({ item }) => <View>
            {item.dato && <View style={s.dato}><T color="#fff" weight="bold" size={15}>{item.dato}</T></View>}
            <View style={{ flexDirection: 'row' }}>{item.bilder.map(a =>
              <Thumb key={a.id} asset={a} size={flate.width / 3} onPress={vis} />)}</View>
          </View>} />}
    </View>
  </View>;
}

const s = StyleSheet.create({
  side: { flex: 1, backgroundColor: '#131314' },
  topp: { position: 'absolute', left: 16, right: 16, flexDirection: 'row', justifyContent: 'space-between' },
  panel: { backgroundColor: '#131314', position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 32, borderTopRightRadius: 32, overflow: 'hidden' },
  hode: { height: 62, justifyContent: 'center', alignItems: 'center', paddingTop: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#565658' },
  grep: { position: 'absolute', top: 8, width: 30, height: 4, borderRadius: 3, backgroundColor: '#929294' },
  dato: { height: 54, justifyContent: 'center', paddingLeft: 16 },
  pin: { width: 84, height: 84, borderRadius: 42, borderWidth: 2, borderColor: '#19191b', backgroundColor: '#333' },
  spiss: { width: 0, height: 0, borderTopWidth: 12, borderTopColor: '#19191b', borderLeftWidth: 7, borderRightWidth: 7, borderLeftColor: 'transparent', borderRightColor: 'transparent' },
  meg: { width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: 'white', backgroundColor: '#208aff' },
});
