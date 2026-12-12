import { useSyncExternalStore } from 'react';
import { Appearance, Platform } from 'react-native';

// Skjold-paletten for Skjold Kontor: nesten svarte flater og Skjold-gull som aksent (samme som Kontor i Drive).
// Mørk er standard; lys følger systemet.

const dark = {
  bg: '#0b0b0c',
  card: '#141416',
  card2: '#1b1b1e',
  card3: '#232327',
  line: '#26262a',
  lineStrong: '#333336',
  text: '#f2f2ee',
  dim: '#8b8b86',
  faint: '#5f5f5b',
  accent: '#f0c46a',
  accentDeep: '#d9a441',
  accentSoft: 'rgba(240,196,106,0.14)',
  onAccent: '#0b0b0c',
  pill: '#f2f2ee',
  onPill: '#0b0b0c',
  paper: '#ffffff',
  danger: '#e7735f',
  ok: '#7fc98f',
  overlay: 'rgba(0,0,0,0.62)',
};

export type Palette = typeof dark;

const light: Palette = {
  bg: '#f6f5f1',
  card: '#ffffff',
  card2: '#f1f0eb',
  card3: '#e7e5df',
  line: '#e2e0d9',
  lineStrong: '#cfccc4',
  text: '#141415',
  dim: '#6f6e69',
  faint: '#9a9893',
  accent: '#b3832a',
  accentDeep: '#9a6f1f',
  accentSoft: 'rgba(179,131,42,0.12)',
  onAccent: '#ffffff',
  pill: '#141415',
  onPill: '#ffffff',
  paper: '#ffffff',
  danger: '#c9503b',
  ok: '#3f9a5a',
  overlay: 'rgba(20,20,21,0.38)',
};

export const colors: Palette = { ...dark };
export type Scheme = 'dark' | 'light';
let scheme: Scheme = 'dark';
let version = 0;
export const currentScheme = () => scheme;

/** Bytt palett. Kalles av rotoppsettet før det tegner. */
export function applyScheme(s: Scheme) {
  if (s === scheme) return;
  scheme = s;
  Object.assign(colors, s === 'dark' ? dark : light);
  version += 1;
}

/** Stiler som avhenger av fargene: `const S = themed(() => StyleSheet.create({...}))`, så `const s = S()`. */
export function themed<T>(make: () => T): () => T {
  let v = -1;
  let cache: T;
  return () => {
    if (v !== version) { cache = make(); v = version; }
    return cache;
  };
}

export const useSystemScheme = (): Scheme =>
  useSyncExternalStore((l) => { const s = Appearance.addChangeListener(l); return () => s.remove(); }, () => (Appearance.getColorScheme() === 'light' ? 'light' : 'dark'));

export const fonts = {
  regular: 'Sora_400Regular',
  medium: 'Sora_500Medium',
  semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
  extrabold: 'Sora_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
  monoMedium: 'IBMPlexMono_500Medium',
};

/**
 * Fra denne bredden: sidestolpe og flere kolonner (iPad, nettbrett og web).
 * Android: 600 dp (Material 3 «medium»), så brettbare telefoner som er brettet ut (ca. 670–700 dp) får det brede oppsettet.
 */
export const WIDE = Platform.OS === 'android' ? 600 : 700;
