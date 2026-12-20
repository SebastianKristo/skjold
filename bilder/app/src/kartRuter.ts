/** Web Mercator, målt i andeler av verdenskartet. */
export function punkt(lat: number, lon: number) {
  const rad = Math.max(-85.05112878, Math.min(85.05112878, lat)) * Math.PI / 180;
  return { x: (lon + 180) / 360, y: Math.max(0, Math.min(1, (1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2)) };
}

export type Kamera = { x: number; y: number; z: number };
export function kamera(x: number, y: number, z: number): Kamera {
  return { x: x - Math.floor(x), y: Math.max(0, Math.min(1, y)), z: Math.max(1, Math.min(19, Math.round(z))) };
}

export function startKart(b: { minLat: number; maxLat: number; minLon: number; maxLon: number } | null, w: number, h: number) {
  if (!b) return { ...punkt(62, 10), z: 4 };
  const a = punkt(b.maxLat, b.minLon), c = punkt(b.minLat, b.maxLon);
  const rom = Math.min(Math.max(1, w - 84) / Math.max(0.0001, c.x - a.x), Math.max(1, h - 190) / Math.max(0.0001, c.y - a.y));
  return kamera((a.x + c.x) / 2, (a.y + c.y) / 2, Math.min(13, Math.floor(Math.log2(rom / 256))));
}

// Hent bare rutene som faktisk er synlige. Lengdegrad går rundt ved datolinjen.
export function kartRuter(k: Kamera, w: number, h: number) {
  const n = 2 ** k.z;
  const x = k.x * n - w / 512, y = k.y * n - h / 512;
  const ruter = [];
  if (w <= 0 || h <= 0) return [];
  for (let i = Math.floor(x); i < x + w / 256; i++) {
    for (let j = Math.max(0, Math.floor(y)); j < Math.min(n, y + h / 256); j++) {
      ruter.push({ id: k.z + '/' + ((i % n + n) % n) + '/' + j, key: k.z + '/' + i + '/' + j, left: (i - x) * 256, top: (j - y) * 256 });
    }
  }
  return ruter;
}
