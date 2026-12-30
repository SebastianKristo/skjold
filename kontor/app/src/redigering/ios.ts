import { createContext } from 'react';
import { Platform } from 'react-native';
import type { Slag } from '../logikk/filtyper';
import { colors, currentScheme } from '../theme';

export const erIOS = Platform.OS === 'ios';

// Mørkere utgaver av velkomstfargene på lyse flater, lysere på mørke.
export const toner = {
  dokument: ['#4056be', '#a7b5ff'],
  regneark: ['#116c59', '#76d9bd'],
  presentasjon: ['#88530c', '#f5c36c'],
} as const;

export function programfarge(slag: Slag) {
  if (!erIOS) return colors.accent;
  return toner[slag][currentScheme() === 'dark' ? 1 : 0];
}

export const Program = createContext<Slag>('dokument');
