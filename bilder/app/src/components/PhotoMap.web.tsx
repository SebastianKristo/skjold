import { useEffect, useRef, type ComponentRef } from 'react';
import { View } from 'react-native';
import { api } from '../api';
import { bounds, cluster, type Cluster } from '../cluster';
import type { Marker } from '../types';
import { createMap, L } from './leaflet.web';

// Kartet på web: Leaflet med OpenStreetMap. Markørene samles i klynger etter zoomnivået.

export interface PhotoMapProps {
  panelAapent?: boolean;
  markers: Marker[];
  onSelect: (c: Cluster) => void;
  maal?: ReturnType<typeof import('../minPosisjon').kartutsnitt>;
}

export function PhotoMap(props: PhotoMapProps) {
  if (process.env.EXPO_PUBLIC_FOLD_OPPSETT === '1') {
    const { AapentKart } = require('./AapentKart') as typeof import('./AapentKart');
    return <AapentKart {...props} />;
  }
  return <WebKart {...props} />;
}

function WebKart({ markers, onSelect }: PhotoMapProps) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const select = useRef(onSelect);
  select.current = onSelect;

  useEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!el) return;
    const map = createMap(el);
    mapRef.current = map;
    layer.current = L.layerGroup().addTo(map);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => map.invalidateSize()) : null;
    ro?.observe(el);
    return () => { ro?.disconnect(); map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const b = bounds(markers);
    if (b) map.fitBounds([[b.minLat, b.minLon], [b.maxLat, b.maxLon]], { padding: [40, 40], maxZoom: 12 });
    const draw = () => {
      const g = layer.current;
      if (!g) return;
      g.clearLayers();
      for (const c of cluster(markers, map.getZoom(), 70)) {
        const size = c.ids.length > 1 ? 52 : 44;
        const html = `<div class="skjold-klynge" style="width:${size}px;height:${size}px;background-image:url('${api.fileUrl(c.cover, 'thumb')}')">${c.ids.length > 1 ? `<span>${c.ids.length}</span>` : ''}</div>`;
        const m = L.marker([c.lat, c.lon], { icon: L.divIcon({ className: '', html, iconSize: [size, size], iconAnchor: [size / 2, size / 2] }), title: `${c.ids.length} bilder` });
        m.on('click', () => {
          select.current(c);
          if (c.ids.length > 1 && map.getZoom() < 14) map.setView([c.lat, c.lon], Math.min(map.getZoom() + 2, 16));
        });
        g.addLayer(m);
      }
    };
    draw();
    map.on('zoomend', draw);
    return () => { map.off('zoomend', draw); };
  }, [markers]);

  return <View ref={ref} style={{ flex: 1 }} />;
}
