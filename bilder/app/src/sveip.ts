// Sveip i visningen (ren logikk, uten React Native, så den kan testes).
// Dra ned for å lukke bildet, som i Bilder-appene til Apple og Google. Dra opp for å åpne infopanelet.

/** Så langt (i punkter) fingeren må flytte seg før vi bestemmer retningen. */
export const RETNING_TERSKEL = 12;

export type Retning = 'ned' | 'opp' | null;

/**
 * Er dette et loddrett sveip? Bare når bevegelsen er tydelig mer opp/ned enn til siden,
 * ellers er det bladingen til neste bilde som skal ha den.
 */
export function sveipRetning(dx: number, dy: number, terskel = RETNING_TERSKEL): Retning {
  if (Math.abs(dy) < terskel || Math.abs(dy) < Math.abs(dx) * 1.5) return null;
  return dy > 0 ? 'ned' : 'opp';
}

/** Hvor langt du har dratt, fra 0 til 1 (halve høyden = helt). */
export function sveipFremdrift(dy: number, hoyde: number): number {
  return Math.max(0, Math.min(1, dy / Math.max(1, hoyde * 0.5)));
}

/** Bildet krymper litt mens du drar det ned (ned til 75 %). */
export function sveipSkala(dy: number, hoyde: number): number {
  return 1 - 0.25 * sveipFremdrift(dy, hoyde);
}

/**
 * Skal bildet lukkes når du slipper? Ja hvis du har dratt langt nok, eller kastet det nedover med fart.
 * `vy` er farten i punkter per millisekund (som i PanResponder). Drar du tilbake oppover, spretter det tilbake.
 */
export function skalLukke(dy: number, vy: number, hoyde: number): boolean {
  if (vy < -0.3) return false;
  if (dy > Math.max(100, hoyde * 0.15)) return true;
  return vy > 0.75 && dy > 24;
}

/** Skal infopanelet åpnes når du slipper et sveip oppover? */
export function skalApneInfo(dy: number, vy: number): boolean {
  return dy < -60 || (vy < -0.6 && dy < -24);
}

/** Det visningen gjør med et loddrett sveip (bildet og videoen melder fra hit). */
export interface SveipHandlere {
  start: (retning: 'ned' | 'opp') => void;
  move: (dx: number, dy: number) => void;
  end: (dx: number, dy: number, vy: number) => void;
  cancel: () => void;
}
