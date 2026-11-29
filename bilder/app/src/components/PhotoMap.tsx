import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import MapView, { Marker as MapMarker, type Region } from 'react-native-maps';
import { Image } from 'expo-image';
import { api } from '../api';
import { bounds, cluster, zoomFromDelta, type Cluster } from '../cluster';
import { colors } from '../theme';
import type { Marker } from '../types';
import { T } from './ui';

// Kartet på telefon og nettbrett: Apple Maps på iOS, Google Maps på Android (react-native-maps).
// Markørene samles i klynger som deles opp når du zoomer inn.

export interface PhotoMapProps {
  markers: Marker[];
  onSelect: (c: Cluster) => void;
  showUser?: boolean;
}

export function PhotoMap({ markers, onSelect, showUser }: PhotoMapProps) {
  const ref = useRef<MapView>(null);
  const [width, setWidth] = useState(390);
  const initial = useMemo<Region>(() => {
    const b = bounds(markers);
    if (!b) return { latitude: 62, longitude: 10, latitudeDelta: 20, longitudeDelta: 20 };
    return {
      latitude: (b.minLat + b.maxLat) / 2,
      longitude: (b.minLon + b.maxLon) / 2,
      latitudeDelta: Math.max(0.5, (b.maxLat - b.minLat) * 1.3),
      longitudeDelta: Math.max(0.5, (b.maxLon - b.minLon) * 1.3),
    };
  }, [markers]);
  const [region, setRegion] = useState<Region>(initial);
  const zoom = zoomFromDelta(region.longitudeDelta, width);
  const clusters = useMemo(() => cluster(markers, zoom, 70), [markers, zoom]);

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <MapView
        ref={ref}
        style={StyleSheet.absoluteFill}
        initialRegion={initial}
        onRegionChangeComplete={setRegion}
        userInterfaceStyle="dark"
        showsUserLocation={showUser}
        showsCompass={false}
        toolbarEnabled={false}
        rotateEnabled={false}
        pitchEnabled={false}
      >
        {clusters.map((c) => (
          <MapMarker
            key={c.key}
            coordinate={{ latitude: c.lat, longitude: c.lon }}
            onPress={() => {
              onSelect(c);
              if (c.ids.length > 1 && zoom < 14) {
                ref.current?.animateToRegion({ latitude: c.lat, longitude: c.lon, latitudeDelta: region.latitudeDelta / 3, longitudeDelta: region.longitudeDelta / 3 }, 350);
              }
            }}
            tracksViewChanges={false}
          >
            <View style={s.pin}>
              <Image source={api.source(api.fileUrl(c.cover, 'thumb'))} style={s.img} contentFit="cover" />
              {c.ids.length > 1 ? <View style={s.count}><T size={11} weight="semibold" color={colors.bgDeep}>{c.ids.length}</T></View> : null}
            </View>
          </MapMarker>
        ))}
      </MapView>
    </View>
  );
}

const s = StyleSheet.create({
  pin: { width: 52, height: 52, padding: 6 },
  img: { flex: 1, borderRadius: 22, borderWidth: 2, borderColor: colors.text, backgroundColor: colors.card2 },
  count: { position: 'absolute', right: 0, top: 0, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
