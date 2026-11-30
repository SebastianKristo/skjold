import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { kartTilgjengelig } from '../kart';
import { colors } from '../theme';
import { Icon } from './Icon';
import { T } from './ui';

/** Lite kart i infopanelet (Apple Maps på iPhone/iPad, Google Maps på Android). */
export function MiniMap({ lat, lon, height = 150, zoom = 11, framed = true }: { lat: number; lon: number; height?: number; zoom?: number; framed?: boolean }) {
  // Zoomnivå som på web: 11 ≈ en by, 7 ≈ en landsdel.
  const delta = 0.05 * 2 ** (11 - zoom);
  if (!kartTilgjengelig) {
    // Android uten Google Maps-nøkkel: vis koordinatene i stedet for kartet (et kart ville krasjet appen).
    return (
      <View style={[{ height, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: colors.card }, framed && { borderRadius: 12, borderWidth: 1, borderColor: colors.line }]}>
        <Icon name="pin" size={24} color={colors.faint} />
        <T size={11} mono color={colors.dim}>{`${lat.toFixed(3)}, ${lon.toFixed(3)}`}</T>
      </View>
    );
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
        <Marker coordinate={{ latitude: lat, longitude: lon }} pinColor={colors.accent} />
      </MapView>
    </View>
  );
}
