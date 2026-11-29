import { useEffect, useRef, type ComponentRef } from 'react';
import { View } from 'react-native';
import { colors } from '../theme';
import { createMap, L } from './leaflet.web';

/** Lite kart i infopanelet på web (Leaflet og OpenStreetMap). */
export function MiniMap({ lat, lon, height = 150 }: { lat: number; lon: number; height?: number }) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!el) return;
    const map = createMap(el, { interactive: false, center: [lat, lon], zoom: 11 });
    L.marker([lat, lon], { icon: L.divIcon({ className: '', html: '<div class="skjold-punkt"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }) }).addTo(map);
    const t = setTimeout(() => map.invalidateSize(), 50);
    return () => { clearTimeout(t); map.remove(); };
  }, [lat, lon]);
  return <View ref={ref} style={{ height, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: colors.line }} />;
}
