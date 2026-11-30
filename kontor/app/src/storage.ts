// Kopi av drive/app/src/storage.ts (bruker React Native og Expo, så den kan ikke deles som drive/app/src/core).
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Små hemmelige verdier (token): Keychain/Keystore på telefon, localStorage i nettleseren.
export async function getSecret(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
  }
  try { return await SecureStore.getItemAsync(key); } catch { return null; }
}

export async function setSecret(key: string, value: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      if (value === null) globalThis.localStorage?.removeItem(key);
      else globalThis.localStorage?.setItem(key, value);
    } catch { /* privat modus */ }
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(key).catch(() => undefined);
  else await SecureStore.setItemAsync(key, value);
}

// Større, ikke-hemmelige verdier (innstillinger, sist brukte mappe): en JSON-fil i appens dokumentmappe.
type Json = unknown;

function fileFor(key: string) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { File, Paths } = require('expo-file-system') as typeof import('expo-file-system');
  return new File(Paths.document, `${key.replace(/[^a-z0-9_.-]/gi, '_')}.json`);
}

export async function getJson<T = Json>(key: string, fallback: T): Promise<T> {
  try {
    if (Platform.OS === 'web') {
      const v = globalThis.localStorage?.getItem(key);
      return v ? (JSON.parse(v) as T) : fallback;
    }
    const f = fileFor(key);
    if (!f.exists) return fallback;
    return JSON.parse(await f.text()) as T;
  } catch {
    return fallback;
  }
}

export async function setJson(key: string, value: Json): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      globalThis.localStorage?.setItem(key, JSON.stringify(value));
      return;
    }
    const f = fileFor(key);
    if (!f.exists) f.create();
    f.write(JSON.stringify(value));
  } catch { /* ikke så farlig */ }
}
