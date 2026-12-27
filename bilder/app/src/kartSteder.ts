import type { Marker, Asset } from './types';

export function kartbilde(m: Marker): Asset {
  return { ...m, type: m.type ?? 'image', takenAt: m.takenAt ?? '',
    isFavorite: !!m.isFavorite, isArchived: false, isTrashed: false };
}

type Punkt = { x: number; y: number };
export type Sted = Punkt & { forside: Marker; bilder: Marker[] };

// Grupper etter skjermavstand, også på en rotert klode og over datolinjen.
// Bruk et faktisk bildested som anker, og søk bare i de ni nærmeste rutene.
export function bildesteder(bilder: Marker[], projiser: (m: Marker) => Punkt | null, avstand = 72) {
  const ruter = new Map<number, Sted>();
  const synlige: Marker[] = [];
  for (const m of bilder) {
    const p = projiser(m);
    if (!p) continue;
    synlige.push(m);
    const x = Math.floor(p.x / avstand), y = Math.floor(p.y / avstand);
    let valgt: Sted | undefined;
    let best = Infinity;
    for (let i = x - 1; i <= x + 1; i++) {
      for (let j = y - 1; j <= y + 1; j++) {
        const sted = ruter.get(i + j * 65536);
        if (!sted) continue;
        const d = Math.max(Math.abs(sted.x - p.x), Math.abs(sted.y - p.y));
        if (d < avstand && d < best) { valgt = sted; best = d; }
      }
    }
    if (valgt) valgt.bilder.push(m);
    else ruter.set(x + y * 65536, { ...p, forside: m, bilder: [m] });
  }
  return { synlige, steder: [...ruter.values()] };
}

// MapLibre har 512 piksler per verdenskart ved zoom 0 og kameraavstand
// på 1,5 ganger høyden ved standard synsfelt. Kompenser for breddegrad.
export function klodeZoom(w: number, h: number, lat: number) {
  const r = Math.max(1, Math.min(w, h)) * 0.42;
  const forhold = r / Math.max(1, 1.5 * h);
  const kule = r * (forhold + Math.sqrt(1 + forhold ** 2));
  return Math.log2(kule * 2 * Math.PI * Math.cos(lat * Math.PI / 180) / 512);
}

export function horisont(verden: number, lat: number, avstand: number) {
  const kule = verden / (2 * Math.PI * Math.cos(lat * Math.PI / 180));
  return kule / Math.sqrt(1 + 2 * kule / avstand);
}

export type Kartpanel = 'venter' | 'automatisk' | 'manuelt' | 'lukket';

// Samme målestokk som et utsnitt på ca. 55 km over Oslo i et 1000 px bredt kart.
// En egen terskel på vei ut hindrer at panelet veksler rundt grensen.
export function kartpanel(forrige: Kartpanel, zoom: number, lat: number, antall: number): Kartpanel {
  if (forrige === 'manuelt') return forrige;
  const meterPerPiksel = 40075017 * Math.cos(lat * Math.PI / 180) / (512 * 2 ** zoom);
  if (zoom < 7 || meterPerPiksel > 80) return 'venter';
  if (forrige === 'venter' && meterPerPiksel <= 55 && antall > 0) return 'automatisk';
  return forrige;
}

// Myk start og landing. Varigheten øker med avstanden i zoomnivåer.
export function kartreise(fra: number, til: number) {
  return {
    duration: Math.min(2400, 240 + 230 * Math.abs(til - fra)),
    easing: (t: number) => t * t * (3 - 2 * t),
  };
}

// Kartserveren leverer lokal opptakstid. Behold måneden også ved tidssonebytte.
export function kartRader(bilder: Marker[], side: number) {
  const grupper = new Map<string, Marker[]>();
  for (const bilde of bilder) {
    const key = bilde.takenAt?.match(/^\d{4}-(0[1-9]|1[0-2])(?=-|$)/)?.[0] ?? '';
    if (!grupper.has(key)) grupper.set(key, []);
    grupper.get(key)!.push(bilde);
  }
  const rader: { y: number; hoyde: number; bilder: Marker[]; maaned?: string; antall: number }[] = [];
  const merker: { key: string; y: number }[] = [];
  let total = 0;
  for (const key of [...grupper.keys()].sort().reverse()) {
    const gruppe = grupper.get(key)!;
    merker.push({ key, y: total });
    for (let i = 0; i < gruppe.length; i += 3) {
      const hoyde = side + (i === 0 ? 44 : 0);
      rader.push({ y: total, hoyde, bilder: gruppe.slice(i, i + 3), maaned: i === 0 ? key : undefined, antall: gruppe.length });
      total += hoyde;
    }
  }
  return { rader, merker, total };
}
