export function panelAndel(fra: number, dy: number, hoyde: number) {
  'worklet';
  return Math.max(0, Math.min(1, fra + dy / hoyde));
}

export function beholdAapen(andel: number, fart: number) {
  'worklet';
  return andel + Math.max(-0.55, Math.min(0.55, fart / 1500)) >= 0.5;
}
