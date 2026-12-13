// Filtre og sortering for tidslinjen (Bilder-fanen): hva som finnes, hva brikkene heter, og hva som sendes til serveren.
// Ren logikk uten React, så den kan testes (test/bibliotekFilter.test.ts). Tilstanden og lagringen er i bibliotekFilter.ts.
// Serveren gjør selve utvalget (server/src/bibliotekFilter.ts), også hvordan skjermbilder kjennes igjen.

export type Filter = 'all' | 'image' | 'video' | 'screenshot' | 'live' | 'selfie' | 'favorite' | 'raw' | 'panorama' | 'no_location';
export type Sortering = 'newest' | 'oldest' | 'added' | 'size' | 'name';

/** Ikonnavnene i components/Icon.tsx (holdt som tekst her, så logikken ikke henter inn React Native). */
type Ikon = 'photos' | 'image' | 'video' | 'screenshot' | 'live' | 'selfie' | 'heart' | 'raw' | 'panorama' | 'pinOff' | 'clock' | 'sort' | 'upload' | 'file' | 'list';

export interface FilterValg { id: Filter; navn: string; ikon: Ikon; tom: string; tomTekst?: string }

export const FILTRE: readonly FilterValg[] = [
  { id: 'all', navn: 'Alle', ikon: 'photos', tom: 'Ingen bilder ennå' },
  { id: 'image', navn: 'Bilder', ikon: 'image', tom: 'Ingen bilder' },
  { id: 'video', navn: 'Videoer', ikon: 'video', tom: 'Ingen videoer' },
  {
    id: 'screenshot', navn: 'Skjermbilder', ikon: 'screenshot', tom: 'Ingen skjermbilder',
    tomTekst: 'Skjermbilder kjennes igjen på filnavnet («Screenshot», «Skjermbilde») og på PNG-bilder uten kameradata.',
  },
  { id: 'live', navn: 'Levende bilder', ikon: 'live', tom: 'Ingen levende bilder' },
  { id: 'selfie', navn: 'Selfier', ikon: 'selfie', tom: 'Ingen selfier', tomTekst: 'Selfier er bilder tatt med frontkameraet, når telefonen skriver det i bildet.' },
  { id: 'favorite', navn: 'Favoritter', ikon: 'heart', tom: 'Ingen favoritter', tomTekst: 'Trykk på hjertet på et bilde for å gjøre det til en favoritt.' },
  { id: 'raw', navn: 'RAW', ikon: 'raw', tom: 'Ingen RAW-bilder', tomTekst: 'RAW-filer fra kamera og telefon (DNG, CR3, NEF, ARW og flere).' },
  { id: 'panorama', navn: 'Panorama', ikon: 'panorama', tom: 'Ingen panoramabilder', tomTekst: 'Panorama er bilder som er minst dobbelt så brede som de er høye.' },
  { id: 'no_location', navn: 'Uten sted', ikon: 'pinOff', tom: 'Alle bildene har sted', tomTekst: 'Her samles bilder uten posisjon. Du kan legge til sted i informasjonen om bildet.' },
];

export interface SorteringValg { id: Sortering; navn: string; kort: string; ikon: Ikon }

export const SORTERINGER: readonly SorteringValg[] = [
  { id: 'newest', navn: 'Nyeste først', kort: 'Nyeste', ikon: 'sort' },
  { id: 'oldest', navn: 'Eldste først', kort: 'Eldste', ikon: 'sort' },
  { id: 'added', navn: 'Sist lagt til', kort: 'Lagt til', ikon: 'upload' },
  { id: 'size', navn: 'Størrelse', kort: 'Størrelse', ikon: 'file' },
  { id: 'name', navn: 'Navn', kort: 'Navn', ikon: 'list' },
];

export interface BibliotekValg { filter: Filter; sortering: Sortering }

export const STANDARD: BibliotekValg = { filter: 'all', sortering: 'newest' };

/** Lagret verdi (kan være fra en eldre eller nyere versjon) → gyldig valg. */
export function normaliser(v: unknown): BibliotekValg {
  const o = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof BibliotekValg, unknown>>;
  const filter = FILTRE.some((f) => f.id === o.filter) ? (o.filter as Filter) : STANDARD.filter;
  const sortering = SORTERINGER.some((s) => s.id === o.sortering) ? (o.sortering as Sortering) : STANDARD.sortering;
  return { filter, sortering };
}

export const erAktiv = (v: BibliotekValg) => v.filter !== STANDARD.filter || v.sortering !== STANDARD.sortering;

export const filterValg = (f: Filter) => FILTRE.find((x) => x.id === f) ?? FILTRE[0]!;
export const sorteringValg = (s: Sortering) => SORTERINGER.find((x) => x.id === s) ?? SORTERINGER[0]!;

/** Størrelse og navn følger ikke datoen: da vises bildene uten måneds- og dagsoverskrifter. */
export const folgerDato = (s: Sortering) => s === 'newest' || s === 'oldest' || s === 'added';

/** Dagsoverskrifter passer bare når bildene står etter datoen de er tatt. */
export const perDag = (s: Sortering) => s === 'newest' || s === 'oldest';

/** Spørringen til /api/timeline/buckets og /bucket. Standardvalgene sendes ikke (eldre servere og hurtigbuffere). */
export function sporring(v: BibliotekValg): { filter?: string; sort?: string } {
  return {
    filter: v.filter === 'all' ? undefined : v.filter,
    sort: v.sortering === 'newest' ? undefined : v.sortering,
  };
}

/** Teksten under tittelen: «1 234 skjermbilder» når et filter er på, ellers «1 234 objekter». */
export function antallTekst(n: number, v: BibliotekValg, tall: (n: number) => string = String): string {
  const en = n === 1;
  const ord: Record<Filter, [string, string]> = {
    all: ['objekt', 'objekter'], image: ['bilde', 'bilder'], video: ['video', 'videoer'], screenshot: ['skjermbilde', 'skjermbilder'],
    live: ['levende bilde', 'levende bilder'], selfie: ['selfie', 'selfier'], favorite: ['favoritt', 'favoritter'],
    raw: ['RAW-bilde', 'RAW-bilder'], panorama: ['panorama', 'panoramaer'], no_location: ['uten sted', 'uten sted'],
  };
  return `${tall(n)} ${ord[v.filter][en ? 0 : 1]}`;
}

/** Kort beskrivelse av det som er valgt, for skjermleseren og indikatoren («Skjermbilder, eldste først»). */
export function beskrivelse(v: BibliotekValg): string {
  const deler: string[] = [];
  if (v.filter !== 'all') deler.push(filterValg(v.filter).navn);
  if (v.sortering !== 'newest') deler.push(sorteringValg(v.sortering).navn.toLowerCase());
  if (!deler.length) return 'Alle, nyeste først';
  const t = deler.join(', ');
  return t.charAt(0).toUpperCase() + t.slice(1);
}
