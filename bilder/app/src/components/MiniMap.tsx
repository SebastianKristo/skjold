import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { brukSystemkart } from '../kart';
import { colors } from '../theme';
import { AapentKart } from './AapentKart';

/** Lite kart i infopanelet (Apple Maps på iPhone/iPad, Google Maps på Android). */
export function MiniMap({ lat, lon, height = 150, zoom = 11, framed = true, hidePin = false }: { lat: number; lon: number; height?: number; zoom?: number; framed?: boolean; hidePin?: boolean }) {
  // Zoomnivå som på web: 11 ≈ en by, 7 ≈ en landsdel.
  const delta = 0.05 * 2 ** (11 - zoom);
  if (!brukSystemkart) {
    return <View style={[{ height, overflow: 'hidden' }, framed && { borderRadius: 12 }]}>
      <AapentKart mini={{ lat, lon, zoom }} />
    </View>;
  }
  return (
    <View style={[{ height, overflow: 'hidden' }, framed && { borderRadius: 12, borderWidth: 1, borderColor: colors.line }]}>
      <MapView
        style={{ flex: 1 }}
        liteMode
        userInterfaceStyle="dark"
        pointerEvents="none"
        scrollEnabled={false}
        zoomEnabled={false}
        initialRegion={{ latitude: lat, longitude: lon, latitudeDelta: delta, longitudeDelta: delta }}
      >
        {!hidePin && <Marker coordinate={{ latitude: lat, longitude: lon }} pinColor={colors.accent} />}
      </MapView>
    </View>
  );
}
