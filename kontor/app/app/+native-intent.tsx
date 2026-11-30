import { erFiladresse } from '../src/logikk/innkommende';

// Filer fra andre apper kommer inn som en adresse: file://… på iOS (kopien i Inbox) og content://… på Android.
// De sendes til /mottatt, som laster filen opp til Drive og åpner den. Alt annet (skjoldkontor://auth …) går videre.
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (erFiladresse(path)) return `/mottatt?fil=${encodeURIComponent(path)}`;
  } catch {
    /* faller tilbake til Hjem */
  }
  return path;
}
