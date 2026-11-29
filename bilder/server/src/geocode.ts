import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

/**
 * Omvendt geokoding uten nett: finner nærmeste by til en GPS-posisjon.
 *
 * Innebygd utdrag: `data/cities.tsv.gz` fra GeoNames (geonames.org, CC BY 4.0) – alle byer med minst
 * 5000 innbyggere, og i Norden alle steder med minst 500. Kolonner: navn, landkode, lat, lon, innbyggere.
 * Med GEODATA_FILE kan du bruke en større fil, f.eks. GeoNames sin `cities1000.txt` (samme format som
 * GeoNames-dumpene: navn i kolonne 2, lat/lon i 5/6, landkode i 9, innbyggere i 15).
 */
interface City {
  name: string;
  cc: string;
  lat: number;
  lon: number;
  pop: number;
}

const regionNames = new Intl.DisplayNames(['nb'], { type: 'region' });
export function countryName(cc: string): string {
  try {
    return regionNames.of(cc.toUpperCase()) ?? cc;
  } catch {
    return cc;
  }
}

export class Geocoder {
  private grid = new Map<string, City[]>();
  readonly size: number;

  constructor(cities: City[]) {
    for (const c of cities) {
      const k = cell(c.lat, c.lon);
      let arr = this.grid.get(k);
      if (!arr) this.grid.set(k, (arr = []));
      arr.push(c);
    }
    this.size = cities.length;
  }

  static fromText(text: string): Geocoder {
    const out: City[] = [];
    for (const line of text.split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const f = line.split('\t');
      if (f.length >= 15) {
        // GeoNames-format
        out.push({ name: f[1], cc: f[8], lat: Number(f[4]), lon: Number(f[5]), pop: Number(f[14]) || 0 });
      } else if (f.length >= 4) {
        out.push({ name: f[0], cc: f[1], lat: Number(f[2]), lon: Number(f[3]), pop: Number(f[4]) || 0 });
      }
    }
    return new Geocoder(out.filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lon)));
  }

  static load(file?: string): Geocoder {
    const path = file ?? new URL('../data/cities.tsv.gz', import.meta.url);
    const raw = readFileSync(path);
    const text = String(path).endsWith('.gz') ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
    return Geocoder.fromText(text);
  }

  /**
   * Nærmeste sted innen 40 km gir by og land. Lenger unna (til havs, i fjellet) gir bare landet
   * hvis det er et sted innen 250 km.
   */
  lookup(lat: number, lon: number): { city: string | null; country: string | null } {
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return { city: null, country: null };
    let best = null as City | null;
    let bestScore = Infinity;
    let bestDist = Infinity;
    for (let r = 0; r <= 3; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const arr = this.grid.get(cell(lat + dy, wrapLon(lon + dx)));
          if (!arr) continue;
          for (const c of arr) {
            const d = distanceKm(lat, lon, c.lat, c.lon);
            // Store byer vinner litt over små tettsteder like ved (som i en forstad).
            const score = d - Math.min(8, Math.log10(Math.max(c.pop, 1)) * 1.2);
            if (score < bestScore) {
              bestScore = score;
              best = c;
              bestDist = d;
            }
          }
        }
      }
      // Fant noe nært nok i de innerste rutene: ferdig.
      if (best && bestDist < r * 60) break;
    }
    if (!best || bestDist > 250) return { city: null, country: null };
    return { city: bestDist <= 40 ? best.name : null, country: countryName(best.cc) };
  }
}

const cell = (lat: number, lon: number) => `${Math.floor(lat)}:${Math.floor(lon)}`;
const wrapLon = (lon: number) => (lon >= 180 ? lon - 360 : lon < -180 ? lon + 360 : lon);

export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(a)));
}
