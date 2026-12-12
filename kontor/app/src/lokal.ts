import { Linking, Platform, Share } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { api } from './api';
import { mimeFor } from './logikk/lagring';

// Lagre en fil på enheten («Lagre en kopi på enheten», eksport, og midlertidige filer når du lukker dem).
//  - iPhone og iPad: delingsarket. Der står «Arkiver i Filer» (iCloud Drive, På min iPhone, en mappe) og andre apper.
//  - Android: Storage Access Framework. Du velger mappa (også Google Disk og minnekort), og filen lages der.
//  - Web: nettleseren laster ned filen.
// Gir true når filen ble lagret (eller delt), false når du avbrøt.

/** Lagre en fil som alt ligger i appens hurtigbuffer. */
export async function lagrePåEnheten(fil: File, navn: string): Promise<boolean> {
  if (Platform.OS === 'ios') {
    const r = await Share.share({ url: fil.uri, title: navn });
    return r.action === Share.sharedAction;
  }
  if (Platform.OS === 'android') {
    let mappe: Directory;
    try {
      mappe = await Directory.pickDirectoryAsync();
    } catch {
      return false; // avbrutt
    }
    // Hele navnet med endelse: Android legger bare til en endelse når den mangler, og gir «Rapport (1).docx» hvis
    // navnet er tatt.
    const ut = mappe.createFile(navn, mimeFor(navn));
    ut.write(await fil.bytes());
    return true;
  }
  return false;
}

/** Hent en adresse (eksporten fra motoren, eller filen i Drive) og lagre den på enheten. */
export async function hentOgLagre(url: string, navn: string, headers?: Record<string, string>): Promise<boolean> {
  if (Platform.OS === 'web') {
    await Linking.openURL(url);
    return true;
  }
  const mål = new File(Paths.cache, navn);
  const f = await File.downloadFileAsync(url, mål, { idempotent: true, ...(headers ? { headers } : {}) });
  try {
    return await lagrePåEnheten(f, navn);
  } finally {
    try { f.delete(); } catch { /* hurtigbufferen ryddes uansett */ }
  }
}

/** Filen slik den er lagret i Drive (for midlertidige filer, etter «Lagre»). */
export function lagreFraDrive(id: string, navn: string): Promise<boolean> {
  if (Platform.OS === 'web') {
    // Nettleseren sender ikke appens token i en vanlig nedlasting; Drive-økten (informasjonskapselen) gjelder.
    return Linking.openURL(api.client.downloadUrl({ id })).then(() => true);
  }
  return hentOgLagre(api.client.downloadUrl({ id }), navn, api.client.authHeaders);
}
