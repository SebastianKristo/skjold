import { SLAG, filendelse, typeForExt, type Slag } from './filtyper.ts';
import type { Handling } from './redigering.ts';
import { eksportFormater } from './redigering.ts';

// Lagringen i redigeringen, som AutoSave i Word, men i Skjolds eget oppsett. Ren TypeScript (testes i tests/).
//
//  - «Lagre i Skjold Drive» på (standard): motoren lagrer fortløpende i Drive, som før.
//  - Av: Drive tar ikke imot motorens egne lagringer fra appen (drive/server/src/kontor/lagring.ts). Endringene lagres
//    bare når du trykker Lagre. Appen viser «Ikke lagret» / «Lagret», og spør før den lukker med endringer.
//  - Midlertidig fil («Bare på denne enheten»): filen ligger på serveren bare mens du redigerer. Når du lukker, lagrer
//    du den på enheten (eller beholder den i Drive), og så slettes den på serveren.
//
// Motoren trenger serveren for å redigere. Ren frakoblet redigering (uten server) finnes ikke.

/**
 * «Lagre»: motorens lagring for verter, også når motoren mener dokumentet er uendret. Når autolagringen er av, har
 * motoren alt «lagret» (Drive kastet det), så den tror det ikke er noe å lagre.
 */
export const LAGRE: Handling = { type: 'vert', id: 'Action_Save', verdier: { DontTerminateEdit: true, DontSaveIfUnmodified: false, Notify: true } };

export type Lagrestatus = 'ikke-lagret' | 'lagrer' | 'lagret' | 'ikke-på-enheten' | null;

/** Hva merket øverst viser. Ingenting når alt lagres fortløpende i Drive (som før). */
export function lagrestatus(s: { støtte: boolean; autolagre: boolean; midlertidig: boolean; ulagret: boolean; lagrer: boolean }): Lagrestatus {
  if (!s.støtte) return null;
  if (s.midlertidig) return 'ikke-på-enheten';
  if (s.autolagre) return null;
  if (s.lagrer) return 'lagrer';
  return s.ulagret ? 'ikke-lagret' : 'lagret';
}

export const STATUSTEKST: Record<Exclude<Lagrestatus, null>, string> = {
  'ikke-lagret': 'Ikke lagret',
  lagrer: 'Lagrer …',
  lagret: 'Lagret',
  'ikke-på-enheten': 'Ikke lagret på enheten',
};

/**
 * Har du endringer som ikke er lagret? Motoren melder «endret» (Doc_ModifiedStatus). Når autolagringen er av, melder
 * motoren «uendret» etter sine egne lagringer selv om Drive ikke tok dem, så da er det bare appens egen «Lagre» som
 * gjør dokumentet lagret.
 */
export function oppdaterUlagret(før: boolean, h: { type: 'endret'; endret: boolean } | { type: 'lagret-selv'; ok: boolean }, autolagre: boolean): boolean {
  if (h.type === 'lagret-selv') return h.ok ? false : før;
  if (h.endret) return true;
  return autolagre ? false : før;
}

/** Hva som skjer når du trykker Ferdig (eller tilbake på Android) og ikke skriver. */
export function vedLukking(s: { støtte: boolean; autolagre: boolean; midlertidig: boolean; ulagret: boolean }): 'lagre-og-lukk' | 'spør-lagre' | 'spør-enhet' {
  if (!s.støtte) return 'lagre-og-lukk';
  if (s.midlertidig) return 'spør-enhet';
  if (!s.autolagre && s.ulagret) return 'spør-lagre';
  // Autolagring av og ingenting nytt: lukk uten å lagre (Drive har alt det du lagret sist).
  return 'lagre-og-lukk';
}

/** Formatet til «Lagre en kopi på enheten»: samme som filen, hvis motoren kan lage det, ellers standarden (docx …). */
export function kopiFormat(navn: string, slag: Slag): string {
  const ext = filendelse(navn);
  return eksportFormater(slag).includes(ext) && ext !== 'pdf' ? ext : SLAG[slag].ext;
}

/** MIME-typen for en fil vi lagrer på enheten (Android trenger den når filen lages i mappa du velger). */
export function mimeFor(navn: string): string {
  const ext = filendelse(navn);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'epub') return 'application/epub+zip';
  return typeForExt(ext)?.mime ?? 'application/octet-stream';
}
