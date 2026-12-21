import type { Marker } from './types';

type Utsnitt = { latitude: number; longitude: number; longitudeDelta: number };
export type Punkt = { x: number; y: number; antall: number; bilde: Marker };

function nord(lat: number) {
  return Math.asinh(Math.tan(Math.max(-85.05113, Math.min(85.05113, lat)) * Math.PI / 180));
}

// Mercator med nord opp. Samle nærliggende bilder i skjermruter, også over datolinjen.
export function kartVarme(markorer: Marker[], utsnitt: Utsnitt, bredde: number, hoyde: number) {
  const skala = bredde / Math.max(0.000001, utsnitt.longitudeDelta);
  const midt = nord(utsnitt.latitude);
  const ruter = new Map<string, Punkt>();
  const bilder: Marker[] = [];
  const steg = Math.max(10, Math.sqrt(bredde * hoyde / 1800));
  for (const m of markorer) {
    const x = bredde / 2 + ((m.lon - utsnitt.longitude + 540) % 360 - 180) * skala;
    if (x < 0 || x > bredde) continue;
    const y = hoyde / 2 + (midt - nord(m.lat)) * skala * 180 / Math.PI;
    if (y < 0 || y > hoyde) continue;
    bilder.push(m);
    const key = Math.floor(x / steg) + ':' + Math.floor(y / steg);
    const p = ruter.get(key);
    if (!p) ruter.set(key, { x, y, antall: 1, bilde: m });
    else {
      p.antall++;
      p.x += (x - p.x) / p.antall;
      p.y += (y - p.y) / p.antall;
    }
  }
  return { bilder, punkter: Array.from(ruter.values()) };
}
