import { View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';
import { colors } from '../theme';

/** Lite kart i infopanelet (Apple Maps på iPhone/iPad, Google Maps på Android). */
export function MiniMap({ lat, lon, height = 150 }: { lat: number; lon: number; height?: number }) {
  return (
    <View style={{ height, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }}>
      <MapView
        style={{ flex: 1 }}
        liteMode
        userInterfaceStyle="dark"
        pointerEvents="none"
        scrollEnabled={false}
        zoomEnabled={false}
        initialRegion={{ latitude: lat, longitude: lon, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
      >
        <Marker coordinate={{ latitude: lat, longitude: lon }} pinColor={colors.accent} />
      </MapView>
    </View>
  );
}
