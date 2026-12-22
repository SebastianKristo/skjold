// Filmstripen i visningen (ren logikk, uten React Native, så den kan testes). Kjøres også på UI-tråden ('worklet').

/** Bredden på en miniatyr: `t` er hvor nær midten den står (1 = midt i, 0 = en rute eller mer unna). */
export function aktivBredde(t: number, w: number, ekstra: number): number {
  'worklet';
  return w + ekstra * Math.max(0, Math.min(1, t));
}

/**
 * Hvor langt miniatyr `i` skyves til siden, når midten står på `s` (i ruter, kan være et brøktall).
 * Miniatyrene nærmest midten blir bredere, og de andre skyves unna så mellomrommet er det samme hele veien.
 */
export function stripeSkift(i: number, s: number, ekstra: number): number {
  'worklet';
  const lo = Math.floor(s);
  let skift = 0;
  for (let k = lo; k <= lo + 1; k++) {
    if (k === i) continue;
    const t = Math.max(0, 1 - Math.abs(k - s));
    skift += (i > k ? 1 : -1) * (ekstra * t) / 2;
  }
  return skift;
}

/** Miniatyren som står i midten når stripen er rullet `x` (fast steg per rute), innenfor 0 … antall − 1. */
export function naermeste(x: number, steg: number, antall: number): number {
  'worklet';
  if (antall <= 0) return 0;
  return Math.max(0, Math.min(antall - 1, Math.round(x / Math.max(1, steg))));
}

/** Avstanden flater ut når ruta ikke lenger påvirkes av midtmarkøren. */
export function stripeAvstand(i: number, side: number) {
  'worklet';
  return Math.max(-1, Math.min(1, side - i));
}

// Tegn de synlige naboene på begge sider av det valgte bildet først.
export function stripeStart(index: number, bredde: number, steg: number, antall: number) {
  const midt = Math.max(0, Math.min(index, antall - 1));
  const radius = Math.ceil(bredde / (2 * steg)) + 1;
  const start = Math.max(0, midt - radius);
  return { start, antall: Math.min(antall, midt + radius + 1) - start, offset: midt * steg };
}
