// Sveip i visningen (ren logikk, uten React Native, så den kan testes).
// Dra ned for å lukke bildet, som i Bilder-appene til Apple og Google. Dra opp for å åpne infopanelet.

/** Så langt (i punkter) fingeren må flytte seg før vi bestemmer retningen. Lavt, så bildet følger fingeren med en gang. */
export const RETNING_TERSKEL = 8;

/** Hvor mye mer loddrett enn vannrett bevegelsen må være. 1,2: et litt skrått drag nedover lukker også. */
export const RETNING_FORHOLD = 1.2;

export type Retning = 'ned' | 'opp' | null;

/**
 * Er dette et loddrett sveip? Bare når bevegelsen er mer opp/ned enn til siden,
 * ellers er det bladingen til neste bilde som skal ha den.
 */
export function sveipRetning(dx: number, dy: number, terskel = RETNING_TERSKEL): Retning {
  if (Math.abs(dy) < terskel || Math.abs(dy) < Math.abs(dx) * RETNING_FORHOLD) return null;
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

/**
 * Hvor lenge bildet glir ut når visningen lukkes (ms). Følger farten fra fingeren, men aldri tregere enn 220 ms,
 * så hele lukkingen er over på rundt 200 ms (som i Bilder fra Apple). `vy` i punkter per millisekund.
 */
export function utglidningMs(dy: number, vy: number, hoyde: number): number {
  const igjen = Math.max(0, hoyde - Math.max(0, dy));
  return Math.round(Math.max(140, Math.min(220, igjen / Math.max(1.6, vy))));
}

/** Det visningen gjør med et loddrett sveip (bildet og videoen melder fra hit). */
export interface SveipHandlere {
  start: (retning: 'ned' | 'opp') => void;
  move: (dx: number, dy: number) => void;
  end: (dx: number, dy: number, vy: number) => void;
  cancel: () => void;
}
