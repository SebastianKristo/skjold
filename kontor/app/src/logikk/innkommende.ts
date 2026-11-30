import { erKontorFil, SLAG, typeForMime, type Slag } from './filtyper';

// Filer som kommer fra andre apper («Åpne i Skjold Kontor» fra Filer, e-post og deling).
// iOS sender en file://-adresse (en kopi i appens Inbox, fordi LSSupportsOpeningDocumentsInPlace er av). Android
// sender en content://-adresse. Begge går gjennom app/+native-intent.tsx til skjermen /mottatt.

export const STANDARD_MAPPE = '/Skjold Kontor';

/** Er adressen en fil fra en annen app (og ikke en lenke til en side i appen)? */
export const erFiladresse = (url: string) => /^(file|content):\/\//i.test(url);

/** Filnavnet i adressen («Referat%20m%C3%B8te.docx» → «Referat møte.docx»), eller tomt. */
export function navnFraAdresse(url: string): string {
  const sti = url.replace(/[?#].*$/, '');
  const siste = sti.slice(sti.lastIndexOf('/') + 1);
  let navn = siste;
  try {
    navn = decodeURIComponent(siste);
  } catch {
    /* ugyldig koding: bruk som den er */
  }
  // Android: «primary:Download/Rapport.docx» o.l. når dokument-id-en er en sti.
  navn = navn.slice(navn.lastIndexOf(':') + 1);
  navn = navn.slice(navn.lastIndexOf('/') + 1);
  return navn.replace(/[\u0000-\u001f]/g, '').replace(/^[.\s]+/, '').trim();
}

/**
 * Navnet filen får i Drive. Har adressen ikke et navn med en filtype appen kjenner (vanlig med content://),
 * brukes MIME-typen: «Dokument fra en annen app.docx». `slag` er programmene appen har: Skjold Regneark tar ikke
 * imot en .docx.
 */
export function navnForInnkommende(url: string, mime?: string | null, visningsnavn?: string | null, slag?: Slag[]): string | null {
  for (const n of [visningsnavn ?? '', navnFraAdresse(url)]) if (n && erKontorFil(n, slag)) return n;
  const t = typeForMime(mime, slag);
  if (!t) return null;
  const stamme = (visningsnavn || '').replace(/\.[^.]*$/, '').trim() || `${SLAG[t.slag].navn} fra en annen app`;
  return `${stamme}.${t.ext}`;
}

/** Adressen til opplastingen: PUT /api/kontor/last-opp?navn=&mappe= (mappa lages om den mangler). */
export function lastOppAdresse(server: string, navn: string, mappe = STANDARD_MAPPE) {
  return `${server.replace(/\/+$/, '')}/api/kontor/last-opp?navn=${encodeURIComponent(navn)}&mappe=${encodeURIComponent(mappe)}`;
}

/** Til visning: «/Jobb/Notater» → «Min Drive › Jobb › Notater». */
export function visSti(mappe: string): string {
  const deler = mappe.split('/').filter(Boolean);
  return ['Min Drive', ...deler].join(' › ');
}
