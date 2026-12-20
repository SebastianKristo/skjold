import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { api } from '../api';
import { bounds, cluster, zoomFromDelta } from '../cluster';
import { kamera, kartRuter, punkt, startKart, type Kamera } from '../kartRuter';
import { colors } from '../theme';
import { useBottomInset } from './layout';
import { Pressable } from './Trykk';
import { T } from './ui';
import type { PhotoMapProps } from './PhotoMap';

const headers = { 'User-Agent': 'SkjoldBilder/0.2 (Android; https://github.com/SebastianKristo/skjold)' };
type Mini = { lat: number; lon: number; zoom: number };
const tom: PhotoMapProps['markers'] = [];

/** Uten Google-nøkkel. Bare rutenummer går til karttjenesten. Bildene hentes fra egen server. */
export function AapentKart({ markers = tom, onSelect, maal, mini, panelAapent }: Partial<PhotoMapProps> & { mini?: Mini }) {
  const [{ w, h }, settRom] = useState({ w: 0, h: 0 });
  const [valg, velg] = useState<Kamera | null>(null);
  const [feil, settFeil] = useState(false);
  const [forsok, prov] = useState(0);
  const ramme = useMemo(() => bounds(markers), [markers]);
  const k = mini ? { ...punkt(mini.lat, mini.lon), z: mini.zoom } : valg ?? startKart(ramme, w, h);
  const side = 256 * 2 ** k.z;
  const grupper = useMemo(() => cluster(markers, k.z, 70), [markers, k.z]);
  const ruter = kartRuter(k, w, h);
  const inset = useBottomInset();
  const bunnMarg = mini || panelAapent ? 4 : inset + 4;
  useEffect(() => {
    if (maal && w) velg({ ...punkt(maal.latitude, maal.longitude), z: Math.max(1, Math.min(19, Math.round(zoomFromDelta(maal.longitudeDelta, w)))) });
  }, [maal, w]);

  const dx = useSharedValue(0), dy = useSharedValue(0), skala = useSharedValue(1);
  // Behold siste utsnitt til de nye rutene og markørene har fått plass på skjermen.
  useLayoutEffect(() => {
    dx.value = 0;
    dy.value = 0;
    skala.value = 1;
  }, [valg, dx, dy, skala]);
  const stil = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: skala.value }] }));
  const flytt = (x: number, y: number, z: number) => velg(kamera(k.x - x / side, k.y - y / side, k.z + z));
  const dra = Gesture.Pan().enabled(!mini).maxPointers(1)
    .onUpdate(e => { dx.value = e.translationX; dy.value = e.translationY; })
    .onFinalize((e, ok) => {
      if (ok) runOnJS(flytt)(e.translationX, e.translationY, 0);
      else { dx.value = 0; dy.value = 0; }
    });
  const knip = Gesture.Pinch().enabled(!mini)
    .onUpdate(e => { skala.value = e.scale; })
    .onFinalize((e, ok) => {
      if (ok && e.scale > 0) {
        const steg = Math.max(1 - k.z, Math.min(19 - k.z, Math.round(Math.log2(e.scale))));
        const faktor = 2 ** -steg - 1;
        runOnJS(flytt)((e.focalX - w / 2) * faktor, (e.focalY - h / 2) * faktor, steg);
      }
      else skala.value = 1;
    });
  const plasser = (lat: number, lon: number) => {
    const p = punkt(lat, lon);
    return { left: w / 2 + (p.x - k.x - Math.round(p.x - k.x)) * side, top: h / 2 + (p.y - k.y) * side };
  };
  return (
    <View style={s.kart} pointerEvents={mini ? 'none' : 'auto'} onLayout={({ nativeEvent: { layout } }) => settRom({ w: layout.width, h: layout.height })}>
      <GestureDetector gesture={Gesture.Race(knip, dra)}>
        <Animated.View style={[StyleSheet.absoluteFill, stil]}>
          {ruter.map(r => <Image key={r.key + ':' + forsok} source={{ uri: 'https://tile.openstreetmap.org/' + r.id + '.png', headers }}
            cachePolicy="memory-disk" onError={() => settFeil(true)} style={{ position: 'absolute', top: r.top, left: r.left, width: 256, height: 256 }} />)}
          {grupper.map(c => {
            const pos = plasser(c.lat, c.lon);
            if (pos.left < -28 || pos.top < -28 || pos.left > w + 28 || pos.top > h + 28) return null;
            return <Pressable key={c.key} style={[s.pin, pos]} accessibilityRole="button" accessibilityLabel={c.ids.length === 1 ? '1 bilde her' : c.ids.length + ' bilder her'}
              onPress={() => {
                onSelect?.(c);
                if (c.ids.length > 1 && k.z < 17) velg({ ...punkt(c.lat, c.lon), z: k.z + 2 });
              }}>
              <Image source={api.source(api.fileUrl(c.cover, 'thumb'))} style={s.bilde} />
              {c.ids.length > 1 ? <View style={s.tall}><T size={12} weight="bold" color={colors.bgDeep}>{c.ids.length}</T></View> : null}
            </Pressable>;
          })}
          {mini ? <View style={[s.prikk, { backgroundColor: colors.accent }, plasser(mini.lat, mini.lon)]} /> : null}
          {maal ? <View pointerEvents="none" style={[s.prikk, plasser(maal.latitude, maal.longitude)]} /> : null}
        </Animated.View>
      </GestureDetector>
      {!mini && <View style={s.zoom}>
        {[1, -1].map(d => <Pressable key={d} accessibilityRole="button" accessibilityLabel={d > 0 ? 'Zoom inn' : 'Zoom ut'}
          style={s.knapp} onPress={() => flytt(0, 0, d)}><T size={23}>{d > 0 ? '+' : '−'}</T></Pressable>)}
      </View>}
      {feil && !mini ? <Pressable style={[s.kilde, { bottom: bunnMarg + 28 }]} onPress={() => { settFeil(false); prov(forsok + 1); }}>
        <T size={12}>Kartet ble ikke lastet. Prøv igjen</T>
      </Pressable> : null}
      <Pressable style={[s.kilde, { bottom: bunnMarg }]} accessibilityRole="link" onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>
        <T size={10}>© OpenStreetMap contributors</T>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  kart: { flex: 1, overflow: 'hidden', backgroundColor: colors.card2 },
  kilde: { position: 'absolute', left: 4, padding: 4, borderRadius: 5, backgroundColor: colors.bg },
  zoom: { position: 'absolute', top: '36%', right: 12, gap: 5 },
  knapp: { width: 44, height: 44, backgroundColor: colors.card, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pin: { position: 'absolute', marginLeft: -23, marginTop: -23, height: 46, width: 46 },
  bilde: { flex: 1, borderRadius: 23, borderWidth: 2, borderColor: colors.text, backgroundColor: colors.card },
  tall: { position: 'absolute', right: -6, top: -6, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 14, backgroundColor: colors.accent },
  prikk: { position: 'absolute', width: 20, height: 20, marginLeft: -10, marginTop: -10, borderRadius: 10, borderWidth: 3, borderColor: colors.text, backgroundColor: '#2979fa' },
});
