import { Platform } from 'react-native';
import { DEFAULT_LOGO, LOGOS, nativeIconName } from './logos';
import { getItem, setItem } from './storage';

// Valg av app-ikon. Ikonene legges inn i appen av expo-alternate-app-icons (se app.config.ts).

const KEY = 'klang.appIcon';

export const canChangeIcon = Platform.OS === 'ios' || Platform.OS === 'android';

export async function currentIcon(): Promise<string> {
  const saved = await getItem(KEY);
  return saved && LOGOS.some((l) => l.id === saved) ? saved : DEFAULT_LOGO;
}

export async function chooseIcon(id: string): Promise<void> {
  await setItem(KEY, id);
  if (!canChangeIcon) return;
  const mod = await import('expo-alternate-app-icons');
  if (!mod.supportsAlternateIcons) return;
  // Standardikonet er app-ikonet selv; de andre er alternative ikoner.
  await mod.setAlternateAppIcon(id === DEFAULT_LOGO ? null : nativeIconName(id));
}
