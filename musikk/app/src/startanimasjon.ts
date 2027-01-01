// Tidslinjen i Studio/Oppstart.html. Alle lag deler samme klokke på UI-tråden.
export const INN = 1053;
export const UT = 297;
export const ROLIG_UT = 180;
export const LAG = [
  { start: 135, x: 0, y: 0, vinkel: 0, zoom: 0 },
  { start: 135, x: -2, y: 5, vinkel: -6, zoom: -.65 },
  { start: 195, x: 0, y: 10, vinkel: 0, zoom: -.42 },
  { start: 255, x: 0, y: 12, vinkel: 0, zoom: -.48 },
] as const;

function andel(t: number) {
  'worklet';
  return Math.max(0, Math.min(1, t));
}
export function myk(t: number) {
  'worklet';
  return t * t * (3 - 2 * t);
}
export function skala(ms: number, ut: number) {
  'worklet';
  return 1.045 - .395 * (1 - andel(ms / 310)) ** 3 - .045 * myk(andel((ms - 310) / 176)) + .08 * myk(ut);
}
export function tekst(ms: number) {
  'worklet';
  return 1 - (1 - andel((ms - 459) / 297)) ** 3;
}
export function plassering(ms: number, i: number) {
  'worklet';
  const l = LAG[i];
  const q = andel((ms - l.start) / 420);
  const r = (1 - q) ** 2 * (1 - 2.2 * q);
  return {
    opacity: i ? Math.min(1, q * 3) : 1,
    transform: [{ translateX: l.x * r }, { translateY: l.y * r },
      { rotate: l.vinkel * r + 'deg' }, { scale: 1 + l.zoom * r }],
  };
}

// Produktet av den radielle fargen og masken i referansen.
export const glod = Array.from({ length: 101 }, (_, i) => {
  const t = i / 100;
  return (1 - t) * (t < .37 ? 1 - .2 * t / .37 : .8 * (1 - t) / .63);
});
