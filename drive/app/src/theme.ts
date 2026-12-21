import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

// Skjold-paletten for Skjold Drive. Mørk er standard, lys finnes også (som i web-appen).
// Aksenten er korall (#e0705a), samme som web-appen og logoen.

const dark = {
  bg: '#0b0b0c',
  bgDeep: '#070708',
  card: '#141415',
  card2: '#1b1b1d',
  card3: '#232325',
  line: '#242426',
  lineStrong: '#333336',
  text: '#f2f2ee',
  dim: '#8b8b86',
  faint: '#5f5f5b',
  accent: '#e0705a',
  /** Korall som tekst og ikon på mørk bakgrunn (litt lysere, så den leses godt). */
  accentText: '#ef8a75',
  accentDeep: '#c75c47',
  accentSoft: 'rgba(224,112,90,0.16)',
  accentLine: 'rgba(224,112,90,0.55)',
  /** Tekst på korall-knapper. */
  onAccent: '#0b0b0c',
  /** Hvit kapselknapp («Ny», «Logg inn med Skjold»). */
  pill: '#f2f2ee',
  onPill: '#0b0b0c',
  gold: '#f0c46a',
  goldDeep: '#d9a441',
  // Skjold-gradienten (samme farger som Skjold-ringen).
  gradient: ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'],
  ok: '#7fc98f',
  danger: '#e7735f',
  dangerSoft: 'rgba(231,115,95,0.14)',
  overlay: 'rgba(0,0,0,0.62)',
  tabbar: '#141415',
  /** Hvor sterkt kategorifargene skinner gjennom på kortene. */
  tint: 0.16,
  /** Arkene i mappetegningene. */
  paper: '#ffffff',
  paper2: '#e9e7e0',
};

export type Palette = typeof dark;

const light: Palette = {
  bg: '#f6f5f1',
  bgDeep: '#efeee9',
  card: '#ffffff',
  card2: '#f1f0eb',
  card3: '#e7e5df',
  line: '#e2e0d9',
  lineStrong: '#cfccc4',
  text: '#141415',
  dim: '#6f6e69',
  faint: '#9a9893',
  accent: '#d0604a',
  accentText: '#b44c37',
  accentDeep: '#b44c37',
  accentSoft: 'rgba(208,96,74,0.12)',
  accentLine: 'rgba(208,96,74,0.5)',
  onAccent: '#ffffff',
  pill: '#141415',
  onPill: '#ffffff',
  gold: '#b8862b',
  goldDeep: '#9a6f1f',
  gradient: ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'],
  ok: '#3f9a5a',
  danger: '#c9503b',
  dangerSoft: 'rgba(201,80,59,0.1)',
  overlay: 'rgba(20,20,21,0.38)',
  tabbar: '#ffffff',
  tint: 0.13,
  paper: '#ffffff',
  paper2: '#efede6',
};

/** Fargene som gjelder nå. Byttes når temaet endres (skallet tegnes da på nytt). */
export const material = Platform.OS === 'android';

// Material 3 Expressive: nøytrale flater med en varm tone fra Drive-korall.
const natt: Palette = material ? {
  ...dark, bg: '#151211', bgDeep: '#100e0d', card: '#221e1d', card2: '#2e2927',
  card3: '#3a3432', tabbar: '#352f2d', line: '#393230', lineStrong: '#635651',
  text: '#f9efeb', dim: '#d4c4be', faint: '#b3a49e', accent: '#ffb4a4',
  accentText: '#ffcebf', accentDeep: '#ff907b', onAccent: '#531606',
  accentSoft: '#61372e', accentLine: '#a66a5d', danger: '#ffb4ab',
} : dark;
const dag: Palette = material ? {
  ...light, bg: '#fff8f6', bgDeep: '#f7eeeb', card: '#f7efec', card2: '#f3e7e3',
  card3: '#ecdfdb', tabbar: '#f6e8e3', line: '#e6d9d4', lineStrong: '#b4a19a',
  text: '#211a18', dim: '#554844', faint: '#72635e', accent: '#994431',
  accentText: '#702917', accentSoft: '#ffdbd1', accentLine: '#cc9384', danger: '#aa241f',
} : light;
export const colors: Palette = { ...natt };

export type Scheme = 'dark' | 'light';
export type ThemeMode = 'system' | Scheme;

let scheme: Scheme = 'dark';
const foldNatt: Palette = {
  ...natt, bg: '#1e1e1f', bgDeep: '#171718', card: '#272728', card2: '#303032', card3: '#39393b',
  line: '#3a3a3c', lineStrong: '#525255', text: '#f4f3f3', dim: '#c5c4c5', faint: '#aba9ae',
  accentSoft: '#503e3c', accentText: '#ffc1b4', accent: '#ed8069', onAccent: '#28130e',
};
let foldPalett = false;
let version = 0;

export const currentScheme = () => scheme;

/** Bytt palett. Kalles av rotoppsettet før det tegner. */
export function applyScheme(s: Scheme, fold = false) {
  if (s === scheme && foldPalett === fold) return;
  foldPalett = fold;
  scheme = s;
  Object.assign(colors, s === 'dark' ? (fold ? foldNatt : natt) : dag);
  version += 1;
}

/**
 * Stiler som avhenger av fargene: `const S = themed(() => StyleSheet.create({...}))` og `const s = S()` i komponenten.
 * Lages på nytt når temaet byttes.
 */
export function themed<T>(make: () => T): () => T {
  let v = -1;
  let cache: T;
  return () => {
    if (v !== version) { cache = make(); v = version; }
    return cache;
  };
}

// ---------- Valget (System / Mørk / Lys), huskes ----------

const ls = new Set<() => void>();
let mode: ThemeMode = 'system';
export const getThemeMode = () => mode;
export function setThemeMode(m: ThemeMode, persist = true) {
  mode = m;
  ls.forEach((l) => l());
  if (persist) onModeChange?.(m);
}
let onModeChange: ((m: ThemeMode) => void) | undefined;
/** Lagringen settes fra store.ts (unngår at theme.ts drar inn filsystemet). */
export function persistThemeWith(fn: (m: ThemeMode) => void) { onModeChange = fn; }
export const useThemeMode = () => useSyncExternalStore((l) => { ls.add(l); return () => { ls.delete(l); }; }, () => mode, () => mode);

/** Lys tone av en farge til bakgrunnen på kort (kategorier, hurtigknapper). */
export function tint(hex: string, alpha = colors.tint): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export const fonts = {
  light: 'Sora_300Light',
  regular: 'Sora_400Regular',
  medium: 'Sora_500Medium',
  semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
  extrabold: 'Sora_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
};

export const radius = material ? { sm: 8, md: 16, lg: 22, xl: 26, xxl: 32, pill: 999 } : { sm: 6, md: 10, lg: 14, xl: 20, xxl: 26, pill: 999 };

/**
 * Fra denne bredden får appen sidestolpe i stedet for fanelinje (iPad, nettbrett og web).
 * Android: 600 dp (Material 3 «medium»), så brettbare telefoner som er brettet ut (ca. 670–700 dp) får sidestolpen.
 */
export const WIDE = Platform.OS === 'android' ? 600 : 700;
/**
 * Fra denne bredden vises forhåndsvisningen i en egen kolonne ved siden av lista (liste og detalj i to ruter).
 * Android: 840 dp (Material 3 «expanded»), f.eks. brettbar på tvers og nettbrett.
 */
export const TWO_COLUMNS = Platform.OS === 'android' ? 840 : 980;
