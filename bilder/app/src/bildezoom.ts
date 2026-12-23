export type Utsnitt = { s: number; x: number; y: number };
export type Flate = { width: number; height: number; w: number; h: number };
export const hel = { s: 1, x: 0, y: 0 };
export const maks = 5;

export function grep(t: readonly { x: number; y: number }[]) {
  'worklet';
  const a = t[0], b = t[1] ?? a;
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
}

export function kant(pos: number, bilde: number, rom: number) {
  'worklet';
  const grense = Math.max(0, (bilde - rom) / 2);
  return Math.max(-grense, Math.min(grense, pos));
}

// Behold samme bildepunkt under fingrene, også når midtpunktet flyttes.
export function flytt(u: Utsnitt, f: Flate, fra: ReturnType<typeof grep>, til: ReturnType<typeof grep>, s: number) {
  'worklet';
  const k = s / u.s;
  const x = til.x - f.width / 2 + (u.x - fra.x + f.width / 2) * k;
  const y = til.y - f.height / 2 + (u.y - fra.y + f.height / 2) * k;
  return { s, x: kant(x, f.w * s, f.width), y: kant(y, f.h * s, f.height) };
}

export function klyp(s: number, fra: number, til: number, redusert: boolean) {
  'worklet';
  if (fra < 4 || til < 4) return s;
  const neste = s * til / fra;
  const grense = Math.max(1, Math.min(maks, neste));
  if (redusert || neste === grense) return grense;
  // Litt motstand ved ytterpunktene. Snu uten å måtte ta igjen overskytende avstand.
  const start = neste < 1 ? Math.min(1, s) : Math.max(maks, s);
  const ut = Math.abs(neste - grense) > Math.abs(start - grense);
  return Math.max(.93, Math.min(5.25, ut ? start + (neste - start) * .2 : neste));
}

// Etter at zoom har overtatt, er neste bilde først tilgjengelig i en ny gest.
export function gestvalg(eier: boolean, fingre: number, zoomet: boolean, avstand: number) {
  'worklet';
  if (!fingre) return 'slutt';
  if (eier || fingre >= 2) return 'zoom';
  if (avstand <= 6) return 'vent';
  return zoomet ? 'zoom' : 'sveip';
}
