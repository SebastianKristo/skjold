export const colors = {
  bg: '#111111',
  bgDeep: '#0B0B0C',
  surface: '#1B1B1B',
  surface2: '#262626',
  surface3: '#343434',
  line: '#393939',
  text: '#FAFAFA',
  textDim: '#BDBDBD',
  textFaint: '#A4A4A4',
  accent: '#FF6B5A',
  gold: '#FFC247',
  pink: '#E8457C',
  violet: '#9B5CF6',
  blue: '#4F5BD5',
  teal: '#3DD6C6',
  romStart: '#25453E',
  romSlutt: '#212F2C',
  ok: '#34C759',
  danger: '#FF5F57',
  fjernFlate: '#FF7968',
  paaFjern: '#39110E',
  dangerSurface: '#562421',
  onDangerSurface: '#FFBCB5',
  sourceNavidrome: '#2B5C8A',
  sourceJellyfin: '#6A3FA0',
  sourcePlex: '#9A6F0A',
};

export const fonts = {
  regular: 'Sora_400Regular',
  medium: 'Sora_500Medium',
  semibold: 'Sora_600SemiBold',
  bold: 'Sora_700Bold',
  extrabold: 'Sora_800ExtraBold',
  mono: 'IBMPlexMono_400Regular',
};

export const radius = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 };

/** Farger til omslag som mangler bilde, valgt stabilt ut fra id-en. */
const PLACEHOLDERS = ['#E0952A', '#E8457C', '#2FA39A', '#4F5BD5', '#9B5CF6', '#2E9E6E', '#C2703A', '#3767C9', '#D49A1F', '#B04A9A'];
export function placeholderColor(key: string | undefined): string {
  let h = 0;
  for (const c of key ?? '') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PLACEHOLDERS[h % PLACEHOLDERS.length];
}

export function sourceColor(sourceId: string): string {
  if (sourceId.startsWith('navidrome')) return colors.sourceNavidrome;
  if (sourceId.startsWith('jellyfin')) return colors.sourceJellyfin;
  if (sourceId.startsWith('plex')) return colors.sourcePlex;
  return colors.surface3;
}

export const WIDE_BREAKPOINT = 900;
