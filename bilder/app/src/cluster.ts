import type { Marker } from './types';

// Kartklynger: markører som havner i samme rute (ca. 64 skjermpunkter) ved gjeldende zoom slås sammen.
// Brukes både av react-native-maps (telefon) og Leaflet (web).

export interface Cluster {
  key: string;
  lat: number;
  lon: number;
  ids: string[];
  /** Bildet som vises på markøren. */
  cover: string;
}

const TILE = 256;

function project(lat: number, lon: number, zoom: number) {
  const s = TILE * 2 ** zoom;
  const sin = Math.min(Math.max(Math.sin((lat * Math.PI) / 180), -0.9999), 0.9999);
  return { x: ((lon + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
}

export function cluster(markers: Marker[], zoom: number, cellPx = 64): Cluster[] {
  const cells = new Map<string, { lat: number; lon: number; ids: string[] }>();
  const z = Math.max(0, Math.min(22, zoom));
  for (const m of markers) {
    const p = project(m.lat, m.lon, z);
    const key = `${Math.floor(p.x / cellPx)}:${Math.floor(p.y / cellPx)}`;
    const c = cells.get(key);
    if (c) { c.lat += m.lat; c.lon += m.lon; c.ids.push(m.id); }
    else cells.set(key, { lat: m.lat, lon: m.lon, ids: [m.id] });
  }
  return [...cells.entries()].map(([key, c]) => ({ key, lat: c.lat / c.ids.length, lon: c.lon / c.ids.length, ids: c.ids, cover: c.ids[0] }));
}

/** Zoomnivå (som i web-kart) ut fra hvor mange lengdegrader et kart på `widthPx` punkter viser. */
export function zoomFromDelta(longitudeDelta: number, widthPx: number): number {
  return Math.log2((360 * (widthPx / TILE)) / Math.max(longitudeDelta, 1e-6));
}

export function bounds(markers: { lat: number; lon: number }[]) {
  if (!markers.length) return null;
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180;
  for (const m of markers) {
    minLat = Math.min(minLat, m.lat); maxLat = Math.max(maxLat, m.lat);
    minLon = Math.min(minLon, m.lon); maxLon = Math.max(maxLon, m.lon);
  }
  return { minLat, maxLat, minLon, maxLon };
}
