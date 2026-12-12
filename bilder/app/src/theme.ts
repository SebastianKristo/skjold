import { Platform } from 'react-native';

// Skjold-paletten. Mørk modus er standard (og foreløpig den eneste).
export const colors = {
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
  gold: '#f0c46a',
  goldDeep: '#d9a441',
  goldSoft: 'rgba(240,196,106,0.14)',
  // Aksentfargen til Skjold Bilder (valgt fane, hovedknapper, «Bilder» i ordmerket).
  accent: '#e0705a',
  accentDeep: '#c95c47',
  accentSoft: 'rgba(224,112,90,0.15)',
  // Vifta i merket: hele Skjold-familien.
  fan: ['#7a8cff', '#5fb3a1', '#f0c46a', '#e0705a', '#b04a9a'],
  ok: '#7fc98f',
  danger: '#e7735f',
  overlay: 'rgba(7,7,8,0.72)',
};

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

export const radius = { sm: 6, md: 10, lg: 14, xl: 20, pill: 999 };

/**
 * Fra denne bredden får appen sidemeny i stedet for fanelinje (iPad, nettbrett og web).
 * Android: 600 dp (Material 3 «medium»), så brettbare telefoner som er brettet ut (ca. 670–700 dp) får sidemenyen.
 */
export const WIDE = Platform.OS === 'android' ? 600 : 700;
