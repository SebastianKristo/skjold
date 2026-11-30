// Skjold-paletten (kontrakten for Skjold Drive). Mørk modus er standard.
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
  // Aksentfargen til Skjold Drive er gullet: valgt fane, hovedknapper, «Drive» i ordmerket.
  accent: '#f0c46a',
  accentDeep: '#d9a441',
  accentSoft: 'rgba(240,196,106,0.14)',
  // Skjold-gradienten (samme farger som Skjold-ringen).
  gradient: ['#f0c46a', '#e0705a', '#b04a9a', '#7a8cff', '#5fb3a1'],
  ok: '#7fc98f',
  danger: '#e7735f',
  dangerSoft: 'rgba(231,115,95,0.14)',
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

/** Fra denne bredden får appen sidestolpe i stedet for fanelinje (iPad, nettbrett og web). */
export const WIDE = 700;
/** Fra denne bredden vises forhåndsvisningen i en egen kolonne ved siden av lista. */
export const TWO_COLUMNS = 980;
