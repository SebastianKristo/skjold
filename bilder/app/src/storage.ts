import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

// Små hemmelige verdier (token): Keychain/Keystore på telefon, localStorage i nettleseren.
//
// iOS: nøklene må kunne leses mens telefonen er låst. Bakgrunnsbackupen kjører helst om natten, på lading og med
// låst skjerm. Med standardvalget (bare når telefonen er låst opp) fant den ingen innlogging og ga opp i det stille,
// så backupen ble bare tatt når appen var åpen. «Etter første opplåsing» er det samme som Mail og Bilder bruker.
const TILGANG: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
const flyttet = new Set<string>();

export async function getSecret(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try { return globalThis.localStorage?.getItem(key) ?? null; } catch { return null; }
  }
  let v: string | null;
  try { v = await SecureStore.getItemAsync(key); } catch { return null; }
  // Nøkler lagret av eldre versjoner: skriv dem én gang til med den nye tilgangen (oppslaget ser ikke på tilgangen).
  if (v !== null && Platform.OS === 'ios' && !flyttet.has(key)) {
    flyttet.add(key);
    await SecureStore.setItemAsync(key, v, TILGANG).catch(() => flyttet.delete(key));
  }
  return v;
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
  else await SecureStore.setItemAsync(key, value, TILGANG);
}

// Større, ikke-hemmelige verdier (innstillinger, backup-status): en JSON-fil i appens dokumentmappe.
type Json = unknown;

export function fileFor(key: string) {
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
    await f.write(JSON.stringify(value));
  } catch { /* ikke så farlig */ }
}
