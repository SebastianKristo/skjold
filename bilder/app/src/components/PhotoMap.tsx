import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { Pressable } from './Trykk';
import MapView, { Marker as MapMarker, type Region } from 'react-native-maps';
import { Image } from 'expo-image';
import { api } from '../api';
import { bounds, cluster, zoomFromDelta, type Cluster } from '../cluster';
import { kartTilgjengelig } from '../kart';
import { colors } from '../theme';
import type { Marker } from '../types';
import { T } from './ui';

// Kartet på telefon og nettbrett: Apple Maps på iOS, Google Maps på Android (react-native-maps).
// Markørene samles i klynger som deles opp når du zoomer inn.

export interface PhotoMapProps {
  markers: Marker[];
  onSelect: (c: Cluster) => void;
  maal?: ReturnType<typeof import('../minPosisjon').kartutsnitt>;
}

export function PhotoMap(props: PhotoMapProps) {
  return kartTilgjengelig ? <GoogleOrAppleMap {...props} /> : <StederUtenKart {...props} />;
}

/**
 * Android uten Google Maps-nøkkel: Google Maps krasjer appen uten nøkkel, så vi viser stedene som en liste
 * (klynger på landsdel-nivå) i stedet for kartet. Trykk på et sted for å se bildene der.
 */
function StederUtenKart({ markers, onSelect }: PhotoMapProps) {
  const steder = useMemo(() => cluster(markers, 7, 64).sort((a, b) => b.ids.length - a.ids.length), [markers]);
  return (
    <FlatList
      data={steder}
      keyExtractor={(c) => c.key}
      contentContainerStyle={{ paddingTop: 110, paddingHorizontal: 16, paddingBottom: 120, gap: 8 }}
      ListHeaderComponent={<T size={13} color={colors.dim} style={{ marginBottom: 8 }}>Kartet er ikke med i denne utgaven for Android. Her er stedene bildene er tatt.</T>}
      renderItem={({ item: c }) => (
        <Pressable onPress={() => onSelect(c)} style={s.row} accessibilityRole="button" accessibilityLabel={`${c.ids.length} bilder ved ${c.lat.toFixed(2)}, ${c.lon.toFixed(2)}`}>
          <Image source={api.source(api.fileUrl(c.cover, 'thumb'))} style={s.rowImg} contentFit="cover" />
          <View style={{ flex: 1 }}>
            <T weight="semibold">{c.ids.length === 1 ? '1 bilde' : `${c.ids.length} bilder`}</T>
            <T size={12} mono color={colors.dim}>{`${c.lat.toFixed(3)}, ${c.lon.toFixed(3)}`}</T>
          </View>
        </Pressable>
      )}
    />
  );
}

function GoogleOrAppleMap({ markers, onSelect, maal }: PhotoMapProps) {
  const ref = useRef<MapView>(null);
  const [klar, settKlar] = useState(false);
  useEffect(() => {
    if (klar && maal) ref.current?.animateToRegion(maal, 450);
  }, [klar, maal]);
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
        onMapReady={() => settKlar(true)}
        showsMyLocationButton={false}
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
        {maal ? (
          <MapMarker coordinate={maal} anchor={{ x: 0.5, y: 0.5 }} zIndex={1000} title="Min posisjon">
            <View style={s.prikk} />
          </MapMarker>
        ) : null}
      </MapView>
    </View>
  );
}

const s = StyleSheet.create({
  prikk: { width: 21, height: 21, borderRadius: 11, borderWidth: 3, borderColor: "#fff", backgroundColor: "#2979fa" },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 12, backgroundColor: colors.card },
  rowImg: { width: 48, height: 48, borderRadius: 10, backgroundColor: colors.card2 },
  pin: { width: 52, height: 52, padding: 6 },
  img: { flex: 1, borderRadius: 22, borderWidth: 2, borderColor: colors.text, backgroundColor: colors.card2 },
  count: { position: 'absolute', right: 0, top: 0, minWidth: 22, height: 22, paddingHorizontal: 5, borderRadius: 11, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
