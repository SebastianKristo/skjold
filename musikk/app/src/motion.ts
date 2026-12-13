import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform } from 'react-native';

// Felles bevegelse i hele appen: varigheter, kurver og fjærer. Se docs/bevegelse.md.
// Diskré, rask og fysisk. Ting som følger fingeren slippes med en fjær som tar med farten.

/** Varigheter i ms. Ut er ca. 70 % av inn. */
export const DUR = {
  /** Trykk, farge, små toninger. */
  kort: 120,
  /** Menyer og kort inn, faner, toast. */
  middels: 220,
  /** Ark og sider. */
  lang: 340,
  /** Innhold som kommer (bilder, rader). */
  toning: 150,
} as const;
export const ut = (ms: number) => Math.round(ms * 0.7);

/** Kurver: det som kommer inn bremser ned, det som går ut tar fart. */
export const KURVE = {
  inn: Easing.bezier(0.2, 0.8, 0.2, 1),
  ut: Easing.bezier(0.4, 0, 1, 1),
} as const;

/** Fjærer. Ingen (eller nesten ingen) overskyting. */
export const FJAER = {
  /** Det som følger fingeren og slippes: ark, sveip, rader som dras. */
  slipp: { stiffness: 380, damping: 36, mass: 1 },
  /** Ark og kort som kommer inn av seg selv. */
  ark: { stiffness: 340, damping: 34, mass: 1 },
  /** Trykk: tilbake til full størrelse. */
  trykk: { stiffness: 420, damping: 30, mass: 1 },
} as const;

/** Trykkskala: vanlige knapper og store kort. */
export const TRYKK = { liten: 0.97, stor: 0.985 } as const;

/** Native driver der den finnes (web har den ikke og gir bare en advarsel). */
export const NATIVE = Platform.OS !== 'web';

// ---------- «Reduser bevegelse» ----------
let redusert = false;
const lyttere = new Set<() => void>();
const sett = (v: boolean) => { if (v !== redusert) { redusert = v; lyttere.forEach((l) => l()); } };
if (Platform.OS === 'web') {
  if (typeof window !== 'undefined' && window.matchMedia) {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    redusert = mq.matches;
    mq.addEventListener?.('change', (e) => sett(e.matches));
  }
} else {
  AccessibilityInfo.isReduceMotionEnabled().then(sett).catch(() => undefined);
  AccessibilityInfo.addEventListener('reduceMotionChanged', sett);
}
/** Er «Reduser bevegelse» slått på nå? (Flytt og skala byttes da med en kort toning.) */
export const reduceMotion = () => redusert;
export function useReduceMotion(): boolean {
  return useSyncExternalStore((fn) => { lyttere.add(fn); return () => lyttere.delete(fn); }, reduceMotion, reduceMotion);
}

// ---------- hjelpere ----------
/** Fart fra PanResponder (px/ms) til Animated.spring (px/s). */
export const fart = (v: number) => v * 1000;

/** Motstand i endene (som iOS): jo lenger du drar forbi, jo mindre flytter det seg. */
export function gummi(over: number, grense = 120): number {
  const a = Math.abs(over);
  return Math.sign(over) * grense * (1 - 1 / ((a * 0.55) / grense + 1));
}

/** Fjær til en verdi, med farten fra fingeren. */
export function fjaer(v: Animated.Value, toValue: number, velocity = 0, cfg: { stiffness: number; damping: number; mass: number } = FJAER.slipp) {
  return Animated.spring(v, { ...cfg, toValue, velocity, useNativeDriver: NATIVE, restDisplacementThreshold: 0.5, restSpeedThreshold: 0.5 });
}

/** Toning/flytt inn (bremser ned). */
export function inn(v: Animated.Value, toValue = 1, duration: number = DUR.middels) {
  return Animated.timing(v, { toValue, duration: redusert ? DUR.kort : duration, easing: KURVE.inn, useNativeDriver: NATIVE });
}

/** Ut (tar fart). Varigheten er 70 % av inn. */
export function utAnim(v: Animated.Value, toValue = 0, innVarighet: number = DUR.middels) {
  return Animated.timing(v, { toValue, duration: redusert ? DUR.kort : ut(innVarighet), easing: KURVE.ut, useNativeDriver: NATIVE });
}
