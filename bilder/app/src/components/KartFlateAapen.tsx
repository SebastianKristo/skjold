import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import type { Sted } from '../kartSteder';
import { KartMiniatyr } from './KartMiniatyr';
import { api } from '../api';
import { kamera, kameraFra, kartRuter, punkt, utsnittFra, type Kamera, type Utsnitt } from '../kartRuter';
import { Pressable } from './Trykk';
import { T } from './ui';

// Kartflaten i kartutforskeren på Android uten Google-nøkkel (se kart.ts): åpne kartruter, som AapentKart.
// Den sier fra om utsnittet i samme form som react-native-maps, så varmesonene og arket virker likt på begge kart.
// Bare rutenummer går til karttjenesten. Bildene hentes fra egen server.

const headers = { 'User-Agent': 'SkjoldBilder/0.2 (Android; https://github.com/SebastianKristo/skjold)' };
export const BOBLE = 84, BOBLE_GAP = 6, RING = 14;

export type Kartflate = { animateToRegion: (u: Utsnitt, ms?: number) => void };

export function KartFlateAapen({ ref, start, maal, fokus, steder, valgt, trykkSted, onRegionChange, onRegionChangeComplete, onPress, onFokus }: {
  ref: Ref<Kartflate>;
  start: Utsnitt;
  maal?: { latitude: number; longitude: number } | null;
  steder: Sted[];
  valgt?: string;
  trykkSted: (sted: Sted) => void;
  fokus?: { id: string; lat: number; lon: number };
  onRegionChange: (u: Utsnitt) => void;
  onRegionChangeComplete: (u: Utsnitt) => void;
  onPress: (x: number, y: number) => void;
  onFokus: () => void;
}) {
  const [{ w, h }, settRom] = useState({ w: 0, h: 0 });
  const [valg, velg] = useState<Kamera | null>(null);
  const [feil, settFeil] = useState(false);
  const [forsok, prov] = useState(0);
  const k = valg ?? kameraFra(start, w);
  const side = 256 * 2 ** k.z;
  const ruter = kartRuter(k, w, h);
  useImperativeHandle(ref, () => ({ animateToRegion: (u) => velg(kameraFra(u, w)) }), [w]);

  const dx = useSharedValue(0), dy = useSharedValue(0), skala = useSharedValue(1);
  const fersk = useRef({ k, w, h, onRegionChange, onRegionChangeComplete, onPress });
  fersk.current = { k, w, h, onRegionChange, onRegionChangeComplete, onPress };
  // Behold siste utsnitt til de nye rutene har fått plass på skjermen.
  useLayoutEffect(() => { dx.value = 0; dy.value = 0; skala.value = 1; }, [valg, dx, dy, skala]);
  // Si fra om utsnittet når kameraet eller flaten endres (også første gang).
  useEffect(() => {
    if (w > 0 && h > 0) fersk.current.onRegionChangeComplete(utsnittFra(k, w, h));
  }, [k.x, k.y, k.z, w, h]); // eslint-disable-line react-hooks/exhaustive-deps
  const stil = useAnimatedStyle(() => ({ transform: [{ translateX: dx.value }, { translateY: dy.value }, { scale: skala.value }] }));

  const underveis = useCallback((x: number, y: number, s: number) => {
    const f = fersk.current;
    f.onRegionChange(utsnittFra(f.k, f.w, f.h, x, y, s));
  }, []);
  const flytt = useCallback((x: number, y: number, z: number) => {
    const f = fersk.current;
    const s = 256 * 2 ** f.k.z;
    velg(kamera(f.k.x - x / s, f.k.y - y / s, f.k.z + z));
  }, []);
  const zoom = useCallback((skalert: number, fx: number, fy: number) => {
    const f = fersk.current;
    const steg = Math.max(1 - f.k.z, Math.min(19 - f.k.z, Math.round(Math.log2(skalert))));
    const faktor = 2 ** -steg - 1;
    flytt((fx - f.w / 2) * faktor, (fy - f.h / 2) * faktor, steg);
  }, [flytt]);
  const trykk = useCallback((x: number, y: number) => fersk.current.onPress(x, y), []);

  const dra = Gesture.Pan().maxPointers(1).minDistance(6)
    .onUpdate(e => { dx.value = e.translationX; dy.value = e.translationY; runOnJS(underveis)(e.translationX, e.translationY, 1); })
    .onFinalize((e, ok) => {
      if (ok) runOnJS(flytt)(e.translationX, e.translationY, 0);
      else { dx.value = 0; dy.value = 0; }
    });
  const knip = Gesture.Pinch()
    .onUpdate(e => { skala.value = e.scale; runOnJS(underveis)(0, 0, e.scale); })
    .onFinalize((e, ok) => {
      if (ok && e.scale > 0) runOnJS(zoom)(e.scale, e.focalX, e.focalY);
      else skala.value = 1;
    });
  const pek = Gesture.Tap().maxDistance(8).onEnd((e, ok) => { if (ok) runOnJS(trykk)(e.x, e.y); });

  const plasser = (lat: number, lon: number) => {
    const p = punkt(lat, lon);
    return { left: w / 2 + (p.x - k.x - Math.round(p.x - k.x)) * side, top: h / 2 + (p.y - k.y) * side };
  };
  const sted = fokus ? plasser(fokus.lat, fokus.lon) : null;
  return (
    <View style={s.kart} onLayout={({ nativeEvent: { layout } }) => settRom({ w: layout.width, h: layout.height })}>
      <GestureDetector gesture={Gesture.Race(knip, dra, pek)}>
        <Animated.View style={[StyleSheet.absoluteFill, stil]}>
          {ruter.map(r => <Image key={r.key + ':' + forsok} source={{ uri: 'https://tile.openstreetmap.org/' + r.id + '.png', headers }}
            cachePolicy="memory-disk" onError={() => settFeil(true)} style={{ position: 'absolute', top: r.top, left: r.left, width: 256, height: 256 }} />)}
          {/* Demp det lyse kartet, så varmesonene synes og siden holder seg mørk. */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.demp]} />
          {maal ? <View pointerEvents="none" style={[s.meg, plasser(maal.latitude, maal.longitude)]} /> : null}
          {steder.map(sted => {
            const m = sted.forside, p = plasser(m.lat, m.lon);
            return <Pressable key={m.id} accessibilityRole="button" accessibilityLabel={'Vis bilder her, ' + sted.bilder.length}
              onPress={() => trykkSted(sted)} style={{ position: 'absolute', left: p.left - 35, top: p.top - 35 }}>
              <KartMiniatyr id={m.id} antall={sted.bilder.length} valgt={!!valgt && sted.bilder.some(b => b.id === valgt)} />
            </Pressable>;
          })}
          {/* Rundt bilde over en liten ring der bildet ble tatt. Ringen står på selve stedet. */}
          {fokus && sted ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Åpne bildet" onPress={onFokus}
              style={[s.fokus, { left: sted.left - BOBLE / 2, top: sted.top - (BOBLE + BOBLE_GAP) }]}>
              <Image source={api.source(api.fileUrl(fokus.id, 'thumb'))} style={s.boble} transition={120} />
              <View style={s.ring} />
            </Pressable>
          ) : null}
        </Animated.View>
      </GestureDetector>
      {feil ? <Pressable style={[s.kilde, { top: 96 }]} onPress={() => { settFeil(false); prov(forsok + 1); }}>
        <T size={12} color="#fff">Kartet ble ikke lastet. Prøv igjen</T>
      </Pressable> : null}
      <Pressable style={[s.kilde, { bottom: 30 }]} accessibilityRole="link" onPress={() => Linking.openURL('https://www.openstreetmap.org/copyright')}>
        <T size={10} color="#ddd">© OpenStreetMap contributors</T>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  kart: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, overflow: 'hidden', backgroundColor: '#1b1d22' },
  demp: { backgroundColor: 'rgba(12,14,26,0.55)' },
  kilde: { position: 'absolute', left: 8, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6, backgroundColor: 'rgba(19,19,20,0.8)' },
  meg: { position: 'absolute', width: 20, height: 20, marginLeft: -10, marginTop: -10, borderRadius: 10, borderWidth: 3, borderColor: '#fff', backgroundColor: '#208aff' },
  fokus: { position: 'absolute', width: BOBLE, alignItems: 'center' },
  boble: { width: BOBLE, height: BOBLE, borderRadius: BOBLE / 2, borderWidth: 2, borderColor: '#19191b', backgroundColor: '#333', marginBottom: BOBLE_GAP - RING / 2 },
  ring: { width: RING, height: RING, borderRadius: RING / 2, borderWidth: 2.5, borderColor: '#fff', backgroundColor: 'rgba(25,25,27,0.55)' },
});
