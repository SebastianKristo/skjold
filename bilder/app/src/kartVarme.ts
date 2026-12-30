import type { Marker } from './types';

type Utsnitt = { latitude: number; longitude: number; longitudeDelta: number };
export type Punkt = { x: number; y: number; antall: number; bilde: Marker };

export function nord(lat: number) {
  'worklet';
  return Math.asinh(Math.tan(Math.max(-85.05113, Math.min(85.05113, lat)) * Math.PI / 180)) * 180 / Math.PI;
}

export function lengdegrad(delta: number) {
  'worklet';
  return (delta + 540) % 360 - 180;
}

// Kartet har nord opp og ingen helning. Hele varmelaget kan derfor flyttes
// og skaleres rundt midten uten å beregne hvert bildested på nytt.
export function kartFlytting(fra: Utsnitt, til: Utsnitt, bredde: number) {
  'worklet';
  const spenn = Math.max(0.000001, til.longitudeDelta);
  return {
    x: lengdegrad(fra.longitude - til.longitude) * bredde / spenn,
    y: (nord(til.latitude) - nord(fra.latitude)) * bredde / spenn,
    skala: Math.max(0.000001, fra.longitudeDelta) / spenn,
  };
}

export const KART_MARGIN = 0.25;

export function trengerNyttLag(fra: Utsnitt, til: Utsnitt, bredde: number, hoyde: number) {
  const { x, y, skala } = kartFlytting(fra, til, bredde);
  const ledig = (0.5 + KART_MARGIN) * skala - 0.5;
  return skala > 1.6 || Math.abs(x) > bredde * ledig * 0.85 || Math.abs(y) > hoyde * ledig * 0.85;
}

// Projiser breddegradene én gang per bildeliste.
export function kartIndeks<T extends Marker>(markorer: T[]) {
  const nordgrader = Float64Array.from(markorer, m => nord(m.lat));
  return (utsnitt: Utsnitt, bredde: number, hoyde: number, margin = 0) => {
    const skala = bredde / Math.max(0.000001, utsnitt.longitudeDelta);
    const midt = nord(utsnitt.latitude);
    const ruter = new Map<number, Punkt>();
    const bilder: T[] = [];
    const kantX = bredde * margin, kantY = hoyde * margin;
    const steg = Math.max(12, Math.sqrt(bredde * hoyde / 900));
    const kolonner = Math.ceil((bredde + 2 * kantX) / steg) + 2;
    for (let i = 0; i < markorer.length; i++) {
      const m = markorer[i];
      const x = bredde / 2 + lengdegrad(m.lon - utsnitt.longitude) * skala;
      if (x < -kantX || x > bredde + kantX) continue;
      const y = hoyde / 2 + (midt - nordgrader[i]) * skala;
      if (y < -kantY || y > hoyde + kantY) continue;
      // Hold bufferen adskilt fra treff i kartet, også langs kantene.
      const synlig = x >= 0 && x <= bredde && y >= 0 && y <= hoyde;
      if (synlig) bilder.push(m);
      const key = (Math.floor(y / steg) * kolonner + Math.floor(x / steg)) * 2 + Number(synlig);
      const p = ruter.get(key);
      if (!p) ruter.set(key, { x, y, antall: 1, bilde: m });
      else {
        p.antall++;
        p.x += (x - p.x) / p.antall;
        p.y += (y - p.y) / p.antall;
      }
    }
    return { bilder, punkter: Array.from(ruter.values()) };
  };
}

export function kartVarme(markorer: Marker[], utsnitt: Utsnitt, bredde: number, hoyde: number) {
  return kartIndeks(markorer)(utsnitt, bredde, hoyde);
}
