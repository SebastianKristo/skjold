// Fila med favoritter, spillelister og historikk når Musikk brukes uten server. Ligger i appens dokumenter.
import { Platform } from 'react-native';
import type { TelefonData } from './telefonBibliotek';

type FS = typeof import('expo-file-system');
const fs: FS | null = Platform.OS === 'ios' || Platform.OS === 'android' ? (require('expo-file-system') as FS) : null;
const fil = (navn = 'uten-server.json') => new fs!.File(fs!.Paths.document, navn);

export function lesTelefon(): string | null {
  try { const f = fs ? fil() : null; return f?.exists ? f.textSync() : null; } catch { return null; }
}

let ur: ReturnType<typeof setTimeout> | undefined;
let venter: TelefonData | undefined;
/** Flere endringer rett etter hverandre skrives samlet. */
export function skrivTelefon(d: TelefonData) {
  venter = d;
  ur ??= setTimeout(skrivNaa, 400);
}
export function skrivNaa() {
  clearTimeout(ur);
  ur = undefined;
  const d = venter;
  venter = undefined;
  if (!d || !fs) return;
  try { fil().write(JSON.stringify(d)); } catch { /* full disk: prøver igjen ved neste endring */ }
}
