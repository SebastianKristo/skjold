import { Platform } from 'react-native';

// Hvor køen huskes: localStorage i nettleseren, en fil i appens dokumentmappe på telefonen
// (nøkkelringen, som storage.ts bruker, passer ikke til store verdier).

const KEY = 'klang.player';
type FS = typeof import('expo-file-system');
const fs: FS | null = Platform.OS === 'ios' || Platform.OS === 'android' ? (require('expo-file-system') as FS) : null;

const file = () => new fs!.File(fs!.Paths.document, 'spiller.json');

export function readSavedPlayer(): string | null {
  try {
    if (Platform.OS === 'web') return globalThis.localStorage?.getItem(KEY) ?? null;
    const f = fs ? file() : null;
    return f?.exists ? f.textSync() : null;
  } catch {
    return null;
  }
}

/** Skriver med en gang (synkront), så det også virker når fanen lukkes eller lastes på nytt. */
export function writeSavedPlayer(value: string): void {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, value);
    else if (fs) file().write(value);
  } catch {
    // privat modus, full disk o.l.: prøver igjen neste gang
  }
}

/** Slett køen som er lagret (ved utlogging). */
export function clearSavedPlayer(): void {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.removeItem(KEY);
    else if (fs) {
      const f = file();
      if (f.exists) f.delete();
    }
  } catch {
    // finnes ikke
  }
}
